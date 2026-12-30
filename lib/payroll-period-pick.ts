/**
 * งวดเงินเดือน — กติกากลาง "เปิดมาเป็นงวดไหน" และ "งวดไหนเก็บเข้ากลุ่มงวดเก่า" (pure · มีเทสต์)
 *   • เปิดมา = งวดของเดือนปัจจุบัน (เวลาไทย) ของบริษัทที่ใช้ล่าสุด — ไม่ต้องเปลี่ยนเองทุกเดือน (เจ้าของสั่ง 2026-12-30)
 *   • งวดเก่า = ล็อก/จ่าย/ยกเลิก/ส่ง Odoo แล้ว หรือเก่ากว่าเดือนก่อน (เหลือให้เห็นแค่เดือนนี้ + เดือนก่อน)
 * ใช้ที่ components/payroll/payroll-period-context + payroll-period-picker
 */
import { tr } from "@/lib/lang";

export type PayrollPeriod = {
  id: string;
  period_name: string;
  status: string;
  start_date?: string | null;
  end_date?: string | null;
  company_id?: string | null;
};

/** งวดที่ปิดแล้ว ไม่ต้องแก้ต่อ */
const CLOSED_STATUS = new Set(["locked", "paid", "cancelled", "synced_to_odoo"]);

/** วันนี้ตามเวลาไทย YYYY-MM-DD */
export const bangkokToday = (now: Date = new Date()): string => new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);

const day = (v: unknown) => String(v ?? "").slice(0, 10);
/** เลขเดือนต่อเนื่อง (ปี×12+เดือน) — เทียบข้ามปีได้ */
const monthNo = (iso: string) => Number(iso.slice(0, 4)) * 12 + Number(iso.slice(5, 7));

export function payrollPeriodStatusLabel(status: string): string {
  const map: Record<string, string> = {
    draft: tr("ร่าง", "Draft"),
    review: tr("รอตรวจ", "In review"),
    approved: tr("อนุมัติแล้ว", "Approved"),
    locked: tr("ล็อกแล้ว", "Locked"),
    paid: tr("จ่ายแล้ว", "Paid"),
    cancelled: tr("ยกเลิก", "Cancelled"),
    synced_to_odoo: tr("ส่ง Odoo แล้ว", "Sent to Odoo"),
  };
  return map[status] ?? status;
}

export function isCurrentPeriod(p: PayrollPeriod, today: string): boolean {
  const s = day(p.start_date), e = day(p.end_date);
  return !!s && !!e && s <= today && today <= e;
}

/** งวดเก่า (เก็บไว้ในกลุ่มพับ) — ไม่มีวันที่ = ดูจากสถานะอย่างเดียว */
export function isOldPeriod(p: PayrollPeriod, today: string): boolean {
  if (CLOSED_STATUS.has(p.status)) return true;
  const e = day(p.end_date);
  return !!e && monthNo(e) < monthNo(today) - 1;
}

/** แยกงวดที่ใช้อยู่ / งวดเก่า · ใหม่สุดขึ้นก่อน */
export function splitPeriods<T extends PayrollPeriod>(periods: T[], today: string): { active: T[]; old: T[] } {
  const sorted = [...periods].sort((a, b) => day(b.start_date).localeCompare(day(a.start_date)) || a.period_name.localeCompare(b.period_name, "th"));
  return { active: sorted.filter((p) => !isOldPeriod(p, today)), old: sorted.filter((p) => isOldPeriod(p, today)) };
}

/**
 * งวดที่เปิดมาให้ก่อน: งวดที่คลุมวันนี้ → (ยังไม่ได้สร้างงวดเดือนนี้) งวดล่าสุดที่เริ่มไปแล้ว → งวดแรกที่มี
 * หลายบริษัทในเดือนเดียวกัน: บริษัทที่ใช้ล่าสุดก่อน แล้วงวดที่กำลังตรวจ แล้วงวดร่าง
 */
export function defaultPeriod<T extends PayrollPeriod>(periods: T[], today: string, companyId?: string | null): T | null {
  const usable = periods.filter((p) => p.status !== "cancelled");
  const rank = (p: T) => (companyId && p.company_id === companyId ? 0 : 10) + (p.status === "review" ? 0 : p.status === "draft" ? 1 : 2);
  const best = (list: T[]) => [...list].sort((a, b) => rank(a) - rank(b) || day(b.start_date).localeCompare(day(a.start_date)))[0] ?? null;
  const current = usable.filter((p) => isCurrentPeriod(p, today));
  if (current.length) return best(current);
  const started = usable.filter((p) => day(p.start_date) && day(p.start_date) <= today);
  const latest = started.reduce((m, p) => (day(p.start_date) > m ? day(p.start_date) : m), "");
  return best(started.filter((p) => day(p.start_date) === latest)) ?? usable[0] ?? periods[0] ?? null;
}
