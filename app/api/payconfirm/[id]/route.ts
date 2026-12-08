/**
 * /api/payconfirm/[id] — สลิป 1 ใบใน PayConfirm
 *   PATCH { amount?, to_name?, paid_date?, ref_no?, from_account_id? } → แก้ผลอ่านสลิป แล้วหาคู่ใหม่ (ยังไม่ตัด)
 *   POST  { action, ... }
 *     read        { file_id }   → ผูกไฟล์สลิป (ไฟล์แนบกลาง) · AI อ่านสลิป · จับคู่ · ตรงชัด + เปิดสวิตช์ตัดเอง = ตัดให้เลย
 *     confirm     { target_id } → ตัดยอดรายการที่เลือก (เรียก API จ่ายแล้วของแหล่งนั้น) + แนบสลิปเข้าเอกสารต้นทาง
 *     undo        { reason? }   → ยกเลิกการตัด คืนยอด (ทางยกเลิกของแหล่งนั้น)
 *     hide        { reason? }   → ไม่ใช่รายการจ่ายของบริษัท (ซ่อน) · unhide = เอากลับมา
 *     new_expense { label?, category? } → บันทึกเป็นรายจ่ายใหม่ (รายการประจำแบบครั้งเดียว) แล้วติ๊กจ่ายแล้วให้
 * ทุก action มีกล่องยืนยันที่หน้าจอ · audit ทุกครั้ง (entityType payment_matches) · สิทธิ์ cashflow.manage (+ สิทธิ์ของแหล่งที่ตัด)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import type { CashflowEvent } from "@/lib/cashflow";
import { slipFingerprint, type PayMatchStatus } from "@/lib/payconfirm";
import { loadPayables, loadBankAccounts, executeUndo, callInternal, paidDateOf, type CutResult } from "@/lib/payconfirm-server";
import { UUID_RE, OPEN, getRow, slipOf, matchPatch, duplicateOf, doConfirm, applySlipRead, ocrSlipFile, type Row } from "@/lib/payconfirm-actions-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  const { id } = await params; if (!UUID_RE.test(id)) return err("ไม่พบสลิปนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const row = await getRow(admin, id); if (!row) return err("ไม่พบสลิปนี้", 404);
  if (!OPEN.includes(row.status)) return err("สลิปที่ตัดยอดแล้วแก้ไม่ได้ — ยกเลิกการตัดก่อน");
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();

  const edit: Record<string, unknown> = {};
  if (body.amount !== undefined) { const n = Number(body.amount); if (!(n > 0)) return err("ยอดเงินต้องมากกว่า 0"); edit.amount = Math.round(n * 100) / 100; }
  if (body.to_name !== undefined) edit.to_name = String(body.to_name ?? "").slice(0, 200);
  if (body.ref_no !== undefined) edit.ref_no = String(body.ref_no ?? "").slice(0, 60);
  if (body.paid_date !== undefined) {
    const d = String(body.paid_date ?? "");
    if (d && !DATE_RE.test(d)) return err("วันที่ไม่ถูกต้อง");
    const keepTime = row.paid_at ? new Date(Date.parse(String(row.paid_at)) + 7 * 3600_000).toISOString().slice(11, 16) : "00:00";
    edit.paid_at = d ? `${d}T${keepTime}:00+07:00` : null;
  }
  if (body.from_account_id !== undefined) {
    const v = body.from_account_id ? String(body.from_account_id) : null;
    if (v && !UUID_RE.test(v)) return err("บัญชีไม่ถูกต้อง");
    edit.from_account_id = v;
  }
  if (!Object.keys(edit).length) return err("ไม่มีอะไรเปลี่ยน");

  const merged = { ...row, ...edit } as Row;
  const slip = slipOf(merged);
  const fp = slipFingerprint(slip);
  const dup = await duplicateOf(admin, id, fp);
  const { patch } = matchPatch(slip, await loadPayables(admin));
  const write = { ...edit, ...patch, fingerprint: dup ? null : fp, error: dup, updated_by: user?.email ?? null, updated_at: new Date().toISOString() };
  const { error } = await admin.from("payment_matches").update(write).eq("id", id);
  if (error) return err("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  const before = Object.fromEntries(Object.keys(edit).map((k) => [k, row[k] ?? null]));
  await writeAuditFor(request, admin, { action: "update", entityType: "payment_matches", entityId: id, metadata: { what: "แก้ผลอ่านสลิป (PayConfirm)", changes: auditDiff(before, edit) } });
  return NextResponse.json({ data: await getRow(admin, id), error: null });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  const { id } = await params; if (!UUID_RE.test(id)) return err("ไม่พบสลิปนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const row = await getRow(admin, id); if (!row) return err("ไม่พบสลิปนี้", 404);
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = user?.email ?? null;
  const action = String(body.action ?? "");
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 300) : "";

  // ── อ่านสลิป + จับคู่ (+ ตัดเองถ้าตรงชัดและเปิดสวิตช์)
  if (action === "read") {
    const fileId = typeof body.file_id === "string" && UUID_RE.test(body.file_id) ? body.file_id : String(row.slip_file_id ?? "");
    if (!UUID_RE.test(fileId)) return err("ไม่พบไฟล์สลิป");
    const { data: fileRow } = await admin.from("erp_record_files").select("id, entity_type, entity_id").eq("id", fileId).maybeSingle();
    if (!fileRow || fileRow.entity_type !== "payment_matches" || fileRow.entity_id !== id) return err("ไฟล์สลิปไม่ตรงกับรายการนี้");

    const { read, note } = await ocrSlipFile(request, admin, id, fileId);

    const res = await applySlipRead(request, admin, row, read, { note, actor, extra: { slip_file_id: fileId } });
    return NextResponse.json({ data: await getRow(admin, id), decision: res.decision, auto: res.auto, error: null });
  }

  if (action === "confirm") {
    if (!OPEN.includes(row.status)) return err("สลิปนี้ตัดยอดไปแล้ว");
    if (row.error && String(row.error).startsWith("สลิปนี้เคยอัปแล้ว")) return err("สลิปนี้เคยอัปแล้ว — ไม่ตัดซ้ำ (ซ่อนใบนี้ หรือยกเลิกใบเดิมก่อน)");
    const targetId = String(body.target_id ?? "");
    if (!targetId) return err("เลือกรายการที่จ่ายก่อน");
    const r = await doConfirm(request, admin, row, targetId, await loadPayables(admin), actor, "manual");
    if (!r.ok) return err(r.error);
    return NextResponse.json({ data: await getRow(admin, id), warning: r.warning, hint: r.hint, error: null });
  }

  if (action === "undo") {
    if (!["auto_done", "confirmed", "handoff"].includes(row.status)) return err("สลิปนี้ยังไม่ได้ตัดยอด");
    const cut = row.cut_result as CutResult | null;
    if (!cut) return err("ไม่พบข้อมูลการตัดยอด ยกเลิกเองที่หน้าต้นทาง");
    const r = await executeUndo(request, cut, reason || "ยกเลิกการตัดยอดจากสลิป");
    if (!r.ok) {
      await writeAuditFor(request, admin, { action: "payconfirm.undo_failed", entityType: "payment_matches", entityId: id, metadata: { target: row.target_label, error: r.error } });
      return err(r.error);
    }
    const after = { status: "undone" as PayMatchStatus, cut_at: null, cut_by: null, undone_at: new Date().toISOString(), undone_by: actor, error: "" };
    await admin.from("payment_matches").update({ ...after, updated_by: actor, updated_at: new Date().toISOString() }).eq("id", id);
    await writeAuditFor(request, admin, {
      action: "payconfirm.undo", entityType: "payment_matches", entityId: id,
      metadata: { what: "ยกเลิกการตัดยอดจากสลิป (คืนยอด)", target: row.target_label, cut, reason, changes: auditDiff({ status: row.status }, { status: "undone" }) },
    });
    return NextResponse.json({ data: await getRow(admin, id), note: cut.kind === "handoff" ? "สลิปที่แนบไว้ในรอบจ่ายเงินเดือนยังอยู่ ลบเองได้ที่หน้าเงินเดือน" : "", error: null });
  }

  if (action === "hide" || action === "unhide") {
    if (action === "hide" && !OPEN.includes(row.status) && row.status !== "incoming") return err("สลิปที่ตัดยอดแล้วซ่อนไม่ได้ — ยกเลิกการตัดก่อน");
    if (action === "unhide" && row.status !== "hidden") return err("สลิปนี้ไม่ได้ซ่อนอยู่");
    let next: PayMatchStatus = "hidden";
    const extra: Record<string, unknown> = {};
    if (action === "unhide" && row.direction === "in") { next = "incoming"; extra.match_reason = "เมลเงินเข้า — เก็บไว้ดูแยก ไม่จับคู่กับรายการต้องจ่าย"; }
    else if (action === "unhide") {
      const slip = slipOf(row);
      const fp = slipFingerprint(slip);
      const dup = await duplicateOf(admin, id, fp);
      const { patch } = matchPatch(slip, await loadPayables(admin));
      next = patch.status; Object.assign(extra, patch, { fingerprint: dup ? null : fp, error: dup });
    } else extra.match_reason = reason ? `ไม่ใช่รายการบริษัท: ${reason}` : "ไม่ใช่รายการจ่ายของบริษัท";
    await admin.from("payment_matches").update({ ...extra, status: next, updated_by: actor, updated_at: new Date().toISOString() }).eq("id", id);
    await writeAuditFor(request, admin, { action: `payconfirm.${action}`, entityType: "payment_matches", entityId: id, metadata: { reason, changes: auditDiff({ status: row.status }, { status: next }) } });
    return NextResponse.json({ data: await getRow(admin, id), error: null });
  }

  // เมลที่ระบบเดาว่า "เงินเข้า" แต่จริงเป็นเงินออก → ย้ายไปหาคู่กับรายการต้องจ่าย (ไม่ตัดเอง)
  if (action === "as_out") {
    if (row.status !== "incoming") return err("รายการนี้ไม่ได้อยู่ในแท็บเงินเข้า");
    await admin.from("payment_matches").update({ direction: "out" }).eq("id", id);
    const fresh = await getRow(admin, id); if (!fresh) return err("ไม่พบรายการนี้", 404);
    await applySlipRead(request, admin, fresh, null, { actor, allowAuto: false, auditAction: "payconfirm.as_out" });
    return NextResponse.json({ data: await getRow(admin, id), error: null });
  }

  if (action === "new_expense") {
    if (!OPEN.includes(row.status)) return err("สลิปนี้ตัดยอดไปแล้ว");
    const amount = row.amount != null ? Number(row.amount) : 0;
    if (!(amount > 0)) return err("กรอกยอดเงินของสลิปก่อน");
    const label = (typeof body.label === "string" && body.label.trim() ? body.label.trim() : String(row.to_name || "รายจ่ายจากสลิป")).slice(0, 200);
    const accounts = await loadBankAccounts(admin);
    const companyId = accounts.find((a) => a.id === row.from_account_id)?.company_id ?? null;
    const created = await callInternal(request, "/api/cashflow/manual-items", {
      label, amount, direction: "out", repeat_kind: "once", once_date: paidDateOf((row.paid_at as string | null) ?? null),
      category: typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 60) : "จ่ายจากสลิป",
      note: `สร้างจาก PayConfirm (สลิป ${String(row.file_name || id).slice(0, 80)})`, company_id: companyId,
    });
    const itemId = String((created.data.data as { id?: string } | undefined)?.id ?? "");
    if (!created.ok || !itemId) return err(created.error || "สร้างรายจ่ายใหม่ไม่สำเร็จ");
    const ev: CashflowEvent = { id: `manual:${itemId}:once`, source: "manual", direction: "out", certainty: "actual", ref: "จ่ายจากสลิป", party: label, amount, date: paidDateOf((row.paid_at as string | null) ?? null), dateConfident: true };
    const r = await doConfirm(request, admin, row, ev.id, [ev], actor, "manual");
    if (!r.ok) return err(`สร้างรายจ่ายแล้ว แต่ติ๊กจ่ายไม่สำเร็จ: ${r.error}`);
    await writeAuditFor(request, admin, { action: "payconfirm.new_expense", entityType: "payment_matches", entityId: id, metadata: { label, amount, manual_item_id: itemId } });
    return NextResponse.json({ data: await getRow(admin, id), error: null });
  }

  return err("คำสั่งไม่ถูกต้อง");
}

