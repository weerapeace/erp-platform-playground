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
import { readImageText, visionAvailable } from "@/lib/paid-services-server";
import type { CashflowEvent } from "@/lib/cashflow";
import {
  matchSlip, parseSlipAiText, slipFingerprint, guessFromAccount, PAY_TARGETS, SLIP_READ_PROMPT,
  type PayMatchStatus, type SlipRead,
} from "@/lib/payconfirm";
import {
  loadPayables, loadPayConfirmSettings, loadBankAccounts, readRecordFileBytes, executeCut, executeUndo, attachSlipTo, callInternal, paidDateOf,
  PAY_MATCH_SELECT, type CutResult, type CompanyBankAccount,
} from "@/lib/payconfirm-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CF_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
/** สถานะที่ยังตัด/แก้ได้ */
const OPEN: PayMatchStatus[] = ["waiting", "not_found", "failed", "undone"];

type Row = Record<string, unknown> & { id: string; status: PayMatchStatus };
type Admin = ReturnType<typeof supabaseAdmin>;

const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function getRow(admin: Admin, id: string): Promise<Row | null> {
  const { data } = await admin.from("payment_matches").select(PAY_MATCH_SELECT).eq("id", id).maybeSingle();
  return (data as Row | null) ?? null;
}

function slipOf(row: Row): SlipRead {
  return { amount: row.amount != null ? Number(row.amount) : null, toName: String(row.to_name ?? ""), toAccount: String(row.to_account ?? ""), paidAt: (row.paid_at as string | null) ?? null, refNo: String(row.ref_no ?? "") };
}

/** หาคู่ใหม่ → ค่าที่ต้องเขียน (ไม่ตัด) */
function matchPatch(slip: SlipRead, events: CashflowEvent[]) {
  const m = matchSlip(slip, events);
  return {
    m,
    patch: {
      status: (m.decision === "not_found" ? "not_found" : "waiting") as PayMatchStatus,
      confidence: m.confidence, match_reason: m.reason, candidates: m.candidates,
      target_id: m.suggested?.targetId ?? null, target_source: m.suggested?.source ?? null,
      target_label: m.suggested ? `${m.suggested.ref} · ${m.suggested.party}` : "",
      error: "",
    },
  };
}

function fromLabelOf(accounts: CompanyBankAccount[], id: unknown): string {
  return accounts.find((a) => a.id === id)?.label ?? "";
}

/** กันสลิปซ้ำ (เจ้าของเลือกข้อ 3) — เจอใบเดิมที่ยังไม่ซ่อน/ไม่ยกเลิก = คืนข้อความ */
async function duplicateOf(admin: Admin, id: string, fp: string | null): Promise<string> {
  if (!fp) return "";
  const { data } = await admin.from("payment_matches").select("id, file_name, created_at, status").eq("fingerprint", fp).neq("id", id).not("status", "in", "(hidden,undone)").limit(1);
  const d = data?.[0];
  return d ? `สลิปนี้เคยอัปแล้ว (${String(d.file_name || "ไม่มีชื่อไฟล์")} · ${String(d.created_at).slice(0, 10)}) — ไม่ตัดซ้ำ` : "";
}

