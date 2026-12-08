/**
 * ของกลาง — กระแสเงินสด (Cashflow)
 *
 * แนวคิด: ไม่ว่าเงินจะมาจากไหน (ใบขาย · ใบซื้อ · เงินเดือน · งวดผ่อน · โอนเงินจีน)
 * เราแปลงให้เป็น "รายการเงิน 1 บรรทัด" หน้าตาเดียวกันหมด = CashflowEvent
 * แล้วเอามาต่อกันเป็นเส้นเงินคงเหลือรายวัน
 *
 * ไฟล์นี้ตั้งใจให้ "ไม่แตะฐานข้อมูล" — คำนวณล้วน ๆ เพื่อให้ทดสอบง่ายและใช้ได้ทั้งฝั่ง server/ฝั่งหน้าจอ
 * การดึงข้อมูลจริงอยู่ที่ app/api/cashflow/route.ts
 *
 * ห้ามเขียนสูตรรวมยอด/สีแหล่งที่มาซ้ำในหน้า UI — เพิ่มที่นี่ที่เดียว ทุกหน้าจะเปลี่ยนตาม
 */
import { COMPANY_ALL, COMPANY_NONE, matchCompany, type CompanyFilter, type CompanyRef } from "@/lib/company-filter";

// ============================================================
// ชนิดข้อมูล
// ============================================================

/** ทิศทางเงิน: in = เงินไหลเข้าบริษัท, out = เงินไหลออก */
export type CashflowDirection = "in" | "out";

/**
 * ความมั่นใจของรายการ
 *  actual   = ยืนยันวันและยอดแล้ว (เช่น รอบจ่ายเงินเดือนที่อนุมัติแล้ว)
 *  expected = มีเอกสารจริงรออยู่ แต่วันอาจเลื่อน (เช่น ใบซื้อค้างจ่าย)
 *  estimate = ระบบเดาให้จากค่าเฉลี่ย/ค่าตั้งต้น (เช่น เงินเดือนเดือนหน้าที่ยังไม่ได้ทำรอบ)
 */
export type CashflowCertainty = "actual" | "expected" | "estimate";

/** แหล่งที่มาของรายการ */
export type CashflowSource =
  | "sales_order"     // ใบขายที่ยืนยันแล้ว (เงินเข้า)
  | "billing_note"    // ใบวางบิล (เงินเข้า)
  | "purchase_order"  // ใบซื้อค้างจ่าย (เงินออก)
  | "payroll"         // เงินเดือน (เงินออก)
  | "loan"            // งวดผ่อนเงินกู้ (เงินออก)
  | "od_interest"     // ดอกเบี้ย OD (เงินออก)
  | "card"            // บัตรเครดิต / วงเงินหมุนเวียน — ยอดตามใบแจ้งยอด (เงินออก)
  | "china"           // โอนเงินจีน (เงินออก)
  | "subscription"   // รอบต่ออายุค่าสมัครแอป /subscriptions (เงินออก) — แหล่งใหม่ ต้องเลือกที่ "ที่มาของเงินเข้า-ออก" ก่อนจึงนับ (lib/cashflow-sources)
  | "manual";         // รายการที่กรอกเอง — ค่าเช่า ค่าน้ำไฟ ภาษี ประกันสังคม (เข้าหรือออกก็ได้)

