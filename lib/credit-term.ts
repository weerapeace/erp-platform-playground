/**
 * เครดิตการจ่าย / เครดิตลูกค้า — ของกลาง "ตัวคิดวันครบกำหนดตัวเดียว" ของทั้งระบบ
 * (กระแสเงินสด · ใบวางบิล · ปฏิทินจัดซื้อ · หน้าตั้งเครดิตเทอม ใช้ตัวนี้ทั้งหมด)
 * เก็บเป็น text เดียว: partners_v2.purchase_credit_term / sales_credit_term / brands.sales_credit_term
 *
 * รูปแบบ (ชนิดตามสเปกการเงิน ข้อ 4 · 2026-12-08):
 *  immediate            ต้องชำระเลย (now)            = วันที่ส่ง/สั่ง
 *  days:N               กี่วัน (days)                 = + N วัน
 *  months:N             กี่เดือน วันที่เดียวกัน (mon)  = วันที่เดียวกันของอีก N เดือน (ไม่มีวันนั้น → วันสุดท้ายของเดือน)
 *  monthday:X[:S]       ทุกวันที่ X (dom)             = วันที่ X เดือนที่ส่ง · ส่งหลังวันที่ X → เดือนถัดไป · แล้วเลื่อนอีก S เดือน
 *  pool:X[:S]           รวบยอดจ่ายวันที่ X (pool)     = ทุกบิลในเดือนเดียวกัน จ่ายวันที่ X ของเดือนที่ส่ง + S เดือน (ไม่ดูว่าเลยวันหรือยัง)
 *  eom[:S]              สิ้นเดือน (eom)               = สิ้นเดือนที่ส่ง + S เดือน
 *  monthday_next:X      (ของเดิม) วันที่ X เดือนถัดไปเสมอ — ยังอ่านได้ ไม่มีในตัวเลือกใหม่แล้ว
 *  S = เลื่อนเดือน 0 (ไม่เลื่อน) | 1 | 2 · S=0 ไม่ต้องเขียน (ค่าเก่าในฐานข้อมูลใช้ต่อได้ทุกตัว)
 * วันที่ X ที่เกินวันของเดือน → ใช้วันสุดท้ายของเดือนนั้นเสมอ
 */
export type CreditTerm =
  | { type: "immediate" }
  | { type: "eom"; shift: number }
  | { type: "days"; value: number }
  | { type: "months"; value: number }
  | { type: "monthday"; value: number; shift: number }
  | { type: "pool"; value: number; shift: number }
  | { type: "monthday_next"; value: number };

export const CREDIT_SHIFT_MAX = 2;
const okShift = (v: string | undefined): number | null => {
  if (v === undefined || v === "") return 0;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= CREDIT_SHIFT_MAX ? n : null;
};

export function parseCreditTerm(s: string | null | undefined): CreditTerm | null {
  if (!s) return null;
  const [t, v, sh] = String(s).trim().split(":");
  const n = Number(v);
  const day = isFinite(n) && n >= 1 && n <= 31 ? Math.round(n) : null;
  switch (t) {
    case "immediate": return { type: "immediate" };
    case "eom": {       // eom หรือ eom:S
      const shift = okShift(v);
      return shift === null ? null : { type: "eom", shift };
    }
    case "days":      return isFinite(n) && n > 0 ? { type: "days", value: Math.round(n) } : null;
    case "months":    return isFinite(n) && n > 0 ? { type: "months", value: Math.round(n) } : null;
    case "monthday":
    case "pool": {
      const shift = okShift(sh);
      if (day === null || shift === null) return null;
      return { type: t, value: day, shift };
    }
    case "monthday_next": return day === null ? null : { type: "monthday_next", value: day };
    default:          return null;
  }
}

