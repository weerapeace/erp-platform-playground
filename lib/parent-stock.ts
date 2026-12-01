/**
 * แท็บ "📦 สต็อก" ของ Parent SKU — ตัวช่วย pure (เทสต์ lib/__tests__/parent-stock.test.ts)
 *   ข้อมูลจาก GET /api/parent-skus/[id]/stock (loadParentStock ใน lib/online-stock-server)
 *   เจ้าของขอ 2026-12-01: ยอดแยกคลัง · จอง · พร้อมขาย · ยอดบนร้าน (+จุดเหลืองไม่ตรง) · ขาย 30 วัน · พอขายกี่วัน · รวมไซซ์ใต้สี
 */
import { ONLINE_STOCK_SHOPS, MISMATCH_TOLERANCE, SALES_WINDOW_DAYS, COVER_WARN_DAYS, type StockShop } from "@/lib/online-stock";

export type ParentStockRow = {
  sku_id: string;
  code: string;
  color: string | null;
  image_key: string | null;
  is_active: boolean;
  /** ยอดในคลังแยกตามรหัสคลัง { "WH-MAIN": 20 } */
  wh: Record<string, number>;
  reserved: number;
  /** ยอดบนร้าน (null = มีรายการแต่ร้านไม่บอกยอด · ไม่มีคีย์ = ไม่ได้ลงร้านนั้น) */
  shops: Partial<Record<StockShop, number | null>>;
  sold30: number;
  pending: number;
  /** ต้นทุนเฉลี่ยต่อชิ้น — มีเฉพาะคนมีสิทธิ์ดูต้นทุน */
  avg_cost?: number | null;
};

export type ParentStockData = { rows: ParentStockRow[]; warehouses: string[]; shops: StockShop[]; can_cost: boolean; window_days: number };

export const onHandOf = (r: Pick<ParentStockRow, "wh">) => Object.values(r.wh).reduce((a, n) => a + (Number(n) || 0), 0);
export const readyOf = (r: Pick<ParentStockRow, "wh" | "reserved">) => onHandOf(r) - (Number(r.reserved) || 0);

/** พอขายอีกกี่วัน (ยอดพร้อมขาย ÷ ขายเฉลี่ยต่อวัน) · ไม่มีขาย = null */
export function coverDays(ready: number, sold: number, windowDays = SALES_WINDOW_DAYS): number | null {
  if (!(sold > 0)) return null;
  return Math.max(0, ready) / (sold / windowDays);
}
export const isLow = (ready: number, sold: number, windowDays = SALES_WINDOW_DAYS) => {
  const d = coverDays(ready, sold, windowDays);
  return d != null && d < COVER_WARN_DAYS;
};

/** ยอดบนร้านไม่ตรงกับในระบบ (ต่างเกินเกณฑ์) — ในระบบยังไม่มียอดเลย = ไม่ถือว่าไม่ตรง (ยังไม่เริ่มใช้) */
export function shopMismatch(r: ParentStockRow, shop: StockShop): boolean {
  const v = r.shops[shop];
  if (v == null || !Object.keys(r.wh).length) return false;
  return Math.abs(v - readyOf(r)) > MISMATCH_TOLERANCE;
}

/** แยกรหัสไซซ์ท้าย เช่น MGN188-03L → { base: MGN188-03, size: L } · ไม่มีไซซ์ = null */
export function splitSize(code: string): { base: string; size: string } | null {
  const m = String(code ?? "").trim().match(/^(.*-\d+)(XXXL|XXL|XL|XS|S|M|L|F)$/i);
  return m ? { base: m[1], size: m[2].toUpperCase() } : null;
}

export type StockGroup = { key: string; base: string; head: ParentStockRow | null; sizes: ParentStockRow[]; total: ParentStockRow };

const sumRows = (key: string, rows: ParentStockRow[], head: ParentStockRow | null): ParentStockRow => {
  const wh: Record<string, number> = {};
  const shops: Partial<Record<StockShop, number | null>> = {};
  for (const r of rows) {
    for (const [k, n] of Object.entries(r.wh)) wh[k] = (wh[k] ?? 0) + (Number(n) || 0);
    for (const s of ONLINE_STOCK_SHOPS) if (s in r.shops) { const v = r.shops[s]; shops[s] = v == null ? (shops[s] ?? null) : (shops[s] ?? 0) + v; }
  }
  const costs = rows.map((r) => r.avg_cost).filter((n): n is number => typeof n === "number");
  return {
    sku_id: head?.sku_id ?? key, code: key, color: head?.color ?? rows[0]?.color ?? null, image_key: head?.image_key ?? rows.find((r) => r.image_key)?.image_key ?? null,
    is_active: rows.some((r) => r.is_active), wh, shops,
    reserved: rows.reduce((a, r) => a + r.reserved, 0), sold30: rows.reduce((a, r) => a + r.sold30, 0), pending: rows.reduce((a, r) => a + r.pending, 0),
    avg_cost: costs.length ? costs.reduce((a, n) => a + n, 0) / costs.length : undefined,
  };
};

/**
 * รวมไซซ์ใต้สีเดียวกัน: MGN188-03 + 03S/03M/03L → กลุ่มเดียว (แถวรวม + แถวย่อย)
 *   รหัสที่ไม่มีไซซ์ และไม่มีไซซ์อื่นมาเกาะ = กลุ่มเดี่ยว (sizes ว่าง) · เรียงตามรหัส
 */
export function groupBySize(rows: ParentStockRow[]): StockGroup[] {
  const byBase = new Map<string, ParentStockRow[]>();
  for (const r of rows) { const s = splitSize(r.code); if (s) (byBase.get(s.base) ?? byBase.set(s.base, []).get(s.base)!).push(r); }
  const used = new Set<string>();
  const out: StockGroup[] = [];
  const sorted = [...rows].sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  for (const r of sorted) {
    if (used.has(r.sku_id)) continue;
    const s = splitSize(r.code);
    const base = s ? s.base : r.code;
    const sizes = byBase.get(base) ?? [];
    const head = s ? sorted.find((x) => x.code === base) ?? null : r;
    if (sizes.length >= (head ? 1 : 2)) {
      const all = [...(head ? [head] : []), ...sizes];
      all.forEach((x) => used.add(x.sku_id));
      out.push({ key: base, base, head, sizes, total: sumRows(base, all, head) });
    } else {
      used.add(r.sku_id);
      out.push({ key: r.code, base: r.code, head: r, sizes: [], total: r });
    }
  }
  return out;
}

/** การ์ดสรุปทั้งรุ่น */
export function stockSummary(rows: ParentStockRow[], windowDays = SALES_WINDOW_DAYS) {
  const onHand = rows.reduce((a, r) => a + onHandOf(r), 0);
  const reserved = rows.reduce((a, r) => a + r.reserved, 0);
  const sold = rows.reduce((a, r) => a + r.sold30, 0);
  const pending = rows.reduce((a, r) => a + r.pending, 0);
  const ready = onHand - reserved;
  const value = rows.some((r) => typeof r.avg_cost === "number") ? rows.reduce((a, r) => a + onHandOf(r) * (r.avg_cost ?? 0), 0) : null;
  return { onHand, reserved, pending, ready, sold, cover: coverDays(ready, sold, windowDays), value, hasSystemStock: rows.some((r) => Object.keys(r.wh).length > 0) };
}
