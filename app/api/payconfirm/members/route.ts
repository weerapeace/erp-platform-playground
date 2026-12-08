/**
 * /api/payconfirm/members — สมาชิกกลุ่ม LINE รับสลิป + บัญชีที่แต่ละคนใช้โอน (สเปกการเงินข้อ 5.3 · ตาราง slip_group_members / member_accounts)
 *   GET ?all=1  → รายการ (all = รวมที่ลบไว้ ไว้กู้คืน) · แต่ละคนมี account_ids
 *   POST  { name, role?, user_email?, note?, account_ids? } → เพิ่ม
 *   PATCH { id, ...ช่องเดียวกัน, is_active? } → แก้ / กู้คืน (is_active true) · account_ids = ชุดใหม่ทั้งชุด
 *   DELETE ?id= → ลบแบบเก็บไว้ (is_active false · กู้คืนได้)
 * ใช้เสนอบัญชีต้นทางของสลิป (lib/payconfirm.ts suggestFromAccounts) · บอท LINE ถามบัญชียังไม่ทำ (ยังไม่มี LINE OA บริษัท)
 * สิทธิ์: ดู cashflow.view · แก้ cashflow.manage · audit ทุกครั้ง (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { loadSlipGroupMembers } from "@/lib/payconfirm-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Admin = ReturnType<typeof supabaseAdmin>;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

function clean(body: Record<string, unknown>): { ok: true; row: Record<string, unknown>; accounts: string[] | null } | { ok: false; error: string } {
  const row: Record<string, unknown> = {};
  if (body.name !== undefined) { const v = String(body.name ?? "").trim().slice(0, 80); if (!v) return { ok: false, error: "ใส่ชื่อสมาชิก" }; row.name = v; }
  if (body.role !== undefined) row.role = String(body.role ?? "").trim().slice(0, 80);
  if (body.note !== undefined) row.note = String(body.note ?? "").trim().slice(0, 300);
  if (body.user_email !== undefined) {
    const v = String(body.user_email ?? "").trim().toLowerCase();
    if (v && !EMAIL_RE.test(v)) return { ok: false, error: "อีเมลผู้ใช้ไม่ถูกต้อง" };
    row.user_email = v || null;
  }
  if (body.sort_order !== undefined) row.sort_order = Math.round(Number(body.sort_order) || 0);
  if (body.is_active !== undefined) row.is_active = body.is_active !== false;
  let accounts: string[] | null = null;
  if (body.account_ids !== undefined) {
    if (!Array.isArray(body.account_ids)) return { ok: false, error: "บัญชีไม่ถูกต้อง" };
    accounts = [...new Set(body.account_ids.map(String))];
    if (accounts.some((x) => !UUID_RE.test(x))) return { ok: false, error: "บัญชีไม่ถูกต้อง" };
  }
  return { ok: true, row, accounts };
}

async function actor(request: NextRequest) {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.email ?? null; } catch { return null; }
}

async function readOne(admin: Admin, id: string) {
  const { data } = await admin.from("slip_group_members").select("id, name, role, user_email, note, sort_order, is_active").eq("id", id).maybeSingle();
  if (!data) return null;
  const { data: links } = await admin.from("member_accounts").select("account_id").eq("member_id", id);
  return { ...(data as Record<string, unknown>), account_ids: (links ?? []).map((l) => String(l.account_id)).sort() } as Record<string, unknown>;
}

/** แทนชุดบัญชีของสมาชิกทั้งชุด (เช็กว่าบัญชีมีจริงก่อน) */
async function setAccounts(admin: Admin, memberId: string, ids: string[], who: string | null): Promise<string | null> {
  if (ids.length) {
    const { data } = await admin.from("company_bank_accounts").select("id").in("id", ids);
    if ((data ?? []).length !== ids.length) return "มีบัญชีที่ไม่พบในระบบ — รีเฟรชแล้วลองใหม่";
  }
  const { data: cur } = await admin.from("member_accounts").select("account_id").eq("member_id", memberId);
  const have = new Set((cur ?? []).map((r) => String(r.account_id)));
  const want = new Set(ids);
  const remove = [...have].filter((x) => !want.has(x));
  const add = ids.filter((x) => !have.has(x));
  if (remove.length) { const { error } = await admin.from("member_accounts").delete().eq("member_id", memberId).in("account_id", remove); if (error) return "บันทึกบัญชีของสมาชิกไม่สำเร็จ"; }
  if (add.length) { const { error } = await admin.from("member_accounts").insert(add.map((a) => ({ member_id: memberId, account_id: a, created_by: who }))); if (error) return "บันทึกบัญชีของสมาชิกไม่สำเร็จ"; }
  return null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const data = await loadSlipGroupMembers(supabaseAdmin(), { includeInactive: request.nextUrl.searchParams.get("all") === "1" });
  return NextResponse.json({ data, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  if (!String(body.name ?? "").trim()) return err("ใส่ชื่อสมาชิก");
  const c = clean(body); if (!c.ok) return err(c.error);
  const admin = supabaseAdmin();
  const who = await actor(request);
  const { data, error } = await admin.from("slip_group_members").insert({ ...c.row, is_active: true, created_by: who, updated_by: who }).select("id").single();
  if (error || !data) return err("เพิ่มสมาชิกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  const id = String(data.id);
  if (c.accounts?.length) { const e = await setAccounts(admin, id, c.accounts, who); if (e) return err(e); }
  await writeAuditFor(request, admin, { action: "create", entityType: "slip_group_members", entityId: id, metadata: { what: "เพิ่มสมาชิกกลุ่มรับสลิป", changes: auditDiff(null, { ...c.row, account_ids: c.accounts ?? [] }) } });
  return NextResponse.json({ data: { id }, error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  const id = String(body.id ?? ""); if (!UUID_RE.test(id)) return err("ไม่พบสมาชิกนี้", 404);
  const c = clean(body); if (!c.ok) return err(c.error);
  if (!Object.keys(c.row).length && !c.accounts) return err("ไม่มีอะไรเปลี่ยน");
  const admin = supabaseAdmin();
  const before = await readOne(admin, id); if (!before) return err("ไม่พบสมาชิกนี้", 404);
  const who = await actor(request);
  if (Object.keys(c.row).length) {
    const { error } = await admin.from("slip_group_members").update({ ...c.row, updated_by: who, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return err("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  }
  if (c.accounts) { const e = await setAccounts(admin, id, c.accounts, who); if (e) return err(e); }
  const after = { ...c.row, ...(c.accounts ? { account_ids: [...c.accounts].sort() } : {}) };
  const restored = c.row.is_active === true && before.is_active === false;
  await writeAuditFor(request, admin, { action: restored ? "restore" : "update", entityType: "slip_group_members", entityId: id, metadata: { what: restored ? "กู้คืนสมาชิกกลุ่มรับสลิป" : "แก้สมาชิกกลุ่มรับสลิป", changes: auditDiff(before, after) } });
  return NextResponse.json({ data: { id }, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  const id = request.nextUrl.searchParams.get("id") ?? ""; if (!UUID_RE.test(id)) return err("ไม่พบสมาชิกนี้", 404);
  const admin = supabaseAdmin();
  const before = await readOne(admin, id); if (!before) return err("ไม่พบสมาชิกนี้", 404);
  const { error } = await admin.from("slip_group_members").update({ is_active: false, updated_by: await actor(request), updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return err("ลบไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: "slip_group_members", entityId: id, metadata: { what: "ลบสมาชิกกลุ่มรับสลิป (เก็บไว้ กู้คืนได้)", changes: auditDiff({ is_active: true }, { is_active: false }) } });
  return NextResponse.json({ data: { id }, error: null });
}
