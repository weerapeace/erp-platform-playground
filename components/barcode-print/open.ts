/**
 * เปิดหน้าพิมพ์บาร์โค้ดจากที่อื่น (เช่น รายการที่บันทึกแล้วในหน้านับสต๊อก) — ของกลาง ไม่มีระบบพิมพ์ใหม่
 *
 *   const r = openBarcodePrint([{ skuId: "…uuid…", qty: 3 }, { skuId: null, qty: 2 }]);
 *   // → เปิดแท็บ /print/barcode-labels?skus=<id>:3&roll=roll3-40x25 · r = { opened: 1, skipped: 1 }
 *
 * - skuId ว่าง (สินค้าใหม่ที่ยังไม่มี SKU จริง · product_id = null) = "รอรหัส" → ข้าม ไม่ error
 * - qty = จำนวนดวงตั้งต้น (แก้ต่อได้บนหน้าพิมพ์) · ปัดเป็นจำนวนเต็ม 1–999
 * - หน้าพิมพ์ดึงข้อมูลเอง (/api/skus/for-print) → เปิดแท็บได้ทันทีตอนกดปุ่ม ไม่โดนบล็อกป๊อปอัป
 * - ค่าเริ่มต้น = ม้วน 3 ดวง 40×25 (countLabelOpts) · ถ้าผู้ใช้ตั้งแม่แบบ ⭐ ไว้ หน้าพิมพ์ใช้แม่แบบนั้น
 * คู่มือ: docs/barcode-print.md
 */

export type BarcodePrintRequest = { skuId: string | null | undefined; qty: number };
export type BarcodePrintResult = { opened: number; skipped: number };

/** ข้อความสถานะของรายการที่ยังพิมพ์ไม่ได้ (สินค้าใหม่ยังไม่มี SKU) */
export const PENDING_CODE_LABEL = "รอรหัส";

/** พิมพ์ฉลากได้ไหม — ไว้โชว์ป้าย "พร้อมพิมพ์ / รอรหัส" ในรายการ */
export function barcodePrintStatus(skuId: string | null | undefined): "ready" | "pending" {
  return skuId && skuId.trim() ? "ready" : "pending";
}

/** สร้างลิงก์หน้าพิมพ์ (ไม่เปิดแท็บ) — คืน null ถ้าไม่มีรายการที่พิมพ์ได้ */
export function barcodePrintUrl(items: BarcodePrintRequest[], roll = "roll3-40x25"): string | null {
  const qtyById = new Map<string, number>();
  for (const it of items) {
    if (barcodePrintStatus(it.skuId) !== "ready") continue;
    const id = it.skuId!.trim();
    const q = Math.max(1, Math.min(999, Math.floor(Number(it.qty) || 1)));
    qtyById.set(id, Math.min(999, (qtyById.get(id) ?? 0) + q));   // SKU เดียวกันหลายช่อง = รวมจำนวน
  }
  if (qtyById.size === 0) return null;
  const skus = [...qtyById].map(([id, q]) => `${encodeURIComponent(id)}:${q}`).join(",");
  return `/print/barcode-labels?skus=${skus}&roll=${encodeURIComponent(roll)}`;
}

/** เปิดหน้าพิมพ์ฉลากในแท็บใหม่ — เรียกตรงจากปุ่ม (onClick) */
export function openBarcodePrint(items: BarcodePrintRequest[], roll?: string): BarcodePrintResult {
  const skipped = items.filter((it) => barcodePrintStatus(it.skuId) !== "ready").length;
  const url = barcodePrintUrl(items, roll);
  if (!url) return { opened: 0, skipped };
  window.open(url, "_blank");
  return { opened: items.length - skipped, skipped };
}
