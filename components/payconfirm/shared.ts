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