export type CashflowEvent = {
  /** ไม่ซ้ำทั้งชุด — ใช้เป็น key ของตาราง */
  id: string;
  /** วันที่คาดว่าเงินจะเข้า/ออก รูปแบบ "YYYY-MM-DD" */
  date: string;
  direction: CashflowDirection;
  source: CashflowSource;
  certainty: CashflowCertainty;
  /** เลขเอกสาร เช่น SO-2026-0001 */
  ref: string;
  /** ชื่อคู่ค้า / เจ้าหนี้ / ธนาคาร */
  party: string;
  /** จำนวนเงินบาท — เป็นบวกเสมอ (ทิศทางอยู่ที่ direction) */
  amount: number;
  /** true = รู้วันแน่นอน · false = ระบบเดาวันให้ (ยังไม่ได้ตั้งเครดิต ฯลฯ) */
  dateConfident: boolean;
  /** เหตุผลที่เดาวัน — โชว์ให้ผู้ใช้เข้าใจว่าทำไมถึงเป็นวันนี้ */
  dateNote?: string;
  note?: string;
  /** ลิงก์ไปหน้าเอกสารต้นทาง */
  href?: string;
  /**
   * เลื่อนวันได้ไหม (ใช้ที่กระดานเงินสด /cashflow/board)
   * false = ธนาคาร/พนักงานรอไม่ได้ เช่น งวดผ่อน · เงินเดือน · ดอกเบี้ย OD
   */
  movable?: boolean;
  /** id เอกสารต้นทาง — ใช้ตอนบันทึกวันใหม่ (ไม่ใช่ id ของ event) */
  docId?: string;
  /**
   * เงินก้อนนี้เป็นของบริษัทไหนในกลุ่ม (id ในตาราง companies)
   * null = ยังไม่ระบุ — ห้ามเดาเป็นบริษัทตั้งต้น ไม่งั้นยอดของบริษัทนั้นจะเกินจริงเงียบ ๆ
   */
  companyId?: string | null;
  /** id คู่ค้าใน partners_v2 (ลูกค้า / ร้านค้า) — ใช้ตั้งเครดิตจากหน้ากระแสเงินสด · null = ไม่ผูกคู่ค้า (เงินเดือน หนี้ ฯลฯ) */
  partyId?: string | null;
  /** รายละเอียดที่โชว์ตอนกางแถว (แท็บต้องจ่าย/ต้องรับ) เช่น วงเงิน · ขั้นต่ำ · งวดที่ — คิดที่เซิร์ฟเวอร์ หน้าจอจัดรูปแบบตาม kind */
  details?: CashflowDetail[];
  /** ข้อมูลต้นทางแก้ล่าสุดเมื่อไร (ISO) — ใช้บอก "อัปเดตล่าสุด" + ป้ายข้อมูลเก่า (staleReason) */
  updatedAt?: string | null;
  /** ตัวเลข/รหัสดิบที่ปุ่มในแถวต้องใช้ เช่น ขั้นต่ำบัตร · id สัญญาเงินกู้ (ไม่ใช่ข้อมูลโชว์) */
  raw?: Record<string, string | number | null>;
};

/** รายละเอียด 1 ช่อง: money = บาท · date = วันที่ · text = ข้อความ */
export type CashflowDetail = { label: string; value: string | number | null; kind?: "money" | "date" | "text" };

/** ป้าย "ข้อมูลเก่า": เลยกำหนดเกินกี่วัน / ไม่ได้แก้เกินกี่วัน */
export const STALE_DUE_DAYS = 30;
export const STALE_UPDATE_DAYS = 45;

/** ชนิดเอกสารที่กระดานเลื่อนวันให้ได้ + ช่องที่เก็บวันนั้นในฐานข้อมูล */
export const MOVABLE_SOURCES: Partial<Record<CashflowSource, { table: string; dateField: string; label: string }>> = {
  purchase_order: { table: "purchase_orders_v2",              dateField: "payment_due_date",        label: "วันครบกำหนดจ่าย" },
  billing_note:   { table: "erp_playground_billing_notes",    dateField: "due_date",                label: "วันครบกำหนดชำระ" },
  sales_order:    { table: "erp_playground_sales_orders",     dateField: "expected_payment_date",   label: "วันที่คาดว่าจะได้รับเงิน" },
  china:          { table: "china_bills",                     dateField: "transfer_date",           label: "วันโอนเงิน" },
};

export const isMovableSource = (s: string): boolean => !!MOVABLE_SOURCES[s as CashflowSource];

