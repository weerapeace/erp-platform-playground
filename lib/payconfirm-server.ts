/**
 * PayConfirm ฝั่งเซิร์ฟเวอร์ — โหลดรายการต้องจ่าย · อ่านสลิปด้วย AI · ตัดยอด / ยกเลิกการตัด
 *
 * กฎสำคัญ: ตัดยอดจริง = เรียก API "จ่ายแล้ว" ของแต่ละแหล่งที่มีอยู่ (ส่งตัวตนผู้ใช้ต่อไปด้วย → สิทธิ์ + audit ของแหล่งนั้นทำงานเหมือนกดเอง)
 *   PO       → POST /api/purchasing/mark-paid        · ยกเลิก = paid:false
 *   บัตร     → POST /api/debt-cards/[id]/pay         · ยกเลิก = /unpay (คืนยอด + วันที่จ่ายเดิม)
 *   เงินกู้   → POST /api/loan-payment/record          · ยกเลิก = /api/loan-payment/void (ระบบตัดงวดใหม่ทั้งสัญญา)
 *   ประจำ    → POST /api/cashflow/manual-done paid    · ยกเลิก = action undo
 *   เงินเดือน → ไม่ตัด แค่แนบสลิปเข้ารอบจ่าย แล้วให้ไปกดที่หน้าเงินเดือน (status handoff)
 * แนบสลิปเข้าเอกสารต้นทาง = POST /api/record-files/copy (ไฟล์แนบกลาง)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CashflowEvent } from "@/lib/cashflow";
import { addDaysISO, todayISO } from "@/lib/cashflow";
import { loadCashflow } from "@/lib/cashflow-server";
import { payableEvents, parseManualTarget, PAY_TARGETS, PAYCONFIRM_SETTINGS_KEY, cleanPayConfirmSettings, bankAccountLabel, computeDebitWarnings, type PayConfirmSettings, type SlipGroupMember, type DebitWarning } from "@/lib/payconfirm";

type Admin = SupabaseClient;

/** รายการต้องจ่ายทั้งหมดที่จับคู่ได้ (รวมที่เลยกำหนด) — ใช้ตัวคิดเดียวกับหน้ากระแสเงินสด ยอดจึงตรงกัน */
export async function loadPayables(admin: Admin): Promise<CashflowEvent[]> {
  const today = todayISO();
  const data = await loadCashflow(admin, {
    from: addDaysISO(today, -400), to: addDaysISO(today, 90),
    incomeBasis: "both", customerDefaultDays: 30, supplierDefaultDays: 30, rmbRateParam: 0,
  });
  return payableEvents(data.events);
}

export async function loadPayConfirmSettings(admin: Admin): Promise<PayConfirmSettings> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", PAYCONFIRM_SETTINGS_KEY).maybeSingle();
  let raw: unknown = data?.sval ?? null;
  if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = null; } }
  return cleanPayConfirmSettings(raw);
}

/** อ่านไฟล์สลิปจากไฟล์แนบกลาง (erp_record_files) */
export async function readRecordFileBytes(admin: Admin, fileId: string): Promise<{ bytes: Uint8Array; mime: string; name: string } | null> {
  const { data: row } = await admin.from("erp_record_files").select("bucket, storage_path, content_type, file_name").eq("id", fileId).maybeSingle();
  if (!row) return null;
  const { data: blob, error } = await admin.storage.from(String(row.bucket)).download(String(row.storage_path));
  if (error || !blob) return null;
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: String(row.content_type || blob.type || ""), name: String(row.file_name ?? "") };
}

type InternalResult = { ok: boolean; status: number; data: Record<string, unknown>; error: string };

/** เรียก API ของระบบเองโดยส่งตัวตนผู้ใช้ต่อ (สิทธิ์ + audit ของปลายทางทำงานตามปกติ) */
export async function callInternal(request: Request, path: string, body: unknown): Promise<InternalResult> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const auth = request.headers.get("authorization"); if (auth) headers.authorization = auth;
  const cookie = request.headers.get("cookie"); if (cookie) headers.cookie = cookie;
  try {
    const res = await fetch(new URL(path, new URL(request.url).origin), { method: "POST", headers, body: JSON.stringify(body), cache: "no-store" });
    const txt = await res.text();
    let data: Record<string, unknown> = {};
    try { data = txt ? JSON.parse(txt) : {}; } catch { data = {}; }
    const err = typeof data.error === "string" && data.error ? data.error
      : !res.ok ? (res.status === 403 ? "คุณไม่มีสิทธิ์บันทึกจ่ายรายการประเภทนี้" : `ระบบตอบผิดพลาด (${res.status})`) : "";
    return { ok: res.ok && !err, status: res.status, data, error: err };
  } catch (e) {
    return { ok: false, status: 0, data: {}, error: "เชื่อมต่อระบบไม่สำเร็จ: " + String((e as Error).message ?? e) };
  }
}

