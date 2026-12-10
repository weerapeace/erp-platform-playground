/**
 * Vector Editor เซสชัน 11 — ลิงก์อนุมัติลูกค้า (ฝั่งหน้าเว็บ + ชนิดข้อมูล · ไม่มี secret)
 *   พนักงาน: สร้างลิงก์ (รูปตัวอย่างจากหน้าที่แก้) → คัดลอกลิงก์ / ส่งทางไลน์บริษัท (ต้องยืนยันก่อน) → ดูผล อนุมัติ/ขอแก้ + คอมเมนต์ลูกค้า
 *   ลูกค้า: /approve-design/<token> ไม่ต้องล็อกอิน · หมดอายุ/รหัส/ลายน้ำ/ปิดดาวน์โหลด ตั้งได้ต่อลิงก์
 */
import { apiFetch } from "@/lib/api";
import type { Tone } from "@/lib/tone";

export type VectorApprovalStatus = "pending" | "approved" | "changes";
export const VECTOR_APPROVAL_STATUS: Record<VectorApprovalStatus, { label: string; tone: Tone }> = {
  pending: { label: "รอลูกค้าตอบ", tone: "warning" },
  approved: { label: "ลูกค้าอนุมัติแล้ว", tone: "success" },
  changes: { label: "ลูกค้าขอแก้", tone: "danger" },
};

export type VectorApprovalRow = {
  id: string; file_id: string; version_id: string | null; mockup_version_id: string | null;
  title: string | null; note: string | null; status: VectorApprovalStatus;
  customer_name: string | null; customer_comment: string | null; decided_at: string | null;
  expires_at: string; has_pin: boolean; watermark: boolean; allow_download: boolean;
  view_count: number; last_viewed_at: string | null; sent_line_at: string | null; sent_line_by_name: string | null;
  cancelled_at: string | null; created_by_name: string | null; created_at: string;
  url: string | null; can_line: boolean;
};
export type NewApproval = { /** ชื่อไฟล์รูปตัวอย่างที่เพิ่งอัป (ชนิด export) — เซิร์ฟเวอร์หาเวอร์ชันจากชื่อนี้ */ mockup_file_name: string; version_id?: string | null; title?: string; note?: string; expires_days?: number; pin?: string; watermark?: boolean; allow_download?: boolean };

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok || j.error) throw new Error(j.error || `HTTP ${res.status}`);
  return j.data as T;
}
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const base = (fileId: string) => `/api/vector-files/${fileId}/approvals`;

export const listVectorApprovals = (fileId: string) => call<VectorApprovalRow[]>(base(fileId));
export const createVectorApproval = (fileId: string, b: NewApproval) => call<VectorApprovalRow>(base(fileId), post({ action: "create", ...b }));
export const cancelVectorApproval = (fileId: string, id: string, undo = false) => call<VectorApprovalRow>(base(fileId), post({ action: undo ? "restore" : "cancel", approval_id: id }));
/** ส่งลิงก์ทางไลน์บริษัทหาลูกค้าที่ผูกไว้กับร้าน — ส่งแล้วดึงกลับไม่ได้ ต้องยืนยันก่อนเรียก */
export const sendVectorApprovalLine = (fileId: string, id: string) => call<{ sent: number }>(base(fileId), post({ action: "send-line", approval_id: id }));

export const approvalExpired = (r: Pick<VectorApprovalRow, "expires_at">, now = Date.now()) => new Date(r.expires_at).getTime() < now;
