/** ชนิดข้อมูล + ตัวช่วยที่หน้า PayConfirm ใช้ร่วมกัน (components/payconfirm/*) */
import type { PayCandidate, PayMatchStatus } from "@/lib/payconfirm";

/** สีบริษัท (สเปกการเงินข้อ 0.4) — ชิปบัญชี ป้ายบริษัท */
export const COMPANY_COLORS: Record<string, string> = { LOUIS: "#1B2A5C", LM: "#1B2A5C", ISG: "#E8590C" };

export type PayRow = {
  id: string; channel: string; slip_file_id: string | null; file_name: string;
  amount: number | null; paid_at: string | null; to_name: string; to_account: string; from_bank: string; to_bank: string; ref_no: string;
  from_account_id: string | null; status: PayMatchStatus; confidence: number | null; match_reason: string;
  target_source: string | null; target_id: string | null; target_label: string; candidates: PayCandidate[];
  error: string; cut_at: string | null; cut_by: string | null; undone_at: string | null; undone_by: string | null;
  created_by: string | null; created_at: string; slip_url: string | null; slip_mime: string;
  mail_box: string | null; mail_subject: string; mail_from: string; mail_body: string; direction: "in" | "out";
};

export type BankAccount = {
  id: string; company_id: string | null; bank_id: string | null; account_no: string; account_name: string; nickname: string; note: string;
  sort_order: number; is_active: boolean; bank_name: string; company_code: string; company_name: string; label: string;
};

export type Payable = { id: string; source: string; ref: string; party: string; amount: number; date: string; href: string | null; companyId: string | null };

export const money = (n: number | string | null | undefined): string =>
  Number(n ?? 0).toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** อ่าน response แบบกัน "ไม่ใช่ JSON" */
export async function readJson(res: Response): Promise<Record<string, unknown> & { error?: unknown; rows?: unknown; data?: unknown; counts?: unknown; accounts?: unknown; settings?: unknown; warning?: unknown; hint?: unknown; note?: unknown }> {
  const txt = await res.text();
  try { return txt ? JSON.parse(txt) : {}; } catch { return { error: res.status === 413 ? "ไฟล์ใหญ่เกินไป" : `ระบบตอบผิดพลาด (${res.status})` }; }
}

/** ฿54,941 (เต็มบาทไม่มีทศนิยม · มีสตางค์โชว์ 2 หลัก) — ตามภาพดีไซน์ 12 */
export const baht = (n: number | string | null | undefined): string => {
  const v = Number(n ?? 0);
  const frac = Math.abs(Math.round(v * 100) % 100) !== 0;
  return `฿${v.toLocaleString("th-TH", { minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 })}`;
};

/** "วันนี้ 10:40" / "เมื่อวาน 09:12" / "08/12 14:32" (เวลาไทย) */
export function whenLabel(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso); if (!Number.isFinite(t)) return "";
  const day = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
  const d = day(t), today = day(Date.now()), yest = day(Date.now() - 86400_000);
  const hm = new Date(t + 7 * 3600_000).toISOString().slice(11, 16);
  if (d === today) return `วันนี้ ${hm}`;
  if (d === yest) return `เมื่อวาน ${hm}`;
  return `${d.slice(8, 10)}/${d.slice(5, 7)} ${hm}`;
}

/** ชื่อธนาคารสั้น ๆ "ธนาคารกสิกรไทย (KBank)" → "กสิกรไทย" */
export const bankShort = (s: string | null | undefined): string => String(s ?? "").replace(/^ธนาคาร/, "").replace(/\s*\(.*\)\s*$/, "").trim();