/** ป้าย / ไอคอน / สี ของแต่ละแหล่ง — ใช้ร่วมกันทุกหน้า */
export const CASHFLOW_SOURCE: Record<CashflowSource, { label: string; icon: string; color: string; href: string }> = {
  sales_order:    { label: "คำสั่งขาย",   icon: "i:receipt", color: "#1D9E75", href: "/sales-orders" },
  billing_note:   { label: "ใบวางบิล",    icon: "i:file-invoice", color: "#3FB6A8", href: "/billing-notes" },
  purchase_order: { label: "จัดซื้อ",     icon: "i:shopping-cart", color: "#EF9F27", href: "/purchasing/po-list" },
  payroll:        { label: "เงินเดือน",   icon: "i:users", color: "#7C5CD6", href: "/payroll/payments" },
  loan:           { label: "เงินกู้",     icon: "i:building-bank", color: "#DC2626", href: "/loan-installments" },
  od_interest:    { label: "ดอกเบี้ย OD", icon: "i:chart-line", color: "#B45309", href: "/od-facilities" },
  card:           { label: "บัตร / หนี้อื่น", icon: "i:credit-card", color: "#9333EA", href: "/debt-cards" },
  china:          { label: "เงินจีน",     icon: "i:currency-yuan", color: "#DB2777", href: "/app/china-pay" },
  manual:         { label: "รายการประจำ", icon: "i:pin", color: "#0F766E", href: "/cashflow" },
  subscription:   { label: "ค่าสมัครแอป", icon: "i:repeat", color: "#2563EB", href: "/subscriptions" },
};

/**
 * ความแน่นอนของรายการเงิน — ป้ายสีในทุกแท็บ/กระดานของกระแสเงินสด
 * ชื่อป้ายต้องอ่านแล้วรู้เลย (เดิม "คาดว่าจะ" ผู้ใช้งง 2026-11-04) · `short` = คำอธิบายสั้นบนแถบอธิบายป้าย
 */
export const CASHFLOW_CERTAINTY: Record<CashflowCertainty, { label: string; short: string; hint: string; badge: string }> = {
  actual:   { label: "ยืนยันแล้ว",   short: "วันและยอดชัวร์",                 hint: "ยืนยันวันและยอดแล้ว",                              badge: "bg-emerald-100 text-emerald-700" },
  expected: { label: "วันอาจเลื่อน", short: "มีเอกสารจริง แต่วันยังไม่ชัวร์", hint: "มีเอกสารจริงรออยู่ แต่วันอาจเลื่อนได้",             badge: "bg-blue-100 text-blue-700" },
  estimate: { label: "ประมาณการ",   short: "ระบบเดา ยังไม่มีเอกสาร",         hint: "ระบบเดาให้จากค่าเฉลี่ย/ค่าตั้งต้น ยังไม่มีเอกสารจริง", badge: "bg-slate-100 text-slate-600" },
};

export const sourceLabel = (s: string) => CASHFLOW_SOURCE[s as CashflowSource]?.label ?? s;
export const sourceIcon  = (s: string) => CASHFLOW_SOURCE[s as CashflowSource]?.icon  ?? "•";
export const sourceColor = (s: string) => CASHFLOW_SOURCE[s as CashflowSource]?.color ?? "#94a3b8";

// ============================================================
// วันที่ — ใช้ UTC ล้วน เพื่อไม่ให้เวลาไทย (UTC+7) ร่นวันไป 1 วัน
// (กับดักที่เคยเจอ: new Date(y, m, 1).toISOString() ในเขตเวลาไทยจะได้วันก่อนหน้า)
// ============================================================

export const todayISO = (): string => new Date().toISOString().slice(0, 10);

/** "YYYY-MM-DD" → Date (เที่ยงคืน UTC) */
export function parseISO(iso: string): Date {
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

export const toISO = (d: Date): string => d.toISOString().slice(0, 10);

export function addDaysISO(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toISO(d);
}

/** วันสุดท้ายของเดือนที่ iso อยู่ */
export function endOfMonthISO(iso: string): string {
  const d = parseISO(iso);
  return toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

/** วันที่ N ของเดือนที่ iso อยู่ (ถ้าเดือนนั้นสั้นกว่า → วันสุดท้ายของเดือน) */
export function dayOfMonthISO(iso: string, day: number): string {
  const d = parseISO(iso);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), Math.min(day, last))));
}

/** วันที่ 1 ของทุกเดือนที่คาบเกี่ยวช่วง from..to */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const end = parseISO(to);
  const cur = parseISO(from);
  cur.setUTCDate(1);
  while (cur <= end) {
    out.push(toISO(cur));
    cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  return out;
}

/** จำนวนวันจาก a ถึง b (b - a) */
export const daysBetween = (a: string, b: string): number =>
  Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);

