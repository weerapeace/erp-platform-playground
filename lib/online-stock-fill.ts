/**
 * เติมคลังออนไลน์จากยอดบนร้าน (เจ้าของเลือก 2026-12-18 · แบบ A + ข้อเสนอ 1, 2, 3) — กติกาล้วน · เทสต์ lib/__tests__/online-stock-fill.test.ts
 *   ปัญหา: ลงสินค้าจาก ERP แล้วรหัสตรง แต่การลงไม่เคยใส่ยอดเข้าคลังออนไลน์ (WH-ONLINE) → ร้านโชว์ 2-6 แต่คลังเราว่าง
 *   เข้าเงื่อนไข (ข้อ 1) = มีร้านไหนก็ได้โชว์ยอด > 0 แต่คลังออนไลน์ว่าง/เป็น 0 (ไม่จำกัดแค่ตัวที่ลงจาก ERP)
 *   ร้านโชว์ไม่เท่ากัน (ข้อ 2) = ใช้ค่าน้อยสุดในบรรดาร้านที่มียอด > 0 (กันขายเกิน) · ร้านที่โชว์ 0 ไม่นับ (มักแค่ยังไม่เคยใส่ยอดร้านนั้น)
 *   ไม่นับ: ชุดสินค้า (ยอดชุดคิดจากชิ้นในชุด) · ยอดคลัง Shopee (ของฝาก Shopee ไม่ใช่ของเรา — หักยอด WH-SHOPEE ออกจากยอด Shopee)
 *   ยอดที่ตั้ง = ค่าน้อยสุดบนร้าน + ของที่จองให้ออเดอร์รอส่ง (ร้านหักออเดอร์ที่ยังไม่ส่งไปแล้ว แต่ของยังอยู่ในคลังเรา)
 *     → หลังตั้ง สต๊อกกลาง (คลัง − จอง) = ค่าน้อยสุดบนร้านพอดี
 */
import { ONLINE_STOCK_SHOPS, type OnlineStockRow, type StockShop } from "@/lib/online-stock";

export type ShopFillInput = Pick<OnlineStockRow, "erp" | "pending" | "shops"> & {
  /** ชุดสินค้า = ไม่เติม */
  is_set?: boolean;
  /** ยอดในคลัง Shopee ของเรา (WH-SHOPEE) — ยอดที่ Shopee โชว์รวมของในคลัง Shopee ด้วย ต้องหักออก */
  pwh?: number | null;
};

export type ShopFill = {
  /** เข้าเงื่อนไข "ร้านมียอด แต่คลังเราว่าง" */
  eligible: boolean;
  /** ยอดแต่ละร้านที่ใช้คิด (Shopee หักคลัง Shopee แล้ว) · ไม่มีตัวเลข = ไม่อยู่ในรายการ */
  perShop: Partial<Record<StockShop, number>>;
  /** ค่าน้อยสุดในบรรดาร้านที่ยอด > 0 · null = ไม่มีร้านไหนมียอด */
  shopMin: number | null;
  /** ร้านโชว์ไม่เท่ากัน (ยอด > 0 ต่างกัน) */
  disagree: boolean;
  /** ยอดคลังออนไลน์ที่จะตั้ง (= shopMin + รอส่ง) · null = ไม่ตั้ง */
  target: number | null;
};

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/** ยอดที่ร้านโชว์ที่เป็นของเรา (Shopee หักยอดคลัง Shopee · ไม่ต่ำกว่า 0) */
export function ownShopStock(shop: StockShop, shown: number | null | undefined, pwh?: number | null): number | null {
  if (!finite(shown)) return null;
  const v = shop === "shopee" && finite(pwh) && pwh > 0 ? shown - pwh : shown;
  return Math.max(0, Math.floor(v));
}

export function shopFillOf(r: ShopFillInput): ShopFill {
  const perShop: Partial<Record<StockShop, number>> = {};
  for (const s of ONLINE_STOCK_SHOPS) {
    const v = ownShopStock(s, r.shops[s]?.stock, r.pwh);
    if (v != null) perShop[s] = v;
  }
  const pos = Object.values(perShop).filter((v): v is number => finite(v) && v > 0);
  const shopMin = pos.length ? Math.min(...pos) : null;
  const disagree = pos.length > 1 && Math.max(...pos) !== Math.min(...pos);
  const empty = r.erp == null || r.erp === 0;
  const eligible = !r.is_set && empty && shopMin != null;
  return { eligible, perShop, shopMin, disagree, target: eligible ? shopMin! + Math.max(0, Math.floor(r.pending || 0)) : null };
}

/** แถวที่จะส่งไปตั้งยอด (API /api/online-stock/adjust action apply · mode set · คลัง WH-ONLINE) — ตัวที่ไม่เข้าเงื่อนไขตัดทิ้ง */
export function shopFillLines<T extends ShopFillInput & { sku_id: string }>(rows: readonly T[]): { sku_id: string; warehouse: "WH-ONLINE"; mode: "set"; qty: number }[] {
  const out: { sku_id: string; warehouse: "WH-ONLINE"; mode: "set"; qty: number }[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (seen.has(r.sku_id)) continue;
    const f = shopFillOf(r);
    if (f.eligible && f.target != null && f.target > 0) { out.push({ sku_id: r.sku_id, warehouse: "WH-ONLINE", mode: "set", qty: f.target }); seen.add(r.sku_id); }
  }
  return out;
}

/** ส่งทีละก้อน (เหมือนแท็บเทียบโปรแกรมเดิม) */
export const SHOP_FILL_CHUNK = 250;
/** เกินนี้ต้องพิมพ์ยืนยัน */
export const SHOP_FILL_TYPED_OVER = 50;
/** ป้ายในประวัติปรับสต๊อก */
export const SHOP_FILL_SOURCE = "shop";
export const SHOP_FILL_NOTE = "ยอดตั้งต้นจากยอดบนร้าน (ค่าน้อยสุด)";

/** ผลลงสินค้า: สต๊อกบนร้านไม่ได้มาจากคลังออนไลน์ไหม (ไม่ได้ใช้ยอดจากระบบ → คนพิมพ์ยอดเองในหลังร้าน) */
export function publishNeedsStockFill(o: { ok: boolean; code?: string | null; stock_from_erp?: boolean }): boolean {
  return o.ok && !!o.code && ["shopee", "lazada", "tiktok", "line_shopping"].includes(o.code) && !o.stock_from_erp;
}