/** สิ่งที่ตัดไป — เก็บใน payment_matches.cut_result ใช้ตอนยกเลิก */
export type CutResult =
  | { kind: "po"; id: string; before: { payment_status: string | null; paid_date: string | null } }
  | { kind: "card"; id: string; amount: number; restore_paid_date: string | null }
  | { kind: "loan"; payment_id: string; contract_id: string }
  | { kind: "manual"; itemId: string; period: string; created_item?: boolean }
  | { kind: "handoff"; source: string; doc_id: string };

/** วันที่จ่าย (เวลาไทย) จาก paid_at — ไม่มี = วันนี้ */
export function paidDateOf(paidAt: string | null | undefined): string {
  if (!paidAt) return todayISO();
  const t = Date.parse(paidAt);
  if (!Number.isFinite(t)) return todayISO();
  return new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
}

/** ตัดยอด 1 รายการตามแหล่ง · ผิดพลาด = { ok:false, error } (ยังไม่ได้ตัดอะไร) */
export async function executeCut(
  request: Request, admin: Admin, event: CashflowEvent,
  slip: { amount: number; paidAt: string | null; refNo: string; fromLabel: string },
): Promise<{ ok: true; cut: CutResult; attach?: { entity: string; id: string } } | { ok: false; error: string }> {
  const cfg = PAY_TARGETS[event.source];
  if (!cfg) return { ok: false, error: "รายการประเภทนี้ยังตัดยอดจากสลิปไม่ได้" };
  const paid_date = paidDateOf(slip.paidAt);

  if (event.source === "purchase_order") {
    const id = String(event.docId ?? "");
    const { data: before } = await admin.from("purchase_orders_v2").select("payment_status, paid_date").eq("id", id).maybeSingle();
    if (!before) return { ok: false, error: "ไม่พบใบสั่งซื้อนี้" };
    const r = await callInternal(request, "/api/purchasing/mark-paid", { id, paid: true, paid_date, paid_amount_thb: slip.amount });
    if (!r.ok) return { ok: false, error: r.error };
    return { ok: true, cut: { kind: "po", id, before: { payment_status: before.payment_status ?? null, paid_date: before.paid_date ?? null } }, attach: { entity: "purchase_orders_v2", id } };
  }
  if (event.source === "card") {
    const id = String(event.docId ?? "");
    const { data: before } = await admin.from("debt_cards").select("paid_date").eq("id", id).maybeSingle();
    const r = await callInternal(request, `/api/debt-cards/${id}/pay`, { amount: slip.amount, paid_date });
    if (!r.ok) return { ok: false, error: r.error };
    return { ok: true, cut: { kind: "card", id, amount: slip.amount, restore_paid_date: (before?.paid_date as string | null) ?? null }, attach: { entity: "debt_cards", id } };
  }
  if (event.source === "loan") {
    const contract_id = String(event.raw?.contractId ?? "");
    if (!contract_id) return { ok: false, error: "ไม่พบสัญญาเงินกู้ของงวดนี้" };
    const r = await callInternal(request, "/api/loan-payment/record", {
      contract_id, amount: slip.amount, payment_date: paid_date, payment_method: "transfer",
      reference: (slip.refNo || `สลิป ${event.ref}`).slice(0, 120), paid_from: slip.fromLabel.slice(0, 120),
    });
    const pid = String(r.data.payment_id ?? "");
    if (!r.ok || !pid) return { ok: false, error: r.error || "บันทึกการจ่ายเงินกู้ไม่สำเร็จ" };
    return { ok: true, cut: { kind: "loan", payment_id: pid, contract_id }, attach: { entity: "loan_payments", id: pid } };
  }
  if (event.source === "manual") {
    const t = parseManualTarget(event.id);
    if (!t) return { ok: false, error: "ไม่พบรายการประจำนี้" };
    const r = await callInternal(request, "/api/cashflow/manual-done", { itemId: t.itemId, period: t.period, action: "paid" });
    if (!r.ok) return { ok: false, error: r.error };
    return { ok: true, cut: { kind: "manual", itemId: t.itemId, period: t.period } };
  }
  if (event.source === "payroll") {
    const id = String(event.docId ?? "");
    return { ok: true, cut: { kind: "handoff", source: "payroll", doc_id: id }, attach: { entity: "payment_batches", id } };
  }
  return { ok: false, error: "รายการประเภทนี้ยังตัดยอดจากสลิปไม่ได้" };
}