async function doConfirm(request: NextRequest, admin: Admin, row: Row, targetId: string, events: CashflowEvent[], actor: string | null, mode: "auto" | "manual") {
  const ev = events.find((e) => e.id === targetId);
  if (!ev) return { ok: false as const, error: "รายการนี้ไม่อยู่ในรายการต้องจ่ายแล้ว (อาจจ่ายหรือยกเลิกไปแล้ว) — โหลดหน้าใหม่" };
  const amount = row.amount != null ? Number(row.amount) : 0;
  if (!(amount > 0)) return { ok: false as const, error: "ยังไม่มียอดเงินของสลิป — กรอกยอดก่อน" };

  // จองสลิปใบนี้ก่อนตัด (กันกดซ้อน 2 หน้าจอ) — cut_at ว่าง + สถานะยังเปิดอยู่เท่านั้น
  const { data: claimed } = await admin.from("payment_matches").update({ cut_at: new Date().toISOString(), cut_by: actor })
    .eq("id", row.id).is("cut_at", null).in("status", OPEN).select("id");
  if (!claimed?.length) return { ok: false as const, error: "สลิปนี้กำลังถูกตัดยอดหรือตัดไปแล้ว — โหลดหน้าใหม่" };

  const accounts = await loadBankAccounts(admin);
  const res = await executeCut(request, admin, ev, { amount, paidAt: (row.paid_at as string | null) ?? null, refNo: String(row.ref_no ?? ""), fromLabel: fromLabelOf(accounts, row.from_account_id) });
  const label = `${ev.ref} · ${ev.party}`;
  if (!res.ok) {
    await admin.from("payment_matches").update({ cut_at: null, cut_by: null, status: "failed", error: res.error, target_id: ev.id, target_source: ev.source, target_label: label, updated_at: new Date().toISOString() }).eq("id", row.id);
    await writeAuditFor(request, admin, { action: "payconfirm.cut_failed", entityType: "payment_matches", entityId: row.id, metadata: { target: label, amount, error: res.error, mode } });
    return { ok: false as const, error: res.error };
  }
  const warn = await attachSlipTo(request, (row.slip_file_id as string | null) ?? null, res.attach);
  const status: PayMatchStatus = res.cut.kind === "handoff" ? "handoff" : mode === "auto" ? "auto_done" : "confirmed";
  const after = { status, target_id: ev.id, target_source: ev.source, target_label: label, cut_result: res.cut, error: warn, undone_at: null, undone_by: null };
  await admin.from("payment_matches").update({ ...after, updated_by: actor, updated_at: new Date().toISOString() }).eq("id", row.id);
  await writeAuditFor(request, admin, {
    action: mode === "auto" ? "payconfirm.auto_cut" : "payconfirm.cut", entityType: "payment_matches", entityId: row.id,
    metadata: { what: status === "handoff" ? "แนบสลิปเข้ารอบจ่าย (ไปกดจ่ายที่หน้าต้นทาง)" : "ตัดยอดจากสลิป", target: label, source: ev.source, amount, cut: res.cut,
      changes: auditDiff({ status: row.status, target_label: row.target_label }, { status, target_label: label }) },
  });
  return { ok: true as const, status, warning: warn, hint: PAY_TARGETS[ev.source]?.hint ?? "" };
}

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

    const accounts = await loadBankAccounts(admin);
    let read: ReturnType<typeof parseSlipAiText> | null = null;
    let note = "";
    const file = await readRecordFileBytes(admin, fileId);
    if (!file) note = "เปิดไฟล์สลิปไม่ได้ — กรอกยอดเอง";
    else if (!file.mime.startsWith("image/")) note = "ไฟล์ PDF อ่านอัตโนมัติไม่ได้ — กรอกยอดเอง";
    else if (!(await visionAvailable("cf.slip_ocr", { request, place: "payconfirm" }))) note = "ยังไม่ได้เปิดใช้ AI อ่านสลิป (ศูนย์ AI/API) — กรอกยอดเอง";
    else {
      try {
        const raw = (await readImageText("cf.slip_ocr", { bytes: file.bytes, mime: file.mime, prompt: SLIP_READ_PROMPT, maxTokens: 320, cfModel: CF_MODEL }, { request, place: "payconfirm" })) ?? "";
        read = parseSlipAiText(raw);
        await admin.from("payment_matches").update({ ocr_raw: raw.slice(0, 4000) }).eq("id", id);
        if (read.amount == null) note = "AI อ่านยอดเงินไม่ได้ — กรอกยอดเอง";
      } catch (e) { note = "AI อ่านสลิปไม่สำเร็จ — กรอกยอดเอง (" + String((e as Error).message ?? e).slice(0, 80) + ")"; }
    }

    const slip: SlipRead = read ? { amount: read.amount, toName: read.toName, toAccount: read.toAccount, paidAt: read.paidAt, refNo: read.refNo } : slipOf(row);
    const fp = slipFingerprint(slip);
    const dup = await duplicateOf(admin, id, fp);
    const events = await loadPayables(admin);
    const { m, patch } = matchPatch(slip, events);
    const write: Record<string, unknown> = {
      slip_file_id: fileId, ...patch, fingerprint: dup ? null : fp, updated_by: actor, updated_at: new Date().toISOString(),
      error: dup || "", match_reason: note ? `${note} · ${patch.match_reason}` : patch.match_reason,
    };
    if (read) Object.assign(write, {
      amount: read.amount, to_name: read.toName, to_account: read.toAccount, paid_at: read.paidAt, ref_no: read.refNo,
      from_bank: read.fromBank, to_bank: read.toBank, from_account_id: guessFromAccount(read.fromAccount, accounts),
    });
    await admin.from("payment_matches").update(write).eq("id", id);
    await writeAuditFor(request, admin, { action: "payconfirm.read", entityType: "payment_matches", entityId: id, metadata: { amount: slip.amount, to: slip.toName, decision: m.decision, reason: m.reason, duplicate: !!dup } });

    let auto: { ok: boolean; error?: string } | null = null;
    if (!dup && m.decision === "auto" && m.suggested && (await loadPayConfirmSettings(admin)).autoCut) {
      const fresh = await getRow(admin, id);
      if (fresh) auto = await doConfirm(request, admin, fresh, m.suggested.targetId, events, actor, "auto");
    }
    return NextResponse.json({ data: await getRow(admin, id), decision: m.decision, auto, error: null });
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
    if (action === "hide" && !OPEN.includes(row.status)) return err("สลิปที่ตัดยอดแล้วซ่อนไม่ได้ — ยกเลิกการตัดก่อน");
    if (action === "unhide" && row.status !== "hidden") return err("สลิปนี้ไม่ได้ซ่อนอยู่");
    let next: PayMatchStatus = "hidden";
    const extra: Record<string, unknown> = {};
    if (action === "unhide") {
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

