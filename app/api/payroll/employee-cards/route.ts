/**
 * บัตรพนักงาน RFID (จุดจ่ายงาน: แตะบัตร = รู้ว่าใคร) — เจ้าของเลือก 2026-12-13
 *   GET  ?employee_id=…                           → บัตรที่ใช้อยู่ (โชว์แบบปิดบัง ••••1234) + ประวัติบัตรเก่า
 *   POST { action: "bind", employee_id, card_uid, move? } → ผูกบัตร (มีบัตรเดิม = ยกเลิกบัตรเดิมให้ก่อน)
 *        บัตรนี้ผูกกับคนอื่นอยู่ = 409 บอกชื่อ · ส่ง move:true = ย้ายบัตรมาคนนี้ (ยกเลิกของคนเดิม)
 *   POST { action: "revoke", employee_id, reason? }  → ยกเลิกบัตร (บัตรหาย/คืนบัตร) — เก็บประวัติไว้ ไม่ลบแถว
 *   POST { action: "restore", id }                   → ย้อนการยกเลิก (ปุ่มย้อนกลับ) ถ้าคนนั้นยังไม่มีบัตรใหม่และบัตรนี้ยังไม่ถูกใช้กับคนอื่น
 * สิทธิ์: ดู = employees.view · ผูก/ยกเลิก = employees.edit (+ แอป Payroll) · ทุกครั้งลงประวัติ (audit)
 * เลขบัตรเต็มไม่ส่งกลับไปหน้าจอ
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { guardPayroll } from "@/lib/payroll-auth";
import { pwMaskCard, pwNormalizeCardUid } from "@/lib/piecework-bundle";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Row = Record<string, unknown>;
const s = (v: unknown) => String(v ?? "").trim();
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const SELECT = "id, employee_id, card_uid, bound_at, bound_by_name, revoked_at, revoked_by_name, revoke_reason, last_used_at";

export type EmployeeCardView = { id: string; masked: string; bound_at: string; bound_by_name: string | null; revoked_at: string | null; revoked_by_name: string | null; revoke_reason: string | null; last_used_at: string | null };
const view = (r: Row): EmployeeCardView => ({ id: String(r.id), masked: pwMaskCard(String(r.card_uid ?? "")), bound_at: String(r.bound_at), bound_by_name: (r.bound_by_name as string) ?? null,
  revoked_at: (r.revoked_at as string) ?? null, revoked_by_name: (r.revoked_by_name as string) ?? null, revoke_reason: (r.revoke_reason as string) ?? null, last_used_at: (r.last_used_at as string) ?? null });
const empName = (e: Row | null | undefined) => (e ? [[e.first_name_th, e.last_name_th].filter(Boolean).join(" ") || [e.first_name, e.last_name].filter(Boolean).join(" "), e.nickname && `(${e.nickname})`].filter(Boolean).join(" ") || String(e.employee_code ?? "") : "");

export async function GET(req: NextRequest) {
  const denied = await guardPayroll(req); if (denied) return denied;
  const employeeId = s(req.nextUrl.searchParams.get("employee_id"));
  if (!isUuid(employeeId)) return NextResponse.json({ data: null, error: "ต้องระบุพนักงาน" }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("employee_cards").select(SELECT).eq("employee_id", employeeId).order("bound_at", { ascending: false }).limit(50);
  if (error) return NextResponse.json({ data: null, error: "โหลดข้อมูลบัตรไม่ได้" }, { status: 500 });
  const rows = (data ?? []) as Row[];
  const active = rows.find((r) => !r.revoked_at);
  return NextResponse.json({ data: { active: active ? view(active) : null, history: rows.filter((r) => r.revoked_at).map(view) }, error: null });
}

export async function POST(req: NextRequest) {
  const denied = await guardPayroll(req, "employees.edit"); if (denied) return denied;
  let b: Row; try { b = await req.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  let actorId: string | null = null, actorEmail: string | null = null;
  try { const { data } = await supabaseFromRequest(req).auth.getUser(); actorId = data.user?.id ?? null; actorEmail = data.user?.email ?? null; } catch { /* */ }
  const actorName = s(b.actor) || actorEmail;
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const audit = (action: string, employeeId: string, metadata: Row) => writeAudit(admin, { action, entityType: "employees", entityId: employeeId, actorId, actorName, metadata });

  if (b.action === "bind") {
    const employeeId = s(b.employee_id);
    const uid = pwNormalizeCardUid(s(b.card_uid));
    if (!isUuid(employeeId)) return NextResponse.json({ error: "ต้องระบุพนักงาน" }, { status: 400 });
    if (!uid) return NextResponse.json({ error: "เลขบัตรไม่ถูกต้อง — แตะบัตรที่เครื่องอ่านอีกครั้ง" }, { status: 400 });
    const { data: emp } = await admin.from("employees").select("id, nickname, first_name_th, last_name_th, first_name, last_name, employee_code").eq("id", employeeId).maybeSingle();
    if (!emp) return NextResponse.json({ error: "ไม่พบพนักงาน" }, { status: 404 });
    const { data: other } = await admin.from("employee_cards").select("id, employee_id").eq("card_uid", uid).is("revoked_at", null).maybeSingle();
    if (other && other.employee_id === employeeId) return NextResponse.json({ data: { same: true }, error: null });
    if (other && b.move !== true) {
      const { data: oe } = await admin.from("employees").select("nickname, first_name_th, last_name_th, first_name, last_name, employee_code").eq("id", other.employee_id).maybeSingle();
      return NextResponse.json({ error: `บัตรนี้ผูกกับ ${empName(oe as Row) || "คนอื่น"} อยู่`, code: "taken", owner: empName(oe as Row) }, { status: 409 });
    }
    const revoked: string[] = [];
    if (other) {
      await admin.from("employee_cards").update({ revoked_at: now, revoked_by: actorId, revoked_by_name: actorName, revoke_reason: `ย้ายบัตรไปให้ ${empName(emp as Row)}` }).eq("id", other.id);
      revoked.push(String(other.id));
      await audit("employee.card_revoke", String(other.employee_id), { reason: "moved", changes: [{ field: "card", old: "ใช้งาน", new: "ย้ายไปคนอื่น", label: "บัตรพนักงาน" }] });
    }
    const { data: mine } = await admin.from("employee_cards").select("id").eq("employee_id", employeeId).is("revoked_at", null).maybeSingle();
    if (mine) {
      await admin.from("employee_cards").update({ revoked_at: now, revoked_by: actorId, revoked_by_name: actorName, revoke_reason: "เปลี่ยนบัตรใหม่" }).eq("id", mine.id);
      revoked.push(String(mine.id));
    }
    const { data: ins, error } = await admin.from("employee_cards").insert({ employee_id: employeeId, card_uid: uid, bound_by: actorId, bound_by_name: actorName }).select(SELECT).single();
    if (error || !ins) return NextResponse.json({ error: "ผูกบัตรไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 400 });
    await audit("employee.card_bind", employeeId, { card: pwMaskCard(uid), replaced: revoked, changes: [{ field: "card", old: mine ? "บัตรเดิม" : null, new: pwMaskCard(uid), label: "บัตรพนักงาน" }] });
    return NextResponse.json({ data: { card: view(ins as Row), revoked }, error: null });
  }

  if (b.action === "revoke") {
    const employeeId = s(b.employee_id);
    if (!isUuid(employeeId)) return NextResponse.json({ error: "ต้องระบุพนักงาน" }, { status: 400 });
    const reason = s(b.reason).slice(0, 120) || "ยกเลิกบัตร";
    const { data: cur } = await admin.from("employee_cards").select("id, card_uid").eq("employee_id", employeeId).is("revoked_at", null).maybeSingle();
    if (!cur) return NextResponse.json({ error: "พนักงานคนนี้ยังไม่มีบัตร" }, { status: 400 });
    await admin.from("employee_cards").update({ revoked_at: now, revoked_by: actorId, revoked_by_name: actorName, revoke_reason: reason }).eq("id", cur.id);
    await audit("employee.card_revoke", employeeId, { reason, card: pwMaskCard(String(cur.card_uid)), changes: [{ field: "card", old: pwMaskCard(String(cur.card_uid)), new: null, label: "บัตรพนักงาน" }] });
    return NextResponse.json({ data: { id: cur.id }, error: null });
  }

  if (b.action === "restore") {
    const id = s(b.id);
    if (!isUuid(id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
    const { data: cur } = await admin.from("employee_cards").select("id, employee_id, card_uid, revoked_at").eq("id", id).maybeSingle();
    if (!cur || !cur.revoked_at) return NextResponse.json({ error: "บัตรนี้ใช้งานอยู่แล้ว" }, { status: 400 });
    const [{ data: mine }, { data: taken }] = await Promise.all([
      admin.from("employee_cards").select("id").eq("employee_id", cur.employee_id).is("revoked_at", null).maybeSingle(),
      admin.from("employee_cards").select("id").eq("card_uid", cur.card_uid).is("revoked_at", null).maybeSingle(),
    ]);
    if (mine) return NextResponse.json({ error: "พนักงานคนนี้มีบัตรใหม่แล้ว — ยกเลิกบัตรใหม่ก่อน" }, { status: 409 });
    if (taken) return NextResponse.json({ error: "บัตรนี้ถูกผูกกับคนอื่นแล้ว" }, { status: 409 });
    const { error } = await admin.from("employee_cards").update({ revoked_at: null, revoked_by: null, revoked_by_name: null, revoke_reason: null }).eq("id", id);
    if (error) return NextResponse.json({ error: "ย้อนกลับไม่สำเร็จ" }, { status: 400 });
    await audit("employee.card_restore", String(cur.employee_id), { card: pwMaskCard(String(cur.card_uid)), changes: [{ field: "card", old: null, new: pwMaskCard(String(cur.card_uid)), label: "บัตรพนักงาน" }] });
    return NextResponse.json({ data: { id }, error: null });
  }
  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
