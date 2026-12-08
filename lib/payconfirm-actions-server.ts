/**
 * PayConfirm — ขั้นตอนที่ใช้ร่วมกันระหว่าง API สลิป (/api/payconfirm/[id]) กับตัวดึงเมล (lib/payconfirm-mail-server.ts)
 *   getRow · matchPatch (หาคู่ ไม่ตัด) · duplicateOf (กันสลิปซ้ำ) · doConfirm (จอง → ตัดผ่าน API ต้นทาง → แนบสลิป → audit)
 *   applySlipRead = หลังอ่านสลิป/เมลได้แล้ว → บันทึกผลอ่าน + หาคู่ + กันซ้ำ + ตัดเองถ้าตรงชัดและเปิดสวิตช์
 * ⚠️ ฝั่ง server เท่านั้น
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { readImageText, visionAvailable } from "@/lib/paid-services-server";
import type { CashflowEvent } from "@/lib/cashflow";
import { matchSlip, parseSlipAiText, SLIP_READ_PROMPT, slipFingerprint, guessFromAccount, PAY_TARGETS, type PayMatchStatus, type SlipRead } from "@/lib/payconfirm";
import { loadPayables, loadPayConfirmSettings, loadBankAccounts, executeCut, attachSlipTo, readRecordFileBytes, PAY_MATCH_SELECT, type CompanyBankAccount } from "@/lib/payconfirm-server";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** สถานะที่ยังตัด/แก้ได้ */
export const OPEN: PayMatchStatus[] = ["waiting", "not_found", "failed", "undone"];

export type Row = Record<string, unknown> & { id: string; status: PayMatchStatus };
export type Admin = ReturnType<typeof supabaseAdmin>;


export async function getRow(admin: Admin, id: string): Promise<Row | null> {
  const { data } = await admin.from("payment_matches").select(PAY_MATCH_SELECT).eq("id", id).maybeSingle();
  return (data as Row | null) ?? null;
}

export function slipOf(row: Row): SlipRead {
  return { amount: row.amount != null ? Number(row.amount) : null, toName: String(row.to_name ?? ""), toAccount: String(row.to_account ?? ""), paidAt: (row.paid_at as string | null) ?? null, refNo: String(row.ref_no ?? "") };
}

