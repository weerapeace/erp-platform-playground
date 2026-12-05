/**
 * 📈 สินค้าที่ขายได้บนแพลตฟอร์ม — กติกา pure (ไม่แตะฐานข้อมูล · มีเทสต์ lib/__tests__/platform-sales-products.test.ts)
 *   ใช้ทั้งฝั่งเซิร์ฟเวอร์ (lib/platform-sales/server · API /api/platform-sales/report) และหน้า /master/platform-sales
 *
 *   - ProductRow = สินค้า 1 แถว "รวมทุกร้าน" (แยกยอดต่อแพลตฟอร์มไว้ใน by_platform) — เจ้าของเลือก 2026-12-05 ข้อ 2.3
 *   - เทียบเดือนก่อน "ช่วงวันเดียวกัน" (1–5 ธ.ค. เทียบ 1–5 พ.ย.) — ข้อ 2.2 + ข้อเสนอ 2
 *   - ป้ายแนะนำอัตโนมัติ (ขายดีขึ้นเร็ว / ขายตก / ใกล้หมด / ขายช้า / คืนบ่อย) — ข้อ 2.6 · เกณฑ์ตั้งค่าได้ (ui_config platform_sales_tags)
 */
import type { OrderLineRef } from "@/lib/order-line-match";

/** แพลตฟอร์มที่หน้านี้แยกคอลัมน์ (ลำดับคงที่) */
export const SALES_PLATFORMS = ["shopee", "lazada", "tiktok", "line_shopping", "website"] as const;
export type SalesPlatform = (typeof SALES_PLATFORMS)[number];
export const SALES_PLATFORM_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE", website: "เว็บ" };

export type QtyAmt = { qty: number; amt: number };

/** สินค้า 1 แถว (รวมทุกร้าน) */
export type ProductRow = {
  /** กุญแจแถว — sku:<รหัส> · model:<รหัสรุ่น> · none:<ชื่อ>|<ตัวเลือก> (ใช้เทียบข้ามช่วงเวลา + เปิดรายละเอียด) */
  key: string;
  match: "sku" | "model" | "none";
  code: string | null;
  title: string;
  color: string | null;
  sku_id: string | null;
  parent: { id: string; code: string; name: string | null } | null;
  image: string | null;
  qty: number;
  amt: number;
  orders: number;
  by_platform: Partial<Record<string, QtyAmt>>;
  by_shop: { shop: string; qty: number; amt: number }[];
  /** คืนสินค้า/คืนเงินตามสถานะบนร้าน (Shopee TO_RETURN · Lazada returned …) — ข้อ 2.4 */
  ret_qty: number;
  ret_amt: number;
  /** ยอดช่วงเดียวกันของเดือนก่อน (null = ไม่ได้เทียบ) */
  prev_qty: number | null;
  prev_amt: number | null;
  /** ยังไม่จับคู่: ข้อมูลที่ตัวจับคู่กลางต้องใช้ (components/order-line-match) */
  ref: OrderLineRef | null;
  /** ชุดสินค้า (Gift set): ส่วนประกอบข้างใน */
  set_items: { code: string; qty: number }[] | null;
};

/** กุญแจแถวสินค้า (รวมทุกร้าน) */
export function productKey(p: { match: ProductRow["match"]; code: string | null; title: string; color: string | null }): string {
  if (p.match === "sku") return `sku:${p.code}`;
  if (p.match === "model") return `model:${p.code}`;
  return `none:${p.title}|${p.color ?? ""}`;
}

/** % เปลี่ยน (ปัดเต็ม) · ไม่มีฐานเทียบ = null */
export function pctChange(cur: number, prev: number | null | undefined): number | null {
  if (prev == null || !Number.isFinite(prev) || prev === 0) return null;
  return Math.round(((cur - prev) / Math.abs(prev)) * 100);
}

/** วันที่ "YYYY-MM-DD" เลื่อนไป n เดือน — วันเกินสิ้นเดือนปลายทาง = ตัดเป็นวันสุดท้ายของเดือน (31 ธ.ค. → 30 พ.ย.) */
export function shiftMonthDate(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}

/**
 * ช่วงเทียบเดือนก่อน "ช่วงวันเดียวกัน" (วันที่ไทย · รวมวันสุดท้าย)
 *   เดือนที่กำลังดำเนินอยู่ (today อยู่ในเดือนนั้น) → 1..วันนี้ ของเดือนนี้ เทียบ 1..วันเดียวกัน ของเดือนก่อน
 *   เดือนที่ผ่านไปแล้ว → ทั้งเดือน เทียบทั้งเดือนก่อน · เดือนในอนาคต → null
 *   วันเดียว → วันเดียวกันของเดือนก่อน
 */
