/**
 * คิดกระแสเงินสด (ฝั่งเซิร์ฟเวอร์) — ใช้ร่วม: GET /api/cashflow (หน้าเว็บ) · /api/cron/cashflow-alert (เตือนเงินจะขาดทุกเช้า)
 * ย้ายมาจาก app/api/cashflow/route.ts 2026-11-03 (ไฟล์ route export ได้แค่ handler) — เนื้อในเหมือนเดิมทุกบรรทัด
 * รายละเอียดแหล่งข้อมูล + กับดักข้อมูลจริง ดูหัวไฟล์ app/api/cashflow/route.ts และ docs/cashflow.md
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { computeDueDate, formatCreditTerm, resolveSalesCreditTerm } from "@/lib/credit-term";
import { loadCreditGroups } from "@/lib/credit-groups-server";
import { dueLeft } from "@/lib/receipts";
import { openLink } from "@/lib/open-link";
import { SO_ACTIVE_STATUSES } from "@/lib/so-status";
import { MANUAL_DONE_KEY, cleanManualDone, manualDoneMark } from "@/lib/cashflow-manual-done";
import {
  addDaysISO, dayOfMonthISO, endOfMonthISO, manualDateInMonth, manualScheduleLabel, monthsBetween, todayISO,
  type CashflowEvent,
} from "@/lib/cashflow";
import type { CompanyRef } from "@/lib/company-filter";
import { daysUntil, monthlyTHB, nextRenewal, toTHB, yearlyTHB, type Currency, type SubSettings, type Subscription } from "@/lib/subscriptions";
import {
  BASE_SOURCES, SOURCE_MAP_KEY, SOURCE_REQUESTS_KEY, applySourceMap, buildSourceRows, cleanSourceMap, cleanSourceRequests,
  renewalDatesBetween, shopOrderSources, type SourceRequest, type SourceRow,
} from "@/lib/cashflow-sources";

type Admin = ReturnType<typeof supabaseAdmin>;

/** ชื่อสกุลเงินหยวนที่เจอในข้อมูลจริง — สะกดต่างกันแต่หมายถึงอย่างเดียวกัน */
const RMB_CODES = new Set(["RMB", "YUAN", "CNY"]);
/** เรตสำรอง ถ้าหาเรตล่าสุดจากบิลจีนไม่เจอเลย */
const RMB_RATE_FALLBACK = 5;

export type CashflowWarning = { code: string; message: string; count?: number; href?: string };

export type CashflowMeta = {
  rmbRate: number;
  rmbRateSource: string;
  customerDefaultDays: number;
  supplierDefaultDays: number;
  openingBalance: number;
  openingAsOf: string | null;
  openingAccounts: { id: string; label: string; amount: number; as_of_date: string; company_id: string | null }[];
  /** บริษัทในกลุ่ม (เรียงตามทะเบียน) — ใช้ทำปุ่มสลับบริษัท + สีป้ายบนการ์ด */
  companies: CompanyRef[];
  warnings: CashflowWarning[];
  /** ที่มาของเงินเข้า-ออก (หน้าตั้งค่า) — ยอดดิบในช่วงนี้ + ที่เลือก · events ข้างบนกรอง/กลับทิศตามนี้แล้ว (lib/cashflow-sources) */
  sources: SourceRow[];
  /** คำขอเพิ่มที่มาของเงินที่ยังรอคนทำระบบ */
  sourceRequests: SourceRequest[];
  /**
   * แถบ "รายจ่ายประจำ · App Subscription" (สเปกการเงินข้อ 1.5) — สูตรเดียวกับการ์ดสรุปหน้า /subscriptions
   * (รายการงานทั้งหมด ไม่รวมส่วนตัว · ต่อเดือน/ต่อปีจากรายการที่เปิดอยู่ · ใกล้ต่ออายุ = ภายใน 30 วัน)
   */
  subscriptionSummary: SubscriptionSummary;
};

export type SubscriptionSummary = { monthly: number; yearly: number; activeCount: number; total: number; renewing: number };

export type CashflowApiData = { from: string; to: string; events: CashflowEvent[]; meta: CashflowMeta };

const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

export type CashflowQuery = {
  from: string;
  to: string;
  /** เงินเข้านับจากอะไร: so = ใบขายยืนยันแล้ว · billing = ใบวางบิล · both = ทั้งสอง (ตัดใบขายที่วางบิลแล้วออก ไม่ให้ซ้ำ) */
  incomeBasis: "so" | "billing" | "both";
  customerDefaultDays: number;
  supplierDefaultDays: number;
  /** เรตหยวนที่ผู้ใช้ตั้งเอง (0 = ใช้เรตบิลจีนล่าสุด) */
  rmbRateParam: number;
};