/** หาคู่ใหม่ → ค่าที่ต้องเขียน (ไม่ตัด) */
export function matchPatch(slip: SlipRead, events: CashflowEvent[]) {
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

export function fromLabelOf(accounts: CompanyBankAccount[], id: unknown): string {
  return accounts.find((a) => a.id === id)?.label ?? "";
}

/** กันสลิปซ้ำ (เจ้าของเลือกข้อ 3) — เจอใบเดิมที่ยังไม่ซ่อน/ไม่ยกเลิก = คืนข้อความ */
export async function duplicateOf(admin: Admin, id: string, fp: string | null): Promise<string> {
  if (!fp) return "";
  const { data } = await admin.from("payment_matches").select("id, file_name, created_at, status").eq("fingerprint", fp).neq("id", id).not("status", "in", "(hidden,undone)").limit(1);
  const d = data?.[0];
  return d ? `สลิปนี้เคยอัปแล้ว (${String(d.file_name || "ไม่มีชื่อไฟล์")} · ${String(d.created_at).slice(0, 10)}) — ไม่ตัดซ้ำ` : "";
}

export async function doConfirm(request: Request, admin: Admin, row: Row, targetId: string, events: CashflowEvent[], actor: string | null, mode: "auto" | "manual") {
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

export type ReadResult = SlipRead & { fromBank?: string; toBank?: string; fromAccount?: string };

/**
 * บันทึกผลอ่าน (จากสลิปหรือเมล) + หาคู่ + กันซ้ำ + ตัดเองถ้าตรงชัด
 *   read = null → ใช้ค่าที่มีในแถวเดิม (อ่านไม่ได้) · note = เหตุผลที่อ่านไม่ได้ (ต่อหน้าเหตุผลจับคู่)
 *   allowAuto = false → ไม่ตัดเองแม้เปิดสวิตช์ (เช่น รอบดึงเมลอัตโนมัติที่ไม่มีผู้ใช้ — API ต้นทางต้องการสิทธิ์ผู้ใช้)
 */
export async function applySlipRead(request: Request, admin: Admin, row: Row, read: ReadResult | null, opt: { note?: string; actor: string | null; extra?: Record<string, unknown>; allowAuto?: boolean; auditAction?: string }) {
  const accounts = await loadBankAccounts(admin);
  const slip: SlipRead = read ? { amount: read.amount, toName: read.toName, toAccount: read.toAccount, paidAt: read.paidAt, refNo: read.refNo } : slipOf(row);
  const fp = slipFingerprint(slip);
  const dup = await duplicateOf(admin, row.id, fp);
  const events = await loadPayables(admin);
  const { m, patch } = matchPatch(slip, events);
  const note = opt.note ?? "";
  const write: Record<string, unknown> = {
    ...(opt.extra ?? {}), ...patch, fingerprint: dup ? null : fp, updated_by: opt.actor, updated_at: new Date().toISOString(),
    error: dup || "", match_reason: note ? `${note} · ${patch.match_reason}` : patch.match_reason,
  };
  if (read) Object.assign(write, {
    amount: read.amount, to_name: read.toName, to_account: read.toAccount, paid_at: read.paidAt, ref_no: read.refNo,
    from_bank: read.fromBank ?? "", to_bank: read.toBank ?? "", from_account_id: guessFromAccount(read.fromAccount ?? "", accounts),
  });
  await admin.from("payment_matches").update(write).eq("id", row.id);
  await writeAuditFor(request, admin, { action: opt.auditAction ?? "payconfirm.read", entityType: "payment_matches", entityId: row.id, metadata: { amount: slip.amount, to: slip.toName, decision: m.decision, reason: m.reason, duplicate: !!dup } });

  let auto: { ok: boolean; error?: string } | null = null;
  if (opt.allowAuto !== false && !dup && m.decision === "auto" && m.suggested && (await loadPayConfirmSettings(admin)).autoCut) {
    const fresh = await getRow(admin, row.id);
    if (fresh) auto = await doConfirm(request, admin, fresh, m.suggested.targetId, events, opt.actor, "auto");
  }
  return { decision: m.decision, auto, duplicate: !!dup };
}

const CF_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";

/** อ่านรูปสลิปที่แนบไว้ด้วย AI (ใช้ทั้งอัปสลิปและรูปสลิปที่แนบมากับเมล) — อ่านไม่ได้ = read null + note บอกเหตุผล */
export async function ocrSlipFile(request: Request, admin: Admin, id: string, fileId: string): Promise<{ read: ReadResult | null; note: string }> {
  const file = await readRecordFileBytes(admin, fileId);
  if (!file) return { read: null, note: "เปิดไฟล์สลิปไม่ได้ — กรอกยอดเอง" };
  if (!file.mime.startsWith("image/")) return { read: null, note: "ไฟล์ PDF อ่านอัตโนมัติไม่ได้ — กรอกยอดเอง" };
  if (!(await visionAvailable("cf.slip_ocr", { request, place: "payconfirm" }))) return { read: null, note: "ยังไม่ได้เปิดใช้ AI อ่านสลิป (ศูนย์ AI/API) — กรอกยอดเอง" };
  try {
    const raw = (await readImageText("cf.slip_ocr", { bytes: file.bytes, mime: file.mime, prompt: SLIP_READ_PROMPT, maxTokens: 320, cfModel: CF_MODEL }, { request, place: "payconfirm" })) ?? "";
    const read = parseSlipAiText(raw);
    await admin.from("payment_matches").update({ ocr_raw: raw.slice(0, 4000) }).eq("id", id);
    return { read, note: read.amount == null ? "AI อ่านยอดเงินไม่ได้ — กรอกยอดเอง" : "" };
  } catch (e) { return { read: null, note: "AI อ่านสลิปไม่สำเร็จ — กรอกยอดเอง (" + String((e as Error).message ?? e).slice(0, 80) + ")" }; }
}
