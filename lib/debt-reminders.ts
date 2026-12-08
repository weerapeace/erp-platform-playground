/**
 * เตือนหนี้ครบกำหนด (สเปกข้อ 7.5) — ของกลาง (คำนวณล้วน ไม่แตะฐานข้อมูล · ใช้ใน cron /api/cron/debt-due)
 *
 * กติกา: เตือนก่อน 7 วัน · 1 วัน · วันครบกำหนด · เลยแล้วเตือนซ้ำทุก 7 วัน (เลย 7 · 14 · 21 … วัน)
 * cron วันละครั้ง → แต่ละเกณฑ์เด้งครั้งเดียว ไม่ต้องจำว่าเคยส่ง
 * เปิด/ปิดแต่ละเกณฑ์ + ช่องทาง (ในแอป · LINE) ได้ที่การ์ด "ตั้งค่าการเตือน" หน้า /bank-debts
 *   เก็บที่ china_app_settings skey "debt_reminder_settings" (ค่าตั้งกลางทั้งบริษัท) · API /api/bank-debts/reminder-settings
 */

export const DEBT_REMIND_BEFORE = [7, 1, 0] as const;
export const DEBT_REPEAT_OVERDUE_DAYS = 7;
export const DEBT_REMINDER_SETTINGS_KEY = "debt_reminder_settings";

export type DebtReminderSettings = {
  /** เตือนล่วงหน้า 7 วัน */
  before7: boolean;
  /** เตือนล่วงหน้า 1 วัน */
  before1: boolean;
  /** เตือนวันครบกำหนด (ดีไซน์ไม่มีสวิตช์ — เปิดไว้ตามสเปก 7.5) */
  onDue: boolean;
  /** เตือนซ้ำทุกสัปดาห์เมื่อเลยกำหนด */
  repeatOverdue: boolean;
  /** ช่องทาง: กระดิ่งในแอป */
  inApp: boolean;
  /** ช่องทาง: LINE (ส่งตรงถึงคนรับที่ผูก LINE แล้ว + กลุ่มหลักถ้าเปิดเหตุการณ์ debt_due ในศูนย์ LINE) */
  line: boolean;
};

export const DEFAULT_DEBT_REMINDER_SETTINGS: DebtReminderSettings = {
  before7: true, before1: true, onDue: true, repeatOverdue: true, inApp: true, line: true,
};

export const DEBT_REMINDER_LABELS: Record<keyof DebtReminderSettings, string> = {
  before7: "เตือนล่วงหน้า 7 วัน",
  before1: "เตือนล่วงหน้า 1 วัน",
  onDue: "เตือนวันครบกำหนด",
  repeatOverdue: "เตือนซ้ำทุกสัปดาห์เมื่อเลยกำหนด",
  inApp: "แจ้งในแอป",
  line: "แจ้งทาง LINE",
};

/** ทำความสะอาดค่าที่อ่านจากฐานข้อมูล/ส่งมาจากหน้าจอ — ช่องที่ไม่ใช่ true/false ใช้ค่าเริ่ม */
export function cleanDebtReminderSettings(raw: unknown): DebtReminderSettings {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_DEBT_REMINDER_SETTINGS };
  for (const k of Object.keys(out) as (keyof DebtReminderSettings)[]) {
    if (typeof src[k] === "boolean") out[k] = src[k] as boolean;
  }
  return out;
}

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

/** วันนี้ควรเตือนรายการนี้ไหม (ไม่ส่งค่าตั้ง = เปิดทุกเกณฑ์ · รับเลขได้เพื่อใช้กับ .every/.filter ตรง ๆ) */
export function shouldRemind(days: number, settings?: DebtReminderSettings | number): boolean {
  const s = settings && typeof settings === "object" ? settings : DEFAULT_DEBT_REMINDER_SETTINGS;
  if (days === 7) return s.before7;
  if (days === 1) return s.before1;
  if (days === 0) return s.onDue;
  if (days > 0) return false;
  return s.repeatOverdue && (-days) % DEBT_REPEAT_OVERDUE_DAYS === 0;
}

export function whenLabel(days: number): string {
  if (days < 0) return `เลยกำหนด ${-days} วัน`;
  if (days === 0) return "ครบกำหนดวันนี้";
  return `อีก ${days} วัน`;
}

/** คัดรายการที่ต้องเตือนวันนี้ เรียงจากเลยนานสุด → ใกล้สุด */
export function pickReminders(items: DebtDue[], today: string, settings?: DebtReminderSettings): (DebtDue & { days: number })[] {
  return items
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.due_date))
    .map((x) => ({ ...x, days: daysBetween(today, x.due_date) }))
    .filter((x) => shouldRemind(x.days, settings))
    .sort((a, b) => a.days - b.days);
}

/** วันที่วันนี้ตามเวลาไทย (UTC+7) — cron รันตอน UTC */
export function todayBangkok(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}
