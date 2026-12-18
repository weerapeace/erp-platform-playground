/**
 * หน้าทางเข้า "คลังสินค้าออนไลน์" (/master/online-stock) — เจ้าของเลือกจาก artifact OnlineStock.dc.html 2026-12-18
 *   เปิดมาเจอ: รูปแบบการดู (แบบรายการ ใหม่ · แบบละเอียด เดิม) + แบรนด์ (ค่าเริ่ม Louis Montini) + การ์ดคลัง (กดแล้วเข้าเลย)
 *   แบบรายการ = หน้าตาแบบ Zort (components/online-stock/list-view) · แบบละเอียด = หน้าสต๊อกรวมเดิม (stock-view) ไม่แตะ
 *   ตรรกะล้วน (ไม่มี React) — อ่าน/เขียนลิงก์ · จำค่าล่าสุด · แปลงแถวของแต่ละคลังเป็นแถวเดียวกันให้ตาราง
 *   ลิงก์: ?mode=list|detail&wh=online|shopee|fg|all&brand=<brand id | all>
 *   ⚠️ ?view= ใช้กับตัวกรองการ์ดของหน้าเดิมอยู่แล้ว (ลิงก์จาก "งานวันนี้" ?view=low) → รูปแบบการดูใช้ชื่อ mode
 */
import { tr } from "@/lib/lang";
import { centralStock, displayName, ONLINE_STOCK_SHOPS, type OnlineStockRow, type StockShop } from "@/lib/online-stock";
import type { PlatformWhRow } from "@/lib/platform-warehouse";
import { adjustDelta } from "@/lib/stock-adjust";

export type EntryMode = "list" | "detail";
export type EntryWh = "online" | "shopee" | "fg" | "all";
export const ENTRY_WHS: EntryWh[] = ["online", "shopee", "fg", "all"];
/** แบรนด์ที่เลือก: id ของแบรนด์ · "all" = ทุกแบรนด์ · null = ยังไม่เลือก (ใช้ Louis Montini) */
export type EntryBrand = string;
export const ALL_BRANDS = "all";
export const ENTRY_STORAGE_KEY = "online-stock-entry";

export type EntryState = { mode: EntryMode; wh: EntryWh | null; brand: EntryBrand | null };

export const entryWhLabel = (wh: EntryWh): string => ({
  online: tr("คลังออนไลน์", "Online warehouse"),
  shopee: tr("คลัง Shopee", "Shopee warehouse"),
  fg: tr("คลังสินค้าสำเร็จ", "Finished goods"),
  all: tr("ทุกคลัง (รวม)", "All warehouses"),
}[wh]);
export const entryWhHint = (wh: EntryWh): string => ({
  online: tr("ของพร้อมขาย", "Ready to sell"),
  shopee: tr("ฝากขาย · Shopee ส่งเอง", "Consigned · shipped by Shopee"),
  fg: tr("จากโรงงาน · รอโอนเข้า", "From the factory · to move in"),
  all: tr("รวมทุกคลัง", "Every warehouse together"),
}[wh]);

const isWh = (v: unknown): v is EntryWh => ENTRY_WHS.includes(v as EntryWh);
const isMode = (v: unknown): v is EntryMode => v === "list" || v === "detail";

/**
 * อ่านสถานะจากลิงก์ก่อน แล้วค่อยค่าที่จำไว้ในเครื่อง
 *   ลิงก์เก่าของหน้าเดิม (?tab= · ?view= · ?sku=) = เปิดแบบละเอียดตรงเหมือนเดิม (ห้ามให้ลิงก์เก่าตกมาหน้าทางเข้า)
 *   ไม่มี wh ในลิงก์ = หน้าทางเข้า (แม้เครื่องจะจำคลังล่าสุดไว้ — จำไว้แค่ไฮไลต์การ์ด)
 */
export function readEntryState(search: string, stored: string | null): EntryState & { legacy: boolean } {
  const q = new URLSearchParams(search);
  let saved: Partial<EntryState> = {};
  try { saved = stored ? (JSON.parse(stored) as Partial<EntryState>) : {}; } catch { saved = {}; }
  const legacy = q.has("tab") || q.has("view") || q.has("sku");
  const mode: EntryMode = legacy ? "detail" : isMode(q.get("mode")) ? (q.get("mode") as EntryMode) : isMode(saved.mode) ? saved.mode : "list";
  const wh = isWh(q.get("wh")) ? (q.get("wh") as EntryWh) : legacy ? "all" : null;
  const brand = q.get("brand") || (typeof saved.brand === "string" && saved.brand ? saved.brand : null);
  return { mode, wh, brand, legacy };
}