/**
 * รายการนี้ "ข้อมูลน่าจะเก่า" ไหม — คืนเหตุผลภาษาคน (null = ปกติ)
 * เลยกำหนดเกิน STALE_DUE_DAYS วัน (จ่าย/รับไปแล้วแต่ยังไม่ได้อัปเดต?) หรือ ต้นทางไม่ได้แก้เกิน STALE_UPDATE_DAYS วัน
 * ประมาณการ: ไม่ดูวันเลยกำหนด (วันเป็นค่าเดา) — ดูแค่ต้นทางไม่ได้แก้นานไหม (เช่น ยอดใช้ OD) · ไม่มี updatedAt = ไม่ขึ้นป้าย
 */
export function staleReason(e: Pick<CashflowEvent, "date" | "updatedAt" | "certainty">, today: string): string | null {
  const late = daysBetween(e.date, today);
  if (e.certainty !== "estimate" && late > STALE_DUE_DAYS) return `เลยกำหนดมา ${late} วันแล้ว — ถ้าจ่าย/รับไปแล้ว กดอัปเดตให้ตรง`;
  const upd = e.updatedAt ? String(e.updatedAt).slice(0, 10) : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(upd)) {
    const age = daysBetween(upd, today);
    if (age > STALE_UPDATE_DAYS) return `ไม่ได้อัปเดตมา ${age} วัน — ตัวเลขอาจไม่ตรงแล้ว`;
  }
  return null;
}

// ============================================================
// รวมยอด
// ============================================================

export type CashflowDay = {
  date: string;
  in: number;
  out: number;
  net: number;
  /** เงินคงเหลือสะสม ณ สิ้นวันนั้น */
  balance: number;
  events: CashflowEvent[];
};

export type CashflowSeries = {
  days: CashflowDay[];
  /** ของค้างรับจากอดีต (ก่อนวัน from) ที่ทบเข้ายอดตั้งต้น */
  carriedIn: number;
  /** ของค้างจ่ายจากอดีต ที่ทบเข้ายอดตั้งต้น */
  carriedOut: number;
  /** เงินคงเหลือ ณ จุดเริ่มต้นกราฟ (= ยอดตั้งต้น + ค้างรับ - ค้างจ่าย) */
  startBalance: number;
};

/**
 * สร้างเส้นเงินคงเหลือรายวัน
 * - รายการที่ตกก่อนวัน from จะถูกยุบรวมเข้า "ยอดยกมา" (ไม่ทิ้ง — ของค้างเก่ายังต้องรับ/ต้องจ่าย)
 * - คืนเฉพาะวันที่มีรายการ (ไม่ปั่นแถวว่างเป็นร้อย ๆ วัน)
 */
export function buildDailySeries(
  events: CashflowEvent[],
  openingBalance: number,
  from: string,
  to: string,
): CashflowSeries {
  let carriedIn = 0;
  let carriedOut = 0;
  const byDate = new Map<string, CashflowEvent[]>();

  for (const e of events) {
    if (e.date > to) continue;
    if (e.date < from) {
      if (e.direction === "in") carriedIn += e.amount;
      else carriedOut += e.amount;
      continue;
    }
    const list = byDate.get(e.date);
    if (list) list.push(e);
    else byDate.set(e.date, [e]);
  }

  const startBalance = openingBalance + carriedIn - carriedOut;
  let running = startBalance;
  const days: CashflowDay[] = [];

  for (const date of [...byDate.keys()].sort()) {
    const list = byDate.get(date)!;
    let inAmt = 0;
    let outAmt = 0;
    for (const e of list) {
      if (e.direction === "in") inAmt += e.amount;
      else outAmt += e.amount;
    }
    running += inAmt - outAmt;
    days.push({ date, in: inAmt, out: outAmt, net: inAmt - outAmt, balance: running, events: list });
  }

  return { days, carriedIn, carriedOut, startBalance };
}

export type SeriesSummary = {
  in: number;
  out: number;
  /** เงินคงเหลือต่ำสุดในช่วง (นับยอดเริ่มด้วย) */
  low: number;
  lowDay: string | null;
  /** จำนวนวัน (ที่มีรายการ) ที่เงินคงเหลือติดลบ — ตัวชี้วัดหลักของกระดาน ไม่ใช่ยอดต่ำสุด */
  red: number;
  redFirst: string | null;
};

