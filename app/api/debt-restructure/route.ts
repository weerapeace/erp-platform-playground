/**
 * /api/debt-restructure — เจรจา / ปรับโครงสร้างหนี้ ทุกประเภท (สเปกข้อ 7.3)
 *
 * GET  ?module=<loan-contracts|od-facilities|debt-cards>&id=<uuid>  → รายการของก้อนนั้น (ใหม่สุดก่อน)
 * POST { action, ... }
 *   create  { module, debt_id, effective_date?, new_terms, fee_amount?, note?, attachment_keys? } → สถานะ "กำลังเจรจา"
 *   update  { id, effective_date?, new_terms?, fee_amount?, note?, attachment_keys? }  (เฉพาะตอนกำลังเจรจา)
 *   apply   { id }   OD/บัตร: แก้ก้อนเดิมตามเงื่อนไขใหม่ (เก็บค่าเดิมไว้ย้อน) · เงินกู้: ผูกกับการปรับ 4 ขั้นล่าสุดที่ทำแล้ว
 *   cancel  { id }   กำลังเจรจา → ยกเลิก
 *   revert  { id }   OD/บัตร: คืนค่าเดิม (เฉพาะรายการที่ใช้อยู่ล่าสุด และช่องยังไม่ถูกแก้ทับ)
 *   delete  { id }   ลบแบบเก็บไว้ (is_active=false) — ลบไม่ได้ถ้าใช้เงื่อนไขใหม่อยู่ · restore { id } กู้คืน
 *   meta    { id, restructure_kind?, new_debt_module?, new_debt_id? }  รูปแบบ + ผูกก้อนเดิม↔ก้อนใหม่ (แก้ได้ทุกสถานะ · new_debt_id=null = เลิกผูก)
 * GET คืน linked_from ด้วย = รายการปรับโครงสร้างของก้อนอื่นที่ผูกมาหาก้อนนี้ (ก้อนนี้คือ "ก้อนใหม่")
 *
 * สิทธิ์: ดู = loan_contracts.view · แก้ = loan_contracts.edit (หน้าหนี้ใช้ชุดเดียวกันทั้ง 3 ประเภท)
 * audit: debt_restructure.<action> (metadata.changes = auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { APPLY_DIRECT, DEBT_TABLE, TERM_FIELDS, cleanTerms, isModule, isRestructureKind, snapshotTerms, type DebtModule } from "@/lib/debt-restructure";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_KEY = /^[A-Za-z0-9/_\-.]+$/;
const COLS = "id, debt_module, debt_id, status, restructure_kind, effective_date, old_terms, new_terms, fee_amount, note, attachment_keys, new_debt_id, loan_restructuring_id, applied_at, reverted_at, created_by_name, created_at, updated_at";

type RsRow = {
  id: string; debt_module: DebtModule; debt_id: string; status: string; is_active: boolean; created_at: string;
  applied_at: string | null; new_terms: Record<string, unknown> | null; old_terms: Record<string, unknown> | null;
} & Record<string, unknown>;

const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const sameVal = (a: unknown, b: unknown) => (a === null || a === undefined ? null : String(a)) === (b === null || b === undefined ? null : String(b))
  || (Number.isFinite(Number(a)) && Number.isFinite(Number(b)) && a !== null && b !== null && Number(a) === Number(b));

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_contracts.view");
  if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const module = sp.get("module"); const id = sp.get("id") ?? "";
  if (!isModule(module) || !UUID_RE.test(id)) return bad("ข้อมูลไม่ครบ");
  const db = supabaseAdmin();
  const [own, from] = await Promise.all([
    db.from("debt_restructures").select(COLS)
      .eq("debt_module", module).eq("debt_id", id).eq("is_active", true).order("created_at", { ascending: false }).limit(100),
    db.from("debt_restructures").select(COLS).eq("new_debt_id", id).eq("is_active", true).order("created_at", { ascending: false }).limit(50),
  ]);
  if (own.error) return bad("โหลดประวัติไม่สำเร็จ", 500);
  return NextResponse.json({ items: own.data ?? [], linked_from: from.data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}

function cleanKeys(v: unknown): string[] {
  return Array.isArray(v) ? v.map(String).filter((k) => SAFE_KEY.test(k)).slice(0, 20) : [];
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_contracts.edit");
  if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actorName = String(user?.user_metadata?.display_name ?? user?.user_metadata?.full_name ?? user?.email ?? "");
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const admin = supabaseAdmin();
  const action = String(body.action ?? "");
  const audit = (act: string, debtModule: string, debtId: string, before: Record<string, unknown>, after: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    writeAudit(admin, {
      action: `debt_restructure.${act}`, entityType: DEBT_TABLE[debtModule as DebtModule] ?? "debt_restructures", entityId: debtId,
      actorId: user?.id ?? null, actorName, metadata: { ...extra, changes: auditDiff(before, after) },
    });

  // ---------- สร้าง ----------
  if (action === "create") {
    const module = body.module; const debtId = String(body.debt_id ?? "");
    if (!isModule(module) || !UUID_RE.test(debtId)) return bad("ข้อมูลไม่ครบ");
    const newTerms = cleanTerms(module, body.new_terms);
    const note = String(body.note ?? "").trim().slice(0, 2000);
    if (Object.keys(newTerms).length === 0 && !note) return bad("กรอกเงื่อนไขใหม่อย่างน้อย 1 ช่อง หรือเขียนบันทึกการเจรจา");
    const cols = TERM_FIELDS[module].map((f) => f.key).join(", ");
    const { data: debt } = await admin.from(DEBT_TABLE[module]).select(`id, ${cols}`).eq("id", debtId).maybeSingle();
    if (!debt) return bad("ไม่พบหนี้ก้อนนี้", 404);
    const eff = String(body.effective_date ?? "");
    const row = {
      debt_module: module, debt_id: debtId, status: "negotiating",
      effective_date: DATE_RE.test(eff) ? eff : null,
      old_terms: snapshotTerms(module, debt as unknown as Record<string, unknown>),
      restructure_kind: isRestructureKind(body.restructure_kind) ? body.restructure_kind : null,
      new_terms: newTerms, fee_amount: Math.max(0, Number(body.fee_amount) || 0), note: note || null,
      attachment_keys: cleanKeys(body.attachment_keys), created_by: user?.id ?? null, created_by_name: actorName || null,
    };
    const { data, error } = await admin.from("debt_restructures").insert(row).select(COLS).single();
    if (error) return bad("บันทึกไม่สำเร็จ: " + error.message, 500);
    await audit("create", module, debtId, {}, { status: "negotiating", restructure_kind: row.restructure_kind, new_terms: newTerms, fee_amount: row.fee_amount });
    return NextResponse.json({ item: data });
  }

  const id = String(body.id ?? "");
  if (!UUID_RE.test(id)) return bad("ไม่พบรายการ");
  const { data: rsRaw } = await admin.from("debt_restructures").select(COLS + ", is_active").eq("id", id).maybeSingle();
  const rs = rsRaw as unknown as RsRow | null;
  // ---------- กู้คืนรายการที่ลบ (ปุ่มย้อนกลับในแจ้งผล) ----------
  if (action === "restore") {
    if (!rs) return bad("ไม่พบรายการ", 404);
    const { error } = await admin.from("debt_restructures").update({ is_active: true, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) return bad("กู้คืนไม่สำเร็จ: " + error.message, 500);
    await audit("restore", rs.debt_module, rs.debt_id, { is_active: false }, { is_active: true }, { restructure_id: id });
    return NextResponse.json({ ok: true });
  }
  if (!rs || !rs.is_active) return bad("ไม่พบรายการ", 404);
  const module = rs.debt_module as DebtModule;
  const now = new Date().toISOString();

  // ---------- แก้ไข ----------
  if (action === "update") {
    if (rs.status !== "negotiating") return bad("แก้ได้เฉพาะตอนกำลังเจรจา — ถ้าใช้เงื่อนไขใหม่แล้ว ให้ย้อนกลับก่อน", 409);
    const patch: Record<string, unknown> = { updated_at: now };
    if ("new_terms" in body) patch.new_terms = cleanTerms(module, body.new_terms);
    if ("fee_amount" in body) patch.fee_amount = Math.max(0, Number(body.fee_amount) || 0);
    if ("note" in body) patch.note = String(body.note ?? "").trim().slice(0, 2000) || null;
    if ("effective_date" in body) { const e = String(body.effective_date ?? ""); patch.effective_date = DATE_RE.test(e) ? e : null; }
    if ("attachment_keys" in body) patch.attachment_keys = cleanKeys(body.attachment_keys);
    if ("restructure_kind" in body) patch.restructure_kind = isRestructureKind(body.restructure_kind) ? body.restructure_kind : null;
    const { data, error } = await admin.from("debt_restructures").update(patch).eq("id", id).select(COLS).single();
    if (error) return bad("บันทึกไม่สำเร็จ: " + error.message, 500);
    const before = Object.fromEntries(Object.keys(patch).filter((k) => k !== "updated_at").map((k) => [k, rs[k]]));
    const after = Object.fromEntries(Object.keys(before).map((k) => [k, patch[k]]));
    await audit("update", module, rs.debt_id, before, after);
    return NextResponse.json({ item: data });
  }

  // ---------- รูปแบบ + ผูกก้อนเดิม↔ก้อนใหม่ (แก้ได้ทุกสถานะ — ข้อมูลประกอบ ไม่เปลี่ยนตัวเลขหนี้) ----------
  if (action === "meta") {
    const patch: Record<string, unknown> = { updated_at: now };
    if ("restructure_kind" in body) patch.restructure_kind = isRestructureKind(body.restructure_kind) ? body.restructure_kind : null;
    if ("new_debt_id" in body) {
      const nid = body.new_debt_id == null || body.new_debt_id === "" ? null : String(body.new_debt_id);
      if (nid) {
        if (!UUID_RE.test(nid)) return bad("ก้อนใหม่ไม่ถูกต้อง");
        if (nid === rs.debt_id) return bad("ผูกกับก้อนเดิมของตัวเองไม่ได้");
        const nm = body.new_debt_module;
        if (!isModule(nm)) return bad("ไม่รู้ว่าก้อนใหม่เป็นหนี้ประเภทไหน");
        const { data: exists } = await admin.from(DEBT_TABLE[nm]).select("id").eq("id", nid).maybeSingle();
        if (!exists) return bad("ไม่พบหนี้ก้อนใหม่", 404);
      }
      patch.new_debt_id = nid;
    }
    if (Object.keys(patch).length === 1) return bad("ไม่มีอะไรเปลี่ยน");
    const { data, error } = await admin.from("debt_restructures").update(patch).eq("id", id).select(COLS).single();
    if (error) return bad("บันทึกไม่สำเร็จ: " + error.message, 500);
    const before = Object.fromEntries(Object.keys(patch).filter((k) => k !== "updated_at").map((k) => [k, rs[k] ?? null]));
    const after = Object.fromEntries(Object.keys(before).map((k) => [k, patch[k]]));
    await audit("meta", module, rs.debt_id, before, after, { restructure_id: id });
    return NextResponse.json({ item: data });
  }

  // ---------- ใช้เงื่อนไขใหม่ ----------
  if (action === "apply") {
    if (rs.status !== "negotiating") return bad("รายการนี้ไม่ได้อยู่ในสถานะกำลังเจรจา", 409);
    const patchRs: Record<string, unknown> = { status: "applied", applied_at: now, updated_at: now };
    if (APPLY_DIRECT[module]) {
      const terms = (rs.new_terms ?? {}) as Record<string, unknown>;
      const keys = Object.keys(terms);
      if (keys.length === 0) return bad("ยังไม่ได้กรอกเงื่อนไขใหม่ — แก้ไขรายการก่อน", 409);
      const { data: debt } = await admin.from(DEBT_TABLE[module]).select(`id, ${keys.join(", ")}`).eq("id", rs.debt_id).maybeSingle();
      if (!debt) return bad("ไม่พบหนี้ก้อนนี้", 404);
      const old = snapshotTerms(module, debt as unknown as Record<string, unknown>, keys);
      const { error: ue } = await admin.from(DEBT_TABLE[module]).update({ ...terms, updated_at: now }).eq("id", rs.debt_id);
      if (ue) return bad("แก้หนี้ก้อนเดิมไม่สำเร็จ: " + ue.message, 500);
      patchRs.old_terms = old; // ค่าจริงตอนกดใช้ (ไว้ย้อนกลับ)
      const { data, error } = await admin.from("debt_restructures").update(patchRs).eq("id", id).select(COLS).single();
      if (error) {
        await admin.from(DEBT_TABLE[module]).update(old).eq("id", rs.debt_id); // คืนค่าเดิม ถ้าบันทึกสถานะไม่ผ่าน
        return bad("บันทึกไม่สำเร็จ: " + error.message, 500);
      }
      await audit("apply", module, rs.debt_id, old, terms, { restructure_id: id });
      return NextResponse.json({ item: data });
    }
    // เงินกู้: ต้องปรับ 4 ขั้นก่อน แล้วผูกกับรายการนั้น
    const { data: lr } = await admin.from("loan_restructurings").select("id, created_at").eq("loan_contract_id", rs.debt_id)
      .eq("status", "applied").eq("is_active", true).gte("created_at", rs.created_at).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (!lr) return bad("ยังไม่พบการปรับโครงสร้าง 4 ขั้นหลังวันที่เริ่มเจรจา — กด \"ปรับโครงสร้างหนี้\" ในแผงด้านล่างก่อน แล้วกลับมากดอีกครั้ง", 409);
    patchRs.loan_restructuring_id = lr.id;
    const { data, error } = await admin.from("debt_restructures").update(patchRs).eq("id", id).select(COLS).single();
    if (error) return bad("บันทึกไม่สำเร็จ: " + error.message, 500);
    await audit("apply", module, rs.debt_id, { status: "negotiating" }, { status: "applied", loan_restructuring_id: lr.id }, { restructure_id: id });
    return NextResponse.json({ item: data });
  }

  // ---------- ยกเลิก ----------
  if (action === "cancel") {
    if (rs.status !== "negotiating") return bad("ยกเลิกได้เฉพาะตอนกำลังเจรจา", 409);
    const { data, error } = await admin.from("debt_restructures").update({ status: "cancelled", updated_at: now }).eq("id", id).select(COLS).single();
    if (error) return bad("บันทึกไม่สำเร็จ: " + error.message, 500);
    await audit("cancel", module, rs.debt_id, { status: "negotiating" }, { status: "cancelled" }, { restructure_id: id });
    return NextResponse.json({ item: data });
  }

  // ---------- ย้อนกลับ ----------
  if (action === "revert") {
    if (rs.status !== "applied") return bad("ย้อนได้เฉพาะรายการที่ใช้เงื่อนไขใหม่อยู่", 409);
    if (!APPLY_DIRECT[module]) return bad("เงินกู้ให้ย้อนที่แผงปรับโครงสร้าง (4 ขั้น) ด้านล่าง", 409);
    const { data: later } = await admin.from("debt_restructures").select("id").eq("debt_module", module).eq("debt_id", rs.debt_id)
      .eq("status", "applied").eq("is_active", true).gt("applied_at", rs.applied_at ?? now).limit(1);
    if ((later ?? []).length) return bad("มีการปรับครั้งหลังกว่านี้ — ย้อนครั้งล่าสุดก่อน", 409);
    const terms = (rs.new_terms ?? {}) as Record<string, unknown>;
    const old = (rs.old_terms ?? {}) as Record<string, unknown>;
    const keys = Object.keys(terms);
    const { data: debt } = await admin.from(DEBT_TABLE[module]).select(`id, ${keys.join(", ") || "id"}`).eq("id", rs.debt_id).maybeSingle();
    if (!debt) return bad("ไม่พบหนี้ก้อนนี้", 404);
    const cur = debt as unknown as Record<string, unknown>;
    const changed = keys.filter((k) => !sameVal(cur[k], terms[k]));
    if (changed.length && body.force !== true) {
      return NextResponse.json({ error: "edited_after", fields: changed, message: "มีคนแก้ช่องเหล่านี้หลังใช้เงื่อนไขใหม่ — ย้อนแล้วจะทับค่าที่แก้" }, { status: 409 });
    }
    const restore = Object.fromEntries(keys.map((k) => [k, old[k] ?? null]));
    const { error: ue } = await admin.from(DEBT_TABLE[module]).update({ ...restore, updated_at: now }).eq("id", rs.debt_id);
    if (ue) return bad("คืนค่าเดิมไม่สำเร็จ: " + ue.message, 500);
    const { data, error } = await admin.from("debt_restructures").update({ status: "reverted", reverted_at: now, updated_at: now }).eq("id", id).select(COLS).single();
    if (error) return bad("บันทึกไม่สำเร็จ: " + error.message, 500);
    await audit("revert", module, rs.debt_id, Object.fromEntries(keys.map((k) => [k, cur[k] ?? null])), restore, { restructure_id: id });
    return NextResponse.json({ item: data });
  }

  // ---------- ลบ (เก็บไว้) ----------
  if (action === "delete") {
    if (rs.status === "applied") return bad("ใช้เงื่อนไขใหม่อยู่ — ย้อนกลับก่อนแล้วค่อยลบ", 409);
    const { error } = await admin.from("debt_restructures").update({ is_active: false, updated_at: now }).eq("id", id);
    if (error) return bad("ลบไม่สำเร็จ: " + error.message, 500);
    await audit("delete", module, rs.debt_id, { is_active: true }, { is_active: false }, { restructure_id: id });
    return NextResponse.json({ ok: true });
  }
  return bad("ไม่รู้จักคำสั่ง");
}
