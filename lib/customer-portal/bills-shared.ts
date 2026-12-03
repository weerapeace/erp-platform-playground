/**
 * พอร์ทัลลูกค้า — ส่วน "ยอดค้างชำระ" · กติกากลาง (ใช้ได้ทั้ง server และหน้าเว็บ — ไม่มีการเรียกฐานข้อมูล)
 * เจ้าของเลือก 2026-12-03: แบบ A = โชว์เฉพาะใบที่ "วางบิลแล้ว" (issued) — ใบร่างไม่โชว์ (ร่างทั้ง 45 ใบยังไม่ได้บันทึกรับชำระ ลูกค้าจะเห็นยอดผิด)
 *   + 1 แท็บชำระแล้ว 90 วัน · 2 ปุ่มสอบถามบิลทางแชต · 3 เรียงใกล้/เลยกำหนดก่อน + ป้าย "อีก N วัน / เลย N วัน"
 */

/** สถานะที่ลูกค้าเห็นได้ — ร่าง/ยกเลิก ไม่ส่งออกเลย */
export const PORTAL_BILL_OPEN_STATUSES = ["issued"] as const;
export const PORTAL_BILL_PAID_DAYS = 90;
/** อีกไม่เกินกี่วันถึงกำหนด = ป้ายเตือนสีเหลือง */
export const PORTAL_BILL_SOON_DAYS = 7;

export type PortalBillState = "overdue" | "soon" | "open" | "paid";

export type PortalBill = {
  id: string;
  bill_number: string;
  bill_date: string | null;
  due_date: string | null;
  /** ยอดที่ต้องชำระ (หลังหัก ณ ที่จ่าย · หักที่รับชำระแล้ว) */
  amount_due: number;
  grand_total: number;
  wht_amount: number;
  state: PortalBillState;
  /** วันจากวันนี้ถึงกำหนด (ติดลบ = เลยกำหนด) · null = ไม่มีวันครบกำหนด */
  days_left: number | null;
  paid_date: string | null;
};

export type PortalBillLine = {
  doc_no: string;
  bill_date: string | null;
  amount: number;
  vat_amount: number;
  wht_amount: number;
  total_amount: number;
};

export type PortalBillsData = {
  ready: true;
  today: string;
  open: PortalBill[];
  paid: PortalBill[];
  total_due: number;
  overdue_due: number;
  overdue_count: number;
  /** ลิงก์เปิดแชตไลน์บริษัท (ต่อท้ายด้วยข้อความ) · null = ยังไม่ได้ตั้งไลน์บริษัท → ซ่อนปุ่มสอบถาม */
  chat_base: string | null;
};

/** วันนี้ตามเวลาไทย (YYYY-MM-DD) — ห้ามใช้ toISOString() ตรง ๆ (UTC ร่นวันช่วงเช้ามืด) */
export function thaiToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

const dayNum = (ymd: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : null;
};

/** จำนวนวันจาก today ถึง due (นับแบบวันปฏิทิน · ติดลบ = เลยกำหนด) */
export function daysBetween(today: string, due: string | null | undefined): number | null {
  if (!due) return null;
  const a = dayNum(today), b = dayNum(due);
  return a === null || b === null ? null : Math.round(b - a);
}

export function billState(daysLeft: number | null, paid: boolean): PortalBillState {
  if (paid) return "paid";
  if (daysLeft === null) return "open";
  if (daysLeft < 0) return "overdue";
  return daysLeft <= PORTAL_BILL_SOON_DAYS ? "soon" : "open";
}

/** ป้ายสั้นบนบิล */
export function dueLabel(b: Pick<PortalBill, "state" | "days_left">): string {
  if (b.state === "paid") return "ชำระแล้ว";
  if (b.days_left === null) return "ยังไม่กำหนดวัน";
  if (b.days_left < 0) return `เลย ${-b.days_left} วัน`;
  if (b.days_left === 0) return "ครบกำหนดวันนี้";
  return `อีก ${b.days_left} วัน`;
}

const RANK: Record<PortalBillState, number> = { overdue: 0, soon: 1, open: 2, paid: 3 };
/** เรียง: เลยกำหนดก่อน (เลยนานสุดก่อน) → ใกล้ครบ → ที่เหลือตามวันครบกำหนด */
export function sortBills(list: PortalBill[]): PortalBill[] {
  return [...list].sort((a, b) =>
    RANK[a.state] - RANK[b.state]
    || (a.days_left ?? 99999) - (b.days_left ?? 99999)
    || a.bill_number.localeCompare(b.bill_number));
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function summarize(open: PortalBill[]) {
  const overdue = open.filter((b) => b.state === "overdue");
  return {
    total_due: round2(open.reduce((s, b) => s + b.amount_due, 0)),
    overdue_due: round2(overdue.reduce((s, b) => s + b.amount_due, 0)),
    overdue_count: overdue.length,
  };
}

/** ลิงก์แชตไลน์บริษัทพร้อมข้อความ (oaMessage) */
export function chatBaseFor(basicId: string | null | undefined): string | null {
  const id = (basicId ?? "").trim();
  if (!id) return null;
  return `https://line.me/R/oaMessage/${encodeURIComponent(id.startsWith("@") ? id : `@${id}`)}/?`;
}
export const askBillText = (billNumber: string) => `สอบถามใบวางบิลเลขที่ ${billNumber}`;

export const fmtBaht = (n: number) => `฿${n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "2026-11-08" → "8 พ.ย. 69" (ไม่แปลงเขตเวลา — วันที่ในเอกสารเป็นวันปฏิทินอยู่แล้ว) */
export function fmtThaiDate(ymd: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  if (!m) return "-";
  return `${+m[3]} ${TH_MONTH[+m[2] - 1]} ${String((+m[1] + 543) % 100).padStart(2, "0")}`;
}