export function prevMonthCompare(view: { month: string } | { date: string }, today: string): { cur: { from: string; to: string }; prev: { from: string; to: string }; label: string } | null {
  if ("date" in view) {
    const p = shiftMonthDate(view.date, -1);
    return { cur: { from: view.date, to: view.date }, prev: { from: p, to: p }, label: thShort(p) };
  }
  const ym = view.month;
  const first = `${ym}-01`;
  if (first > today) return null;
  const [y, m] = ym.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const end = today.slice(0, 7) === ym ? today : `${ym}-${String(lastDay).padStart(2, "0")}`;
  const pFirst = shiftMonthDate(first, -1);
  const pEnd = today.slice(0, 7) === ym ? shiftMonthDate(end, -1) : (() => { const [py, pm] = pFirst.split("-").map(Number); return `${pFirst.slice(0, 7)}-${String(new Date(Date.UTC(py, pm, 0)).getUTCDate()).padStart(2, "0")}`; })();
  const sameMonthSpan = today.slice(0, 7) === ym;
  return { cur: { from: first, to: end }, prev: { from: pFirst, to: pEnd }, label: sameMonthSpan ? `${thShort(pFirst)}–${thShort(pEnd)}` : `ทั้งเดือน ${thMonth(pFirst)}` };
}
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const thShort = (d: string) => `${Number(d.slice(8, 10))} ${TH_M[Number(d.slice(5, 7)) - 1]}`;
const thMonth = (d: string) => TH_M[Number(d.slice(5, 7)) - 1];

/** ใส่ยอดเดือนก่อนให้แถว (จับคู่ด้วย key) — แถวที่เดือนก่อนไม่มี = 0 · ถ้าไม่ได้เทียบ (prev null) = null */
export function attachPrev(rows: ProductRow[], prev: ProductRow[] | null): ProductRow[] {
  if (!prev) return rows.map((r) => ({ ...r, prev_qty: null, prev_amt: null }));
  const m = new Map(prev.map((p) => [p.key, p]));
  return rows.map((r) => ({ ...r, prev_qty: m.get(r.key)?.qty ?? 0, prev_amt: m.get(r.key)?.amt ?? 0 }));
}

/** รวมแถว SKU เป็นแถวต่อ "สินค้าแม่" (Parent) — แถวที่ไม่มีแม่ / ยังไม่จับคู่ คงเป็นแถวเดิม · children = แถวลูกในแม่นั้น */
export function groupByParent(rows: ProductRow[]): (ProductRow & { children?: ProductRow[] })[] {
  const out: (ProductRow & { children?: ProductRow[] })[] = [];
  const byParent = new Map<string, ProductRow & { children: ProductRow[] }>();
  for (const r of rows) {
    if (!r.parent || r.match === "none") { out.push(r); continue; }
    const k = r.parent.id;
    let g = byParent.get(k);
    if (!g) {
      g = { ...r, key: `parent:${r.parent.code}`, match: "model", code: r.parent.code, title: r.parent.name ?? r.title, color: null, sku_id: null,
        qty: 0, amt: 0, orders: 0, by_platform: {}, by_shop: [], ret_qty: 0, ret_amt: 0, prev_qty: r.prev_qty == null ? null : 0, prev_amt: r.prev_amt == null ? null : 0,
        ref: null, set_items: null, children: [] };
      byParent.set(k, g); out.push(g);
    }
    g.children.push(r);
    g.qty += r.qty; g.amt += r.amt; g.orders += r.orders; g.ret_qty += r.ret_qty; g.ret_amt += r.ret_amt;
    if (g.prev_qty != null) g.prev_qty += r.prev_qty ?? 0;
    if (g.prev_amt != null) g.prev_amt += r.prev_amt ?? 0;
    if (!g.image && r.image) g.image = r.image;
    for (const [pc, v] of Object.entries(r.by_platform)) { const t = g.by_platform[pc] ?? { qty: 0, amt: 0 }; t.qty += v?.qty ?? 0; t.amt += v?.amt ?? 0; g.by_platform[pc] = t; }
    for (const s of r.by_shop) { const t = g.by_shop.find((x) => x.shop === s.shop); if (t) { t.qty += s.qty; t.amt += s.amt; } else g.by_shop.push({ ...s }); }
  }
  return out;
}

