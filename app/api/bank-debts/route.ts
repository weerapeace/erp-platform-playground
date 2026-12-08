/**
 * GET /api/bank-debts — ทะเบียนหนี้ภาพรวม (หน้า "หนี้" /bank-debts)
 *   หมวดในหน้า (category): เงินกู้ธนาคาร/สถาบัน · เงินกู้คนรู้จัก (loan_contracts.lender_category) · OD · บัตร
 *   checks = "ข้อมูลที่ควรตรวจ" (สเปก 7.7) แยกจากป้ายสถานะ (flags) — ใช้ทั้งกล่อง "ต้องจัดการก่อน" และ "ควรตรวจ" ใน drawer
 *
 * รวมหนี้ 3 ชนิดให้เป็น "รายการหนี้ 1 บรรทัด" หน้าตาเดียวกัน (DebtItem):
 *   • เงินกู้        ← loan_contracts (ยอดคงเหลือ/ค่างวด/งวดถัดไป/ปรับโครงสร้าง มาจากระบบเงินกู้เดิม)
 *   • วงเงิน OD      ← od_facilities
 *   • บัตรเครดิต ฯลฯ ← debt_cards (ยอดตามใบแจ้งยอด − จ่ายแล้ว)
 * ไม่มีตารางหนี้ใหม่ — หน้านี้เป็นแค่ "หน้าครอบ" ของเดิม แก้ที่โมดูลไหน ที่นี่เห็นทันที
 * สิทธิ์: loan_contracts.view
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export type DebtKind = "loan" | "od" | "card";
/** bank = เงินกู้ธนาคาร/สถาบัน · person = เงินกู้คนรู้จัก · od · card */
export type DebtCategory = "bank" | "person" | "od" | "card";
export type DebtItem = {
  id: string;
  kind: DebtKind;
  /** module key ของ MasterRecordDrawer */
  module: "loan-contracts" | "od-facilities" | "debt-cards";
  code: string;
  name: string;
  lender: string;
  product: string;
  owner_type: string;          // company | person
  company_id: string | null;
  company_name: string;
  /** ยอดหนี้คงเหลือ (เงินกู้ = เงินต้นคงเหลือ · OD = ใช้ไป · บัตร = ยอดแจ้ง − จ่ายแล้ว) */
  outstanding: number;
  /** วงเงิน (OD / บัตร) */
  limit: number | null;
  /** ต้องจ่ายต่อเดือน (ประมาณ) */
  monthly: number;
  rate: number | null;
  next_due_date: string | null;
  next_due_amount: number;
  /** ความคืบหน้า 0-100 (เงินกู้: ผ่อนไปแล้วกี่ % ของเงินต้น · OD/บัตร: ใช้ไปกี่ % ของวงเงิน) */
  progress: number | null;
  progress_label: string;
  has_schedule: boolean;
  /** กู้ก้อนเดียวคืนทีเดียว (ตารางผ่อน 1 งวด) — ไม่มี "ต่อเดือน" */
  lump_sum: boolean;
  restructure_count: number;
  lifecycle: string;
  /** ป้ายสถานะที่หน้าจอโชว์ — บอกว่า "ต้องทำอะไรต่อ" */
  flags: { key: string; label: string; tone: "good" | "warn" | "bad" | "grey" | "od" }[];
  end_date: string | null;
  note: string;
  /** หมวดในหน้า "หนี้อยู่ที่ไหนบ้าง" */
  category: DebtCategory;
  /** ข้อมูลที่ควรตรวจ/แก้ (สเปก 7.7) — key: card_stale · vehicle_no_monthly · stale_due · od_interest_mismatch · no_company */
  checks: { key: string; label: string }[];
  /** บัตร: วันที่ใบแจ้งยอดล่าสุด */
  statement_date: string | null;
  /** ยอดต่อเดือนมาจากไหน: schedule/history/interest (ระบบประมาณ) · stated (ตามสัญญาที่กรอกเอง) · "" */
  monthly_source: string;
  /** รูปแบบการปรับโครงสร้างที่เคยบันทึก (ไม่ซ้ำ) */
  restructure_kinds: string[];
  /** กล่อง "ในหน้ากระแสเงินสด" (สเปกข้อ 7.6) — ก้อนนี้ถูกนับในหน้า /cashflow หรือยัง และเพราะอะไร (ตรรกะเดียวกับ lib/cashflow-server) */
  cashflow: CashflowStatus;
};
export type CashflowStatus = {
  counted: boolean;
  tone: "good" | "warn" | "bad" | "grey";
  title: string;
  detail: string;
  /** สิ่งที่ควรทำต่อ (ไม่มี = ไม่ต้องทำอะไร) */
  fix?: "import_schedule" | "record_payment" | "import_statement" | "new_statement";
};

