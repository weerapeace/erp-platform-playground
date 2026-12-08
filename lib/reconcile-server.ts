/**
 * ตรวจตามสเตทเมนต์ (Reconcile) ฝั่งเซิร์ฟเวอร์ — โหลดบรรทัดสเตทเมนต์ · รายการที่ระบบบันทึกแล้ว · การตัดสินของคน · บันทึก log
 * ⚠️ ฝั่ง server เท่านั้น · กติกาจับคู่อยู่ใน lib/reconcile.ts · คู่มือ docs/reconcile.md
 *
 * "ยอดตามระบบ" = เงินที่ระบบบันทึกว่าจ่าย/รับแล้วจริง (ไม่ใช่รายการค้าง) จากทุกแหล่ง:
 *   pm    สลิป/เมล/บรรทัดสเตทเมนต์ที่ตัดยอดแล้วใน PayConfirm (payment_matches) — รู้บัญชีต้นทาง (from_account_id)
 *   lp    จ่ายเงินกู้ (loan_payments) — รู้บัญชีถ้าสัญญาตั้ง "บัญชีที่หัก" (loan_contracts.debit_account_id) หรือเลขบัญชีใน paid_from
 *   po    ใบสั่งซื้อที่ติ๊กจ่ายแล้ว (purchase_orders_v2) — ไม่รู้บัญชี
 *   card  บัตรที่จ่ายรอบล่าสุด (debt_cards.paid_date/paid_amount) — ไม่รู้บัญชี
 *   pay   รอบจ่ายเงินเดือนที่จ่ายแล้ว (payment_batches) — ไม่รู้บัญชี
 *   cr    รับชำระจากลูกค้า (customer_receipts) — รู้บัญชีถ้าเลขบัญชีใน bank_account ตรง
 *   manual รายการประจำที่ติ๊กจ่ายแล้ว (cashflow_manual_done) — ไม่รู้บัญชี
 *   รายการที่ไม่รู้บัญชี: ใช้จับคู่ได้ (ยอด + วัน ±3 + ชื่อ) แต่ไม่ถูกตั้งว่า "สเตทเมนต์ไม่มี" · กรองบริษัทให้ตรงกับบัญชีถ้ารู้บริษัท
 *   สลิปที่ PayConfirm ตัดไปแล้ว ไม่นับซ้ำกับเอกสารต้นทางเดียวกัน (target_id / payment_id)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDaysISO } from "@/lib/cashflow";
import { MANUAL_DONE_KEY, cleanManualDone } from "@/lib/cashflow-manual-done";
import { openLink } from "@/lib/open-link";
import { loadBankAccounts, type CompanyBankAccount } from "@/lib/payconfirm-server";
import { reconcileRows, reconcileSummary, guessAccountByDigits, isReconStatus, DATE_WINDOW,
  type ReconDecision, type ReconRow, type StatementLine, type SystemRecord, type ReconSummary, type ReconResolution } from "@/lib/reconcile";

type Admin = SupabaseClient;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const round2 = (n: number) => Math.round(n * 100) / 100;
const bkkDate = (ts: unknown): string => {
  const t = Date.parse(String(ts ?? ""));
  return Number.isFinite(t) ? new Date(t + 7 * 3600_000).toISOString().slice(0, 10) : "";
};

export const CUT_STATUSES = ["auto_done", "confirmed", "handoff"];

/** รายการที่ระบบบันทึกว่าจ่าย/รับแล้ว ในช่วง [from, to] (ผู้เรียกขยายช่วง ±3 วันเอง) */
export async function loadSystemRecords(admin: Admin, range: { from: string; to: string }, accounts: CompanyBankAccount[]): Promise<SystemRecord[]> {
  const { from, to } = range;
  const fromTs = `${from}T00:00:00+07:00`, toTs = `${to}T23:59:59+07:00`;
  const [pmRes, lpRes, poRes, cardRes, batchRes, crRes, manualRes, doneRes] = await Promise.all([
    admin.from("payment_matches").select("id, amount, paid_at, to_name, target_source, target_id, target_label, from_account_id, direction, status, cut_result, statement_line_id")
      .in("status", CUT_STATUSES).gte("paid_at", fromTs).lte("paid_at", toTs).limit(5000),
    admin.from("loan_payments").select("id, payment_no, loan_contract_id, payment_date, total_paid, paid_from, reference_no, status")
      .eq("is_active", true).gte("payment_date", from).lte("payment_date", to).limit(5000),
    admin.from("purchase_orders_v2").select("id, po_no, seller_name, paid_date, paid_amount_thb, grand_total, currency, company_id")
      .eq("is_active", true).eq("payment_status", "paid").gte("paid_date", from).lte("paid_date", to).limit(5000),
    admin.from("debt_cards").select("id, card_name, lender_name, paid_date, paid_amount, company_id")
      .eq("is_active", true).gte("paid_date", from).lte("paid_date", to).limit(1000),
    admin.from("payment_batches").select("id, batch_no, batch_type, payment_date, status, payroll_period_id")
      .eq("status", "paid").gte("payment_date", from).lte("payment_date", to).limit(500),
    admin.from("customer_receipts").select("id, receipt_no, receipt_date, customer_name, amount, bank_account, status, company_id")
      .eq("is_active", true).gte("receipt_date", from).lte("receipt_date", to).limit(5000),
    admin.from("cashflow_manual_items").select("id, label, direction, amount, repeat_kind, day_of_month, once_date, company_id").limit(2000),
    admin.from("china_app_settings").select("sval").eq("skey", MANUAL_DONE_KEY).maybeSingle(),
  ]);

  const out: SystemRecord[] = [];
  const skipTargets = new Set<string>();   // เอกสารต้นทางที่ PayConfirm ตัดไปแล้ว — ไม่นับซ้ำ
  const skipLoanPay = new Set<string>();

  for (const p of pmRes.data ?? []) {
    const amt = num(p.amount); if (!(amt > 0)) continue;
    if (p.target_id) skipTargets.add(String(p.target_id));
    const cut = p.cut_result as { kind?: string; payment_id?: string } | null;
    if (cut?.kind === "loan" && cut.payment_id) skipLoanPay.add(String(cut.payment_id));
    const label = String(p.target_label ?? "");
    const [title, ...rest] = label.split(" · ");
    out.push({
      ref: `pm:${p.id}`, source: "payconfirm", title: title || "สลิป", party: rest.join(" · ") || String(p.to_name ?? ""),
      verb: "ตัดจ่ายแล้ว", amount: p.direction === "in" ? amt : -amt, date: bkkDate(p.paid_at),
      accountId: (p.from_account_id as string | null) ?? null, companyId: null, href: openLink("/cashflow/payconfirm", String(p.id)),
      statementLineId: (p.statement_line_id as string | null) ?? null, undo: !!p.cut_result,
    });
  }

  // เงินกู้ — บัญชีที่หักจากสัญญา หรือเลขบัญชีใน "จ่ายจาก"
  const contractIds = [...new Set((lpRes.data ?? []).map((r) => String(r.loan_contract_id ?? "")).filter(Boolean))];
  const contracts = new Map<string, { code: string; lender: string; debit: string | null; company: string | null }>();
  if (contractIds.length) {
    const { data } = await admin.from("loan_contracts").select("id, loan_code, contract_no, lender_name, debit_account_id, company_id").in("id", contractIds);
    for (const c of data ?? []) contracts.set(String(c.id), { code: String(c.loan_code || c.contract_no || "สัญญาเงินกู้"), lender: String(c.lender_name ?? ""), debit: (c.debit_account_id as string | null) ?? null, company: (c.company_id as string | null) ?? null });
  }
  for (const l of lpRes.data ?? []) {
    if (skipLoanPay.has(String(l.id)) || String(l.status ?? "") === "void") continue;
    const amt = num(l.total_paid); if (!(amt > 0)) continue;
    const c = contracts.get(String(l.loan_contract_id ?? ""));
    const acc = (c?.debit && accounts.some((a) => a.id === c.debit) ? c.debit : null) ?? guessAccountByDigits(String(l.paid_from ?? ""), accounts);
    out.push({
      ref: `lp:${l.id}`, source: "loan", title: c?.code ?? String(l.payment_no ?? "จ่ายเงินกู้"), party: c?.lender ?? "", verb: "ตัดจ่ายแล้ว",
      amount: -amt, date: String(l.payment_date).slice(0, 10), accountId: acc, companyId: c?.company ?? null,
      href: "/loan-payments", undo: true,
    });
  }

  for (const p of poRes.data ?? []) {
    if (skipTargets.has(`po:${p.id}`)) continue;
    const isThb = String(p.currency ?? "THB").toUpperCase() === "THB";
    const amt = num(p.paid_amount_thb) || (isThb ? num(p.grand_total) : 0);
    if (!(amt > 0)) continue;
    out.push({
      ref: `po:${p.id}`, source: "purchase_order", title: String(p.po_no ?? "ใบสั่งซื้อ"), party: String(p.seller_name ?? ""), verb: "บันทึกจ่าย",
      amount: -amt, date: String(p.paid_date).slice(0, 10), accountId: null, companyId: (p.company_id as string | null) ?? null,
      href: openLink("/purchasing/po-list", String(p.id)), undo: true,
    });
  }

  for (const k of cardRes.data ?? []) {
    if (skipTargets.has(`card:${k.id}`)) continue;
    const amt = num(k.paid_amount); if (!(amt > 0)) continue;
    out.push({
      ref: `card:${k.id}`, source: "card", title: String(k.card_name ?? "บัตร"), party: String(k.lender_name ?? ""), verb: "ตัดจ่ายแล้ว",
      amount: -amt, date: String(k.paid_date).slice(0, 10), accountId: null, companyId: (k.company_id as string | null) ?? null,
      href: openLink("/debt-cards", String(k.id)), undo: false,
      note: "ยกเลิกการจ่ายบัตรทำที่หน้าบัตร (ยอดที่ต้องคืนขึ้นกับรอบบัตร)",
    });
  }

  const batches = (batchRes.data ?? []).filter((b) => !skipTargets.has(`pay:${b.id}`));
  if (batches.length) {
    const [{ data: lines }, { data: periods }] = await Promise.all([
      admin.from("payment_batch_lines").select("payment_batch_id, paid_amount, gross_amount").in("payment_batch_id", batches.map((b) => b.id)).limit(20000),
      admin.from("payroll_periods").select("id, company_id").in("id", batches.map((b) => b.payroll_period_id).filter(Boolean)),
    ]);
    const sum = new Map<string, number>();
    for (const l of lines ?? []) sum.set(String(l.payment_batch_id), (sum.get(String(l.payment_batch_id)) ?? 0) + (num(l.paid_amount) || num(l.gross_amount)));
    const pco = new Map((periods ?? []).map((p) => [String(p.id), (p.company_id as string | null) ?? null]));
    for (const b of batches) {
      const amt = round2(sum.get(String(b.id)) ?? 0); if (!(amt > 0)) continue;
      out.push({
        ref: `pay:${b.id}`, source: "payroll", title: String(b.batch_no ?? "รอบจ่ายเงินเดือน"), party: b.batch_type === "mid_month" ? "เงินเดือน (กลางเดือน)" : "เงินเดือน",
        verb: "ตัดว่าจ่ายแล้ว", amount: -amt, date: String(b.payment_date).slice(0, 10), accountId: null,
        companyId: pco.get(String(b.payroll_period_id ?? "")) ?? null, href: "/payroll/payments", undo: false,
        note: "ยกเลิกสถานะจ่ายเงินเดือนทำที่หน้าจ่ายเงินเดือน",
      });
    }
  }

  for (const r of crRes.data ?? []) {
    if (["cancelled", "void"].includes(String(r.status ?? ""))) continue;
    const amt = num(r.amount); if (!(amt > 0)) continue;
    out.push({
      ref: `cr:${r.id}`, source: "receipt", title: `รับชำระ ${String(r.receipt_no ?? "")}`.trim(), party: String(r.customer_name ?? ""), verb: "ตัดแล้ว",
      amount: amt, date: String(r.receipt_date).slice(0, 10), accountId: guessAccountByDigits(String(r.bank_account ?? ""), accounts),
      companyId: (r.company_id as string | null) ?? null, href: openLink("/receipts", String(r.id)), undo: false,
    });
  }

  // รายการประจำที่ติ๊ก "จ่ายแล้ว/รับแล้ว"
  let doneRaw: unknown = doneRes.data?.sval ?? null;
  if (typeof doneRaw === "string") { try { doneRaw = JSON.parse(doneRaw); } catch { doneRaw = null; } }
  const done = cleanManualDone(doneRaw);
  for (const m of manualRes.data ?? []) {
    const marks = done[String(m.id)]; if (!marks) continue;
    for (const [period, mark] of Object.entries(marks)) {
      if (mark !== "paid") continue;
      const key = period === "once" ? "once" : period;
      if (skipTargets.has(`manual:${m.id}:${key}`)) continue;
      let date = "";
      if (period === "once") date = String(m.once_date ?? "").slice(0, 10);
      else {
        const last = new Date(Date.UTC(+period.slice(0, 4), +period.slice(5, 7), 0)).getUTCDate();
        date = `${period}-${String(Math.min(Math.max(1, num(m.day_of_month) || 1), last)).padStart(2, "0")}`;
      }
      if (!date || date < from || date > to) continue;
      const amt = num(m.amount); if (!(amt > 0)) continue;
      out.push({
        ref: `manual:${m.id}:${key}`, source: "manual", title: String(m.label ?? "รายการประจำ"), party: String(m.label ?? ""), verb: "ติ๊กจ่ายแล้ว",
        amount: m.direction === "in" ? amt : -amt, date, accountId: null, companyId: (m.company_id as string | null) ?? null, href: "/cashflow", undo: true,
      });
    }
  }
  return out;
}

