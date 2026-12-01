/**
 * กติกากลางของ "บิล / ประวัติการจ่าย" App Subscription — ไฟล์ pure ใช้ได้ทั้งหน้าจอ + API + เทสต์
 *
 * - เดือนที่ยังขาดบิล (missingBillMonths) — ใช้ร่วม พาเนล "บิลที่ยังขาด" (API missing-invoices) + แผงบิลในฟอร์ม
 * - บิลที่อาจซ้ำ (findDuplicateBills) · ยอดในบิลไม่ตรงราคาที่ตั้ง (billAmountMismatch) · สรุปยอดจ่ายรายปี (billYearSummary)
 */
import { toTHB, type Currency, type SubInvoice, type SubSettings, type Subscription } from "@/lib/subscriptions";

/** ย้อนดูกี่เดือน (รวมเดือนนี้) */
export const MISSING_WINDOW = 3;

export type YMD = { y: number; m: number; d: number }; // m = 1–12

/** วันนี้ตามเวลาไทย (เซิร์ฟเวอร์อยู่ UTC — ต้นเดือนตอนเช้ามืดยังเป็นเดือนเก่า ถ้าไม่ปรับ) */
export function bangkokToday(now = new Date()): YMD {
  const t = new Date(now.getTime() + 7 * 3600_000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

export const ymKey = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;

/** เดือนในหน้าต่างย้อนหลัง (ใหม่สุดก่อน) เช่น ["2026-12","2026-11","2026-10"] */
export function windowMonths(today: YMD, count = MISSING_WINDOW): string[] {
  return Array.from({ length: count }, (_, i) => {
    const idx = today.y * 12 + (today.m - 1) - i;
    return ymKey(Math.floor(idx / 12), (idx % 12) + 1);
  });
}

/**
 * เดือนที่ "ควรมีบิล" แต่ยังไม่มี และยังไม่ถูกข้าม (ใหม่สุดก่อน)
 * เดือนปัจจุบันนับเฉพาะเมื่อเลยวันตัดบัตรแล้ว · ไม่มีวันตัดบัตร = ไม่นับเดือนปัจจุบัน (กันเตือนก่อนบิลออก)
 */
export function missingBillMonths(
  billingDate: string | null | undefined,
  have: Iterable<string>, skipped: Iterable<string>,
  today: YMD = bangkokToday(), count = MISSING_WINDOW,
): string[] {
  const haveSet = new Set(have), skipSet = new Set(skipped);
  const billingDay = billingDate ? Number(String(billingDate).slice(8, 10)) || null : null;
  const cur = ymKey(today.y, today.m);
  return windowMonths(today, count).filter((month) => {
    if (month === cur && (billingDay == null || today.d < billingDay)) return false;
    return !haveSet.has(month) && !skipSet.has(month);
  });
}

/** รายการนี้ควรเช็กบิลรายเดือนไหม (รายเดือน + เปิดใช้งาน) */
export const expectsMonthlyBills = (s: Pick<Subscription, "billing_cycle" | "active">) => s.billing_cycle === "monthly" && s.active;

/**
 * ชื่อไฟล์สำหรับเทียบว่าซ้ำ — ตัดนามสกุล + ตัวพิมพ์ · ตัด " (1)" ที่เบราว์เซอร์เติมตอนโหลดซ้ำ เฉพาะชื่อที่มีเลขบิลในตัว
 * ⚠️ ชื่อกลาง ๆ อย่าง "invoice (91).pdf" (Adobe) — เลขในวงเล็บคือคนละบิล ห้ามตัด ไม่งั้นทุกบิลกลายเป็น "ซ้ำ"
 */
export function billFileKey(fileName: string): string {
  const name = fileName.toLowerCase().replace(/\.[a-z0-9]+$/, "").trim();
  const base = name.replace(/\s*\(\d+\)$/, "").trim();
  return /\d/.test(base) && base.length >= 6 ? base : name;
}

/** บิลที่อาจซ้ำ: ชื่อไฟล์เดียวกัน (หลังตัด " (1)") → id → เดือนของอีกใบ (ใบแรกที่เจอ) */
export function findDuplicateBills(invoices: Pick<SubInvoice, "id" | "month" | "file_name">[]): Map<string, string> {
  const byKey = new Map<string, Pick<SubInvoice, "id" | "month">[]>();
  for (const inv of invoices) {
    const k = billFileKey(inv.file_name);
    if (!k) continue;
    byKey.set(k, [...(byKey.get(k) ?? []), inv]);
  }
  const out = new Map<string, string>();
  for (const group of byKey.values()) {
    if (group.length < 2) continue;
    for (const inv of group) {
      const other = group.find((g) => g.id !== inv.id);
      if (other) out.set(inv.id, other.month);
    }
  }
  return out;
}

/** สกุลเงินของบิล (ว่าง = ถือว่าสกุลเดียวกับรายการ) */
const billCurrency = (inv: Pick<SubInvoice, "currency">, sub: Pick<Subscription, "currency">) => ((inv.currency || sub.currency) as Currency);

/** ยอดในบิลไม่ตรงราคาที่ตั้งไว้ (สกุลเงินต่างกัน / ไม่มียอด = ไม่เทียบ) */
export function billAmountMismatch(inv: Pick<SubInvoice, "amount" | "currency">, sub: Pick<Subscription, "cost" | "currency">): boolean {
  if (inv.amount == null) return false;
  if (billCurrency(inv, sub) !== sub.currency) return false;
  return Math.abs(Number(inv.amount) - (Number(sub.cost) || 0)) > 0.01;
}

export type BillYearSummary = {
  year: number;
  count: number;                         // จำนวนบิลในปี (ตามเดือนของบิล)
  totals: { currency: Currency; amount: number }[];
  thb: number | null;                    // รวมเป็นบาท (ไม่ส่งอัตรามา = null)
  missingAmount: number;                 // บิลที่ยังไม่มียอด
};

/** สรุปยอดจ่ายของปี (นับตามเดือนของบิล) — บิลที่อาจซ้ำนับครั้งเดียว */
export function billYearSummary(
  invoices: Pick<SubInvoice, "id" | "month" | "file_name" | "amount" | "currency">[],
  sub: Pick<Subscription, "currency">, year: number, settings?: Pick<SubSettings, "exchange_rate" | "eur_rate"> | null,
): BillYearSummary {
  const inYear = invoices.filter((i) => i.month?.startsWith(`${year}-`));
  const seen = new Set<string>();
  const sums = new Map<Currency, number>();
  let missingAmount = 0;
  for (const inv of inYear) {
    const k = billFileKey(inv.file_name);
    if (k && seen.has(k)) continue;
    if (k) seen.add(k);
    if (inv.amount == null) { missingAmount++; continue; }
    const cur = billCurrency(inv, sub);
    sums.set(cur, (sums.get(cur) ?? 0) + Number(inv.amount));
  }
  const totals = [...sums].map(([currency, amount]) => ({ currency, amount: Math.round(amount * 100) / 100 }));
  const thb = settings ? Math.round(totals.reduce((s, t) => s + toTHB(t.amount, t.currency, settings), 0)) : null;
  return { year, count: inYear.length, totals, thb, missingAmount };
}

const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "2026-11" → "พ.ย. 69" (short) / "พ.ย. 2569" */
export function fmtBillMonth(ym: string, short = false): string {
  const [y, m] = (ym ?? "").split("-").map(Number);
  const name = TH_MONTHS[m - 1];
  if (!name || !y) return ym;
  const be = y + 543;
  return `${name} ${short ? String(be).slice(-2) : be}`;
}