const num = (v: unknown): number => { const n = Number(v); return isFinite(n) ? n : 0; };
const todayISO = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10); // เวลาไทย

const LOAN_TYPE: Record<string, string> = {
  term: "เงินกู้มีกำหนดระยะเวลา", revolving: "วงเงินหมุนเวียน", leasing: "ลีสซิ่ง / เช่าซื้อ", director: "เงินกู้กรรมการ",
  vehicle: "สินเชื่อรถ / จำนำทะเบียน", machine: "สินเชื่อเครื่องจักร", short_term: "เงินกู้ระยะสั้น",
};
const CARD_KIND: Record<string, string> = { credit_card: "บัตรเครดิต", cash_plus: "บัตรกดเงินสด / Cash Plus", revolving: "วงเงินหมุนเวียน", other: "หนี้อื่น (ยืมบุคคล / ค้างจ่ายอื่น)" };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_contracts.view");
  if (denied) return denied;

  const db = supabaseAdmin();
  const today = todayISO();
  const [loansRes, odRes, cardsRes, compRes] = await Promise.all([
    db.from("loan_contracts")
      .select("id, loan_code, loan_name, lender_name, loan_type, contract_no, lifecycle_status, repayment_health, owner_type, company_id, interest_rate, outstanding_principal, contracted_principal, approved_limit, principal_paid_amount, estimated_monthly_payment, monthly_estimate_source, next_due_date, next_due_amount, total_installment_count, paid_installment_count, restructure_count, last_restructure_date, end_date, lump_sum_due_date, note, lender_category, stated_monthly_payment")
      .eq("is_active", true).limit(500),
    db.from("od_facilities")
      .select("id, od_code, lender_name, bank_account, lifecycle_status, owner_type, company_id, interest_rate, limit_amount, current_used_amount, available_limit, utilization_percent, estimated_interest_this_month, expiry_date, review_date, note")
      .eq("is_active", true).limit(200),
    db.from("debt_cards")
      .select("id, card_name, lender_name, card_kind, card_no, owner_type, company_id, credit_limit, interest_rate, statement_date, statement_balance, minimum_due, due_date, paid_amount, paid_date, status, note")
      .eq("is_active", true).limit(200),
    db.from("companies").select("id, name, company_code").limit(50),
  ]);
  // งวดที่ยังไม่จ่ายของตารางผ่อน "เวอร์ชันที่ใช้อยู่" (= ที่หน้ากระแสเงินสดนับ) · ยอด OD ล่าสุดมาจากสเตทเมนต์วันไหน
  const [verRes, odBalRes] = await Promise.all([
    db.from("loan_schedule_versions").select("id, loan_contract_id").eq("status", "active").limit(2000),
    db.from("od_daily_balances").select("od_facility_id, balance_date").eq("is_active", true).order("balance_date", { ascending: false }).limit(400),
  ]);
  const activeVer = (verRes.data ?? []).map((v) => String(v.id));
  const instRes = activeVer.length
    ? await db.from("loan_installments").select("loan_contract_id, due_date, total_due, total_paid, payment_status")
        .in("schedule_version_id", activeVer).eq("is_active", true).limit(10000)
    : { data: [] as Record<string, unknown>[], error: null };
  const instBy = new Map<string, { rows: number; open: number; openAmt: number; overdue: number; next: string | null }>();
  for (const i of instRes.data ?? []) {
    const k = String(i.loan_contract_id);
    const g = instBy.get(k) ?? { rows: 0, open: 0, openAmt: 0, overdue: 0, next: null };
    g.rows++;
    const left = num(i.total_due) - num(i.total_paid);
    if (String(i.payment_status ?? "") !== "paid" && left > 0) {
      g.open++; g.openAmt += left;
      const d = String(i.due_date ?? "").slice(0, 10);
      if (d && d < today) g.overdue++;
      if (d && d >= today && (!g.next || d < g.next)) g.next = d;
    }
    instBy.set(k, g);
  }
  const odLastDate = new Map<string, string>();
  for (const b of odBalRes.data ?? []) { const k = String(b.od_facility_id); if (!odLastDate.has(k)) odLastDate.set(k, String(b.balance_date)); }
  const firstErr = loansRes.error ?? odRes.error ?? cardsRes.error ?? compRes.error;
  if (firstErr) {
    console.error("[bank-debts]", firstErr.message);
    return NextResponse.json({ data: null, error: "โหลดข้อมูลหนี้ไม่สำเร็จ" }, { status: 500 });
  }

  const companies = (compRes.data ?? []).map((c) => ({ id: String(c.id), name: String(c.name ?? ""), code: String(c.company_code ?? "") }));
  const compName = (id: unknown) => companies.find((c) => c.id === String(id ?? ""))?.name ?? "";
  const items: DebtItem[] = [];

  // ---- เงินกู้ ----
  for (const c of loansRes.data ?? []) {
    const status = String(c.lifecycle_status ?? "");
    if (["closed", "cancelled"].includes(status)) continue;
    const outstanding = num(c.outstanding_principal);
    const base = num(c.contracted_principal) > 0 ? num(c.contracted_principal) : num(c.approved_limit);
    const paidPri = num(c.principal_paid_amount);
    const totalN = num(c.total_installment_count), paidN = num(c.paid_installment_count);
    const hasSchedule = totalN > 0;
    const lumpSum = totalN === 1 || String(c.monthly_estimate_source ?? "") === "lump_sum";
    const nextDue = c.next_due_date ? String(c.next_due_date) : (c.lump_sum_due_date ? String(c.lump_sum_due_date) : null);
    const flags: DebtItem["flags"] = [];
    if (status === "draft") flags.push({ key: "draft", label: "ร่าง", tone: "grey" });
    if (outstanding < 0) flags.push({ key: "bad_balance", label: "ยอดคงเหลือผิด", tone: "bad" });
    if (String(c.repayment_health) === "overdue" || String(c.repayment_health) === "defaulted" || (nextDue && nextDue < today))
      flags.push({ key: "overdue", label: "เกินกำหนด", tone: "bad" });
    else if (nextDue && nextDue <= addDays(today, 7)) flags.push({ key: "due_soon", label: "ใกล้ครบกำหนด", tone: "warn" });
    if (!hasSchedule && outstanding > 0) flags.push({ key: "no_schedule", label: "ขาดตารางผ่อน", tone: "warn" });
    if (num(c.restructure_count) > 0) flags.push({ key: "restructured", label: `ปรับโครงสร้าง ${num(c.restructure_count)} ครั้ง`, tone: "od" });
    if (flags.length === 0) flags.push({ key: "ok", label: "ปกติ", tone: "good" });

    // ยอดต่อเดือน: ระบบประมาณ (ตารางผ่อน/ประวัติ/ดอก) ก่อน · ไม่มี → ยอดตามสัญญาที่กรอกเอง
    const est = num(c.estimated_monthly_payment), stated = num(c.stated_monthly_payment);
    const monthly = lumpSum ? 0 : est > 0 ? est : stated;
    const monthlySrc = lumpSum ? "lump_sum" : est > 0 ? String(c.monthly_estimate_source ?? "") : stated > 0 ? "stated" : "";
    const checks: DebtItem["checks"] = [];
    const isVehicle = ["vehicle", "leasing"].includes(String(c.loan_type ?? ""));
    if (isVehicle && !lumpSum && monthly <= 0 && outstanding > 0)
      checks.push({ key: "vehicle_no_monthly", label: "สินเชื่อรถยังไม่มียอดต่อเดือน — กรอก \"ยอดผ่อนต่อเดือน (ตามสัญญา)\" หรือนำเข้าตารางผ่อน" });
    if (nextDue && nextDue < addDays(today, -90))
      checks.push({ key: "stale_due", label: `งวดค้างนานผิดปกติ (งวดถัดไป ${thd(nextDue)} เลยมา ${daysAgo(today, nextDue)} วัน) ตรวจว่าจ่ายแล้วแต่ยังไม่บันทึก` });
    if (!c.company_id) checks.push({ key: "no_company", label: "ยังไม่ใส่บริษัท" });

    items.push({
      category: String(c.lender_category ?? "") === "person" ? "person" : "bank",
      checks, statement_date: null, monthly_source: monthlySrc, restructure_kinds: [],
      id: String(c.id), kind: "loan", module: "loan-contracts",
      code: String(c.loan_code ?? ""), name: String(c.loan_name ?? ""), lender: String(c.lender_name ?? "ไม่ระบุผู้ให้กู้"),
      product: LOAN_TYPE[String(c.loan_type)] ?? String(c.loan_type ?? ""),
      owner_type: String(c.owner_type ?? "company"), company_id: c.company_id ? String(c.company_id) : null, company_name: compName(c.company_id),
      outstanding, limit: num(c.approved_limit) > 0 ? num(c.approved_limit) : null,
      monthly, rate: c.interest_rate == null ? null : num(c.interest_rate),
      next_due_date: nextDue, next_due_amount: num(c.next_due_amount),
      progress: base > 0 ? Math.max(0, Math.min(100, Math.round((paidPri / base) * 100))) : null,
      progress_label: lumpSum ? "ชำระทั้งหมดครั้งเดียว" : hasSchedule ? `ผ่อนแล้ว ${paidN}/${totalN} งวด` : (base > 0 ? `ผ่อนแล้ว ${Math.round((paidPri / base) * 100)}% ของ ${fmtM(base)}` : ""),
      has_schedule: hasSchedule, lump_sum: lumpSum, restructure_count: num(c.restructure_count), lifecycle: status,
      flags, end_date: c.end_date ? String(c.end_date) : null, note: String(c.note ?? ""),
      cashflow: loanCashflow(instBy.get(String(c.id)), num(c.estimated_monthly_payment), String(c.monthly_estimate_source ?? ""), outstanding),
    });
  }

  // ---- OD ----
  for (const o of odRes.data ?? []) {
    const status = String(o.lifecycle_status ?? "");
    if (["closed", "cancelled"].includes(status)) continue;
    const used = num(o.current_used_amount), limit = num(o.limit_amount);
    const util = limit > 0 ? Math.round((used / limit) * 100) : 0;
    const flags: DebtItem["flags"] = [{ key: "od", label: "OD", tone: "od" }];
    if (util >= 90) flags.push({ key: "near_limit", label: "ใกล้เต็มวงเงิน", tone: "warn" });
    if (o.expiry_date && String(o.expiry_date) < today) flags.push({ key: "expired", label: "เลยวันต่ออายุ", tone: "bad" });
    else if (o.expiry_date && String(o.expiry_date) <= addDays(today, 30)) flags.push({ key: "renew_soon", label: "ใกล้ต่ออายุ", tone: "warn" });
    if (flags.length === 1) flags.push({ key: "ok", label: "ปกติ", tone: "good" });
    const odChecks: DebtItem["checks"] = [];
    // ดอกเบี้ยเดือนนี้ในระบบ vs อัตรา×ยอดใช้ (ประมาณ 1 เดือน) — ต่างเกิน 30% = ควรตรวจวิธีคิด
    const odInt = num(o.estimated_interest_this_month), odRate = num(o.interest_rate);
    const expectInt = used > 0 && odRate > 0 ? used * odRate / 100 / 12 : 0;
    if (expectInt > 0 && Math.abs(odInt - expectInt) / expectInt > 0.3)
      odChecks.push({ key: "od_interest_mismatch", label: `ดอกเบี้ยเดือนนี้ในระบบ ${B(odInt)} แต่ ${odRate}%/ปี ของยอดใช้ ${fmtM(used)} ≈ ${B(expectInt)} — ตรวจวิธีคิด / วันที่ของยอดสเตทเมนต์` });
    if (!o.company_id) odChecks.push({ key: "no_company", label: "ยังไม่ใส่บริษัท" });
    items.push({
      category: "od", checks: odChecks, statement_date: null, monthly_source: "", restructure_kinds: [],
      id: String(o.id), kind: "od", module: "od-facilities",
      code: String(o.od_code ?? ""), name: `วงเงิน OD${o.bank_account ? ` (บัญชี ${String(o.bank_account)})` : ""}`, lender: String(o.lender_name ?? "ไม่ระบุธนาคาร"),
      product: "วงเงินเบิกเกินบัญชี (OD)",
      owner_type: String(o.owner_type ?? "company"), company_id: o.company_id ? String(o.company_id) : null, company_name: compName(o.company_id),
      outstanding: used, limit, monthly: num(o.estimated_interest_this_month), rate: o.interest_rate == null ? null : num(o.interest_rate),
      next_due_date: null, next_due_amount: 0,
      progress: util, progress_label: `ใช้ไป ${util}% ของวงเงิน · เหลือ ${fmtM(Math.max(0, limit - used))}`,
      has_schedule: false, lump_sum: false, restructure_count: 0, lifecycle: status, flags,
      end_date: o.expiry_date ? String(o.expiry_date) : null, note: String(o.note ?? ""),
      cashflow: odCashflow(num(o.estimated_interest_this_month), odLastDate.get(String(o.id)) ?? null, today),
    });
  }

  // ---- บัตรเครดิต / วงเงินหมุนเวียน ----
  for (const k of cardsRes.data ?? []) {
    const bal = num(k.statement_balance), paid = num(k.paid_amount), limit = num(k.credit_limit);
    const outstanding = Math.max(0, bal - paid);
    const status = String(k.status ?? "unpaid");
    const due = k.due_date ? String(k.due_date) : null;
    const flags: DebtItem["flags"] = [];
    if (status === "paid") flags.push({ key: "paid", label: "จ่ายรอบนี้แล้ว", tone: "good" });
    else if (due && due < today) flags.push({ key: "overdue", label: "เกินกำหนด", tone: "bad" });
    else if (due && due <= addDays(today, 7)) flags.push({ key: "due_soon", label: "ใกล้ครบกำหนด", tone: "warn" });
    else flags.push({ key: "unpaid", label: status === "partial" ? "จ่ายบางส่วน" : "รอจ่าย", tone: "warn" });
    if (limit > 0 && bal / limit >= 0.9) flags.push({ key: "near_limit", label: "ใกล้เต็มวงเงิน", tone: "warn" });
    const stmt = k.statement_date ? String(k.statement_date).slice(0, 10) : null;
    const cardChecks: DebtItem["checks"] = [];
    // ใบแจ้งยอดเก่ากว่า 1 เดือน = ยังไม่อัปเดตรอบล่าสุด (บัตรออกใบแจ้งยอดทุกเดือน)
    if (stmt && stmt < addMonths(today, -1))
      cardChecks.push({ key: "card_stale", label: `ใบแจ้งยอดล่าสุด ${thd(stmt)} เก่ากว่า 1 เดือน — แก้ยอด/วันครบกำหนดตามใบแจ้งยอดรอบล่าสุด` });
    if (!k.company_id) cardChecks.push({ key: "no_company", label: "ยังไม่ใส่บริษัท" });
    items.push({
      category: "card", checks: cardChecks, statement_date: stmt, monthly_source: "", restructure_kinds: [],
      id: String(k.id), kind: "card", module: "debt-cards",
      code: String(k.card_no ?? ""), name: String(k.card_name ?? ""), lender: String(k.lender_name ?? "ไม่ระบุผู้ออกบัตร"),
      product: CARD_KIND[String(k.card_kind)] ?? String(k.card_kind ?? ""),
      owner_type: String(k.owner_type ?? "company"), company_id: k.company_id ? String(k.company_id) : null, company_name: compName(k.company_id),
      outstanding, limit: limit > 0 ? limit : null,
      monthly: status === "paid" ? 0 : (num(k.minimum_due) > 0 ? num(k.minimum_due) : outstanding),
      rate: k.interest_rate == null ? null : num(k.interest_rate),
      next_due_date: status === "paid" ? null : due, next_due_amount: status === "paid" ? 0 : outstanding,
      progress: limit > 0 ? Math.max(0, Math.min(100, Math.round((bal / limit) * 100))) : null,
      progress_label: limit > 0 ? `ใช้ไป ${Math.round((bal / limit) * 100)}% ของวงเงิน${k.statement_date ? ` · ใบแจ้งยอด ${String(k.statement_date)}` : ""}` : (k.statement_date ? `ใบแจ้งยอด ${String(k.statement_date)}` : ""),
      has_schedule: false, lump_sum: false, restructure_count: 0, lifecycle: status, flags,
      end_date: null, note: String(k.note ?? ""),
      cashflow: cardCashflow(status, due, outstanding, k.statement_date ? String(k.statement_date) : null, today),
    });
  }

  // ก้อนที่กำลังเจรจา/ปรับโครงสร้าง (สเปก 7.3 · ตาราง debt_restructures) → ป้ายนำหน้า
  const { data: neg } = await db.from("debt_restructures").select("debt_id, status, restructure_kind").in("status", ["negotiating", "applied"]).eq("is_active", true).limit(2000);
  const negSet = new Set((neg ?? []).filter((r) => r.status === "negotiating").map((r) => String(r.debt_id)));
  const kindsBy = new Map<string, Set<string>>();
  for (const r of neg ?? []) {
    if (!r.restructure_kind) continue;
    const k = String(r.debt_id);
    if (!kindsBy.has(k)) kindsBy.set(k, new Set());
    kindsBy.get(k)!.add(String(r.restructure_kind));
  }
  for (const it of items) {
    it.restructure_kinds = [...(kindsBy.get(it.id) ?? [])];
    if (!negSet.has(it.id)) continue;
    it.flags = [{ key: "negotiating", label: "กำลังเจรจา", tone: "warn" }, ...it.flags.filter((f) => f.key !== "ok")];
  }
  return NextResponse.json({ data: { as_of: today, companies, items }, error: null });
}

