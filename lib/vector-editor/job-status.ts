/**
 * สถานะงานต่อไฟล์ Vector (O4 · เจ้าของตัดสิน 2026-12-10 "สถานะเป็นต่อไฟล์") — ของกลางตัวเดียว ทั้งตัวแก้ไข/คลัง/กล่องใบสั่งขาย ใช้ร่วมกัน
 *   คอลัมน์: erp_vector_files.job_status (+ job_status_at, job_status_by_name) · null = ยังไม่ตั้ง
 *   อ่าน: readVectorJobStatus(row) · เขียน: setVectorJobStatus(id, status) (lib/vector-editor/client) → POST /api/vector-files/[id] { action: "job-status" } (vector.edit · audit)
 *   ⚠️ เพิ่มสถานะใหม่ → แก้ที่นี่ + CHECK ใน migration
 */
import type { Tone } from "@/lib/tone";

export const VECTOR_JOB_STATUSES = ["draft", "waiting_customer", "confirmed", "production"] as const;
export type VectorJobStatus = (typeof VECTOR_JOB_STATUSES)[number];

export const VECTOR_JOB_STATUS_INFO: Record<VectorJobStatus, { label: string; tone: Tone }> = {
  draft: { label: "ร่าง", tone: "neutral" },
  waiting_customer: { label: "รอลูกค้ายืนยัน", tone: "warning" },
  confirmed: { label: "ลูกค้ายืนยันแล้ว", tone: "info" },
  production: { label: "พร้อมผลิต", tone: "success" },
};

export const isVectorJobStatus = (v: unknown): v is VectorJobStatus => typeof v === "string" && (VECTOR_JOB_STATUSES as readonly string[]).includes(v);

/** แถว → สถานะที่ตั้งไว้ (ไม่ได้ตั้ง/ค่าแปลก = null) */
export function readVectorJobStatus(r: { job_status?: string | null } | null | undefined): VectorJobStatus | null {
  return isVectorJobStatus(r?.job_status) ? r.job_status : null;
}

/** ชื่อเรียกสั้น (ตามที่แจ้งเซสชันตัวแก้ไข) — ตัวเดียวกับ readVectorJobStatus · เขียนใช้ setVectorJobStatus ใน lib/vector-editor/client */
export const readJobStatus = readVectorJobStatus;