/** สถานะ → query string (wh = null = หน้าทางเข้า · ไม่ใส่ mode/brand ซ้ำถ้าไม่ได้เข้าคลัง) */
export function entryQuery(s: EntryState): string {
  if (!s.wh) return "";
  const q = new URLSearchParams();
  q.set("mode", s.mode); q.set("wh", s.wh);
  if (s.brand) q.set("brand", s.brand);
  return `?${q.toString()}`;
}

/** แบรนด์เริ่มต้น = Louis Montini (หาจากชื่อ) · ไม่เจอ = ทุกแบรนด์ */
export function defaultBrandId(brands: { id: string; name: string }[]): EntryBrand {
  return brands.find((b) => /louis\s*montini/i.test(b.name))?.id ?? ALL_BRANDS;
}
export const brandMatches = (brand: EntryBrand | null, brandId: string | null) => !brand || brand === ALL_BRANDS || brandId === brand;

/** แถวเดียวของตารางแบบรายการ (ทุกคลังใช้หน้าตาเดียวกัน) */
export type ListRow = {
  sku_id: string; code: string; name_text: string; image_key: string | null; brand_id: string | null;
  /** คงเหลือในคลังที่เลือก (null = คลังนี้ยังไม่ตั้งยอด) */
  on_hand: number | null;
  /** พร้อมขาย = คงเหลือ − จองให้ออเดอร์รอส่ง (คลังออนไลน์) · คลังอื่น = เท่าคงเหลือ */
  ready: number | null;
  /** ร้านที่ลงขาย SKU นี้ไว้ (โลโก้ในคอลัมน์ Marketplace) */
  shops: StockShop[];
  /** ระหว่างทางไปคลัง Shopee */
  transit: number;
  /** แถวเดิมของหน้าสต๊อกรวม (เปิดลิ้นชัก SKU / ปรับสต๊อก) · คลัง Shopee ที่ SKU ไม่อยู่บนร้าน = null */
  src: OnlineStockRow | null;
};

const shopsOf = (r: OnlineStockRow | null): StockShop[] => (r ? ONLINE_STOCK_SHOPS.filter((s) => r.shops[s]) : []);

/**
 * แปลงข้อมูลเป็นแถวของคลังที่เลือก
 *   online = SKU ที่มียอดคลังออนไลน์ (erp ไม่ใช่ null) · fg = มียอดคลังสินค้าสำเร็จ · shopee = แถวคลัง Shopee
 *   all = รวมทุกคลัง (คลังออนไลน์ + คลังสินค้าสำเร็จ + คลัง Shopee) · พร้อมขาย = สต๊อกกลาง (ขายได้จริงจากคลังเรา)
 */
export function buildListRows(wh: EntryWh, stock: OnlineStockRow[], platform: PlatformWhRow[] | null, brand: EntryBrand | null): ListRow[] {
  const base = (r: OnlineStockRow) => ({ sku_id: r.sku_id, code: r.code, name_text: displayName(r) || r.parent_code || "", image_key: r.image_key, brand_id: r.brand_id, shops: shopsOf(r), transit: 0, src: r });
  const stockRows = stock.filter((r) => brandMatches(brand, r.brand_id));
  if (wh === "online") return stockRows.filter((r) => r.erp != null).map((r) => ({ ...base(r), on_hand: r.erp, ready: centralStock(r) }));
  if (wh === "fg") return stockRows.filter((r) => r.fg != null).map((r) => ({ ...base(r), on_hand: r.fg ?? 0, ready: r.fg ?? 0 }));
  const bySku = new Map(stock.map((r) => [r.sku_id, r]));
  const pf = (platform ?? []).filter((p) => brandMatches(brand, p.brand_id));
  if (wh === "shopee") return pf.map((p) => {
    const src = bySku.get(p.sku_id) ?? null;
    return { sku_id: p.sku_id, code: p.code, name_text: [p.name, p.color].filter(Boolean).join(" · "), image_key: p.image_key, brand_id: p.brand_id, on_hand: p.stock, ready: p.stock, shops: shopsOf(src), transit: p.transit, src };
  });
  // ทุกคลัง
  const pfBySku = new Map(pf.map((p) => [p.sku_id, p]));
  const out: ListRow[] = stockRows.map((r) => {
    const p = pfBySku.get(r.sku_id);
    const parts = [r.erp, r.fg, p?.stock].filter((v): v is number => v != null);
    return { ...base(r), on_hand: parts.length ? parts.reduce((a, b) => a + b, 0) : null, ready: centralStock(r), transit: p?.transit ?? 0 };
  });
  const seen = new Set(stockRows.map((r) => r.sku_id));
  for (const p of pf) if (!seen.has(p.sku_id)) out.push({ sku_id: p.sku_id, code: p.code, name_text: [p.name, p.color].filter(Boolean).join(" · "), image_key: p.image_key, brand_id: p.brand_id, on_hand: p.stock, ready: null, shops: [], transit: p.transit, src: null });
  return out;
}