const B = (n: number) => "฿" + Math.round(n).toLocaleString("th-TH");
const thd = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit", timeZone: "UTC" }); };

/** เงินกู้: กระแสเงินสดนับ "งวดที่ยังไม่จ่าย" ของตารางผ่อนเวอร์ชันที่ใช้อยู่เท่านั้น */
function loanCashflow(g: { rows: number; open: number; openAmt: number; overdue: number; next: string | null } | undefined, monthly: number, src: string, outstanding: number): CashflowStatus {
  if (!g || g.rows === 0) {
    if (outstanding <= 0) return { counted: false, tone: "grey", title: "ไม่นับ", detail: "ไม่มียอดคงเหลือ" };
    return {
      counted: false, tone: "warn", title: "ยังไม่นับ",
      detail: "เพราะยังไม่มีตารางผ่อน" + (monthly > 0 ? ` — ยอดต่อเดือน ${B(monthly)} เป็นแค่การประมาณ${src === "interest" ? " (คิดจากดอกเบี้ยอย่างเดียว)" : src === "history" ? " (จากประวัติที่จ่าย)" : ""} ไม่ได้ไหลเข้ากระแสเงินสด` : ""),
      fix: "import_schedule",
    };
  }
  if (g.open === 0) return { counted: false, tone: "good", title: "ไม่มีงวดค้าง", detail: `ตารางผ่อน ${g.rows} งวด จ่ายครบตามที่บันทึกแล้ว` };
  const parts = [`นับ ${g.open} งวดที่ยังไม่จ่าย รวม ${B(g.openAmt)}`];
  if (g.next) parts.push(`งวดถัดไป ${thd(g.next)}`);
  if (g.overdue > 0) {
    parts.push(`มี ${g.overdue} งวดเลยกำหนดที่ยังไม่ถูกตัด — ถ้าจ่ายแล้วให้บันทึกการจ่าย (หรือกด "ตัดยอดให้ตรง" ในหน้ากระแสเงินสด)`);
    return { counted: true, tone: "bad", title: "นับแล้ว · มีงวดค้าง", detail: parts.join(" · "), fix: "record_payment" };
  }
  return { counted: true, tone: "good", title: "นับแล้ว", detail: parts.join(" · ") };
}

