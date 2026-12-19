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

import { PRINT_PAYLOAD_KEY, countLabelOpts, defaultPrintOpts, clampQty, type PrintItem, type PrintPayload, type SkuRef } from "./labels";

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

/** ฉลากรหัสชั่วคราว (สินค้าใหม่ที่ยังไม่มี SKU · NEW-0412) — แปะของไว้ก่อน สแกนรหัสนี้ในหน้านับก็เจอ
 *  ส่งข้อมูลทางหน้าพิมพ์เดิม (sessionStorage payload · แก้จำนวน/แม่แบบต่อได้บนหน้าพิมพ์) · ไม่มีระบบพิมพ์ใหม่
 *  พอเป็น SKU จริงแล้ว ใช้ openBarcodePrint ตามปกติ */
export type TempLabelRequest = { code: string; name?: string | null; qty?: number };
export function openTempLabelPrint(items: TempLabelRequest[], roll = "roll3-40x25"): number {
  const list = items.filter((x) => x.code && x.code.trim()).map((x) => ({
    code: x.code.trim(), barcode: x.code.trim(), name: (x.name ?? "").trim() || x.code.trim(), price: null,
    qty: Math.max(1, Math.min(999, Math.floor(Number(x.qty) || 1))),
  }));
  if (!list.length) return 0;
  sessionStorage.setItem(PRINT_PAYLOAD_KEY, JSON.stringify({ items: list, opts: countLabelOpts(roll) }));
  window.open("/print/barcode-labels", "_blank");
  return list.length;
}

/**
 * พิมพ์รวมงานเดียว: SKU จริง + รหัสชั่วคราว (NEW-xxxx) + ช่องเก็บ/วันที่นับ — ปุ่ม "พิมพ์ทั้งหมด / ที่เลือก / ทีละแถว"
 *   openLabelPrint([{ skuId, qty: 4, loc: "S-01" }, { code: "NEW-0412", name: "สายหนัง", qty: 6 }])
 * - skuId มีค่า = SKU จริง (หน้าพิมพ์ดึงชื่อ/บาร์โค้ด/ราคาเอง) · ไม่มี skuId แต่มี code = ป้ายรหัสชั่วคราว · ไม่มีทั้งคู่ = ข้าม
 * - SKU/รหัสเดียวกันหลายช่อง = รวมจำนวน + รวมชื่อช่อง
 * - ค่าเริ่มต้น = แม่แบบ ⭐ ของผู้ใช้ ไม่งั้นม้วน 3 ดวง 40×25
 */
export type LabelPrintRequest = { skuId?: string | null; code?: string | null; name?: string | null; qty: number; loc?: string | null; date?: string | null };
export function openLabelPrint(items: LabelPrintRequest[], roll?: string): BarcodePrintResult {
  const skus = new Map<string, SkuRef>();
  const temps = new Map<string, PrintItem>();
  const addLoc = (a: string | null | undefined, b: string | null | undefined) => [...new Set([a, b].flatMap((x) => (x ?? "").split(", ")).filter(Boolean))].join(", ") || null;
  const later = (a: string | null | undefined, b: string | null | undefined) => (!a ? b ?? null : !b ? a : a > b ? a : b);
  let skipped = 0;
  for (const it of items) {
    const q = clampQty(it.qty);
    const id = it.skuId?.trim();
    const code = it.code?.trim();
    if (id) {
      const cur = skus.get(id);
      skus.set(id, cur ? { ...cur, qty: clampQty(cur.qty + q), loc: addLoc(cur.loc, it.loc), date: later(cur.date, it.date) } : { id, qty: q, loc: it.loc ?? null, date: it.date ?? null });
    } else if (code) {
      const cur = temps.get(code);
      temps.set(code, cur ? { ...cur, qty: clampQty(cur.qty + q), loc: addLoc(cur.loc, it.loc), date: later(cur.date, it.date) }
        : { code, barcode: code, name: (it.name ?? "").trim() || code, price: null, qty: q, loc: it.loc ?? null, date: it.date ?? null });
    } else skipped++;
  }
  if (!skus.size && !temps.size) return { opened: 0, skipped };
  const job = `job:${Date.now()}`;
  const payload: PrintPayload = { items: [...temps.values()], skuRefs: [...skus.values()], opts: defaultPrintOpts(roll), src: job };
  sessionStorage.setItem(PRINT_PAYLOAD_KEY, JSON.stringify(payload));
  window.open(`/print/barcode-labels?job=${encodeURIComponent(job)}`, "_blank");
  return { opened: skus.size + temps.size, skipped };
}
