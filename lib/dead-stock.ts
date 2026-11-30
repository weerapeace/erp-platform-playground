/**
 * รายงาน "สินค้าจมทุน" + ขายดีประจำเดือน (/master/dead-stock) — กติกาล้วน ๆ (ใช้ทั้ง server/หน้าเว็บ/รายงาน LINE · เทสต์ lib/__tests__/dead-stock.test.ts)
 * เจ้าของเลือก 2026-11-30 (widget): แบบ A ราย SKU + ข้อ 1 ส่งสรุป LINE/อีเมลวันที่ 1 · 2 เตรียมโปรลดราคา (ทำรายการ+Excel ไม่ส่งขึ้นร้าน)
 *   · 3 กรอกต้นทุนเร็ว · 4 แยกวัตถุดิบที่หลุดอยู่บนร้านออกเป็นกล่อง "ควรเช็ก" · 6 ส่งออก Excel
 *
 * - ยอดคงเหลือ = ยอดที่ร้านโชว์ (ตัวอ่านกลาง lib/online-stock-server · คลังออนไลน์ในระบบยังว่าง)
 *     เลือกร้านตามลำดับ Shopee → TikTok → LINE → Lazada (BigSeller ส่งยอดเดียวกันทุกร้าน · Shopee อัปเดตบ่อยสุด)
 *     ตัดยอด 100 พอดีของ Lazada (ยอดลอยเก่า) ถ้ามีร้านอื่นให้ดู
 * - ขายล่าสุด = ออเดอร์ที่นับเป็นยอดขาย (countsAsSale) วันล่าสุดของ SKU นั้น · ไม่เคยขาย = null
 * - มูลค่า = จำนวน × ราคากลาง (list_price) · มูลค่าทุน = จำนวน × ต้นทุน (เฉพาะคนมีสิทธิ์ products.cost.view · server ตัดให้)
 */
import { PLACEHOLDER_QTY, type OnlineStockRow, type StockShop } from "@/lib/online-stock";

export const DEAD_STOCK_PATH = "/master/dead-stock";
const DAY_MS = 86_400_000;

/** ช่วง "ไม่มียอดขายเลย" ที่กดเลือกได้ · never = ไม่เคยขายเลยตั้งแต่มีข้อมูล */
export type DeadPeriod = "7" | "30" | "90" | "365" | "never";
export const DEAD_PERIODS: { key: DeadPeriod; label: string; short: string; days: number | null }[] = [
  { key: "7", label: "ไม่ขาย 7 วัน", short: "7 วัน", days: 7 },
  { key: "30", label: "ไม่ขาย 1 เดือน", short: "1 เดือน", days: 30 },
  { key: "90", label: "ไม่ขาย 3 เดือน", short: "3 เดือน", days: 90 },
  { key: "365", label: "ไม่ขาย 1 ปี", short: "1 ปี", days: 365 },
  { key: "never", label: "ไม่เคยขายเลย", short: "ไม่เคยขาย", days: null },
];
export const DEFAULT_DEAD_PERIOD: DeadPeriod = "30";
export const isDeadPeriod = (v: unknown): v is DeadPeriod => DEAD_PERIODS.some((p) => p.key === v);

/** ลำดับร้านที่ใช้เป็นยอดคงเหลือ */
export const STOCK_SOURCE_ORDER: StockShop[] = ["shopee", "tiktok", "line_shopping", "lazada"];

/** ยอดคงเหลือของ SKU + มาจากร้านไหน · null = ไม่มีร้านไหนส่งตัวเลข */
export function shopStockQty(shops: OnlineStockRow["shops"]): { qty: number; from: StockShop } | null {
  const hasOther = (skip: StockShop) => STOCK_SOURCE_ORDER.some((s) => s !== skip && typeof shops[s]?.stock === "number");
  for (const s of STOCK_SOURCE_ORDER) {
    const v = shops[s]?.stock;
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if (s === "lazada" && v === PLACEHOLDER_QTY && hasOther(s)) continue;   // ยอดลอยเก่า
    return { qty: Math.max(0, v), from: s };
  }
  return null;
}

/** วันไทย "YYYY-MM-DD" ของเวลา ISO */
export const bkkDate = (iso: string): string => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);

/** ไม่ขายมากี่วัน (นับจากวันไทยของออเดอร์ล่าสุดถึงวันนี้) · null = ไม่เคยขาย */
export function idleDays(lastSaleAt: string | null, now = Date.now()): number | null {
  if (!lastSaleAt) return null;
  const a = Date.parse(`${bkkDate(lastSaleAt)}T00:00:00Z`);
  const b = Date.parse(`${bkkDate(new Date(now).toISOString())}T00:00:00Z`);
  return Math.max(0, Math.round((b - a) / DAY_MS));
}

/** แถวนี้อยู่ในช่วง "ไม่มียอดขาย" ที่เลือกไหม (ต้องมีของเหลือ > 0) */
export function isDeadIn(period: DeadPeriod, r: { qty: number; idle_days: number | null }): boolean {
  if (r.qty <= 0) return false;
  if (period === "never") return r.idle_days == null;
  const days = DEAD_PERIODS.find((p) => p.key === period)!.days!;
  return r.idle_days == null || r.idle_days >= days;
}