/** สรุปเส้นเงินคงเหลือ — ใช้ร่วมกันทั้งกระดานรวมและสรุปรายบริษัท */
export function summarizeDays(days: CashflowDay[], startBalance: number): SeriesSummary {
  let inAmt = 0, outAmt = 0, low = startBalance, lowDay: string | null = null, red = 0;
  let redFirst: string | null = null;
  for (const d of days) {
    inAmt += d.in; outAmt += d.out;
    if (d.balance < low) { low = d.balance; lowDay = d.date; }
    if (d.balance < 0) { red += 1; if (!redFirst) redFirst = d.date; }
  }
  return { in: inAmt, out: outAmt, low, lowDay, red, redFirst };
}

export type CashflowBucket = {
  /** วันแรกของช่วง "YYYY-MM-DD" */
  start: string;
  /** วันสุดท้ายของช่วง (รวมวันนั้น) */
  end: string;
  label: string;
  in: number;
  out: number;
  /** เงินคงเหลือ ณ สิ้นช่วง (ช่วงที่ไม่มีรายการ = ยอดของช่วงก่อน) */
  balance: number;
  events: CashflowEvent[];
};

/**
 * รวมเส้นรายวันเป็นช่วงสำหรับกราฟ — "week" = ทุก 7 วันนับจาก from · "month" = ตามเดือนปฏิทิน
 * ของค้างจากอดีต (ก่อน from) อยู่ใน series.startBalance แล้ว ไม่นับซ้ำในช่วงแรก
 */
export function bucketSeries(series: CashflowSeries, from: string, to: string, unit: "week" | "month"): CashflowBucket[] {
  const ranges: { start: string; end: string; label: string }[] = [];
  if (unit === "week") {
    for (let s = from; s <= to; s = addDaysISO(s, 7)) {
      const e = addDaysISO(s, 6);
      ranges.push({ start: s, end: e > to ? to : e, label: formatDayMonthTH(s) });
    }
  } else {
    for (const m of monthsBetween(from, to)) {
      const s = m < from ? from : m, e = endOfMonthISO(m);
      ranges.push({ start: s, end: e > to ? to : e, label: monthLabelTH(m.slice(0, 7)) });
    }
  }
  let balance = series.startBalance, di = 0;
  return ranges.map((r) => {
    const b: CashflowBucket = { ...r, in: 0, out: 0, balance, events: [] };
    while (di < series.days.length && series.days[di].date <= r.end) {
      const d = series.days[di++];
      b.in += d.in; b.out += d.out; b.balance = d.balance; b.events.push(...d.events);
    }
    balance = b.balance;
    return b;
  });
}

/** วันแรกที่เงินคงเหลือติดลบ (null = ไม่ติดลบเลยในช่วงนี้) */
export function firstNegativeDay(days: CashflowDay[]): CashflowDay | null {
  return days.find((d) => d.balance < 0) ?? null;
}

export type LowCashResult = {
  /** วันแรกที่เงินคงเหลือต่ำกว่าเงินกันขั้นต่ำ (null = ไม่ต่ำกว่าเลย) — นับยอดเริ่มด้วย (วันนี้ก็ต่ำแล้ว = from) */
  first: { date: string; balance: number } | null;
  /** จุดต่ำสุดในช่วง */
  low: { date: string; balance: number };
  /** ต้องหาเงินเพิ่มอย่างน้อยเท่าไรให้ไม่ต่ำกว่าเงินกันขั้นต่ำตลอดช่วง (0 = พอ) */
  shortfall: number;
};

/** เงินจะต่ำกว่าเงินกันขั้นต่ำ (buffer) เมื่อไร — ใช้ทั้งแถบเตือนบนหน้า และ cron เตือนทุกเช้า */
export function findLowCash(series: CashflowSeries, buffer: number, from: string): LowCashResult {
  let low = { date: from, balance: series.startBalance };
  let first: LowCashResult["first"] = series.startBalance < buffer ? { date: from, balance: series.startBalance } : null;
  for (const d of series.days) {
    if (d.balance < low.balance) low = { date: d.date, balance: d.balance };
    if (!first && d.balance < buffer) first = { date: d.date, balance: d.balance };
  }
  return { first, low, shortfall: Math.max(0, Math.round((buffer - low.balance) * 100) / 100) };
}