/** ยกเลิกการตัดยอด (คืนยอด) ตามที่บันทึกไว้ใน cut_result */
export async function executeUndo(request: Request, cut: CutResult, reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  let r: InternalResult | null = null;
  if (cut.kind === "po") r = await callInternal(request, "/api/purchasing/mark-paid", { id: cut.id, paid: false });
  else if (cut.kind === "card") r = await callInternal(request, `/api/debt-cards/${cut.id}/unpay`, { amount: cut.amount, restore_paid_date: cut.restore_paid_date, reason });
  else if (cut.kind === "loan") r = await callInternal(request, "/api/loan-payment/void", { payment_id: cut.payment_id, reason });
  else if (cut.kind === "manual") r = await callInternal(request, "/api/cashflow/manual-done", { itemId: cut.itemId, period: cut.period, action: "undo" });
  else if (cut.kind === "handoff") return { ok: true };
  if (!r) return { ok: false, error: "ไม่รู้วิธียกเลิกรายการนี้" };
  return r.ok ? { ok: true } : { ok: false, error: r.error };
}

/** แนบสลิปเข้าเอกสารต้นทาง (ไฟล์แนบกลาง) — พลาดไม่ทำให้การตัดยอดล้ม แต่คืนข้อความเตือน */
export async function attachSlipTo(request: Request, slipFileId: string | null, target: { entity: string; id: string } | undefined): Promise<string> {
  if (!slipFileId || !target?.id) return "";
  const r = await callInternal(request, "/api/record-files/copy", { from_id: slipFileId, targets: [{ entity_type: target.entity, entity_id: target.id }] });
  return r.ok ? "" : `ตัดยอดแล้ว แต่แนบสลิปเข้าเอกสารต้นทางไม่สำเร็จ (${r.error})`;
}

export type CompanyBankAccount = {
  id: string; company_id: string | null; bank_id: string | null; account_no: string; account_name: string;
  nickname: string; note: string; sort_order: number; is_active: boolean;
  bank_name: string; company_code: string; company_name: string; label: string;
};

/** บัญชีธนาคารบริษัท + ชื่อธนาคาร/บริษัท + ป้าย "LM · กสิกร xxx-1234" */
export async function loadBankAccounts(admin: Admin, opts: { includeInactive?: boolean } = {}): Promise<CompanyBankAccount[]> {
  let q = admin.from("company_bank_accounts").select("id, company_id, bank_id, account_no, account_name, nickname, note, sort_order, is_active").order("sort_order").order("created_at");
  if (!opts.includeInactive) q = q.eq("is_active", true);
  const [{ data: rows }, { data: banks }, { data: cos }] = await Promise.all([
    q.limit(500),
    admin.from("banks").select("id, name").limit(500),
    admin.from("companies").select("id, company_code, name").limit(100),
  ]);
  const bankName = new Map((banks ?? []).map((b) => [String(b.id), String(b.name ?? "")]));
  const co = new Map((cos ?? []).map((c) => [String(c.id), { code: String(c.company_code ?? ""), name: String(c.name ?? "") }]));
  return (rows ?? []).map((r) => {
    const c = r.company_id ? co.get(String(r.company_id)) : undefined;
    const bank_name = r.bank_id ? bankName.get(String(r.bank_id)) ?? "" : "";
    const base = {
      id: String(r.id), company_id: (r.company_id as string | null) ?? null, bank_id: (r.bank_id as string | null) ?? null,
      account_no: String(r.account_no ?? ""), account_name: String(r.account_name ?? ""), nickname: String(r.nickname ?? ""),
      note: String(r.note ?? ""), sort_order: Number(r.sort_order ?? 0), is_active: r.is_active !== false,
      bank_name, company_code: c?.code ?? "", company_name: c?.name ?? "",
    };
    return { ...base, label: bankAccountLabel(base) };
  });
}

/** ช่องที่หน้า PayConfirm ใช้ */
export const PAY_MATCH_SELECT = "id, evidence_kind, channel, slip_file_id, file_name, amount, paid_at, to_name, to_account, from_bank, to_bank, ref_no, from_account_id, status, confidence, match_reason, target_source, target_id, target_label, candidates, cut_result, error, cut_at, cut_by, undone_at, undone_by, created_by, created_at, updated_at, mail_box, mail_subject, mail_from, mail_body, direction";

/** สมาชิกกลุ่ม LINE รับสลิป + บัญชีที่แต่ละคนใช้ (ข้อ 5.3) */
export async function loadSlipGroupMembers(admin: Admin, opts: { includeInactive?: boolean } = {}): Promise<SlipGroupMember[]> {
  let q = admin.from("slip_group_members").select("id, name, role, user_email, note, sort_order, is_active").order("sort_order").order("created_at");
  if (!opts.includeInactive) q = q.eq("is_active", true);
  const [{ data: rows }, { data: links }] = await Promise.all([q.limit(500), admin.from("member_accounts").select("member_id, account_id").limit(5000)]);
  const byMember = new Map<string, string[]>();
  for (const l of links ?? []) { const k = String(l.member_id); byMember.set(k, [...(byMember.get(k) ?? []), String(l.account_id)]); }
  return (rows ?? []).map((r) => ({
    id: String(r.id), name: String(r.name ?? ""), role: String(r.role ?? ""), user_email: (r.user_email as string | null) ?? null,
    note: String(r.note ?? ""), sort_order: Number(r.sort_order ?? 0), is_active: r.is_active !== false, account_ids: byMember.get(String(r.id)) ?? [],
  }));
}

