/** ชนิดข้อมูล + ตัวช่วยที่หน้า "ตรวจตามสเตทเมนต์" ใช้ร่วมกัน (components/reconcile/*) */
import { COMPANY_COLORS, type BankAccount } from "@/components/payconfirm/shared";
import type { ReconRow, ReconStatus, ReconSummary, SystemRecord } from "@/lib/reconcile";

export { COMPANY_COLORS };
export type { BankAccount };

/** ชื่อบริษัทบนชิปบัญชี (ตามดีไซน์ภาพ 13) */
const COMPANY_SHORT: Record<string, string> = { LOUIS: "Louis Montini", LM: "Louis Montini", ISG: "ISG Trading" };
export const companyShort = (a: Pick<BankAccount, "company_code" | "company_name">): string => COMPANY_SHORT[a.company_code] ?? (a.company_name || "ไม่ระบุบริษัท");
export const companyColor = (code: string): string => COMPANY_COLORS[code] ?? "#64748B";
/** ข้อความบนชิปบัญชี (ไม่มีป้ายบริษัทซ้ำ) เช่น "กสิกร xxx-1234" */
export const accountChipText = (a: Pick<BankAccount, "label">): string => {
  const parts = a.label.split(" · ");
  return parts.length > 1 ? parts.slice(1).join(" · ") : a.label;
};

export type ReconData = {
  rows: ReconRow[]; summary: ReconSummary; lineCount: number; files: number; limits: string[]; unpaired: SystemRecord[];
};
export type StatusColors = Record<ReconStatus, string>;

/** ฿1,284,330 (ทศนิยมเฉพาะที่มีเศษ) · signed = ใส่ + / − นำหน้า */
export function baht(n: number | null | undefined, signed = false): string {
  const v = Number(n ?? 0);
  const s = Math.abs(v).toLocaleString("th-TH", { minimumFractionDigits: Number.isInteger(Math.round(v * 100) / 100) ? 0 : 2, maximumFractionDigits: 2 });
  if (!signed) return `${v < 0 ? "-" : ""}฿${s}`;
  return `${v < 0 ? "-" : "+"}฿${s}`;
}

/** สีโปร่ง (#RRGGBB + alpha) */
export const tint = (hex: string, alpha: number): string => `${hex}${Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, "0")}`;

export const ddmm = (iso: string | null | undefined): string => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "");

/** อ่าน response แบบกัน "ไม่ใช่ JSON" */
export async function readJson(res: Response): Promise<Record<string, unknown>> {
  const txt = await res.text();
  try { return txt ? JSON.parse(txt) : {}; } catch { return { error: res.status === 413 ? "ไฟล์ใหญ่เกินไป" : `ระบบตอบผิดพลาด (${res.status})` }; }
}

/** ข้อความ "ตามระบบ" ของแถว เช่น "PO-2026-00285 · บันทึกจ่าย ฿4,118" */
export function systemText(r: ReconRow): string {
  if (!r.system) return "ไม่พบรายการในระบบ";
  const s = r.system;
  const amt = r.systemAmount ?? s.amount;
  return [s.title, `${s.verb} ${baht(Math.abs(amt))}`].filter(Boolean).join(" · ");
}