/** OD: นับเฉพาะ "ดอกเบี้ยประมาณเดือนนี้" (ยอดใช้ไปไม่ใช่เงินออก) — ดอกคิดจากยอดสเตทเมนต์ล่าสุด */
function odCashflow(interest: number, lastDate: string | null, today: string): CashflowStatus {
  const stale = !lastDate || lastDate < addDays(today, -35);
  const src = lastDate ? `ยอดล่าสุดจากสเตทเมนต์ ${thd(lastDate)}` : "ยังไม่เคยนำเข้าสเตทเมนต์";
  if (interest <= 0) return { counted: false, tone: "warn", title: "ยังไม่นับ", detail: `ดอกเบี้ยเดือนนี้เป็น 0 · ${src}`, fix: "import_statement" };
  if (stale) return { counted: true, tone: "warn", title: "นับแล้ว · ข้อมูลเก่า", detail: `นับดอกเบี้ยประมาณ ${B(interest)}/เดือน แต่${src} — นำเข้าสเตทเมนต์ใหม่เพื่อให้ยอดใช้และดอกถูก`, fix: "import_statement" };
  return { counted: true, tone: "good", title: "นับแล้ว", detail: `นับดอกเบี้ยประมาณ ${B(interest)}/เดือน · ${src}` };
}