export const LINE_SELECT = "id, file_id, line_no, line_date, description, money_in, money_out, balance";
export function toLine(r: Record<string, unknown>): StatementLine {
  return { id: String(r.id), date: String(r.line_date).slice(0, 10), description: String(r.description ?? ""), money_in: num(r.money_in), money_out: num(r.money_out), balance: r.balance == null ? null : num(r.balance), line_no: num(r.line_no) };
}

export const DECISION_SELECT = "id, statement_line_id, system_ref, system_label, status, override_amount, note, resolution, other_account_id, match_id, resolved_by, resolved_at";
export function toDecision(r: Record<string, unknown>): ReconDecision {
  return {
    id: String(r.id), statement_line_id: (r.statement_line_id as string | null) ?? null, system_ref: (r.system_ref as string | null) ?? null,
    system_label: String(r.system_label ?? ""), status: isReconStatus(r.status) ? r.status : null,
    override_amount: r.override_amount == null ? null : num(r.override_amount), note: String(r.note ?? ""),
    resolution: (r.resolution as ReconResolution | null) ?? null, other_account_id: (r.other_account_id as string | null) ?? null,
    match_id: (r.match_id as string | null) ?? null, resolved_by: (r.resolved_by as string | null) ?? null, resolved_at: (r.resolved_at as string | null) ?? null,
  };
}