export type PayRunPlan = {
  /** PO ที่ควรจ่ายรอบนี้ (เก่าสุดก่อน จนเต็มงบ) */
  picked: CashflowEvent[];
  /** PO ที่ครบกำหนดในรอบแต่งบไม่พอ */
  left: CashflowEvent[];
  total: number;
};

/**
 * จัดรอบจ่ายร้านค้าตามงบ — PO ที่ครบกำหนดภายใน until (รวมที่เลยกำหนดแล้ว) เรียง "ครบกำหนดก่อน → ยอดน้อยก่อน" แล้วหยิบจนเต็มงบ
 * ใบที่ใหญ่เกินงบที่เหลือ ข้ามไปหยิบใบถัดไปที่ใส่ได้ (ไม่หยุดทั้งรอบเพราะใบเดียว)
 */
export function planPayRun(events: CashflowEvent[], budget: number, until: string): PayRunPlan {
  const due = events.filter((e) => e.direction === "out" && e.source === "purchase_order" && e.docId && e.date <= until)
    .sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
  const picked: CashflowEvent[] = [], left: CashflowEvent[] = [];
  let total = 0;
  for (const e of due) {
    if (total + e.amount <= budget + 0.005) { picked.push(e); total += e.amount; } else left.push(e);
  }
  return { picked, left, total: Math.round(total * 100) / 100 };
}

export type CashflowTotals = { in: number; out: number; net: number; count: number };

export function totals(events: CashflowEvent[]): CashflowTotals {
  let inAmt = 0;
  let outAmt = 0;
  for (const e of events) {
    if (e.direction === "in") inAmt += e.amount;
    else outAmt += e.amount;
  }
  return { in: inAmt, out: outAmt, net: inAmt - outAmt, count: events.length };
}

/** รวมยอดแยกตามแหล่ง — ใช้ทำการ์ดสรุป */
export function totalsBySource(
  events: CashflowEvent[],
): { source: CashflowSource; in: number; out: number; count: number }[] {
  const map = new Map<CashflowSource, { source: CashflowSource; in: number; out: number; count: number }>();
  for (const e of events) {
    const cur = map.get(e.source) ?? { source: e.source, in: 0, out: 0, count: 0 };
    if (e.direction === "in") cur.in += e.amount;
    else cur.out += e.amount;
    cur.count += 1;
    map.set(e.source, cur);
  }
  return [...map.values()].sort((a, b) => b.in + b.out - (a.in + a.out));
}

/** รวมยอดรายเดือน — ใช้ทำกราฟแท่ง */
export function totalsByMonth(
  days: CashflowDay[],
): { month: string; in: number; out: number; net: number; endBalance: number }[] {
  const map = new Map<string, { month: string; in: number; out: number; net: number; endBalance: number }>();
  for (const d of days) {
    const month = d.date.slice(0, 7);
    const cur = map.get(month) ?? { month, in: 0, out: 0, net: 0, endBalance: 0 };
    cur.in += d.in;
    cur.out += d.out;
    cur.net = cur.in - cur.out;
    cur.endBalance = d.balance;   // วันสุดท้ายของเดือนที่มีรายการ = ยอดคงเหลือสิ้นเดือน
    map.set(month, cur);
  }
  return [...map.values()].sort((a, b) => a.month.localeCompare(b.month));
}

// ============================================================
// แสดงผล
// ============================================================

/** ฿1,234,567 — ตัดทศนิยมทิ้งเพื่อให้อ่านตัวเลขใหญ่ง่าย */
export const THB = (n: number): string =>
  (n < 0 ? "-฿" : "฿") + Math.abs(Math.round(n)).toLocaleString("th-TH");

/** ย่อหลักล้าน/พัน สำหรับแกนกราฟ เช่น 1.2 ล้าน */
export function THBShort(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)} ล้าน`;
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${Math.round(abs)}`;
}