// ── ป้ายแนะนำอัตโนมัติ (ข้อ 2.6) ────────────────────────────────────────────
export type TagSettings = {
  enabled: boolean;
  /** ขายดีขึ้นเร็ว: ยอดชิ้นโตอย่างน้อย x% และขายอย่างน้อย n ชิ้น */
  rising_pct: number; rising_min_qty: number;
  /** ขายตก: ยอดชิ้นลดอย่างน้อย x% (เดือนก่อนขายอย่างน้อย n ชิ้น) */
  falling_pct: number; falling_min_prev: number;
  /** สต๊อกใกล้หมด: พอขายไม่ถึง n วัน (ตามความเร็วช่วงนี้) */
  low_days: number;
  /** สต๊อกเยอะขายช้า: พอขายเกิน n วัน */
  slow_days: number;
  /** คืนบ่อย: อัตราคืนอย่างน้อย x% (ขายอย่างน้อย n ชิ้น) */
  return_pct: number; return_min_qty: number;
};
export const DEFAULT_TAG_SETTINGS: TagSettings = {
  enabled: true, rising_pct: 30, rising_min_qty: 5, falling_pct: 30, falling_min_prev: 5, low_days: 14, slow_days: 120, return_pct: 10, return_min_qty: 5,
};
export function cleanTagSettings(v: unknown): TagSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const num = (k: keyof TagSettings, min: number, max: number) => { const x = Number(o[k]); return Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : (DEFAULT_TAG_SETTINGS[k] as number); };
  return {
    enabled: o.enabled === undefined ? true : o.enabled === true,
    rising_pct: num("rising_pct", 1, 1000), rising_min_qty: num("rising_min_qty", 1, 10000),
    falling_pct: num("falling_pct", 1, 100), falling_min_prev: num("falling_min_prev", 1, 10000),
    low_days: num("low_days", 1, 365), slow_days: num("slow_days", 7, 3650),
    return_pct: num("return_pct", 1, 100), return_min_qty: num("return_min_qty", 1, 10000),
  };
}

export type SalesTag = "rising" | "falling" | "low_stock" | "slow" | "returns";
export const SALES_TAG_INFO: Record<SalesTag, { label: string; advice: string; tone: "success" | "warning" | "danger" | "info" | "neutral" }> = {
  rising: { label: "ขายดีขึ้นเร็ว", advice: "ทำแบนเนอร์ / ดันโฆษณา", tone: "success" },
  falling: { label: "ขายตก", advice: "ทำโปรโมชัน", tone: "warning" },
  low_stock: { label: "ขายดีแต่ใกล้หมด", advice: "สั่งผลิต · อย่าเพิ่งทำโปร", tone: "danger" },
  slow: { label: "สต๊อกเยอะ ขายช้า", advice: "โปร / ไลฟ์ล้างสต๊อก", tone: "info" },
  returns: { label: "คืนบ่อย", advice: "สั่งงานตรวจคุณภาพ / แก้รายละเอียด", tone: "danger" },
};

/**
 * ป้ายแนะนำของแถว · days = จำนวนวันของช่วงที่ดู (ใช้คิดความเร็วขาย) · stock = สต๊อกบนร้าน (null = ไม่รู้ → ไม่ขึ้นป้ายสต๊อก)
 * ใกล้หมด ชนะ ขายดีขึ้นเร็ว (ไม่แนะนำให้ดันของที่จะหมด)
 */
export function salesTags(r: Pick<ProductRow, "qty" | "prev_qty" | "ret_qty" | "match">, days: number, stock: number | null, s: TagSettings = DEFAULT_TAG_SETTINGS): SalesTag[] {
  if (!s.enabled || r.match === "none") return [];
  const out: SalesTag[] = [];
  const perDay = days > 0 ? r.qty / days : 0;
  const cover = stock != null && perDay > 0 ? stock / perDay : null;
  const growth = pctChange(r.qty, r.prev_qty);
  const low = cover != null && cover < s.low_days && r.qty >= s.rising_min_qty;
  if (low) out.push("low_stock");
  else if (growth != null && growth >= s.rising_pct && r.qty >= s.rising_min_qty) out.push("rising");
  if (growth != null && -growth >= s.falling_pct && (r.prev_qty ?? 0) >= s.falling_min_prev) out.push("falling");
  if (stock != null && stock > 0 && (cover == null || cover > s.slow_days)) out.push("slow");
  if (r.qty >= s.return_min_qty && (r.ret_qty / r.qty) * 100 >= s.return_pct) out.push("returns");
  return out;
}
