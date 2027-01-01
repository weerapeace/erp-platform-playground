/**
 * ยอดสต๊อกตอนลงสินค้าแบบ "เปิดขายเลย" (เจ้าของเลือก 2026-12-07 แบบ A + ข้อ 1, 2, 4, 5, 6) — กติกา pure ตัวเดียวทุกร้าน
 *
 *   ยอดที่ใส่ = ยอดพร้อมขายจากสต๊อกรวม (getOnlineAvailable(...).send · คลังออนไลน์ − รอส่ง − ยอดกันไว้ของร้าน) — ห้ามใช้ค่าสมมติ (100) / ยอดรวมทุกคลัง
 *   ข้อ 2: ตัวเลือกที่ยอด 0 ลงไปด้วยแต่ขึ้น "หมด" · ตัวที่มียอดเปิดขายตามจริง · ทุกตัวเป็น 0 = เปิดขายไม่ได้ (ลงแบบปิดไว้ได้)
 *          TikTok เปิดขาย = ต้อง ≥ 1 ทุกตัวเลือก (TikTok บังคับ) ไม่งั้นลงเป็นร่างใน Seller Center แทน
 *   ข้อ 5: สินค้าที่ลงด้วยยอดจากระบบ = "สต๊อกดูแลโดยระบบ" (raw.erp_stock ของรายการบนร้าน) · ซิงก์อัตโนมัติยังปิดจนเจ้าของสั่งย้ายระบบ
 *   ใช้ที่: ตัวส่งของทุกร้าน (app/api/{shopee,lazada,line-shopping,tiktok-shop}/create-product/run.ts) · ขั้น "สต๊อก" ในตัวช่วยลงสินค้า · MCP publish_listing
 */

/** ยอดของ SKU หนึ่งตัว (จาก getOnlineAvailable) · null = ไม่พบ SKU */
export type OpenStockAvail = { on_hand: number | null; pending: number; buffer: number; send: number; is_set: boolean };
export type OpenStockRow = { code: string; sku_id: string | null; label: string | null; avail: OpenStockAvail | null };

import { tr } from "./lang";

export type OpenStockPlan = {
  /** รหัส SKU → ยอดที่จะใส่ขึ้นร้าน (ทุกตัวเลือกที่ส่ง · 0 = ขึ้นหมด) */
  bySku: Record<string, number>;
  /** ตัวที่ยอด 0 (ตั้งยอดแล้วแต่ไม่เหลือ) */
  zero: string[];
  /** ตัวที่ยังไม่ได้ตั้งยอดตั้งต้นในคลังออนไลน์ */
  unset: string[];
  /** ชุดสินค้า (ยอดคิดจากชิ้น · เพิ่มสต๊อกที่ชิ้น ไม่ใช่ที่ชุด) */
  sets: string[];
  total: number;
  /** เปิดขายได้ไหม · reason = ทำไมไม่ได้ (ภาษาคน) */
  canOpen: boolean;
  reason: string | null;
};

export const OPEN_STOCK_SHOPS = ["shopee", "lazada", "line_shopping", "tiktok"] as const;
export type OpenStockShop = (typeof OPEN_STOCK_SHOPS)[number];
export const isOpenStockShop = (v: unknown): v is OpenStockShop => (OPEN_STOCK_SHOPS as readonly string[]).includes(String(v));

/** ข้อมูลขั้น "สต๊อก" ในตัวช่วยลงสินค้า (GET /api/platform-listing/open-stock) — send = ยอดใส่ขึ้นร้านต่อร้าน (หักยอดกันไว้ของร้าน×แบรนด์แล้ว) */
export type OpenStockApiRow = { code: string; sku_id: string; label: string | null; on_hand: number | null; pending: number; is_set: boolean; send: Record<string, number> };
export type OpenStockApiParent = { parent_id: string; code: string; brand_id: string | null; rows: OpenStockApiRow[]; plans: Record<string, OpenStockPlan> };