/** ชื่อเดือนไทยแบบสั้น จาก "YYYY-MM" */
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export function monthLabelTH(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${TH_MONTHS[(m || 1) - 1]} ${String((y || 0) + 543).slice(-2)}`;
}


// ============================================================
// รายการที่กรอกเอง (ค่าเช่า · ค่าน้ำไฟ · ภาษี · ประกันสังคม)
// ============================================================

export type ManualRepeatKind = "once" | "monthly";

/** หมวดที่ใช้บ่อย — เลือกจากดรอปดาวน์ได้ หรือพิมพ์เองก็ได้ */
export const MANUAL_CATEGORIES = [
  "ค่าเช่า",
  "ค่าน้ำ / ค่าไฟ",
  "อินเทอร์เน็ต / โทรศัพท์",
  "ภาษี",
  "ประกันสังคม",
  "ค่าขนส่ง",
  "ค่าบริการรายเดือน",
  "อื่น ๆ",
];

/**
 * วันที่ของรายการรายเดือนในเดือนที่ระบุ
 * day = 0 หมายถึงสิ้นเดือน · เดือนที่สั้นกว่าวันที่ระบุจะเลื่อนมาวันสุดท้ายให้เอง
 * (เช่น ตั้งวันที่ 31 เดือน ก.พ. จะได้ 28/29)
 */
export function manualDateInMonth(monthStart: string, day: number): string {
  return day <= 0 ? endOfMonthISO(monthStart) : dayOfMonthISO(monthStart, day);
}

/** ป้ายไทยของรอบ เช่น "ทุกวันที่ 5" / "ทุกสิ้นเดือน" / "ครั้งเดียว 5 ก.ย." */
export function manualScheduleLabel(
  kind: string, dayOfMonth: number | null | undefined, onceDate: string | null | undefined,
): string {
  if (kind === "once") return onceDate ? `ครั้งเดียว ${formatDayMonthTH(onceDate)}` : "ครั้งเดียว";
  if (dayOfMonth === 0) return "ทุกสิ้นเดือน";
  return dayOfMonth ? `ทุกวันที่ ${dayOfMonth}` : "ทุกเดือน";
}

const TH_MONTHS_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "2026-09-05" → "5 ก.ย." */
export function formatDayMonthTH(iso: string): string {
  const d = parseISO(iso);
  return `${d.getUTCDate()} ${TH_MONTHS_SHORT[d.getUTCMonth()]}`;
}


// ============================================================
// แยกบริษัท — กลุ่มมีหลายบริษัท (ไอ.เอส.จี. / หลุยส์ / …)
// กติกาตัวกรอง + สีประจำบริษัท อยู่ที่ของกลาง lib/company-filter.ts
// ============================================================

/** เฉพาะรายการของบริษัทที่เลือก ("all" = ทั้งกลุ่ม · "none" = ยังไม่ระบุบริษัท) */
export function filterEventsByCompany(events: CashflowEvent[], filter: CompanyFilter): CashflowEvent[] {
  return filter === COMPANY_ALL ? events : events.filter((e) => matchCompany(e.companyId, filter));
}

/** ยอดเงินในบัญชีตั้งต้นของบริษัทที่เลือก — บัญชีที่ยังไม่ระบุบริษัทนับเฉพาะตอนดูทั้งกลุ่ม / ยังไม่ระบุ */
export function openingForCompany(
  accounts: { company_id?: string | null; amount: number }[],
  filter: CompanyFilter,
): number {
  return accounts
    .filter((a) => matchCompany(a.company_id ?? null, filter))
    .reduce((s, a) => s + (Number(a.amount) || 0), 0);
}

export type CompanyCashSummary = SeriesSummary & {
  /** id บริษัท หรือ "none" = กองยังไม่ระบุ */
  key: string;
  company: CompanyRef | null;
  opening: number;
  /** กรอกเงินในบัญชีของบริษัทนี้ไว้หรือยัง — ยังไม่กรอก = เส้นเงินคงเหลือเริ่มจากศูนย์ เชื่อไม่ได้ */
  accountCount: number;
  /** จำนวนรายการที่ตกในช่วง (ไม่นับที่เลยปลายช่วง) */
  count: number;
};

/**
 * สรุปแยกบริษัท — แต่ละบริษัทมีเส้นเงินคงเหลือของตัวเอง (ยอดตั้งต้นของตัวเอง + รายการของตัวเอง)
 * รวมทั้งกลุ่มเงินอาจพอ แต่บริษัทเล็กอาจขาดอยู่คนเดียว — ต้องดูแยกถึงจะเห็น
 * คืนทุกบริษัทในทะเบียน (แม้ไม่มีรายการ) + กอง "ยังไม่ระบุ" เฉพาะเมื่อมีของค้างอยู่
 */
export function summarizeByCompany(
  events: CashflowEvent[],
  accounts: { company_id?: string | null; amount: number }[],
  companies: CompanyRef[],
  from: string,
  to: string,
): CompanyCashSummary[] {
  const keys: { key: string; company: CompanyRef | null }[] = [
    ...companies.map((c) => ({ key: c.id, company: c })),
    { key: COMPANY_NONE, company: null },
  ];
  const out: CompanyCashSummary[] = [];
  for (const { key, company } of keys) {
    const evs = filterEventsByCompany(events, key).filter((e) => e.date <= to);
    const accs = accounts.filter((a) => matchCompany(a.company_id ?? null, key));
    if (!company && !evs.length && !accs.length) continue;
    const opening = accs.reduce((s, a) => s + (Number(a.amount) || 0), 0);
    const series = buildDailySeries(evs, opening, from, to);
    out.push({
      key, company, opening, accountCount: accs.length, count: evs.length,
      ...summarizeDays(series.days, series.startBalance),
    });
  }
  return out;
}

/**
 * แหล่งที่ "ตั้งบริษัท" จากหน้ากระแสเงินสดได้ (ติ๊กหลายใบในตาราง / กดการ์ดบนกระดาน) + ตารางที่เก็บบริษัท
 * viaInstallment = รายการเป็นงวดผ่อน ต้องไปแก้ที่สัญญาเงินกู้ (ทุกงวดของสัญญาเปลี่ยนตาม)
 * ไม่อยู่ในนี้ = แก้ที่อื่นเท่านั้น:
 *   ใบขาย → หน้าใบขาย (บริษัท = หัวบิล/เลขใบกำกับ ห้ามเปลี่ยนเงียบ ๆ จากที่นี่)
 *   ใบวางบิล → ตามใบขายข้างในอัตโนมัติ · เงินเดือน → งวดเงินเดือน · รายการประจำ → ⚙️ ตั้งค่า
 */
export const COMPANY_ASSIGNABLE: Partial<Record<CashflowSource, { table: string; label: string; viaInstallment?: boolean }>> = {
  purchase_order: { table: "purchase_orders_v2", label: "ใบซื้อ" },
  china:          { table: "china_bills",        label: "บิลจีน" },
  loan:           { table: "loan_contracts",     label: "สัญญาเงินกู้ (ทุกงวด)", viaInstallment: true },
  od_interest:    { table: "od_facilities",      label: "วงเงิน OD" },
  card:           { table: "debt_cards",         label: "บัตรเครดิต" },
};

export const isCompanyAssignable = (s: string): boolean => !!COMPANY_ASSIGNABLE[s as CashflowSource];

/** บอกว่ารายการนี้ไปเปลี่ยนบริษัทได้ที่ไหน (กรณีเปลี่ยนจากหน้ากระแสเงินสดไม่ได้) */
export function companyEditHint(source: CashflowSource): string {
  if (isCompanyAssignable(source)) return "";
  switch (source) {
    case "sales_order":  return "เปลี่ยนบริษัทได้ที่หน้าใบขาย (บริษัทคือหัวบิลบนใบกำกับ)";
    case "billing_note": return "ตามใบขายที่อยู่ในใบวางบิลอัตโนมัติ";
    case "payroll":      return "ตามงวดเงินเดือน";
    case "manual":       return "แก้ได้ที่ ⚙️ ตั้งค่า → รายจ่าย/รายรับประจำ";
    case "subscription": return "แอป Subscription ยังไม่มีช่องบริษัท";
    default:             return "";
  }
}

/** แยกนับรายการที่ยังไม่ระบุบริษัทตามแหล่ง — ใช้บอกผู้ใช้ว่าต้องไปตั้งที่ไหน */
export function unassignedBySource(events: CashflowEvent[], to: string): { source: CashflowSource; count: number; in: number; out: number }[] {
  return totalsBySource(events.filter((e) => !e.companyId && e.date <= to));
}
