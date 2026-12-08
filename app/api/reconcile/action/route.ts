/**
 * POST /api/reconcile/action — ปุ่ม "แก้ให้ตรง" ในหน้าตรวจตามสเตทเมนต์ (สเปกการเงินข้อ 6) · ทุกปุ่มมีกล่องยืนยันที่หน้าจอ
 * body: { action, account_id, line_id?, system_ref?, ... }
 *   edit           { status?: ReconStatus|"auto", amount?: number|null, note? } → แก้สถานะ / ยอดตามระบบ (ใช้ในการตรวจนี้) / หมายเหตุ
 *   release        { note? }               → ปล่อยผ่าน (ยอมรับส่วนต่าง ไม่นับเป็นส่วนต่าง)
 *   fix_amount     { amount }              → แก้ยอดในระบบเป็น X (ใบสั่งซื้อ = แก้ยอดที่ใบจริง · อื่น ๆ เก็บในผลตรวจ + บอกให้แก้ต้นทาง)
 *   new_expense    { label?, category? }   → บันทึกเป็นรายจ่ายใหม่ (ครั้งเดียว) แล้วติ๊กจ่ายแล้ว
 *   fee            { label? }              → บันทึกเป็นค่าธรรมเนียม (หมวด "ค่าธรรมเนียมธนาคาร")
 *   match_existing { target_id } | { pair_ref } → ตัดยอดรายการค้างจ่าย (target_id) หรือ จับคู่กับรายการที่บันทึกแล้ว (pair_ref)
 *   undo_cut       { system_ref, reason? } → ยกเลิกการตัดยอด (กลับเป็นค้างจ่าย)
 *   other_account  { system_ref, other_account_id } → จ่ายจากบัญชีอื่น (ย้ายรายการไปตรวจกับบัญชีนั้น)
 *   clear          { decision_id }         → ย้อนกลับการแก้ (ปล่อยผ่าน/แก้ไข/จับคู่เอง/ย้ายบัญชี) — เก็บประวัติไว้
 * สิทธิ์ cashflow.manage (+ สิทธิ์ของแหล่งที่ตัดยอด) · audit ทุกครั้ง (entityType reconcile_results) + reconcile_edit_log
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { loadBankAccounts } from "@/lib/payconfirm-server";
import { isReconStatus, type ReconDecision, type StatementLine } from "@/lib/reconcile";
import { LINE_SELECT, toLine, saveDecision, clearDecision } from "@/lib/reconcile-server";
import { lineAsNewExpense, lineCutPayable, undoSystemRecord, fixSystemAmount } from "@/lib/reconcile-actions-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REF_RE = /^(pm|po|lp|card|pay|cr|manual):[0-9a-zA-Z:-]{1,120}$/;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
const pick = (d: ReconDecision | null) => (d ? { status: d.status, override_amount: d.override_amount, note: d.note, resolution: d.resolution, system_ref: d.system_ref, other_account_id: d.other_account_id } : {});

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  const action = String(body.action ?? "");
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = user?.email ?? null;
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";

  if (action === "clear") {
    const id = String(body.decision_id ?? "");
    if (!UUID_RE.test(id)) return err("ไม่พบการแก้ไขนี้", 404);
    const r = await clearDecision(admin, id, actor);
    if (r.error) return err(r.error);
    await writeAuditFor(request, admin, { action: "reconcile.clear", entityType: "reconcile_results", entityId: id, metadata: { what: "ย้อนกลับการแก้ในหน้าตรวจตามสเตทเมนต์", changes: auditDiff(pick(r.before), {}) } });
    return NextResponse.json({ ok: true, error: null });
  }

  const accountId = String(body.account_id ?? "");
  const accounts = await loadBankAccounts(admin);
  const account = accounts.find((a) => a.id === accountId);
  if (!account) return err("ไม่พบบัญชีนี้", 404);

  const lineId = body.line_id ? String(body.line_id) : null;
  const systemRef = body.system_ref ? String(body.system_ref) : null;
  if (lineId && !UUID_RE.test(lineId)) return err("ไม่พบบรรทัดนี้", 404);
  if (systemRef && !REF_RE.test(systemRef)) return err("รายการในระบบไม่ถูกต้อง");
  let line: StatementLine | null = null;
  if (lineId) {
    const { data } = await admin.from("statement_lines").select(`${LINE_SELECT}, account_id`).eq("id", lineId).eq("is_active", true).maybeSingle();
    if (!data || String((data as { account_id: string }).account_id) !== accountId) return err("ไม่พบบรรทัดนี้ (ไฟล์อาจถูกยกเลิก) — โหลดหน้าใหม่", 404);
    line = toLine(data as Record<string, unknown>);
  }
  if (!line && !systemRef) return err("ไม่ได้ระบุรายการ");
  const key = { account_id: accountId, statement_line_id: line?.id ?? null, system_ref: line ? null : systemRef };
  const label = typeof body.system_label === "string" ? body.system_label.slice(0, 300) : "";

  const audit = async (what: string, before: ReconDecision | null, after: ReconDecision | null, extra: Record<string, unknown> = {}) => {
    await writeAuditFor(request, admin, {
      action: `reconcile.${action}`, entityType: "reconcile_results", entityId: after?.id ?? before?.id ?? (line?.id ?? systemRef ?? ""),
      metadata: { what, account: account.label, line: line ? `${line.date} ${line.description} ${line.money_in || -line.money_out}` : null, system_ref: systemRef, ...extra, changes: auditDiff(pick(before), pick(after)) },
    });
  };

  if (action === "edit") {
    const patch: Record<string, unknown> = { note };
    if (body.status !== undefined) {
      if (body.status === "auto" || body.status === null) patch.status = null;
      else if (isReconStatus(body.status)) patch.status = body.status;
      else return err("สถานะไม่ถูกต้อง");
    }
    if (body.amount !== undefined) {
      if (body.amount === null || body.amount === "") patch.override_amount = null;
      else { const n = Number(body.amount); if (!Number.isFinite(n) || n < 0) return err("ยอดเงินไม่ถูกต้อง"); patch.override_amount = Math.round(n * 100) / 100; }
    }
    if (systemRef && line) patch.system_ref = systemRef;
    if (label) patch.system_label = label;
    patch.resolution = "edited";
    const r = await saveDecision(admin, key, patch, { actor, action, note });
    if (r.error) return err(r.error, 500);
    await audit("แก้ผลตรวจ (สถานะ/ยอด/หมายเหตุ)", r.before, r.after);
    return NextResponse.json({ decision: r.after, error: null });
  }

  if (action === "release") {
    const r = await saveDecision(admin, key, { resolution: "released", note: note || "ปล่อยผ่าน", ...(systemRef && line ? { system_ref: systemRef } : {}) }, { actor, action, note });
    if (r.error) return err(r.error, 500);
    await audit("ปล่อยผ่าน", r.before, r.after);
    return NextResponse.json({ decision: r.after, error: null });
  }

  if (action === "fix_amount") {
    const amount = Number(body.amount);
    if (!(amount > 0)) return err("ยอดเงินต้องมากกว่า 0");
    if (!systemRef) return err("ยังไม่มีรายการในระบบให้แก้ — ใช้ บันทึกเป็นรายจ่ายใหม่ แทน");
    const f = await fixSystemAmount(request, admin, systemRef, Math.round(amount * 100) / 100);
    if (!f.ok) return err(f.error);
    const r = await saveDecision(admin, key, { resolution: "amount_fixed", override_amount: Math.round(amount * 100) / 100, note: note || f.note, ...(line ? { system_ref: systemRef } : {}), system_label: label }, { actor, action, note: f.note });
    if (r.error) return err(r.error, 500);
    await audit("แก้ยอดในระบบ", r.before, r.after, { amount, changed_source: f.changedSource });
    return NextResponse.json({ decision: r.after, note: f.note, error: null });
  }

  if (action === "new_expense" || action === "fee") {
    if (!line) return err("เลือกบรรทัดสเตทเมนต์ก่อน");
    const isFee = action === "fee";
    const lbl = (typeof body.label === "string" && body.label.trim() ? body.label.trim() : isFee ? `ค่าธรรมเนียมธนาคาร · ${line.description}` : line.description || "รายจ่ายจากสเตทเมนต์").slice(0, 200);
    const category = isFee ? "ค่าธรรมเนียมธนาคาร" : (typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 60) : "จ่ายตามสเตทเมนต์");
    const x = await lineAsNewExpense(request, admin, line, account, actor, { label: lbl, category });
    if (!x.ok) return err(x.error);
    const r = await saveDecision(admin, key, { resolution: isFee ? "fee" : "new_expense", match_id: x.matchId, system_ref: `pm:${x.matchId}`, system_label: lbl, note }, { actor, action, note });
    await audit(isFee ? "บันทึกเป็นค่าธรรมเนียม" : "บันทึกเป็นรายจ่ายใหม่", r.before, r.after, { label: lbl, amount: line.money_out, match_id: x.matchId });
    return NextResponse.json({ decision: r.after, error: null });
  }

  if (action === "match_existing") {
    if (!line) return err("เลือกบรรทัดสเตทเมนต์ก่อน");
    const pairRef = body.pair_ref ? String(body.pair_ref) : "";
    if (pairRef) {
      if (!REF_RE.test(pairRef)) return err("รายการในระบบไม่ถูกต้อง");
      const r = await saveDecision(admin, key, { resolution: "matched", system_ref: pairRef, system_label: label, note }, { actor, action, note });
      if (r.error) return err(r.error, 500);
      await audit("จับคู่กับรายการที่บันทึกไว้แล้ว", r.before, r.after);
      return NextResponse.json({ decision: r.after, error: null });
    }
    const targetId = String(body.target_id ?? "");
    if (!targetId) return err("เลือกรายการที่จะจับคู่ก่อน");
    const x = await lineCutPayable(request, admin, line, account, actor, targetId);
    if (!x.ok) return err(x.error);
    const r = await saveDecision(admin, key, { resolution: "matched", match_id: x.matchId, system_ref: `pm:${x.matchId}`, system_label: x.label, note }, { actor, action, note });
    await audit("จับคู่ + ตัดยอดรายการค้างจ่าย", r.before, r.after, { target: x.label, match_id: x.matchId });
    return NextResponse.json({ decision: r.after, error: null });
  }

  if (action === "undo_cut") {
    if (!systemRef) return err("ไม่ได้ระบุรายการในระบบ");
    const reason = note || "ยกเลิกจากหน้าตรวจตามสเตทเมนต์ (ไม่พบเงินออกในสเตทเมนต์)";
    const x = await undoSystemRecord(request, admin, systemRef, reason, actor);
    if (!x.ok) {
      await writeAuditFor(request, admin, { action: "reconcile.undo_cut_failed", entityType: "reconcile_results", entityId: systemRef, metadata: { account: account.label, error: x.error } });
      return err(x.error);
    }
    const r = await saveDecision(admin, { account_id: accountId, statement_line_id: null, system_ref: systemRef }, { resolution: "undone", note: reason, system_label: label }, { actor, action, note: reason });
    await audit("ยกเลิกการตัดยอด (กลับเป็นค้างจ่าย)", r.before, r.after, { reason });
    return NextResponse.json({ decision: r.after, error: null });
  }

  if (action === "other_account") {
    if (!systemRef) return err("ไม่ได้ระบุรายการในระบบ");
    const other = String(body.other_account_id ?? "");
    const target = accounts.find((a) => a.id === other);
    if (!target || other === accountId) return err("เลือกบัญชีอื่นที่จ่ายจริง");
    // ไม่แก้ข้อมูลต้นทาง — เก็บเป็นการตัดสินในผลตรวจ (ย้อนกลับได้ด้วย clear) · buildReconcile ย้ายรายการไปตรวจกับบัญชีที่เลือก
    const r = await saveDecision(admin, { account_id: accountId, statement_line_id: null, system_ref: systemRef }, { resolution: "other_account", other_account_id: other, note: note || `จ่ายจาก ${target.label}`, system_label: label }, { actor, action, note });
    if (r.error) return err(r.error, 500);
    await audit("จ่ายจากบัญชีอื่น", r.before, r.after, { to_account: target.label });
    return NextResponse.json({ decision: r.after, error: null });
  }

  return err("คำสั่งไม่ถูกต้อง");
}