export type DebitWatchData = {
  warnings: DebitWarning[];
  balances: { id: string; label: string; amount: number; as_of_date: string; company_id: string | null; bank_account_id: string | null }[];
  debts: { kind: "loan" | "card"; id: string; label: string; company_id: string | null; debit_account_id: string | null }[];
  /** สิ่งที่ยังต้องตั้งก่อนเตือนได้ (บอกเจ้าของในตั้งค่า) */
  missing: string[];
};

/**
 * เตือนล่วงหน้าเงินในบัญชีไม่พอวันตัด (ข้อ 5.5) — ยอดบัญชี = ยอดตั้งต้นในกระแสเงินสดที่ผูกบัญชี · งวด = รายการต้องจ่ายของหนี้ที่ตั้งบัญชีหัก
 * โหลดกระแสเงินสดเฉพาะเมื่อตั้งครบทั้ง 2 ฝั่งแล้ว (ไม่ตั้ง = ไม่เปลืองเวลา ไม่เตือน)
 */
export async function loadDebitWatch(admin: Admin): Promise<DebitWatchData> {
  const [accounts, balRes, loanRes, cardRes] = await Promise.all([
    loadBankAccounts(admin),
    admin.from("cashflow_opening_balances").select("id, label, amount, as_of_date, company_id, bank_account_id").eq("is_active", true).order("sort_order").limit(200),
    admin.from("loan_contracts").select("id, loan_code, loan_name, lender_name, company_id, debit_account_id").eq("is_active", true).order("loan_code").limit(500),
    admin.from("debt_cards").select("id, card_name, lender_name, company_id, debit_account_id").eq("is_active", true).order("card_name").limit(500),
  ]);
  const balances = (balRes.data ?? []).map((b) => ({
    id: String(b.id), label: String(b.label ?? ""), amount: Number(b.amount ?? 0), as_of_date: String(b.as_of_date ?? "").slice(0, 10),
    company_id: (b.company_id as string | null) ?? null, bank_account_id: (b.bank_account_id as string | null) ?? null,
  }));
  const debts: DebitWatchData["debts"] = [
    ...(loanRes.data ?? []).map((l) => ({ kind: "loan" as const, id: String(l.id), label: [l.loan_code, l.loan_name || l.lender_name].filter(Boolean).join(" · "), company_id: (l.company_id as string | null) ?? null, debit_account_id: (l.debit_account_id as string | null) ?? null })),
    ...(cardRes.data ?? []).map((c) => ({ kind: "card" as const, id: String(c.id), label: [c.card_name, c.lender_name].filter(Boolean).join(" · "), company_id: (c.company_id as string | null) ?? null, debit_account_id: (c.debit_account_id as string | null) ?? null })),
  ];
  const live = new Set(accounts.map((a) => a.id));
  const linkedBal = balances.filter((b) => b.bank_account_id && live.has(b.bank_account_id));
  const linkedDebt = debts.filter((d) => d.debit_account_id && live.has(d.debit_account_id));
  const missing: string[] = [];
  if (!accounts.length) missing.push("เพิ่มบัญชีธนาคารบริษัท");
  if (!linkedBal.length) missing.push("ผูกบัญชีธนาคารกับยอดเงินตั้งต้นในกระแสเงินสด");
  if (!linkedDebt.length) missing.push("ตั้งว่าหนี้ไหนหักบัญชีอัตโนมัติจากบัญชีไหน");
  if (missing.length) return { warnings: [], balances, debts, missing };

  const debtAcc = new Map(linkedDebt.map((d) => [`${d.kind}:${d.id}`, d.debit_account_id as string]));
  const events = await loadPayables(admin);
  const debits = events.flatMap((e) => {
    const key = e.source === "loan" ? `loan:${String(e.raw?.contractId ?? "")}` : e.source === "card" ? `card:${e.docId ?? ""}` : "";
    const acc = key ? debtAcc.get(key) : undefined;
    return acc ? [{ accountId: acc, date: e.date, amount: e.amount, label: `${e.party} · ${e.ref}` }] : [];
  });
  const warnings = computeDebitWarnings({
    accounts: accounts.map((a) => ({ id: a.id, label: a.label })),
    balances: linkedBal.map((b) => ({ bankAccountId: b.bank_account_id, amount: b.amount, asOf: b.as_of_date })),
    debits, today: todayISO(),
  });
  return { warnings, balances, debts, missing };
}