/** รวมเงินเข้า-ออกทุกแหล่งเป็นรายการเงิน + ข้อมูลประกอบ (ยอดตั้งต้น · บริษัท · คำเตือน) — อ่านอย่างเดียว */
export async function loadCashflow(db: Admin, q: CashflowQuery): Promise<CashflowApiData> {
  const today = todayISO();
  const { from, to, incomeBasis, customerDefaultDays, supplierDefaultDays, rmbRateParam } = q;
  const events: CashflowEvent[] = [];
  const warnings: CashflowWarning[] = [];

  // ------------------------------------------------------------
  // ข้อมูลตั้งต้นที่ใช้ร่วมกัน — คู่ค้า (เครดิต) + เรตหยวน + ยอดเงินตั้งต้น
  // ------------------------------------------------------------
  const [partnersRes, chinaRateRes, openingRes, companiesRes, creditGroups] = await Promise.all([
    db.from("partners_v2").select("id, display_name, name_th, code, payment_terms_days, sales_credit_term, purchase_credit_term").limit(5000),
    db.from("china_bills").select("rate, bill_date").not("rate", "is", null).order("bill_date", { ascending: false }).limit(1),
    db.from("cashflow_opening_balances").select("id, label, amount, as_of_date, company_id").eq("is_active", true).order("sort_order").limit(200),
    db.from("companies").select("id, company_code, name, is_default, status, sort_order").order("sort_order").limit(100),
    loadCreditGroups(db),   // เครดิตกลุ่มแบรนด์ (สาขาไม่ได้ตั้งเอง = ใช้ของกลุ่ม)
  ]);

  // ทะเบียนบริษัท — เก็บทุกบริษัทไว้ก่อน (รวมที่ปิดใช้งาน) เผื่อเอกสารเก่ายังอ้างถึง · ส่งออกเฉพาะที่ใช้อยู่ + ที่มีรายการจริง
  type CompanyRow = { id: string; company_code: string | null; name: string | null; is_default: boolean | null; status: string | null };
  const allCompanies = ((companiesRes.data ?? []) as CompanyRow[]).map((c) => ({
    ref: { id: String(c.id), code: String(c.company_code ?? ""), name: String(c.name ?? c.company_code ?? ""), isDefault: !!c.is_default } as CompanyRef,
    active: (c.status ?? "active") !== "inactive",
  }));
  const knownCompany = new Set(allCompanies.map((c) => c.ref.id));
  /** id บริษัทที่ใช้ได้ — ค่าที่ไม่อยู่ในทะเบียนถือว่า "ยังไม่ระบุ" (ห้ามเดาเป็นบริษัทตั้งต้น) */
  const co = (id: unknown): string | null => (id && knownCompany.has(String(id)) ? String(id) : null);

  type PartnerRow = {
    id: string; display_name: string | null; name_th: string | null; code: string | null;
    payment_terms_days: number | null; sales_credit_term: string | null; purchase_credit_term: string | null;
  };
  const partners = new Map<string, PartnerRow>();
  for (const p of (partnersRes.data ?? []) as PartnerRow[]) partners.set(p.id, p);
  const partnerName = (id: string | null | undefined, fallback: string) =>
    (id && (partners.get(id)?.display_name || partners.get(id)?.name_th)) || fallback || "ไม่ระบุ";

  const latestChinaRate = num((chinaRateRes.data ?? [])[0]?.rate);
  const rmbRate = rmbRateParam > 0 ? rmbRateParam : latestChinaRate > 0 ? latestChinaRate : RMB_RATE_FALLBACK;
  const rmbRateSource =
    rmbRateParam > 0 ? "ผู้ใช้กรอกเอง"
      : latestChinaRate > 0 ? `เรตล่าสุดจากบิลโอนเงินจีน (${latestChinaRate})`
        : `ค่าสำรองของระบบ (${RMB_RATE_FALLBACK}) — ยังไม่มีบิลจีนที่ระบุเรต`;

  const openingAccounts = (openingRes.data ?? []).map((r) => ({
    id: String(r.id), label: String(r.label ?? ""), amount: num(r.amount), as_of_date: String(r.as_of_date ?? ""),
    company_id: co(r.company_id),
  }));
  const openingBalance = openingAccounts.reduce((s, a) => s + a.amount, 0);
  const openingAsOf = openingAccounts.length
    ? openingAccounts.map((a) => a.as_of_date).sort().slice(-1)[0]
    : null;
  if (!openingAccounts.length) {
    warnings.push({
      code: "no_opening_balance",
      message: "ยังไม่ได้กรอกยอดเงินคงเหลือในบัญชี — กราฟจึงเริ่มจากศูนย์ ตัวเลข \"เงินคงเหลือ\" ยังเชื่อไม่ได้",
    });
  }

  // ------------------------------------------------------------
  // 1) เงินเข้า — ใบวางบิล (มีวันครบกำหนดจริง เลยแม่นกว่าใบขาย)
  // ------------------------------------------------------------
  const soCoveredByBilling = new Set<string>();
  if (incomeBasis === "billing" || incomeBasis === "both") {
    const [bnRes, bnLineRes, soCoRes] = await Promise.all([
      db.from("erp_playground_billing_notes")
        .select("id, bill_number, status, customer_id, customer_name, bill_date, due_date, grand_total, amount_due, paid_at, company_id")
        .neq("status", "cancelled").is("paid_at", null).lte("bill_date", to).limit(5000),
      db.from("erp_playground_billing_note_lines").select("billing_note_id, so_id").limit(20000),
      db.from("erp_playground_sales_orders").select("id, company_id").not("company_id", "is", null).limit(20000),
    ]);

    // บริษัทของใบวางบิล = ช่อง company_id ของใบ (trigger ตั้งตามใบขายข้างในให้) · ใช้ใบขายข้างในเช็กซ้ำว่าไม่ปนกัน
    const soCompany = new Map<string, string>();
    for (const r of soCoRes.data ?? []) soCompany.set(String(r.id), String(r.company_id));
    const bnCompanies = new Map<string, Set<string>>();

    const liveBnIds = new Set((bnRes.data ?? []).map((b) => String(b.id)));
    for (const l of bnLineRes.data ?? []) {
      if (l.so_id && liveBnIds.has(String(l.billing_note_id))) {
        soCoveredByBilling.add(String(l.so_id));
        const c = soCompany.get(String(l.so_id));
        if (c) {
          const set = bnCompanies.get(String(l.billing_note_id)) ?? new Set<string>();
          set.add(c);
          bnCompanies.set(String(l.billing_note_id), set);
        }
      }
    }

    for (const b of bnRes.data ?? []) {
      const amount = dueLeft(b.amount_due, b.grand_total);   // เก็บครบ = 0 (ห้ามใช้ || — ใบที่จ่ายแล้วจะโผล่เต็มยอด)
      if (amount <= 0) continue;
      const hasDue = !!b.due_date;
      const date = String(b.due_date || b.bill_date || today).slice(0, 10);
      const bnCos = [...(bnCompanies.get(String(b.id)) ?? [])];
      events.push({
        id: `bn:${b.id}`,
        date,
        direction: "in",
        source: "billing_note",
        certainty: "expected",
        ref: String(b.bill_number ?? "ใบวางบิล"),
        party: String(b.customer_name ?? "ไม่ระบุลูกค้า"),
        amount,
        dateConfident: hasDue,
        dateNote: hasDue ? undefined : "ใบวางบิลนี้ไม่ได้ระบุวันครบกำหนด — ใช้วันที่วางบิลแทน",
        note: bnCos.length > 1
          ? "ใบวางบิลนี้รวมใบขายหลายบริษัท — ระบบแยกบริษัทให้ไม่ได้"
          : b.status === "draft" ? "ใบวางบิลยังเป็นร่าง" : undefined,
        href: openLink("/billing-notes", String(b.id)),
        movable: true, docId: String(b.id),
        companyId: bnCos.length > 1 ? null : co(b.company_id) ?? (bnCos.length === 1 ? co(bnCos[0]) : null),
        partyId: (b.customer_id as string | null) ?? null,
      });
    }
  }

  // ------------------------------------------------------------
  // 2) เงินเข้า — ใบขายที่ยืนยันแล้ว (ยังไม่ได้วางบิล)
  // ------------------------------------------------------------
  if (incomeBasis === "so" || incomeBasis === "both") {
    const soRes = await db
      .from("erp_playground_sales_orders")
      .select("id, so_number, status, customer_id, customer_name, order_date, expected_ship_date, expected_payment_date, grand_total, amount_due, company_id")
      .in("status", SO_ACTIVE_STATUSES).limit(5000);

    let guessed = 0;
    for (const s of soRes.data ?? []) {
      if (incomeBasis === "both" && soCoveredByBilling.has(String(s.id))) continue;   // วางบิลแล้ว — นับที่ใบวางบิลแทน กันนับซ้ำ
      const amount = dueLeft(s.amount_due, s.grand_total);
      if (amount <= 0) continue;

      const partner = partners.get(String(s.customer_id ?? ""));
      const base = String(s.order_date || s.expected_ship_date || today).slice(0, 10);
      // เครดิตลูกค้า = ตั้งทับที่สาขา > ตามกลุ่มแบรนด์ > ค่าเก่าจำนวนวัน (ตัวคิดกลาง lib/credit-term)
      const credit = resolveSalesCreditTerm(partner, creditGroups.byPartner.get(String(s.customer_id ?? ""))?.term);
      const fromTerm = computeDueDate(base, credit.term);
      // ตั้งวันไว้เองจากกระดานเงินสด → ใช้อันนั้นเลย ไม่ต้องคำนวณ
      const pinned = s.expected_payment_date ? String(s.expected_payment_date).slice(0, 10) : null;
      const hasTerms = !!pinned || !!fromTerm;
      if (!hasTerms) guessed += 1;
      const date = pinned ?? fromTerm ?? addDaysISO(base, customerDefaultDays);

      events.push({
        id: `so:${s.id}`,
        date,
        direction: "in",
        source: "sales_order",
        certainty: "expected",
        ref: String(s.so_number ?? "ใบขาย"),
        party: String(s.customer_name ?? partnerName(s.customer_id as string, "ไม่ระบุลูกค้า")),
        amount,
        dateConfident: hasTerms,
        dateNote: pinned
          ? "ตั้งวันรับเงินไว้เองจากกระดานเงินสด"
          : hasTerms
            ? `เครดิตลูกค้า: ${formatCreditTerm(credit.term)}${credit.source === "group" ? " (ตามกลุ่มแบรนด์)" : ""}`
            : `ลูกค้ารายนี้ยังไม่ได้ตั้งเครดิต — ระบบใช้ค่าเริ่มต้น ${customerDefaultDays} วัน`,
        href: openLink("/sales-orders", String(s.id)),
        movable: true, docId: String(s.id),
        companyId: co(s.company_id),
        partyId: (s.customer_id as string | null) ?? null,
      });
    }
    if (guessed > 0) {
      warnings.push({
        code: "so_no_credit_term",
        count: guessed,
        message: `ใบขาย ${guessed} ใบยังไม่รู้ว่าลูกค้าจ่ายกี่วัน — ระบบเดาให้ ${customerDefaultDays} วัน · ตั้งเครดิตทีเดียวหลายรายได้ที่หน้าตั้งเครดิต`,
        href: "/cashflow/credit-terms",
      });
    }
    // มีใบรับชำระแล้วหรือยัง — ถ้ายังไม่มีเลย ยอดค้างรับจะเท่ากับยอดขายเต็มตลอดกาล
    const { count: receiptCount } = await db
      .from("customer_receipts").select("id", { count: "exact", head: true })
      .eq("is_active", true).eq("status", "confirmed");
    if (!receiptCount) {
      warnings.push({
        code: "no_receipt_records",
        message: "ยังไม่มีใบรับชำระในระบบเลย — ใบขายทุกใบจึงยังนับเป็นเงินค้างรับเต็มจำนวน · บันทึกเงินที่เก็บได้แล้วที่หน้ารับชำระเงิน ตัวเลขเงินเข้าจะแม่นขึ้นทันที",
        href: "/receipts",
      });
    }
  }

  // ------------------------------------------------------------
  // 3) เงินออก — ใบซื้อค้างจ่าย
  // ------------------------------------------------------------
  {
    const poRes = await db
      .from("purchase_orders_v2")
      .select("id, po_no, seller_name, seller_partner_id, order_date, payment_due_date, currency, grand_total, paid_amount_thb, payment_status, company_id")
      // .neq ตัดแถวที่ payment_status ว่าง (null) ทิ้ง → ใช้ or ให้นับ PO ที่ยังไม่เคยติ๊กสถานะจ่ายด้วย
      .eq("is_active", true).or("payment_status.is.null,payment_status.neq.paid").limit(5000);

    let guessed = 0;
    let rmbCount = 0;
    for (const p of poRes.data ?? []) {
      const cur = String(p.currency ?? "THB").toUpperCase();
      const isRmb = RMB_CODES.has(cur);
      if (isRmb) rmbCount += 1;
      const gross = num(p.grand_total) * (isRmb ? rmbRate : 1);
      const amount = gross - num(p.paid_amount_thb);
      if (amount <= 0) continue;

      const partner = partners.get(String(p.seller_partner_id ?? ""));
      const orderDate = p.order_date ? String(p.order_date).slice(0, 10) : today;
      const fromTerm = computeDueDate(orderDate, partner?.purchase_credit_term);
      const date = String(p.payment_due_date ?? fromTerm ?? addDaysISO(orderDate, supplierDefaultDays)).slice(0, 10);
      const confident = !!p.payment_due_date || !!fromTerm;
      if (!confident) guessed += 1;

      events.push({
        id: `po:${p.id}`,
        date,
        direction: "out",
        source: "purchase_order",
        certainty: "expected",
        ref: String(p.po_no ?? "ใบซื้อ"),
        party: partnerName(p.seller_partner_id as string, String(p.seller_name ?? "")),
        amount,
        dateConfident: confident,
        dateNote: p.payment_due_date
          ? "ระบุวันครบกำหนดจ่ายไว้ในใบซื้อแล้ว"
          : fromTerm
            ? "คำนวณจากเครดิตที่ตั้งไว้ให้ร้านนี้"
            : `ร้านนี้ยังไม่ได้ตั้งเครดิต — ระบบใช้ค่าเริ่มต้น ${supplierDefaultDays} วันนับจากวันสั่งซื้อ`,
        note: isRmb ? `ยอดจริง ¥${num(p.grand_total).toLocaleString("th-TH")} × เรต ${rmbRate}` : undefined,
        href: openLink("/purchasing/po-list", String(p.id)),
        movable: true, docId: String(p.id),
        companyId: co(p.company_id),
        partyId: (p.seller_partner_id as string | null) ?? null,
      });
    }
    if (guessed > 0) {
      warnings.push({
        code: "po_no_credit_term",
        count: guessed,
        message: `ใบซื้อ ${guessed} ใบยังไม่รู้วันครบกำหนดจ่าย — ระบบเดาให้ ${supplierDefaultDays} วันนับจากวันสั่งซื้อ · ตั้งเครดิตทีเดียวหลายร้านได้ที่หน้าตั้งเครดิต`,
        href: "/cashflow/credit-terms",
      });
    }
    if (rmbCount > 0) {
      warnings.push({
        code: "po_rmb_rate",
        count: rmbCount,
        message: `ใบซื้อ ${rmbCount} ใบเป็นเงินหยวน และระบบไม่ได้เก็บเรตไว้ในใบ — แปลงเป็นบาทด้วยเรต ${rmbRate} (${rmbRateSource})`,
      });
    }
  }

  // ------------------------------------------------------------
  // 4) เงินออก — เงินเดือน (รอบที่ทำไว้แล้ว + ประมาณการเดือนที่ยังไม่ได้ทำ)
  // ------------------------------------------------------------
  {
    const [batchRes, lineRes, periodRes] = await Promise.all([
      db.from("payment_batches").select("id, batch_no, batch_type, payment_date, status, payroll_period_id, updated_at").limit(2000),
      db.from("payment_batch_lines").select("payment_batch_id, paid_amount, gross_amount").limit(50000),
      db.from("payroll_periods").select("id, company_id").limit(5000),
    ]);

    // รอบเงินเดือนแยกบริษัทอยู่แล้ว (ที่งวดเงินเดือน payroll_periods.company_id)
    const periodCompany = new Map<string, string | null>();
    for (const r of periodRes.data ?? []) periodCompany.set(String(r.id), co(r.company_id));

    const sumByBatch = new Map<string, number>();
    const linesByBatch = new Map<string, number>();   // 1 บรรทัดจ่าย = 1 คน
    for (const l of lineRes.data ?? []) {
      const k = String(l.payment_batch_id);
      sumByBatch.set(k, (sumByBatch.get(k) ?? 0) + (num(l.paid_amount) || num(l.gross_amount)));
      linesByBatch.set(k, (linesByBatch.get(k) ?? 0) + 1);
    }

    type Batch = {
      id: string; batch_no: string | null; batch_type: string | null; payment_date: string | null;
      status: string | null; payroll_period_id: string | null; updated_at: string | null;
    };
    const batches = ((batchRes.data ?? []) as Batch[]).filter((b) => b.status !== "cancelled");
    const batchCompany = (b: Batch) => periodCompany.get(String(b.payroll_period_id ?? "")) ?? null;

    /** เดือน+ชนิด+บริษัท ที่มีรอบจ่ายอยู่แล้ว — ห้ามใส่ประมาณการซ้ำ (แต่ ISG ทำรอบแล้ว ไม่ได้แปลว่าหลุยส์ทำแล้ว) */
    const covered = new Set<string>();
    let pastUnmarked = 0;
    for (const b of batches) {
      const date = String(b.payment_date ?? "").slice(0, 10);
      if (!date) continue;
      covered.add(`${date.slice(0, 7)}|${b.batch_type ?? "other"}|${batchCompany(b) ?? "none"}`);

      const amount = sumByBatch.get(String(b.id)) ?? 0;
      if (amount <= 0 || date > to) continue;
      if (b.status === "paid") continue;   // จ่ายออกไปแล้ว — ไม่ใช่เงินที่ต้องเตรียมในอนาคต
      if (date < today) pastUnmarked += 1;  // เลยวันจ่ายแล้วแต่ยังไม่กดว่า "จ่ายแล้ว"

      events.push({
        id: `pay:${b.id}`,
        date,
        direction: "out",
        source: "payroll",
        certainty: b.status === "approved" ? "actual" : "expected",
        ref: String(b.batch_no ?? "รอบจ่ายเงินเดือน"),
        party: b.batch_type === "mid_month" ? "เงินเดือน (กลางเดือน)" : "เงินเดือน (สิ้นเดือน)",
        amount,
        dateConfident: true,
        note: b.status === "draft" ? "รอบนี้ยังเป็นร่าง ยังไม่อนุมัติ" : undefined,
        href: "/payroll/payments",
        companyId: batchCompany(b),
        // ปุ่ม "จ่ายแล้ว" ในแท็บต้องจ่าย = อนุมัติ (ถ้ายังร่าง) แล้วบันทึกจ่ายของรอบนี้ (API เงินเดือนเดิม)
        docId: String(b.id),
        updatedAt: b.updated_at ?? null,
        details: [
          { label: "รอบจ่าย", value: b.batch_type === "mid_month" ? "กลางเดือน" : b.batch_type === "month_end" ? "สิ้นเดือน" : String(b.batch_type ?? "อื่น ๆ"), kind: "text" },
          { label: "วันจ่าย", value: date, kind: "date" },
          { label: "จำนวน", value: `${linesByBatch.get(String(b.id)) ?? 0} คน`, kind: "text" },
          { label: "สถานะ", value: b.status === "approved" ? "อนุมัติแล้ว รอจ่าย" : b.status === "draft" ? "ร่าง (ยังไม่อนุมัติ)" : String(b.status ?? "—"), kind: "text" },
        ],
        raw: { status: b.status ?? null, batchType: b.batch_type ?? null, people: linesByBatch.get(String(b.id)) ?? 0 },
      });
    }

    if (pastUnmarked > 0) {
      warnings.push({
        code: "payroll_unmarked_paid",
        count: pastUnmarked,
        message: `รอบจ่ายเงินเดือน ${pastUnmarked} รอบเลยวันจ่ายแล้วแต่ยังไม่ได้กดว่า "จ่ายแล้ว" — ถ้าจ่ายไปจริงแล้ว ยอดเงินออกในหน้านี้จะสูงเกินจริง`,
        href: "/payroll/payments",
      });
    }

    // ประมาณการเดือนที่ยังไม่ได้ทำรอบ — เฉลี่ยแยกบริษัท จาก 3 วันจ่ายล่าสุดของชนิดเดียวกันที่มียอดจริง
    // (บริษัทเดียวกันอาจแตกรอบเดียวเป็นหลายใบ → รวมยอดของ "วันจ่ายเดียวกัน" ก่อนค่อยเฉลี่ย)
    const byGroup = new Map<string, { type: string; companyId: string | null; byDate: Map<string, number> }>();
    for (const b of batches) {
      const type = b.batch_type ?? "";
      if (type !== "mid_month" && type !== "month_end") continue;
      const amt = sumByBatch.get(String(b.id)) ?? 0;
      if (amt <= 0 || !b.payment_date) continue;
      const companyId = batchCompany(b);
      const key = `${type}|${companyId ?? "none"}`;
      const g = byGroup.get(key) ?? { type, companyId, byDate: new Map<string, number>() };
      const d = String(b.payment_date).slice(0, 10);
      g.byDate.set(d, (g.byDate.get(d) ?? 0) + amt);
      byGroup.set(key, g);
    }
    const averages = [...byGroup.values()].map((g) => {
      const recent = [...g.byDate.entries()].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3).map(([, v]) => v);
      return { type: g.type, companyId: g.companyId, avg: recent.reduce((s, v) => s + v, 0) / recent.length };
    });

    let estimated = 0;
    for (const monthStart of monthsBetween(from, to)) {
      const ym = monthStart.slice(0, 7);
      for (const { type, companyId, avg } of averages) {
        if (covered.has(`${ym}|${type}|${companyId ?? "none"}`)) continue;
        const date = type === "mid_month" ? dayOfMonthISO(monthStart, 15) : endOfMonthISO(monthStart);
        if (date < from || date > to) continue;
        estimated += 1;
        events.push({
          id: `pay-est:${ym}:${type}:${companyId ?? "none"}`,
          date,
          direction: "out",
          source: "payroll",
          certainty: "estimate",
          ref: `ประมาณการ ${ym}`,
          party: type === "mid_month" ? "เงินเดือน (กลางเดือน)" : "เงินเดือน (สิ้นเดือน)",
          amount: Math.round(avg),
          dateConfident: false,
          dateNote: type === "mid_month" ? "ปกติจ่ายกลางเดือน" : "ปกติจ่ายสิ้นเดือน",
          note: "ยังไม่ได้ทำรอบจ่ายเดือนนี้ — เฉลี่ยจาก 3 รอบล่าสุดของบริษัทนี้",
          href: "/payroll/payments",
          companyId,
        });
      }
    }
    if (estimated > 0) {
      warnings.push({
        code: "payroll_estimated",
        count: estimated,
        message: `เงินเดือน ${estimated} รอบข้างหน้ายังไม่ได้ทำในระบบ — ใช้ค่าเฉลี่ยจากรอบล่าสุดแทน ตัวเลขจริงอาจต่างออกไป`,
        href: "/payroll/payments",
      });
    }
  }

  // ------------------------------------------------------------
  // 5) เงินออก — งวดผ่อนเงินกู้ (เฉพาะตารางผ่อนที่ใช้งานอยู่ · ตรงกับ RPC loan_dashboard)
  // ------------------------------------------------------------
  {
    const verRes = await db.from("loan_schedule_versions").select("id").eq("status", "active").limit(2000);
    const activeVersions = (verRes.data ?? []).map((v) => String(v.id));

    if (activeVersions.length) {
      const [instRes, contractRes] = await Promise.all([
        db.from("loan_installments")
          .select("id, loan_contract_id, installment_no, due_date, principal_due, interest_due, fee_due, penalty_due, total_due, total_paid, payment_status, updated_at")
          // .neq ตัดแถวที่สถานะว่าง (null) ทิ้ง → ใช้ or ให้นับงวดที่ยังไม่เคยตั้งสถานะด้วย
          .in("schedule_version_id", activeVersions).eq("is_active", true).or("payment_status.is.null,payment_status.neq.paid")
          .lte("due_date", to).limit(5000),
        db.from("loan_contracts").select("id, loan_code, loan_name, company_id").limit(2000),
      ]);

      const contracts = new Map<string, { loan_code: string | null; loan_name: string | null; company_id: string | null }>();
      for (const c of contractRes.data ?? []) contracts.set(String(c.id), c);

      let overdue = 0;
      for (const i of instRes.data ?? []) {
        const amount = num(i.total_due) - num(i.total_paid);
        if (amount <= 0) continue;
        const date = String(i.due_date ?? "").slice(0, 10);
        if (!date) continue;
        if (date < today) overdue += 1;
        const c = contracts.get(String(i.loan_contract_id));
        events.push({
          id: `loan:${i.id}`,
          date,
          direction: "out",
          source: "loan",
          certainty: "actual",
          ref: `${c?.loan_code ?? "เงินกู้"} งวด ${i.installment_no ?? "-"}`,
          party: String(c?.loan_name ?? "สัญญาเงินกู้"),
          amount,
          dateConfident: true,
          note: date < today ? "เลยกำหนดชำระแล้ว — ถ้าจ่ายแล้ว กด \"ตัดยอดให้ตรง\" หรือบันทึกจ่ายที่สัญญา" : undefined,
          href: openLink("/loan-installments", String(i.id)),
          docId: String(i.id),
          companyId: co(c?.company_id),
          updatedAt: (i.updated_at as string | null) ?? null,
          details: [
            { label: "สัญญา", value: String(c?.loan_code ?? "—"), kind: "text" },
            { label: "งวดที่", value: String(i.installment_no ?? "—"), kind: "text" },
            { label: "เงินต้น", value: num(i.principal_due), kind: "money" },
            { label: "ดอกเบี้ย", value: num(i.interest_due), kind: "money" },
            ...(num(i.fee_due) + num(i.penalty_due) > 0 ? [{ label: "ค่าธรรมเนียม/ปรับ", value: num(i.fee_due) + num(i.penalty_due), kind: "money" as const }] : []),
            ...(num(i.total_paid) > 0 ? [{ label: "จ่ายแล้ว", value: num(i.total_paid), kind: "money" as const }] : []),
          ],
          // id สัญญา — ปุ่ม "ตัดยอดให้ตรง" (ทั้งสัญญา) + เปิด drawer สัญญา (บันทึกจ่าย · ตารางผ่อน)
          raw: { contractId: String(i.loan_contract_id) },
        });
      }
      if (overdue > 0) {
        warnings.push({
          code: "loan_overdue_unreconciled",
          count: overdue,
          message: `งวดผ่อน ${overdue} งวดเลยกำหนดแล้วแต่ยังไม่ได้ตัดว่าจ่ายในระบบ — ถ้ามีบันทึกการจ่ายอยู่แล้ว กดปุ่ม "ตัดยอดให้ตรง" ด้านล่างได้เลย`,
          href: "/loan-payments",
        });
      }
    }
  }

  // ------------------------------------------------------------
  // 5b) เงินออก — บัตรเครดิต / วงเงินหมุนเวียน (debt_cards: ยอดตามใบแจ้งยอด − จ่ายแล้ว · เลื่อนไม่ได้)
  // ------------------------------------------------------------
  {
    const cardRes = await db
      .from("debt_cards")
      .select("id, card_name, lender_name, card_kind, credit_limit, statement_date, statement_balance, paid_amount, paid_date, minimum_due, due_date, status, company_id, updated_at")
      // .neq ตัดแถวที่ status ว่าง (null) ทิ้ง → ใช้ or ให้นับบัตรที่ยังไม่เคยตั้งสถานะด้วย
      .eq("is_active", true).or("status.is.null,status.neq.paid").not("due_date", "is", null).lte("due_date", to).limit(500);
    for (const k of cardRes.data ?? []) {
      const amount = Math.max(0, num(k.statement_balance) - num(k.paid_amount));
      if (amount <= 0) continue;
      const date = String(k.due_date).slice(0, 10);
      const minDue = num(k.minimum_due);
      events.push({
        id: `card:${k.id}`,
        date,
        direction: "out",
        source: "card",
        certainty: "actual",
        ref: String(k.card_name ?? "บัตรเครดิต"),
        party: String(k.lender_name ?? "ธนาคาร"),
        amount,
        dateConfident: true,
        note: date < today ? "เลยกำหนดชำระแล้ว — ถ้าจ่ายแล้วกด \"จ่ายแล้ว\" · ถ้ามีใบแจ้งยอดใหม่กด \"ใบแจ้งยอดใหม่\"" : (minDue > 0 && minDue < amount ? `ขั้นต่ำ ${minDue.toLocaleString("th-TH")}` : undefined),
        href: openLink("/debt-cards", String(k.id)),
        docId: String(k.id),
        companyId: co(k.company_id),
        updatedAt: (k.updated_at as string | null) ?? null,
        details: [
          ...(num(k.credit_limit) > 0 ? [{ label: "วงเงิน", value: num(k.credit_limit), kind: "money" as const }] : []),
          { label: "ยอดตามใบแจ้งยอด", value: num(k.statement_balance), kind: "money" },
          ...(minDue > 0 ? [{ label: "ขั้นต่ำ", value: minDue, kind: "money" as const }] : []),
          { label: "ใบแจ้งยอดวันที่", value: (k.statement_date as string | null) ?? null, kind: "date" },
          { label: "ครบกำหนด", value: date, kind: "date" },
          { label: "จ่ายแล้ว", value: num(k.paid_amount), kind: "money" },
          ...(k.paid_date ? [{ label: "จ่ายล่าสุด", value: String(k.paid_date), kind: "date" as const }] : []),
        ],
        raw: { minimumDue: minDue, statementBalance: num(k.statement_balance), paidAmount: num(k.paid_amount), cardKind: (k.card_kind as string | null) ?? null },
      });
    }
  }

  // ------------------------------------------------------------
  // 6) เงินออก — ดอกเบี้ย OD (ประมาณการรายเดือน)
  // ------------------------------------------------------------
  {
    const odRes = await db
      .from("od_facilities")
      .select("id, od_code, lender_name, limit_amount, available_limit, interest_rate, estimated_interest_this_month, current_used_amount, company_id, updated_at")
      .eq("is_active", true).limit(500);

    for (const od of odRes.data ?? []) {
      const monthly = num(od.estimated_interest_this_month);
      if (monthly <= 0) continue;
      for (const monthStart of monthsBetween(from, to)) {
        const date = endOfMonthISO(monthStart);
        if (date < from || date > to) continue;
        events.push({
          id: `od:${od.id}:${monthStart.slice(0, 7)}`,
          date,
          direction: "out",
          source: "od_interest",
          certainty: "estimate",
          ref: String(od.od_code ?? "OD"),
          party: String(od.lender_name ?? "ธนาคาร"),
          amount: monthly,
          dateConfident: false,
          dateNote: "ธนาคารมักตัดดอกเบี้ยสิ้นเดือน",
          note: "ประมาณการจากยอดที่ใช้อยู่ปัจจุบัน — ยอดใช้เปลี่ยนให้กด \"อัปเดตยอดใช้\"",
          href: openLink("/od-facilities", String(od.id)),
          docId: String(od.id),
          companyId: co(od.company_id),
          updatedAt: (od.updated_at as string | null) ?? null,
          details: [
            { label: "วงเงิน", value: num(od.limit_amount), kind: "money" },
            { label: "ใช้อยู่", value: num(od.current_used_amount), kind: "money" },
            { label: "เหลือ", value: num(od.available_limit), kind: "money" },
            ...(num(od.interest_rate) > 0 ? [{ label: "ดอกเบี้ย", value: `${num(od.interest_rate)}% ต่อปี`, kind: "text" as const }] : []),
            { label: "ดอกประมาณ/เดือน", value: monthly, kind: "money" },
          ],
        });
      }
    }
  }

  // ------------------------------------------------------------
  // 7) เงินออก — บิลโอนเงินจีนที่ยังไม่ได้โอน
  // ------------------------------------------------------------
  {
    const cbRes = await db
      .from("china_bills")
      .select("id, supplier_id, amount_rmb, fee_rmb, rate, amount_thb, bill_date, transfer_date, status, is_shipping, company_id")
      // ไม่นับใบที่โอนแล้ว และใบที่ยกเลิก (ยกเลิก = ไม่ต้องจ่าย · เดิมนับเป็นเงินออก)
      .eq("is_active", true).not("status", "in", "(โอนแล้ว,ยกเลิก)").limit(2000);

    let noRate = 0;
    for (const b of cbRes.data ?? []) {
      const rate = num(b.rate) > 0 ? num(b.rate) : rmbRate;
      if (!(num(b.rate) > 0) && num(b.amount_rmb) > 0) noRate += 1;
      const amount = num(b.amount_thb) > 0
        ? num(b.amount_thb)
        : (num(b.amount_rmb) + num(b.fee_rmb)) * rate;
      if (amount <= 0) continue;
      const date = String(b.transfer_date || b.bill_date || today).slice(0, 10);
      events.push({
        id: `china:${b.id}`,
        date,
        direction: "out",
        source: "china",
        certainty: "expected",
        ref: b.is_shipping ? "ค่าขนส่งจีน" : "บิลโอนเงินจีน",
        party: partnerName(b.supplier_id as string, "ร้านจีน"),
        amount,
        dateConfident: !!b.transfer_date,
        dateNote: b.transfer_date ? undefined : "ยังไม่ระบุวันโอน — ใช้วันที่บิล",
        note: num(b.amount_thb) > 0 ? undefined : `¥${(num(b.amount_rmb) + num(b.fee_rmb)).toLocaleString("th-TH")} × เรต ${rate}`,
        href: "/app/china-pay",
        movable: true, docId: String(b.id),
        companyId: co(b.company_id),
        partyId: (b.supplier_id as string | null) ?? null,
      });
    }
    if (noRate > 0) {
      warnings.push({
        code: "china_no_rate",
        count: noRate,
        message: `บิลจีน ${noRate} ใบยังไม่ได้ใส่เรตแลกเงิน — ใช้เรต ${rmbRate} แทน (${rmbRateSource})`,
        href: "/app/china-pay",
      });
    }
  }

  // ------------------------------------------------------------
  // 8) รายการที่กรอกเอง — ค่าเช่า · ค่าน้ำไฟ · ภาษี · ประกันสังคม
  //    (ไม่มีเอกสารในระบบ ถ้าไม่ใส่ตรงนี้ ยอดเงินออกจะต่ำกว่าความจริงทุกเดือน)
  // ------------------------------------------------------------
  {
    const [miRes, doneRes] = await Promise.all([
      db.from("cashflow_manual_items")
        .select("id, label, direction, amount, category, repeat_kind, day_of_month, once_date, start_date, end_date, note, company_id, updated_at")
        .eq("is_active", true).limit(1000),
      // งวดที่ติ๊ก "จ่ายแล้ว / รับแล้ว / ข้ามเดือนนี้" จากแท็บต้องจ่าย-ต้องรับ (lib/cashflow-manual-done) → ข้าม
      db.from("china_app_settings").select("sval").eq("skey", MANUAL_DONE_KEY).maybeSingle(),
    ]);
    const done = cleanManualDone((doneRes.data as { sval?: unknown } | null)?.sval);

    const items = miRes.data ?? [];
    for (const m of items) {
      const amount = num(m.amount);
      if (amount <= 0) continue;
      const dir = m.direction === "in" ? "in" : "out";
      const startAt = m.start_date ? String(m.start_date).slice(0, 10) : null;
      const endAt = m.end_date ? String(m.end_date).slice(0, 10) : null;

      /** ใส่ 1 ครั้งลงวันที่กำหนด ถ้าอยู่ในช่วงที่ขอมาและอยู่ในอายุของรายการ */
      const push = (date: string, key: string) => {
        if (date > to) return;
        if (startAt && date < startAt) return;
        if (endAt && date > endAt) return;
        if (manualDoneMark(done, String(m.id), key)) return;   // ติ๊กจ่ายแล้ว/ข้ามงวดนี้แล้ว
        const schedule = manualScheduleLabel(String(m.repeat_kind), m.day_of_month as number | null, m.once_date as string | null);
        events.push({
          id: `manual:${m.id}:${key}`,
          date, direction: dir, source: "manual", certainty: "expected",
          ref: String(m.category || "รายการประจำ"),
          party: String(m.label ?? "รายการที่กรอกเอง"),
          amount,
          dateConfident: true,
          dateNote: schedule,
          note: (m.note as string | null) ?? undefined,
          href: "/cashflow",
          // แก้ที่ตั้งค่าเท่านั้น — ถ้าให้ลากบนกระดานจะกลายเป็นแก้ "รอบ" ทั้งชุดโดยไม่ตั้งใจ
          movable: false,
          companyId: co(m.company_id),
          updatedAt: (m.updated_at as string | null) ?? null,
          details: [
            { label: "รอบ", value: schedule, kind: "text" },
            ...(startAt ? [{ label: "เริ่ม", value: startAt, kind: "date" as const }] : []),
            ...(endAt ? [{ label: "ถึง", value: endAt, kind: "date" as const }] : []),
          ],
          // ปุ่ม "จ่ายแล้ว/รับแล้ว · ข้ามเดือนนี้" ต้องรู้ว่าเป็นรายการไหน งวดไหน (POST /api/cashflow/manual-done)
          raw: { itemId: String(m.id), period: key },
        });
      };

      if (m.repeat_kind === "once") {
        if (m.once_date) push(String(m.once_date).slice(0, 10), "once");
      } else {
        const day = Number(m.day_of_month ?? 0);
        for (const monthStart of monthsBetween(from, to)) {
          push(manualDateInMonth(monthStart, day), monthStart.slice(0, 7));
        }
      }
    }

    if (!items.length) {
      warnings.push({
        code: "no_manual_items",
        message: "ยังไม่ได้ใส่รายจ่ายประจำ (ค่าเช่า ค่าน้ำไฟ ภาษี ประกันสังคม) — ยอดเงินออกจริงจะมากกว่าที่เห็นตรงนี้",
        href: "/cashflow",
      });
    }
  }

  // ------------------------------------------------------------
  // 9) ค่าสมัครแอป (Subscription) — รอบต่ออายุของรายการงานที่ใช้อยู่ (สเปกการเงินข้อ 1.5)
  //    แหล่งใหม่: ยังไม่เลือกที่ "ที่มาของเงินเข้า-ออก" = ไม่นับ (applySourceMap ด้านล่าง)
  //    เริ่มนับจากวันนี้ — รอบก่อนหน้าตัดบัตรอัตโนมัติไปแล้ว ไม่ใช่ของค้างจ่าย
  // ------------------------------------------------------------
  const subMonthly = { total: 0 };
  const subscriptionSummary: SubscriptionSummary = { monthly: 0, yearly: 0, activeCount: 0, total: 0, renewing: 0 };
  {
    const [subRes, rateRes, subAllRes] = await Promise.all([
      db.from("subscriptions")
        .select("id, name, category, billing_cycle, cost, currency, billing_date, pending_cancel, card_statement_name, plan_name, updated_at")
        .eq("active", true).eq("want_to_buy", false).neq("type", "personal")
        .in("billing_cycle", ["monthly", "yearly"]).limit(1000),
      db.from("app_settings").select("exchange_rate, eur_rate").eq("id", 1).maybeSingle(),
      // ทุกรายการงาน (เหมือนหน้า /subscriptions) — ใช้ทำตัวเลขบนแถบ "รายจ่ายประจำ · App Subscription"
      db.from("subscriptions").select("active, billing_cycle, cost, currency, billing_date").neq("type", "personal").limit(2000),
    ]);
    const rates = {
      exchange_rate: num((rateRes.data as { exchange_rate?: unknown } | null)?.exchange_rate) || 32,
      eur_rate: num((rateRes.data as { eur_rate?: unknown } | null)?.eur_rate) || 39,
    };
    {
      const st: SubSettings = { ...rates, display_currency: "THB" };
      const all = (subAllRes.data ?? []) as Pick<Subscription, "active" | "billing_cycle" | "cost" | "currency" | "billing_date">[];
      subscriptionSummary.total = all.length;
      for (const s of all) {
        if (!s.active) continue;
        subscriptionSummary.activeCount += 1;
        subscriptionSummary.monthly += monthlyTHB(s as Subscription, st);
        subscriptionSummary.yearly += yearlyTHB(s as Subscription, st);
        const d = daysUntil(nextRenewal(s));
        if (d !== null && d >= 0 && d <= 30) subscriptionSummary.renewing += 1;
      }
      subscriptionSummary.monthly = Math.round(subscriptionSummary.monthly);
      subscriptionSummary.yearly = Math.round(subscriptionSummary.yearly);
    }
    const start = from > today ? from : today;
    let noDate = 0;
    for (const s of subRes.data ?? []) {
      const thb = Math.round(toTHB(num(s.cost), (s.currency ?? "THB") as Currency, rates) * 100) / 100;
      if (thb <= 0) continue;
      subMonthly.total += s.billing_cycle === "yearly" ? thb / 12 : thb;
      if (!s.billing_date) { noDate++; continue; }
      const cycleLabel = s.billing_cycle === "yearly" ? "รายปี" : "รายเดือน";
      for (const date of renewalDatesBetween(String(s.billing_date), String(s.billing_cycle), start, to)) {
        events.push({
          id: `subscription:${s.id}:${date}`,
          date, direction: "out", source: "subscription", certainty: "expected",
          ref: "Subscription",
          party: String(s.name ?? "ค่าสมัครแอป"),
          amount: thb,
          dateConfident: true,
          dateNote: `ต่ออายุ${cycleLabel} (ตัดบัตรอัตโนมัติ)`,
          note: s.pending_cancel ? "กำลังยกเลิก — ยังโดนตัดจนกว่าจะยกเลิกจริง" : undefined,
          href: "/subscriptions",
          movable: false,
          companyId: null,   // แอป Subscription ยังไม่มีช่องบริษัท → "ยังไม่ระบุ" (ห้ามเดา)
          updatedAt: (s.updated_at as string | null) ?? null,
          details: [
            { label: "รอบ", value: cycleLabel, kind: "text" },
            { label: "ราคา", value: `${num(s.cost)} ${s.currency ?? "THB"}`, kind: "text" },
            ...(s.plan_name ? [{ label: "แพ็กเกจ", value: String(s.plan_name), kind: "text" as const }] : []),
            ...(s.card_statement_name ? [{ label: "ชื่อในบิลบัตร", value: String(s.card_statement_name), kind: "text" as const }] : []),
          ],
          raw: { subscriptionId: String(s.id) },
        });
      }
    }
    if (noDate) {
      warnings.push({ code: "subscription_no_date", message: `ค่าสมัครแอป ${noDate} รายการยังไม่ได้ใส่วันตัดบัตร — ไม่ถูกนับในกระแสเงินสด`, count: noDate, href: "/subscriptions" });
    }
  }

  // ------------------------------------------------------------
  // ที่มาของเงินเข้า-ออก — กรอง/กลับทิศตามที่เลือก (ชุดเดียวทั้งกลุ่ม · ทุกหน้าที่ใช้ loadCashflow ได้ยอดเดียวกัน)
  // ------------------------------------------------------------
  const [mapRes, reqRes] = await Promise.all([
    db.from("china_app_settings").select("sval").eq("skey", SOURCE_MAP_KEY).maybeSingle(),
    db.from("china_app_settings").select("sval").eq("skey", SOURCE_REQUESTS_KEY).maybeSingle(),
  ]);
  const sourceMap = cleanSourceMap((mapRes.data as { sval?: unknown } | null)?.sval);
  const sourceRequests = cleanSourceRequests((reqRes.data as { sval?: unknown } | null)?.sval).filter((r) => r.status === "pending");
  const sourceDefs = [
    ...BASE_SOURCES,
    ...shopOrderSources(allCompanies.filter((c) => c.active).map((c) => ({ id: c.ref.id, name: c.ref.name }))),
  ];
  const sources = buildSourceRows(sourceDefs, sourceMap, events, { subscription: { monthly: Math.round(subMonthly.total) } });
  const counted = applySourceMap(events, sourceDefs, sourceMap);
  events.length = 0;
  events.push(...counted);
  const pendingWrong = sources.filter((s) => s.state === "wrong_pending");
  if (pendingWrong.length) {
    warnings.push({
      code: "source_wrong_direction",
      message: `ที่มาของเงิน ${pendingWrong.length} แหล่งเลือกทิศตรงข้ามกับปกติและยังไม่ยืนยัน — ยังไม่นับ (${pendingWrong.map((s) => s.label).join(", ")})`,
      count: pendingWrong.length, href: "/cashflow",
    });
  }

  events.sort((a, b) => (a.date === b.date ? b.amount - a.amount : a.date.localeCompare(b.date)));

  // ส่งออกบริษัทที่ใช้อยู่ + บริษัทที่ปิดไปแล้วแต่ยังมีเงินค้าง (ไม่งั้นรายการพวกนั้นจะหายจากทุกปุ่ม)
  const usedCompany = new Set<string>();
  for (const e of events) if (e.companyId) usedCompany.add(e.companyId);
  for (const a of openingAccounts) if (a.company_id) usedCompany.add(a.company_id);
  const companies = allCompanies.filter((c) => c.active || usedCompany.has(c.ref.id)).map((c) => c.ref);

  const data: CashflowApiData = {
    from,
    to,
    events,
    meta: {
      rmbRate, rmbRateSource, customerDefaultDays, supplierDefaultDays,
      openingBalance, openingAsOf, openingAccounts, companies, warnings, sources, sourceRequests, subscriptionSummary,
    },
  };
  return data;
}