/** ของที่ไม่ใช่สินค้าขาย (วัตถุดิบ/อะไหล่ที่หลุดอยู่บนร้าน) — หมวดของรุ่นขึ้นต้น "Materials" หรือ SKU ผูกกลุ่ม/ตระกูลวัตถุดิบ */
export function looksLikeMaterial(x: { category_path: string | null; material_group: boolean; material_family: boolean }): boolean {
  if (x.material_group || x.material_family) return true;
  return /^\s*materials?\b/i.test(x.category_path ?? "");
}

/** ต้นทุนต่อชิ้น = ราคาซื้อของ SKU → ไม่มี = ต้นทุนของรุ่น (สูตรเดียวกับหน้ากำไร /api/marketing/profit) · ไม่มีทั้งคู่ = null (ไม่เดา) */
export function unitCostOf(standardPrice: unknown, parentCost: unknown): number | null {
  const s = Number(standardPrice) || 0, p = Number(parentCost) || 0;
  return s > 0 ? s : p > 0 ? p : null;
}

/** แถวของรายงาน (หน้าเว็บ/Excel/LINE) */
export type DeadStockRow = {
  sku_id: string;
  code: string;
  name: string | null;
  color: string | null;
  parent_id: string | null;
  parent_code: string | null;
  brand_id: string | null;
  image_key: string | null;
  /** ยอดคงเหลือ (ตามร้าน) */
  qty: number;
  qty_from: StockShop;
  /** ขายล่าสุด (ISO) · null = ไม่เคยขาย */
  last_sale_at: string | null;
  idle_days: number | null;
  /** ชิ้นที่ขายได้ทั้งหมดเท่าที่มีข้อมูล */
  sold_total: number;
  list_price: number | null;
  /** มูลค่าตามราคากลาง */
  value: number | null;
  /** ต้นทุนต่อชิ้น · undefined = ไม่มีสิทธิ์ดู (server ไม่ส่งมา) */
  unit_cost?: number | null;
  cost_value?: number | null;
  /** ต้นทุนมาจากไหน (sku = ราคาซื้อ · parent = ต้นทุนรุ่น) */
  cost_from?: "sku" | "parent" | null;
  material: boolean;
};

export type DeadSummary = { skus: number; models: number; qty: number; value: number; costValue: number | null; costKnown: number };
/** ตัวเลขสรุปบนการ์ด (นับเฉพาะแถวที่ให้มา) */
export function summarizeDead(rows: readonly DeadStockRow[], withCost: boolean): DeadSummary {
  let qty = 0, value = 0, costValue = 0, costKnown = 0;
  const models = new Set<string>();
  for (const r of rows) {
    qty += r.qty; value += r.value ?? 0;
    models.add(r.parent_id ?? `sku:${r.sku_id}`);
    if (r.cost_value != null) { costValue += r.cost_value; costKnown++; }
  }
  return { skus: rows.length, models: models.size, qty, value, costValue: withCost ? costValue : null, costKnown };
}

/** นับทุกช่วงทีเดียว (การ์ดตัวเลขบนปุ่มช่วง) */
export function countByPeriod(rows: readonly DeadStockRow[]): Record<DeadPeriod, number> {
  const out = Object.fromEntries(DEAD_PERIODS.map((p) => [p.key, 0])) as Record<DeadPeriod, number>;
  for (const r of rows) for (const p of DEAD_PERIODS) if (isDeadIn(p.key, r)) out[p.key]++;
  return out;
}

/** "ขายล่าสุด" เป็นข้อความสั้น */
export function idleLabel(days: number | null): string {
  if (days == null) return "ไม่เคยขาย";
  if (days === 0) return "วันนี้";
  if (days < 60) return `${days} วันก่อน`;
  return `${Math.floor(days / 30)} เดือนก่อน`;
}

// ───────── ข้อเสนอ 2: เตรียมโปรลดราคา (ทำรายการ ไม่ส่งขึ้นร้าน) ─────────
export const PROMO_PCT_MIN = 1;
export const PROMO_PCT_MAX = 90;
/** ราคาโปร = ราคากลาง × (1 − % ส่วนลด) ปัดลงเป็นบาทเต็ม · ไม่มีราคา = null */
export function promoPrice(listPrice: number | null, pct: number): number | null {
  if (listPrice == null || !(listPrice > 0)) return null;
  const p = Math.min(PROMO_PCT_MAX, Math.max(PROMO_PCT_MIN, Math.round(pct)));
  return Math.floor((listPrice * (100 - p)) / 100 + 1e-9);   // +1e-9 กันทศนิยมเพี้ยน (100 × 0.1 = 9.999…)
}

// ───────── ขายดีประจำเดือน ─────────
export type BestSeller = { key: string; sku_id: string | null; code: string | null; name: string; parent_code: string | null; image_key: string | null; qty: number; sales: number; prev_qty: number | null; stock: number | null };
/** เดือนไทย "YYYY-MM" ก่อนหน้า */
export function prevMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 7);
}
export const isYm = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
/** วันแรก/วันสุดท้ายของเดือน (วันไทย) */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split("-").map(Number);
  return { from: `${ym}-01`, to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}
export const thMonth = (ym: string, style: "long" | "short" = "long"): string =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("th-TH", { month: style, year: style === "long" ? "numeric" : "2-digit", timeZone: "UTC" });