export type ReconcileData = { rows: ReconRow[]; summary: ReconSummary; lineCount: number; files: number; account: CompanyBankAccount | null; limits: string[]; unpaired: SystemRecord[] };

/** ผลตรวจของบัญชี + ช่วงวัน (คิดสดทุกครั้ง แล้วทับด้วยการตัดสินของคน) */
export async function buildReconcile(admin: Admin, accountId: string, from: string, to: string): Promise<ReconcileData> {
  const accounts = await loadBankAccounts(admin);
  const account = accounts.find((a) => a.id === accountId) ?? null;
  const [{ data: lineRows }, { data: decRows }, { count: files }] = await Promise.all([
    admin.from("statement_lines").select(LINE_SELECT).eq("account_id", accountId).eq("is_active", true).gte("line_date", from).lte("line_date", to).order("line_date").order("line_no").limit(5000),
    admin.from("reconcile_results").select(DECISION_SELECT).eq("account_id", accountId).eq("is_active", true).limit(5000),
    admin.from("statement_files").select("id", { count: "exact", head: true }).eq("account_id", accountId).eq("status", "active"),
  ]);
  const lines = (lineRows ?? []).map((r) => toLine(r as Record<string, unknown>));
  const lineIds = new Set(lines.map((l) => l.id));
  const decisions = (decRows ?? []).map((r) => toDecision(r as Record<string, unknown>)).filter((d) => !d.statement_line_id || lineIds.has(d.statement_line_id));
  let records = await loadSystemRecords(admin, { from: addDaysISO(from, -DATE_WINDOW), to: addDaysISO(to, DATE_WINDOW) }, accounts);
  // บริษัทไม่ตรงกับบัญชี (ถ้ารู้ทั้งคู่) = ไม่ใช่เงินของบัญชีนี้
  if (account?.company_id) records = records.filter((r) => !r.companyId || r.companyId === account.company_id);
  // รายการที่คนบอกว่า "จ่ายจากบัญชีอื่น" (บัญชีนี้) → ย้ายไปบัญชีที่เลือก
  const { data: moved } = await admin.from("reconcile_results").select("system_ref, account_id, other_account_id").eq("is_active", true).eq("resolution", "other_account").not("system_ref", "is", null).limit(2000);
  const movedTo = new Map((moved ?? []).map((m) => [String(m.system_ref), String(m.other_account_id ?? "")]));
  records = records.map((r) => (movedTo.has(r.ref) ? { ...r, accountId: movedTo.get(r.ref) || null } : r));

  const rows = lines.length ? reconcileRows(lines, records, decisions, { accountId, from, to }) : [];
  const limits: string[] = [];
  if (lines.length && records.some((r) => !r.accountId)) limits.push("รายการจ่าย/รับบางแหล่งในระบบยังไม่ระบุบัญชีธนาคาร (ใบสั่งซื้อ · บัตร · เงินเดือน · รายการประจำ) — ใช้จับคู่ได้ แต่ระบบจะไม่ตั้งว่า \"สเตทเมนต์ไม่มี\" ให้รายการเหล่านี้");
  // รายการในระบบที่ยังไม่ได้จับคู่กับบรรทัดไหน — ให้เลือกตอน "จับคู่กับรายการที่มีอยู่"
  const usedRefs = new Set(rows.filter((r) => r.line && r.system).map((r) => r.system!.ref));
  const unpaired = records.filter((r) => !usedRefs.has(r.ref) && (!r.accountId || r.accountId === accountId)).slice(0, 300);
  return { rows, summary: reconcileSummary(rows, lines), lineCount: lines.length, files: files ?? 0, account, limits, unpaired };
}