/** สรุปยอดตามภาษาหน้าจอ (ฝั่ง server ใช้ openStockSummary ไทยตามเดิม) */
export const openStockSummaryUi = (p: OpenStockPlan): string => {
  const n = Object.keys(p.bySku).length;
  return tr(openStockSummary(p), [`${n} options`, `${p.total.toLocaleString()} pieces`, p.zero.length ? `${p.zero.length} out` : "", p.unset.length ? `${p.unset.length} not set` : ""].filter(Boolean).join(" · "));
};

/** ป้ายตัวเลือก "หลังลงร้านเสร็จ" ของร้าน — TikTok ปิด = ร่างใน Seller Center (ข้อ 4) */
export function afterDisplayLabels(code: string): { hide: string; onsale: string } {
  return code === "tiktok" ? { hide: tr("ร่างใน Seller Center", "Draft in Seller Center"), onsale: tr("เปิดขายเลย", "Open for sale") } : { hide: tr("ปิดไว้ก่อน", "Keep hidden"), onsale: tr("เปิดขายเลย", "Open for sale") };
}
/** เปิดขายไม่ได้ (ยอดไม่พอ) → ตัวส่งของลงแบบไหนแทน */
export const openStockFallbackLabel = (code: string): string => (code === "tiktok" ? tr("ลงเป็นร่างใน Seller Center แทน", "it will be a draft in Seller Center instead") : tr("ลงแบบปิดขายไว้ก่อน", "it will be listed as hidden for now"));

/** หน้าเพิ่ม/ปรับสต๊อกรวม (ไม่มีสิทธิ์ปรับในป๊อป = ปุ่มพาไปหน้านี้) */
export const OPEN_STOCK_ADJUST_HREF = "/master/online-stock?tab=stock";
/** เหตุผลที่ลงสมุดสต๊อกกลางเมื่อเพิ่มจากหน้าลงสินค้า (ยอดตั้งต้น — ร้านส่วนใหญ่ยังไม่เคยตั้งยอดในระบบ) */
export const OPEN_STOCK_ADJUST_REASON = "opening" as const;
/** ป้ายที่มาในประวัติการปรับสต๊อก (หน้าสต๊อกรวม › ปรับ/นำเข้า) + หมายเหตุเริ่มต้น */
export const OPEN_STOCK_ADJUST_SOURCE = "listing_open";
export const OPEN_STOCK_ADJUST_NOTE = "เพิ่มจากหน้าลงสินค้า (ก่อนเปิดขาย)";

/**
 * codes = ตัวเลือกที่ร้านนี้จะส่งจริง (ตามแผนของร้าน) · requireAll = TikTok เปิดขาย (ทุกตัวต้อง ≥ 1)
 * ยอดไม่ติดลบ · ปัดลงเป็นจำนวนเต็ม
 */
export function planOpenStock(rows: readonly OpenStockRow[], codes: readonly string[], opts: { requireAll?: boolean } = {}): OpenStockPlan {
  const byCode = new Map(rows.map((r) => [r.code, r]));
  const bySku: Record<string, number> = {};
  const zero: string[] = []; const unset: string[] = []; const sets: string[] = [];
  let total = 0;
  for (const code of codes) {
    const a = byCode.get(code)?.avail ?? null;
    const n = a ? Math.max(0, Math.floor(Number(a.send) || 0)) : 0;
    bySku[code] = n; total += n;
    if (a?.is_set) sets.push(code);
    if (!a || a.on_hand == null) unset.push(code);
    else if (n < 1) zero.push(code);
  }
  const empty = [...unset, ...zero];
  let reason: string | null = null;
  if (!codes.length) reason = "ไม่มีตัวเลือกที่จะลง";
  else if (total < 1) reason = unset.length === codes.length ? "ยังไม่ได้ตั้งยอดสต๊อกในระบบ — เพิ่มสต๊อกก่อนเปิดขาย" : "ทุกตัวเลือกยอดเป็น 0 — เพิ่มสต๊อกก่อนเปิดขาย";
  else if (opts.requireAll && empty.length) reason = `TikTok เปิดขายต้องมีสต๊อกทุกตัวเลือก — ยังไม่มี: ${empty.join(", ")}`;
  return { bySku, zero, unset, sets, total, canOpen: !reason, reason };
}