/** แท็บแบบ Zort: มีสินค้าในสต๊อก (คงเหลือ > 0) / สินค้าหมด (≤ 0 หรือยังไม่ตั้งยอด) */
export type ListTab = "in" | "out";
export const inListTab = (tab: ListTab, r: Pick<ListRow, "on_hand">) => (tab === "in" ? (r.on_hand ?? 0) > 0 : (r.on_hand ?? 0) <= 0);

/** "จำนวน N รายการ, คงเหลือ N" — นับทุกแถวของคลัง/แบรนด์ (ไม่ขึ้นกับแท็บหรือคำค้น) · คงเหลือติดลบไม่ลบออกจากผลรวม */
export function listTotals(rows: Pick<ListRow, "on_hand">[]): { count: number; onHand: number } {
  return { count: rows.length, onHand: rows.reduce((a, r) => a + Math.max(0, r.on_hand ?? 0), 0) };
}

/** ช่องแก้สต็อกในลิ้นชัก: ตั้งยอดเป็น / เพิ่ม-ลด (ใส่ติดลบ = ลด) */
export type EditMode = "set" | "add";
/** ช่องที่กรอก → บรรทัดปรับสต๊อก (เพิ่ม-ลด: ติดลบ = ลด) · null = ไม่ได้กรอก */
export function editLine(mode: EditMode, raw: string, before: number): { mode: "set" | "add" | "sub"; qty: number; delta: number; after: number; error: string | null } | null {
  const s = raw.trim();
  if (s === "") return null;
  const n = Number(s);
  if (mode === "set") { const r = adjustDelta("set", n, before); return { mode: "set", qty: n, ...r }; }
  const m = n < 0 ? "sub" : "add";
  const r = adjustDelta(m, Math.abs(n), before);
  return { mode: m, qty: Math.abs(n), ...r };
}


/** ตัวเลขการ์ดหน้าทางเข้าที่จำไว้ในเครื่อง — โชว์ทันทีตอนเปิดหน้า ระหว่างรอข้อมูลสต๊อกทั้งก้อน (โหลดเสร็จแล้วแทนด้วยเลขจริง) */
export const ENTRY_COUNTS_KEY = "online-stock-entry-counts";
export type EntryCounts = { online: number; urgent: number; low: number; shopee: number | null; shopeeLow: number; fg: number; all: number };
export type EntrySnapshot = { brands: { id: string; name: string }[]; counts: Record<string, EntryCounts> };

export function readEntrySnapshot(raw: string | null): EntrySnapshot | null {
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Partial<EntrySnapshot>;
    if (!j || !Array.isArray(j.brands) || typeof j.counts !== "object" || !j.counts) return null;
    return { brands: j.brands.filter((b) => b && typeof b.id === "string" && typeof b.name === "string"), counts: j.counts as Record<string, EntryCounts> };
  } catch { return null; }
}

export function writeEntrySnapshot(prev: EntrySnapshot | null, brands: { id: string; name: string }[] | null, brand: string, counts: EntryCounts): EntrySnapshot {
  return { brands: brands ?? prev?.brands ?? [], counts: { ...(prev?.counts ?? {}), [brand]: counts } };
}