/** แปลงกลับเป็นข้อความที่เก็บ (S=0 ไม่เขียน → ค่าเดิมหน้าตาเหมือนเดิม) */
export function stringifyCreditTerm(t: CreditTerm): string {
  switch (t.type) {
    case "immediate": return "immediate";
    case "eom":       return t.shift ? `eom:${t.shift}` : "eom";
    case "days":
    case "months":
    case "monthday_next": return `${t.type}:${t.value}`;
    case "monthday":
    case "pool":      return t.shift ? `${t.type}:${t.value}:${t.shift}` : `${t.type}:${t.value}`;
  }
}

const shiftTxt = (n: number) => (n ? ` +${n} เดือน` : "");

/** ข้อความไทยอ่านง่าย เช่น "15 วัน", "ทุกวันที่ 5 (เดือนที่สั่ง)", "รวบยอดจ่ายวันที่ 25 +1 เดือน" */
export function formatCreditTerm(s: string | null | undefined): string {
  const t = parseCreditTerm(s);
  if (!t) return "—";
  switch (t.type) {
    case "immediate": return "ต้องชำระเลย";
    case "eom":       return t.shift ? `สิ้นเดือน${shiftTxt(t.shift)}` : "สิ้นเดือน (เดือนที่สั่ง)";
    case "days":      return `${t.value} วัน`;
    case "months":    return `${t.value} เดือน`;
    case "monthday":  return t.shift ? `ทุกวันที่ ${t.value}${shiftTxt(t.shift)}` : `ทุกวันที่ ${t.value} (เดือนที่สั่ง)`;
    case "pool":      return `รวบยอดจ่ายวันที่ ${t.value}${shiftTxt(t.shift)}`;
    case "monthday_next": return `วันที่ ${t.value} เดือนถัดไป`;
  }
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const fmt = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const lastDayOfMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();   // m = 0-based (เกิน 11 ได้ Date จัดปีให้)
/** วันที่ day ของเดือน (y, m) — m เกิน/ติดลบได้ · day เกินวันของเดือน → วันสุดท้าย */
const clampDate = (y: number, m: number, day: number) => {
  const first = new Date(y, m, 1);
  return new Date(first.getFullYear(), first.getMonth(), Math.min(day, lastDayOfMonth(first.getFullYear(), first.getMonth())));
};

/** วันครบกำหนดจ่าย ("YYYY-MM-DD") จากวันซื้อ/ส่ง + เครดิต · null ถ้าคำนวณไม่ได้ */
export function computeDueDate(orderDate: string | null | undefined, termStr: string | null | undefined): string | null {
  const term = parseCreditTerm(termStr);
  if (!term || !orderDate) return null;
  const d = new Date(String(orderDate).slice(0, 10) + "T00:00:00");
  if (isNaN(d.getTime())) return null;
  const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();

  switch (term.type) {
    case "immediate":
      return fmt(d);
    case "days":
      return fmt(new Date(y, m, day + term.value));
    case "months":
      return fmt(clampDate(y, m + term.value, day));
    case "eom":
      return fmt(clampDate(y, m + term.shift, 31));
    case "monthday":      // ส่งหลังวันที่ X → เดือนถัดไป แล้วเลื่อนอีก S เดือน
      return fmt(clampDate(y, m + (day > term.value ? 1 : 0) + term.shift, term.value));
    case "pool":          // รวบยอดทั้งเดือน จ่ายวันที่ X ของเดือนที่ส่ง + S
      return fmt(clampDate(y, m + term.shift, term.value));
    case "monthday_next": // ของเดิม: เดือนถัดไปเสมอ
      return fmt(clampDate(y, m + 1, term.value));
  }
}

// ────────────────────────────────────────────────────────────────
// ระยะเวลาส่งของ (Lead Time) ต่อร้าน — partners_v2.purchase_lead_time
// รูปแบบ: "N" = N วันนับจากวันสั่ง · "N|after_pay" = N วันนับจากวันชำระเงิน
// ────────────────────────────────────────────────────────────────
export type LeadTime = { days: number; afterPayment: boolean };

export function parseLeadTime(s: string | null | undefined): LeadTime | null {
  if (!s) return null;
  const [d, flag] = String(s).split("|");
  const n = Number(d);
  if (!isFinite(n) || n < 0) return null;
  return { days: Math.round(n), afterPayment: (flag ?? "").trim() === "after_pay" };
}

export function formatLeadTime(s: string | null | undefined): string {
  const t = parseLeadTime(s);
  if (!t) return "—";
  return `${t.days} วัน${t.afterPayment ? " (หลังชำระเงิน)" : ""}`;
}

/** วันของเข้า = วันตั้งต้น + lead time · baseDate เลือกเองตาม afterPayment (วันสั่ง หรือ วันจ่าย) */
export function computeArrivalDate(baseDate: string | null | undefined, leadStr: string | null | undefined): string | null {
  const t = parseLeadTime(leadStr);
  if (!t || !baseDate) return null;
  const d = new Date(String(baseDate).slice(0, 10) + "T00:00:00");
  if (isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + t.days);
  return fmt(d);
}

// ============================================================
// ช่องกรอกเครดิต = ของกลาง components/purchase-credit-term-input (เลือกแบบ + ใส่ตัวเลข X เอง + แบบอ่านอย่างเดียว)
// — ห้ามทำดรอปดาวน์รายการตายตัวเองในหน้า (เคยมี CREDIT_TERM_OPTIONS เลือกได้แค่ 5/10/15/25 → ยกเลิกแล้ว 2026-11-04)
// ============================================================

/** ตัวเลือกที่เอาไว้ทำปุ่มลัด "เติมให้ทุกรายที่ยังไม่ได้ตั้ง" */
export const CREDIT_TERM_QUICK: string[] = ["immediate", "days:15", "days:30", "days:45", "eom", "pool:25"];

/**
 * เครดิต "ฝั่งขาย" ของลูกค้าจากแถว partners_v2 — ช่องใหม่ sales_credit_term ก่อน
 * ว่าง → แปลงค่าเก่า payment_terms_days (จำนวนวัน) เป็นรูปแบบเดียวกัน · null = ยังไม่ตั้ง
 */
export function salesCreditTermOf(p: { sales_credit_term?: unknown; payment_terms_days?: unknown } | null | undefined): string | null {
  const t = String(p?.sales_credit_term ?? "").trim();
  if (t && parseCreditTerm(t)) return t;
  const days = Number(p?.payment_terms_days);
  return Number.isFinite(days) && days > 0 ? `days:${Math.round(days)}` : null;
}

/**
 * เครดิตขายที่ "ใช้จริง" ของลูกค้า/สาขา (กลุ่มแบรนด์ · สเปกการเงิน ข้อ 4)
 *   1) ตั้งทับที่สาขา (partners_v2.sales_credit_term)  → source "branch"
 *   2) ตามกลุ่มแบรนด์ (brands.sales_credit_term)        → source "group"
 *   3) ค่าเก่าจำนวนวัน (payment_terms_days)              → source "legacy"
 * ค่าเก่าอยู่หลังกลุ่ม — ไม่งั้นสาขาที่มีค่าเก่าค้างจะดูเหมือน "ตั้งทับ" ทั้งที่ไม่มีใครตั้ง
 */
export function resolveSalesCreditTerm(
  p: { sales_credit_term?: unknown; payment_terms_days?: unknown } | null | undefined,
  groupTerm?: string | null,
): { term: string | null; source: "branch" | "group" | "legacy" | null } {
  const own = String(p?.sales_credit_term ?? "").trim();
  if (own && parseCreditTerm(own)) return { term: own, source: "branch" };
  if (groupTerm && parseCreditTerm(groupTerm)) return { term: groupTerm, source: "group" };
  const legacy = salesCreditTermOf({ payment_terms_days: p?.payment_terms_days });
  return legacy ? { term: legacy, source: "legacy" } : { term: null, source: null };
}