/** บัตร: นับ "ยอดใบแจ้งยอด − จ่ายแล้ว" ที่วันครบกำหนด (ยังไม่จ่ายครบ + มีวันครบกำหนด) */
function cardCashflow(status: string, due: string | null, outstanding: number, stmt: string | null, today: string): CashflowStatus {
  if (status === "paid" || outstanding <= 0) return { counted: false, tone: "good", title: "ไม่นับ", detail: "จ่ายรอบนี้ครบแล้ว — มีใบแจ้งยอดใหม่ให้แก้ยอด/วันครบกำหนด", fix: "new_statement" };
  if (!due) return { counted: false, tone: "warn", title: "ยังไม่นับ", detail: "เพราะยังไม่มีวันครบกำหนด", fix: "new_statement" };
  const old = stmt && stmt < addDays(today, -45);
  return {
    counted: true, tone: old || due < today ? "warn" : "good", title: old ? "นับแล้ว · ใบแจ้งยอดเก่า" : "นับแล้ว",
    detail: `นับยอดค้าง ${B(outstanding)} วันครบ ${thd(due)}` + (old ? ` · ใบแจ้งยอดล่าสุด ${thd(stmt!)} — ถ้ามีรอบใหม่ให้แก้ยอดตามใบใหม่` : due < today ? " · เลยกำหนดแล้ว ถ้าจ่ายแล้วกรอกช่อง จ่ายแล้ว" : ""),
    fix: old || due < today ? "new_statement" : undefined,
  };
}

function addDays(iso: string, d: number): string {
  const [y, m, dd] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, dd + d)).toISOString().slice(0, 10);
}
/** เลื่อนเดือนแบบปฏิทิน (วันที่เกินสิ้นเดือน = วันสุดท้ายของเดือนนั้น) · คิดเป็น UTC กันวันเลื่อน */
function addMonths(iso: string, m: number): string {
  const [y, mo, d] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(y, mo - 1 + m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, mo - 1 + m, Math.min(d, last))).toISOString().slice(0, 10);
}
function daysAgo(today: string, iso: string): number {
  const t = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const d = Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  return Math.round((t - d) / 86400000);
}
function fmtM(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)} ล้าน`;
  return n.toLocaleString("th-TH", { maximumFractionDigits: 0 });
}
