/**
 * พอร์ทัลลูกค้า ส่วน "สถานะงาน" — กติกาแสดงผล (pure · ใช้ได้ทั้ง server และหน้าเว็บ · เทสต์ได้)
 * เจ้าของเลือก 2026-12-03: ชิป ทั้งหมด · กำลังผลิต · รอวัตถุดิบ · พร้อมส่ง · ส่งแล้ว · การ์ด/ตาราง/ปฏิทิน · จับกลุ่มตามเดือนนัดส่ง
 *
 * ขั้นงานมาจาก lib/so-order-stage (soLineStageMulti) เท่านั้น — ไฟล์นี้แค่ "จัดกลุ่ม" ให้ลูกค้าอ่านง่าย:
 *   ส่งแล้ว   = ขั้น 4 (ส่งครบ / ใบสั่งขายกดส่งแล้ว)
 *   พร้อมส่ง  = ขั้น 3 (ผลิตเสร็จ รอส่ง)
 *   รอวัตถุดิบ = ขั้น 0-1 + ใบสั่งผลิตอย่างน้อย 1 ใบยังรอของ (lib/customer-portal/status-materials)
 *   กำลังผลิต = ที่เหลือ (รับออเดอร์แล้ว / เตรียมผลิต / กำลังผลิต)
 */
import type { SoLineStage, SoShipState } from "@/lib/so-order-stage";

export type StatusBucket = "producing" | "waiting_mat" | "ready" | "shipped";
export const STATUS_BUCKETS: StatusBucket[] = ["producing", "waiting_mat", "ready", "shipped"];
export const STATUS_BUCKET_LABEL: Record<StatusBucket, string> = {
  producing: "กำลังผลิต", waiting_mat: "รอวัตถุดิบ", ready: "พร้อมส่ง", shipped: "ส่งแล้ว",
};
/** สีตามความหมาย (lib/tone) */
export const STATUS_BUCKET_TONE: Record<StatusBucket, "info" | "danger" | "warning" | "success"> = {
  producing: "info", waiting_mat: "danger", ready: "warning", shipped: "success",
};

/** 1 รายการที่ลูกค้าเห็น — ไม่มีราคา/ชื่อช่าง/ร้านที่ซื้อของ */
export type PortalStatusLine = {
  id: string; order_id: string; order_no: string; customer_po_no: string | null; order_date: string | null;
  product: string; sku: string | null; qty: number; unit: string; image_url: string | null;
  stage: SoLineStage; stage_text: string; bucket: StatusBucket;
  shipped_qty: number; ship: SoShipState;
  due_date: string | null; due_approx: boolean; late: boolean;
  /** วันที่คาดว่าวัตถุดิบเข้าครบ (เฉพาะ รอวัตถุดิบ + ใบสั่งซื้อใส่วันไว้ครบ) */
  material_eta: string | null;
};
export type PortalStatusData = { ready: true; today: string; lines: PortalStatusLine[] };

export function bucketOf(stage: SoLineStage, waitingMaterial: boolean): StatusBucket {
  if (stage === 4) return "shipped";
  if (stage === 3) return "ready";
  if (stage <= 1 && waitingMaterial) return "waiting_mat";
  return "producing";
}

/** ข้อความขั้นงานภาษาลูกค้า — รอวัตถุดิบแทนที่ "รับออเดอร์แล้ว/เตรียมผลิต" */
export function stageTextOf(baseText: string, bucket: StatusBucket): string {
  return bucket === "waiting_mat" ? "รอวัตถุดิบ" : baseText;
}

/** เลยนัด = มีวันนัด + วันนี้เลยวันนัดแล้ว + ยังส่งไม่ครบ */
export const isLate = (due: string | null, bucket: StatusBucket, todayYmd: string): boolean =>
  !!due && bucket !== "shipped" && due.slice(0, 10) < todayYmd;

export type StatusFilter = "all" | StatusBucket;
export function countBuckets(lines: { bucket: StatusBucket }[]): Record<StatusFilter, number> {
  const c: Record<StatusFilter, number> = { all: lines.length, producing: 0, waiting_mat: 0, ready: 0, shipped: 0 };
  for (const l of lines) c[l.bucket] += 1;
  return c;
}

/** ค้นเลขใบ / PO / ชื่อสินค้า / รหัสสินค้า (ไม่สนตัวพิมพ์เล็ก-ใหญ่) */
export function matchSearch(l: Pick<PortalStatusLine, "order_no" | "customer_po_no" | "product" | "sku">, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [l.order_no, l.customer_po_no, l.product, l.sku].some((v) => (v ?? "").toLowerCase().includes(s));
}

const TH_MONTH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
export const NO_DUE_KEY = "none";
/** จับกลุ่มตามเดือนนัดส่ง (แบบ A) — เดือนเรียงจากเก่าไปใหม่ (งานเลยนัดอยู่บน) · ไม่มีวันนัดอยู่ท้ายสุด */
export function groupByDueMonth<T extends { due_date: string | null }>(lines: T[]): { key: string; label: string; items: T[] }[] {
  const m = new Map<string, T[]>();
  for (const l of lines) {
    const k = l.due_date ? l.due_date.slice(0, 7) : NO_DUE_KEY;
    (m.get(k) ?? m.set(k, []).get(k)!).push(l);
  }
  return [...m.keys()].sort((a, b) => (a === NO_DUE_KEY ? 1 : b === NO_DUE_KEY ? -1 : a.localeCompare(b))).map((key) => {
    const [y, mo] = key.split("-").map(Number);
    return { key, label: key === NO_DUE_KEY ? "ยังไม่กำหนดวันนัด" : `นัดส่ง ${TH_MONTH[mo - 1]} ${y + 543}`, items: m.get(key)! };
  });
}