/** เขียนการตัดสินของคน (1 แถวต่อบรรทัด หรือต่อรายการในระบบ) + log การแก้ · คืนแถวเดิม/ใหม่ */
export async function saveDecision(
  admin: Admin,
  key: { account_id: string; statement_line_id: string | null; system_ref: string | null },
  patch: Partial<Omit<ReconDecision, "id">> & { diff?: number | null },
  meta: { actor: string | null; action: string; note?: string },
): Promise<{ before: ReconDecision | null; after: ReconDecision | null; error: string }> {
  let q = admin.from("reconcile_results").select(DECISION_SELECT).eq("account_id", key.account_id).eq("is_active", true);
  q = key.statement_line_id ? q.eq("statement_line_id", key.statement_line_id) : q.is("statement_line_id", null).eq("system_ref", key.system_ref ?? "");
  const { data: cur } = await q.maybeSingle();
  const before = cur ? toDecision(cur as Record<string, unknown>) : null;
  const now = new Date().toISOString();
  const write: Record<string, unknown> = { ...patch, updated_by: meta.actor, updated_at: now };
  if (patch.resolution !== undefined || patch.status !== undefined) { write.resolved_by = meta.actor; write.resolved_at = now; }
  let res;
  if (before) res = await admin.from("reconcile_results").update(write).eq("id", before.id).select(DECISION_SELECT).single();
  else res = await admin.from("reconcile_results").insert({ ...key, ...write, created_by: meta.actor }).select(DECISION_SELECT).single();
  if (res.error) return { before, after: null, error: "บันทึกผลตรวจไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const after = toDecision(res.data as Record<string, unknown>);
  await admin.from("reconcile_edit_log").insert({
    result_id: after.id, account_id: key.account_id, statement_line_id: key.statement_line_id, system_ref: key.system_ref,
    action: meta.action, before, after, note: meta.note ?? "", actor: meta.actor,
  });
  return { before, after, error: "" };
}

/** ล้างการตัดสิน (ย้อนกลับ) — ลบแบบเก็บไว้ (is_active false) + log */
export async function clearDecision(admin: Admin, id: string, actor: string | null): Promise<{ before: ReconDecision | null; error: string }> {
  const { data } = await admin.from("reconcile_results").select(`${DECISION_SELECT}, account_id`).eq("id", id).eq("is_active", true).maybeSingle();
  if (!data) return { before: null, error: "ไม่พบการแก้ไขนี้ (อาจย้อนกลับไปแล้ว)" };
  const before = toDecision(data as Record<string, unknown>);
  const { error } = await admin.from("reconcile_results").update({ is_active: false, updated_by: actor, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return { before, error: "ย้อนกลับไม่สำเร็จ" };
  await admin.from("reconcile_edit_log").insert({ result_id: id, account_id: (data as { account_id: string }).account_id, statement_line_id: before.statement_line_id, system_ref: before.system_ref, action: "clear", before, after: null, actor });
  return { before, error: "" };
}
