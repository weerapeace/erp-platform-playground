/**
 * เตือนหนี้ครบกำหนด (สเปกข้อ 7.5) — ของกลาง (คำนวณล้วน ไม่แตะฐานข้อมูล · ใช้ใน cron /api/cron/debt-due)
 *
 * กติกา: เตือนก่อน 7 วัน · 1 วัน · วันครบกำหนด · เลยแล้วเตือนซ้ำทุก 7 วัน (เลย 7 · 14 · 21 … วัน)
 * cron วันละครั้ง → แต่ละเกณฑ์เด้งครั้งเดียว ไม่ต้องจำว่าเคยส่ง
 */

export const DEBT_REMIND_BEFORE = [7, 1, 0] as const;
export const DEBT_REPEAT_OVERDUE_DAYS = 7;

export type DebtDue = {
  id: string;
  kind: "loan" | "card" | "od";
  name: string;
  due_date: string;      // YYYY-MM-DD
  amount: number;        // ยอดที่ต้องจ่าย (OD = 0 เพราะเป็นวันต่ออายุ)
  what: string;          // เช่น "งวดที่ 12" · "ใบแจ้งยอด" · "ต่ออายุวงเงิน"
};

/** จำนวนวันจากวันนี้ถึงวันครบกำหนด (ติดลบ = เลยแล้ว) · คิดแบบวันที่ล้วน ไม่สนเวลา/โซนเวลา */
export function daysBetween(today: string, due: string): number {
  const t = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
  const d = Date.UTC(+due.slice(0, 4), +due.slice(5, 7) - 1, +due.slice(8, 10));
  return Math.round((d - t) / 86400000);
}

/** วันนี้ควรเตือนรายการนี้ไหม */
export function shouldRemind(days: number): boolean {
  if ((DEBT_REMIND_BEFORE as readonly number[]).includes(days)) return true;
  return days < 0 && (-days) % DEBT_REPEAT_OVERDUE_DAYS === 0;
}

export function whenLabel(days: number): string {
  if (days < 0) return `เลยกำหนด ${-days} วัน`;
  if (days === 0) return "ครบกำหนดวันนี้";
  return `อีก ${days} วัน`;
}

/** คัดรายการที่ต้องเตือนวันนี้ เรียงจากเลยนานสุด → ใกล้สุด */
export function pickReminders(items: DebtDue[], today: string): (DebtDue & { days: number })[] {
  return items
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.due_date))
    .map((x) => ({ ...x, days: daysBetween(today, x.due_date) }))
    .filter((x) => shouldRemind(x.days))
    .sort((a, b) => a.days - b.days);
}

/** วันที่วันนี้ตามเวลาไทย (UTC+7) — cron รันตอน UTC */
export function todayBangkok(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}
