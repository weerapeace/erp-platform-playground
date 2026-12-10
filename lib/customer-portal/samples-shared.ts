/**
 * พอร์ทัลลูกค้า — ส่วน "งานตัวอย่าง" · กติกากลาง (ใช้ทั้งหลังบ้านและหน้าเว็บ · ไม่แตะฐานข้อมูล)
 *   - แปลงสถานะใบงานออกแบบ (design_sheets.status / erp_workflow_states) → คำที่ลูกค้าเข้าใจ + ขั้นที่ 1-4
 *   - งานที่ "จบแล้ว" (is_terminal: ตั้ง SKU แล้ว · ยกเลิก · ทำตัวอย่างใบเดียว state_8 · จบแล้ว state_9) ไม่โชว์
 *   - "รอคุณตอบ" = ส่งลูกค้าดูแล้ว (sent_customer)
 * ชนิดข้อมูลที่ส่งให้ลูกค้า = PortalSample / PortalSampleDetail — ห้ามเพิ่มช่องต้นทุน/ร้านผลิต/โน้ตภายใน/comment ภายใน
 */

import type { Tone } from "@/lib/tone";

export type SampleTone = Extract<Tone, "neutral" | "info" | "warning" | "success">;

export type PortalSample = {
  id: string;
  code: string;
  name: string;
  brand_name: string | null;
  stage_label: string;
  tone: SampleTone;
  /** ขั้นที่ 1-4 (ออกแบบ → ทำตัวอย่าง → ส่งให้ดู → อนุมัติ) */
  step: number;
  waiting_you: boolean;
  /** วันนัดส่งที่บอกลูกค้า = "วันส่งงาน / วันนัด" ของใบงาน (deadline · ใบเก่าที่มีแต่ appointment_date ใช้ค่านั้น) — รวมช่อง 2026-12-10 */
  appointment_date: string | null;
  cover_url: string | null;
  updated_at: string | null;
};

export type PortalSampleDetail = PortalSample & { images: string[] };

export const SAMPLE_STEPS = ["ออกแบบ", "ทำตัวอย่าง", "ส่งให้ดู", "อนุมัติ"] as const;

/** สถานะที่ลูกค้าเห็น — คีย์ที่ไม่รู้จัก (เจ้าของเพิ่มสถานะใหม่) = "กำลังดำเนินการ" */
const STAGE: Record<string, { label: string; tone: SampleTone; step: number }> = {
  design: { label: "กำลังออกแบบ", tone: "neutral", step: 1 },
  revising: { label: "กำลังทำตัวอย่าง / แก้ตามที่คุณบอก", tone: "info", step: 2 },
  quoted: { label: "กำลังเตรียมส่งให้คุณดู", tone: "info", step: 2 },
  sent_customer: { label: "รอคุณตอบ", tone: "warning", step: 3 },
  approved: { label: "คุณอนุมัติแล้ว · เตรียมผลิต", tone: "success", step: 4 },
};
const STAGE_UNKNOWN = { label: "กำลังดำเนินการ", tone: "info" as SampleTone, step: 2 };

/** สถานะที่ถือว่าจบแล้ว ถ้าโหลดตารางสถานะไม่ได้ (ตรงกับ lib/work-canvas SHEET_CLOSED_FALLBACK + จบแล้ว/ยกเลิก) */
export const SAMPLE_CLOSED_FALLBACK = ["sku_created", "cancelled", "state_8", "state_9"] as const;

export const WAITING_YOU_STATUS = "sent_customer";

export function sampleStage(status: string | null | undefined): { label: string; tone: SampleTone; step: number; waiting_you: boolean } {
  const s = String(status ?? "");
  const st = STAGE[s] ?? STAGE_UNKNOWN;
  return { ...st, waiting_you: s === WAITING_YOU_STATUS };
}

/** เรียง: วันนัดใกล้สุด → แก้ล่าสุด (เจ้าของไม่ได้เลือกให้ดันงาน "รอคุณตอบ" ขึ้นก่อน — 2026-12-03) */
export function sortSamples<T extends Pick<PortalSample, "appointment_date" | "updated_at">>(rows: T[]): T[] {
  return rows.slice().sort((a, b) => {
    const ad = a.appointment_date ?? "9999", bd = b.appointment_date ?? "9999";
    if (ad !== bd) return ad < bd ? -1 : 1;
    return String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""));
  });
}
