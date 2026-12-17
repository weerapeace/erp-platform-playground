/**
 * คำตัดสินรหัสที่ "ไม่พบ SKU" ตอนเทียบยอดกับโปรแกรมเดิม (แท็บเทียบโปรแกรมเดิม หน้าสต๊อกรวม · เจ้าของเลือก 2026-12-17 ข้อ 1-6)
 *   use = ยังใช้ (จับคู่ SKU แล้ว = นับเป็นตรง/ไม่ตรงตามยอด) · stop = เลิกขายแล้ว · non = ไม่ใช่สินค้าขาย (ของแถม/ค่าส่ง ฯลฯ) · later = ไว้ก่อน
 *   stop / non = ไม่ขึ้นในกลุ่ม "ไม่พบ SKU" รอบหน้า + ไม่นับใน % ตรง · เปลี่ยนใจได้ (ล้างคำตัดสิน = กลับเป็นยังไม่ตัดสิน)
 *   หลักฐาน: ยอดในไฟล์ · อยู่บนร้านไหน (รหัสตัวเลือกบนร้านที่ดึงทุกชั่วโมง) · ขาย 30 วัน (ออเดอร์จากร้าน)
 *   ที่เก็บ = ตาราง stock_compare_decisions (server: lib/stock-compare-server)
 */
import { tr } from "@/lib/lang";

export const DECISIONS = ["use", "stop", "non", "later"] as const;
export type Decision = (typeof DECISIONS)[number];
export const isDecision = (x: unknown): x is Decision => (DECISIONS as readonly string[]).includes(String(x));

/** ป้ายคำตัดสิน (เรียกตอน render = สลับภาษาได้) */
export const decisionLabel = (d: Decision): string => ({
  use: tr("ยังใช้", "Still used"),
  stop: tr("เลิกขายแล้ว", "Discontinued"),
  non: tr("ไม่ใช่สินค้าขาย", "Not a product"),
  later: tr("ไว้ก่อน", "Later"),
})[d];

/** คำตัดสินที่ "ตัดออก" จากการเทียบ (ไม่ขึ้นซ้ำ · ไม่นับใน % ตรง) */
export const SKIPPED_DECISIONS: readonly Decision[] = ["stop", "non"];
export const isSkipped = (d: Decision | null | undefined) => !!d && SKIPPED_DECISIONS.includes(d);

export type CodeEvidence = {
  /** ร้านที่ยังมีรหัสนี้อยู่ (ป้ายร้าน) */
  shops: string[];
  /** มีรายการที่เปิดขายอยู่อย่างน้อย 1 รายการ */
  open: boolean;
  /** ขายใน 30 วันล่าสุด (ชิ้น · ทุกร้านรวม) */
  sold_30: number;
};

/** คำแนะนำจากหลักฐาน: อยู่บนร้าน / มีขาย / ยังมียอด = ยังใช้ · ไม่มีอะไรเลย = น่าจะเลิก */
export function recommendDecision(ext: number, ev: CodeEvidence): "use" | "stop" {
  return ev.shops.length > 0 || ev.sold_30 > 0 || ext > 0 ? "use" : "stop";
}

/** ตัวที่ตั้ง "เลิกขาย" ทีละชุดได้ (ข้อ 3): ยังไม่ตัดสิน/ไว้ก่อน + ยอด 0 + ไม่อยู่บนร้าน + ไม่มีขาย 30 วัน */
export function canAutoStop(r: { ext: number; decision?: Decision | null; shops?: string[]; sold_30?: number }): boolean {
  return (!r.decision || r.decision === "later") && r.ext <= 0 && !(r.shops?.length) && !(r.sold_30 ?? 0);
}

/** สรุปเทียบ: % ตรง คิดจากรายการที่ไม่ได้ตัดออก (เลิกขาย/ไม่ใช่สินค้า ไม่นับ) */
export function pctSame(same: number, total: number, skipped: number): number {
  const base = total - skipped;
  return base > 0 ? Math.round((same / base) * 1000) / 10 : 0;
}