/** ข้อความสั้นสรุปยอด เช่น "3 ตัวเลือก · รวม 15 ชิ้น · หมด 1 · ยังไม่ตั้ง 1" */
export function openStockSummary(p: OpenStockPlan): string {
  const n = Object.keys(p.bySku).length;
  return [`${n} ตัวเลือก`, `รวม ${p.total.toLocaleString()} ชิ้น`, p.zero.length ? `หมด ${p.zero.length}` : "", p.unset.length ? `ยังไม่ตั้ง ${p.unset.length}` : ""].filter(Boolean).join(" · ");
}

/** เครื่องหมาย "สต๊อกดูแลโดยระบบ" ที่เก็บใน raw ของรายการบนร้าน (ข้อ 5) — หน้าสต๊อก/วันย้ายระบบอ่านจากตรงนี้ */
export type ErpStockMark = { managed: true; initial: Record<string, number>; at: string; by: string | null };
export function erpStockMark(bySku: Record<string, number>, by: string | null, at = new Date().toISOString()): ErpStockMark {
  return { managed: true, initial: { ...bySku }, at, by };
}
export function isErpStockManaged(raw: unknown): boolean {
  const m = raw && typeof raw === "object" ? (raw as Record<string, unknown>).erp_stock : null;
  return !!m && typeof m === "object" && (m as Record<string, unknown>).managed === true;
}

/* ───── ใส่ยอดลง payload ของแต่ละร้าน (pure · ไม่แตะของเดิม) ───── */
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const qtyOf = (bySku: Record<string, number>, code: unknown): number => Math.max(0, Math.floor(Number(bySku[String(code ?? "")]) || 0));

/** Shopee: สินค้าเดี่ยว = seller_stock ของสินค้า (item_sku) · มีตัวเลือก = seller_stock ต่อ model (model_sku) — สินค้าหลักคง 0 */
export function applyShopeeOpenStock<P extends { add_item: Record<string, unknown>; tier: Record<string, unknown> | null }>(payload: P, bySku: Record<string, number>): P {
  const out = clone(payload);
  if (out.tier && Array.isArray(out.tier.model)) {
    out.tier.model = (out.tier.model as Record<string, unknown>[]).map((m) => ({ ...m, seller_stock: [{ stock: qtyOf(bySku, m.model_sku) }] }));
  } else {
    out.add_item.seller_stock = [{ stock: qtyOf(bySku, out.add_item.item_sku) }];
  }
  return out;
}

/** Lazada: quantity ต่อ Sku (SellerSku) */
export function applyLazadaOpenStock(payload: Record<string, unknown>, bySku: Record<string, number>): Record<string, unknown> {
  const out = clone(payload);
  const prod = ((out.Request as Record<string, unknown> | undefined)?.Product ?? {}) as Record<string, unknown>;
  const list = ((prod.Skus as Record<string, unknown> | undefined)?.Sku ?? []) as Record<string, unknown>[];
  for (const s of list) s.quantity = String(qtyOf(bySku, s.SellerSku));
  return out;
}

/** ผลยอดที่ใส่ (ตอบกลับหน้าจอ / MCP) · null = ไม่ได้ใช้ยอดจากระบบ */
export type OpenStockResult = { used: boolean; summary: string; by_sku: Record<string, number>; reason: string | null } | null;
export function openStockResult(p: OpenStockPlan | null): OpenStockResult {
  return p ? { used: p.canOpen, summary: openStockSummary(p), by_sku: p.bySku, reason: p.reason } : null;
}
