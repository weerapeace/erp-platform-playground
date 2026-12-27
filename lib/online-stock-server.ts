/**
 * สต็อกขายออนไลน์ ฝั่ง server — อ่านอย่างเดียว ไม่แตะร้าน (กติกาอยู่ lib/online-stock)
 * ใช้: GET /api/online-stock (ตาราง) · GET /api/online-stock/sku (ลิ้นชัก)
 *
 * ของกลางที่ใช้ (ไม่มีตัวอ่านตัวที่ 2):
 *   ยอดบนร้านต่อตัวเลือก = shopVariantsOf (lib/platform-variant-match · ตัวเดียวกับเช็กข้ามร้าน/ปุ่มส่งราคา)
 *     ดึงเฉพาะก้อนตัวเลือกใน raw (ไม่ดึงรูป/รายละเอียด) แล้วประกอบ raw ย่อส่งให้ shopVariantsOf
 *   ตัวที่ไม่อยู่บนร้าน (ลบ/ฉบับร่าง/โดนแบน) = countsAsDuplicate (lib/platform-listing-health) ไม่นับ
 *   ออเดอร์จากเมล = isReportOnly (lib/platform-order-status) ไม่นับรอส่ง
 *   ยอดในระบบ = erp_playground_stock_balances คลัง WH-ONLINE (ledger กลางเดียวกับ lib/sku-stock)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { shipsFromPlatformWh } from "@/lib/platform-warehouse";
import { fetchAllPages } from "@/lib/fetch-all";
import { shopVariantsOf } from "@/lib/platform-variant-match";
import { countsAsDuplicate } from "@/lib/platform-listing-health";
import { isReportOnly } from "@/lib/platform-order-status";
import {
  ONLINE_STOCK_SHOPS, SALES_WINDOW_DAYS, PENDING_MAX_DAYS, LOW_RULES_KEY, normalizeLowRules, lowAtFor, isStockShop, sortEvents, STOCK_SHOP_LABEL,
  type StockShop, type OnlineStockRow, type LowRules, type StockEvent,
} from "@/lib/online-stock";
import { resolveSku, mapKey, engraveSkuCode, type StoredMapping } from "@/lib/online-stock-match";
import { normalizeFloatRules, FLOAT_RULES_KEY } from "@/lib/online-stock-sync";
import type { ParentStockData, ParentStockRow } from "@/lib/parent-stock";
import { loadSetRecipes, setStockFrom } from "@/lib/sku-set-server";
import { activeBefore } from "@/lib/order-swap";
import { loadOrderSwaps, swapItemRows } from "@/lib/order-swap-server";
import { catalogFreshness } from "@/app/api/platform-catalog/refresh-changed";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const CHUNK = 200;
const chunks = <T,>(xs: T[], n = CHUNK): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const num = (v: unknown) => Number(v) || 0;
/** ถามเป็นชุดพร้อมกันทีละ conc ชุด (เร็วกว่าเรียงทีละชุด · ไม่ยิง DB พร้อมกันเยอะเกิน) */
/** ผลจาก Supabase ที่ต้องครบ — พัง = โยน (ห้ามได้ข้อมูลครึ่งเดียวเงียบ ๆ: รอส่งขาด → สต๊อกกลางสูงเกิน → ส่งยอดขึ้นร้านเกิน) */
function must<R>(res: { data: unknown; error: { message?: string } | null }, what: string): R[] {
  if (res.error) throw new Error(`อ่าน${what}ไม่สำเร็จ: ${res.error.message ?? "ข้อผิดพลาด"} — ลองใหม่อีกครั้ง`);
  return (res.data ?? []) as R[];
}
async function inChunks<T, R>(xs: T[], size: number, fn: (part: T[]) => PromiseLike<R[]>, conc = 6): Promise<R[]> {
  const parts = chunks(xs, size); const out: R[] = [];
  for (let i = 0; i < parts.length; i += conc) for (const r of await Promise.all(parts.slice(i, i + conc).map(fn))) out.push(...r);
  return out;
}
export const ONLINE_WAREHOUSE_CODE = "WH-ONLINE";
/** คลังสินค้าสำเร็จ — ต้นทางเติมของเข้าคลังออนไลน์ (สต๊อกรวม 2026-12-03) */
export const FG_WAREHOUSE_CODE = "WH-FG";
/** คลังที่ฝากไว้กับ Shopee (lib/platform-warehouse) */
const SHOPEE_WAREHOUSE_CODE = "WH-SHOPEE";
const PENDING_STATUSES = ["new", "confirmed", "packed"];

/** ก้อนตัวเลือกใน raw ของแต่ละร้าน (เลือกเฉพาะที่ shopVariantsOf อ่าน) */
export const VARIANT_SELECT: Record<StockShop, string> = {
  lazada: "lz:raw->lazada->skus",
  tiktok: "tt:raw->tiktok->skus",
  line_shopping: "ln:raw->line->variants",
  shopee: "spm:raw->shopee->models, spsku:raw->shopee->item_sku, spid:raw->shopee->item_id, spst:raw->shopee->stock, spi:raw->sales_info->variations",
};
type ListingSlim = { id: string; brand_id: string | null; status: string | null; title?: string | null; external_product_id?: string | null; lz?: unknown; tt?: unknown; ln?: unknown; spm?: unknown; spsku?: unknown; spid?: unknown; spst?: unknown; spi?: unknown };

/** raw ย่อ → ให้ shopVariantsOf อ่านได้เหมือน raw เต็ม */
export function rawFromSlim(shop: StockShop, r: ListingSlim): Record<string, unknown> {
  if (shop === "lazada") return { lazada: { skus: r.lz ?? [] } };
  if (shop === "tiktok") return { tiktok: { skus: r.tt ?? [] } };
  if (shop === "line_shopping") return { line: { variants: r.ln ?? [] } };
  if (r.spm != null || r.spsku != null || r.spid != null) return { shopee: { models: r.spm ?? [], item_sku: r.spsku ?? null, item_id: r.spid ?? null, stock: r.spst ?? null } };
  return { sales_info: { variations: r.spi ?? [] } };
}

/** ยอดร้านสดถึงเมื่อไร ต่อร้าน = เวลาที่ "เช็กกับร้านครบรอบ" ล่าสุด (ตัวตั้งเวลา catalog-refresh ทุกชั่วโมง · TikTok ทุก 15 นาที)
 *  ไม่ใช่เวลาที่สินค้าเปลี่ยนล่าสุด (Lazada/Shopee ดึงเฉพาะตัวที่เปลี่ยน → last_imported_at เก่าได้ทั้งที่เพิ่งเช็ก) · หลายแบรนด์ = เอาร้านที่เก่าสุด
 *  ไม่มีสถานะรอบดึงเลย = ถอยไปใช้ last_imported_at ล่าสุดแบบเดิม */
async function loadShopFreshness(admin: Admin, pids: Map<StockShop, string>): Promise<(readonly [StockShop, string | null])[]> {
  const { data: creds } = await admin.from("platform_credentials").select("brand_id, platform_id").in("platform_id", [...pids.values()]);
  const brandIds = [...new Set(((creds ?? []) as { brand_id: string | null }[]).map((c) => c.brand_id).filter((b): b is string => !!b))];
  const per = await Promise.all(brandIds.map((b) => catalogFreshness(admin as unknown as SupabaseClient, b).catch(() => ({} as Record<string, string | null>))));
  return Promise.all(ONLINE_STOCK_SHOPS.map(async (s) => {
    const pid = pids.get(s); if (!pid) return [s, null] as const;
    const brandsOnShop = new Set(((creds ?? []) as { brand_id: string | null; platform_id: string }[]).filter((c) => c.platform_id === pid).map((c) => c.brand_id));
    const times = per.filter((_, i) => brandsOnShop.has(brandIds[i])).map((m) => m[s]).filter((t): t is string => !!t);
    if (times.length) return [s, times.reduce((a, b) => (Date.parse(a) < Date.parse(b) ? a : b))] as const;
    const { data } = await admin.from("platform_catalog_listings").select("last_imported_at").eq("platform_id", pid).not("last_imported_at", "is", null).order("last_imported_at", { ascending: false }).limit(1).maybeSingle();
    return [s, (data as { last_imported_at?: string } | null)?.last_imported_at ?? null] as const;
  }));
}

export async function platformIds(admin: Admin): Promise<Map<StockShop, string>> {
  const { data } = await admin.from("erp_platforms").select("id, code").in("code", [...ONLINE_STOCK_SHOPS]);
  const out = new Map<StockShop, string>();
  for (const p of (data ?? []) as { id: string; code: string }[]) if (isStockShop(p.code)) out.set(p.code, p.id);
  return out;
}

/**
 * รายการบนร้าน 1 ร้าน + ก้อนตัวเลือก (ของกลาง — หน้าสต็อก + จับคู่รหัสใช้ตัวเดียวกัน)
 *   ① ไล่ id อย่างเดียว (แถวแคบ เรียงในหน่วยความจำ)  ② ดึงก้อนตัวเลือกตาม id ทีละ 200 พร้อมกัน
 *   → แกะ raw แถวละครั้งเดียว ไม่ต้องเรียงแถวอ้วนลงดิสก์
 *   (เดิม order+range บนแถวที่แกะ raw แล้ว = แกะทุกแถวทุกหน้า + เรียงลงดิสก์ ~3MB ต่อครั้ง · LINE ช้าสุด · ตรวจ 2026-12-07)
 *   ดึงไม่ครบ = โยน error (ยอดสต็อกจากข้อมูลไม่ครบ = ตัวเลขผิด)
 */
export async function loadListingVariants<T extends { id: string }>(admin: Admin, shop: StockShop, platformId: string, cols: string): Promise<T[]> {
  const ids = await fetchAllPages<{ id: string }>((from, to) => admin.from("platform_catalog_listings").select("id").eq("platform_id", platformId)
    .order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: { id: string }[] | null; error: unknown }>, { strict: true });
  const sel = `${cols}, ${VARIANT_SELECT[shop]}`;
  const rows = await inChunks(ids.map((r) => r.id), CHUNK, async (part) => {
    let res = await admin.from("platform_catalog_listings").select(sel).in("id", part);
    if (res.error) res = await admin.from("platform_catalog_listings").select(sel).in("id", part);   // ฐานข้อมูลช้าชั่วคราว → ลองซ้ำ 1 ครั้ง
    if (res.error) throw new Error(`โหลดรายการบนร้านไม่ครบ (${shop}): ${res.error.message}`);
    return (res.data ?? []) as unknown as T[];
  });
  const order = new Map(ids.map((r, i) => [r.id, i]));
  return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

async function loadShopListings(admin: Admin, shop: StockShop, platformId: string, extra = ""): Promise<ListingSlim[]> {
  return loadListingVariants<ListingSlim>(admin, shop, platformId, `id, brand_id, status, external_product_id${extra}`);
}

/** บันทึกการลงสินค้าจาก ERP (audit_logs platform_catalog create · สำเร็จ) → ร้าน → รหัสสินค้าบนร้าน
 *  เชื่อได้กว่า raw.created_by_erp (มีแค่ LINE) / raw.erp_stock (มีเฉพาะลงแบบเปิดขายด้วยยอดระบบ) · ตรวจ 2026-12-18 */
const CREATE_SOURCE: Record<string, { shop: StockShop; key: "item_id" | "product_id" }> = {
  shopee_create: { shop: "shopee", key: "item_id" }, lazada_create: { shop: "lazada", key: "item_id" },
  tiktok_create: { shop: "tiktok", key: "product_id" }, line_create: { shop: "line_shopping", key: "product_id" },
};
export async function loadErpCreatedListings(admin: Admin): Promise<Map<StockShop, Set<string>>> {
  const out = new Map<StockShop, Set<string>>();
  const { data } = await admin.from("audit_logs").select("metadata").eq("entity_type", "platform_catalog").eq("action", "create").limit(5000);
  for (const r of (data ?? []) as { metadata: Record<string, unknown> | null }[]) {
    const m = r.metadata ?? {}; const src = CREATE_SOURCE[String(m.source ?? "")];
    if (!src || m.ok === false) continue;
    const ext = m[src.key]; if (ext == null || ext === "") continue;
    (out.get(src.shop) ?? out.set(src.shop, new Set()).get(src.shop)!).add(String(ext));
  }
  return out;
}

/** คู่ "รหัสบนร้าน → SKU" ที่ยืนยันแล้ว (ตารางกลาง marketplace_sku_mappings · เฉพาะแถวของร้าน×แบรนด์ = มี channel_id) */
export async function loadStockMappings(admin: Admin): Promise<Map<string, StoredMapping>> {
  const rows = await fetchAllPages<StoredMapping>((from, to) => admin.from("marketplace_sku_mappings")
    .select("platform, marketplace_sku, sku_id, is_active, match_method, updated_at").in("platform", [...ONLINE_STOCK_SHOPS]).not("channel_id", "is", null)
    .order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: StoredMapping[] | null; error: unknown }>);
  return new Map(rows.map((m) => [mapKey(m.platform, m.marketplace_sku), m]));
}

export async function loadLowRules(admin: Admin): Promise<LowRules> {
  const { data } = await admin.from("ui_config").select("value").eq("key", LOW_RULES_KEY).maybeSingle();
  return normalizeLowRules((data as { value?: unknown } | null)?.value);
}

type SkuInfo = { id: string; code: string; name_th: string | null; color_th: string | null; parent_sku_id: string | null; cover_image_r2_key: string | null; is_active: boolean | null };
async function skusByCode(admin: Admin, codes: string[]): Promise<Map<string, SkuInfo>> {
  const out = new Map<string, SkuInfo>();
  const rows = await inChunks([...new Set(codes)], 300, async (part) => must<SkuInfo>(await admin.from("skus_v2").select("id, code, name_th, color_th, parent_sku_id, cover_image_r2_key, is_active").in("code", part), "รหัส SKU"));
  for (const s of rows) {
    const cur = out.get(s.code);
    if (!cur || (cur.is_active === false && s.is_active !== false)) out.set(s.code, s);   // รหัสซ้ำ = ใช้ตัวที่เปิดใช้งาน
  }
  return out;
}
async function skusById(admin: Admin, ids: string[]): Promise<Map<string, SkuInfo>> {
  const rows = await inChunks([...new Set(ids)], 300, async (part) => must<SkuInfo>(await admin.from("skus_v2").select("id, code, name_th, color_th, parent_sku_id, cover_image_r2_key, is_active").in("id", part), "SKU"));
  return new Map(rows.map((s) => [s.id, s]));
}
/** รหัส (ตัดช่องว่างหัวท้าย) → id SKU · กติกาเดียวกับ "รอส่ง" ในหน้าสต๊อกรวม (รหัสซ้ำ = ตัวที่เปิดใช้งาน) — ตัวตัดคลังใช้ตัวนี้ ให้ตัดตรงกับที่จองไว้ */
export async function skuIdsByCode(admin: Admin, codes: string[]): Promise<Map<string, string>> {
  const m = await skusByCode(admin, codes.map((c) => c.trim()).filter(Boolean));
  return new Map([...m].map(([code, s]) => [code, s.id]));
}

type OrderLite = { id: string; status: string; source: string | null; order_no: string | null; ordered_at: string | null; platform_id: string | null; wh_flag?: string | null };
type ItemLite = { id?: string; order_id: string; sku_code: string | null; matched_sku_id: string | null; qty: number | string | null };

/** รหัสบนร้าน 1 ตัว + SKU ที่ชี้ (ใช้คิดแผนส่งยอดขึ้นร้าน · ไม่ส่งให้หน้าเว็บในตารางสต็อก) */
export type ShopCodeStock = { shop: StockShop; code: string; brand_id: string | null; stock: number | null; sku_id: string | null; via: "mapping" | "code" | "ignored" | "none"; listing_ids: string[] };

export type OnlineStockResult = {
  rows: OnlineStockRow[];
  /** รหัสบนร้านทุกตัว (เฉพาะฝั่ง server — /api/online-stock ตัดทิ้งก่อนส่ง) */
  codes?: ShopCodeStock[];
  /** ตัวเลือกบนร้านที่หา SKU ในระบบด้วยรหัสไม่เจอ (ต่อร้าน) */
  unmatched: Partial<Record<StockShop, number>>;
  /** ตัวเลือกบนร้านทั้งหมดที่อ่านได้ (ต่อร้าน) */
  variants: Partial<Record<StockShop, number>>;
  /** อัปเดตจากร้านล่าสุด (ต่อร้าน = last_imported_at ล่าสุดของรายการ) */
  fresh: Partial<Record<StockShop, string | null>>;
  rules: LowRules;
  window_days: number;
  erp_warehouse: string;
  generated_at: string;
};

export async function loadOnlineStock(admin: Admin): Promise<OnlineStockResult> {
  const now = Date.now();
  const since = new Date(now - SALES_WINDOW_DAYS * 86400_000).toISOString();
  const pendingSince = new Date(now - PENDING_MAX_DAYS * 86400_000).toISOString();
  const pids = await platformIds(admin);

  const [listingSets, rules, wh, recentOrders, pendingOrders, freshRows, maps, floatCfg, erpCreated] = await Promise.all([
    Promise.all(ONLINE_STOCK_SHOPS.map(async (s) => [s, pids.get(s) ? await loadShopListings(admin, s, pids.get(s)!) : []] as const)),
    loadLowRules(admin),
    admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle(),
    fetchAllPages<OrderLite>((from, to) => admin.from("platform_orders").select("id, status, source, order_no, ordered_at, platform_id")
      .gte("ordered_at", since).neq("status", "cancelled").order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: OrderLite[] | null; error: unknown }>, { strict: true }),
    fetchAllPages<OrderLite>((from, to) => admin.from("platform_orders").select("id, status, source, order_no, ordered_at, platform_id, wh_flag:raw->shopee->>fulfillment_flag")
      .in("status", PENDING_STATUSES).gte("ordered_at", pendingSince).order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: OrderLite[] | null; error: unknown }>, { strict: true }),
    loadShopFreshness(admin, pids),
    loadStockMappings(admin),
    admin.from("ui_config").select("value").eq("key", FLOAT_RULES_KEY).maybeSingle(),
    loadErpCreatedListings(admin).catch(() => new Map<StockShop, Set<string>>()),
  ]);
  const floats = normalizeFloatRules((floatCfg.data as { value?: unknown } | null)?.value);

  // ── ยอดบนร้านต่อรหัส ──
  // คีย์ = ร้าน|รหัส (รหัสเดียวกันต่างร้านจับคู่คนละแบบได้) · รหัสเดียวลงหลายรายการ = ค่ามากสุด
  const perCode = new Map<string, { shop: StockShop; code: string; stock: number | null; listings: number; brand: string | null; ids: string[]; erp?: boolean }>();
  const variants: Partial<Record<StockShop, number>> = {};
  for (const [shop, listings] of listingSets) {
    let n = 0;
    for (const l of listings) {
      if (!countsAsDuplicate(l.status)) continue;   // ลบ/ฉบับร่าง/โดนแบน = ลูกค้าไม่เห็น
      const seen = new Set<string>();
      for (const v of shopVariantsOf(shop, rawFromSlim(shop, l))) {
        n++;
        const code = v.sku?.trim(); if (!code) continue;
        const k = mapKey(shop, code);
        const cell = perCode.get(k) ?? perCode.set(k, { shop, code, stock: null, listings: 0, brand: l.brand_id, ids: [] }).get(k)!;
        if (!seen.has(code)) { cell.listings++; seen.add(code); cell.ids.push(l.id); if (l.external_product_id && erpCreated.get(shop)?.has(String(l.external_product_id))) cell.erp = true; }
        if (v.stock != null) cell.stock = cell.stock == null ? v.stock : Math.max(cell.stock, v.stock);
      }
    }
    variants[shop] = n;
  }

  // ── ยอดขาย / รอส่ง ──
  // ส่งจากคลัง Shopee = ของออกจากคลัง Shopee (ตัดให้แล้ว · lib/platform-warehouse) ไม่จองคลังออนไลน์เรา (เจ้าของเลือก 2026-12-17)
  const pendingIds = new Set(pendingOrders.filter((o) => !isReportOnly(o.source) && !shipsFromPlatformWh(o.wh_flag)).map((o) => o.id));
  const orderIds = [...new Set([...recentOrders.map((o) => o.id), ...pendingIds])];
  const recentIds = new Set(recentOrders.map((o) => o.id));
  // ➕ 2026-12-05: ขาย 14 วันล่าสุด (ดูว่าขายเร่งขึ้นไหม · lib/reorder demandRate)
  const since14 = new Date(now - 14 * 86400_000).toISOString();
  const recent14Ids = new Set(recentOrders.filter((o) => (o.ordered_at ?? "") >= since14).map((o) => o.id));
  const [shopItems, swaps] = await Promise.all([
    inChunks(orderIds, 150, async (part) => must<ItemLite>(await admin.from("platform_order_items").select("id, order_id, sku_code, matched_sku_id, qty").in("order_id", part), "รายการออเดอร์")),
    loadOrderSwaps(admin),
  ]);
  // 🔁 เปลี่ยนสินค้าก่อนส่ง → นับ/จองตัวที่ส่งจริง (lib/order-swap)
  const items = swapItemRows(shopItems, swaps, (_, s) => ({ sku_code: s.to_code }));

  const lookCodes = [...[...perCode.values()].map((c) => c.code), ...items.filter((i) => !i.matched_sku_id && i.sku_code).map((i) => i.sku_code!.trim())];
  const skuCodeMap = await skusByCode(admin, [...lookCodes, ...lookCodes.map((c) => engraveSkuCode(c)).filter((c): c is string => !!c)]);   // + SKU หลักของรหัสสลักชื่อ (2026-12-18)
  const byId = new Map<string, SkuInfo>([...skuCodeMap.values()].map((s) => [s.id, s]));
  const extraIds = [...items.map((i) => i.matched_sku_id), ...[...maps.values()].map((m) => m.sku_id)].filter((x): x is string => !!x && !byId.has(x));
  for (const [id, s] of await skusById(admin, extraIds)) byId.set(id, s);
  // 🎁 ชุดสินค้า: สูตรชุด (ชุด → ชิ้น) — จองของออเดอร์ชุดกระจายไปที่ชิ้น · ยอดชุดคิดจาก "พร้อมขาย" ของชิ้น (2026-12-03 ประสาน session ชุดสินค้า)
  const recipes = await loadSetRecipes(admin).catch(() => new Map() as Awaited<ReturnType<typeof loadSetRecipes>>);
  const pieceIds = [...new Set([...recipes.values()].flatMap((r) => r.items.map((i) => i.sku_id)))].filter((id) => !byId.has(id));
  for (const [id, s] of await skusById(admin, pieceIds)) byId.set(id, s);

  const sold14 = new Map<string, number>();
  const sold = new Map<string, number>(); const pending = new Map<string, number>(); const pendingOrd = new Map<string, Set<string>>();
  for (const it of items) {
    const sku = it.matched_sku_id ? byId.get(it.matched_sku_id) : it.sku_code ? (skuCodeMap.get(it.sku_code.trim()) ?? skuCodeMap.get(engraveSkuCode(it.sku_code.trim()) ?? "")) : undefined;
    if (!sku) continue;
    const q = num(it.qty);
    if (recentIds.has(it.order_id)) sold.set(sku.id, (sold.get(sku.id) ?? 0) + q);
    if (recent14Ids.has(it.order_id)) sold14.set(sku.id, (sold14.get(sku.id) ?? 0) + q);
    if (pendingIds.has(it.order_id)) {
      pending.set(sku.id, (pending.get(sku.id) ?? 0) + q);
      (pendingOrd.get(sku.id) ?? pendingOrd.set(sku.id, new Set()).get(sku.id)!).add(it.order_id);
      // ชุดที่รอส่ง = จองชิ้นในชุดด้วย (ชิ้น × จำนวนต่อชุด)
      for (const p of recipes.get(sku.id)?.items ?? []) {
        pending.set(p.sku_id, (pending.get(p.sku_id) ?? 0) + q * Math.max(1, Math.floor(Number(p.qty) || 1)));
        (pendingOrd.get(p.sku_id) ?? pendingOrd.set(p.sku_id, new Set()).get(p.sku_id)!).add(it.order_id);
      }
    }
  }

  // ── คลังออนไลน์ในระบบ + คลังสินค้าสำเร็จ (สต๊อกรวม · เติมของเข้าคลังออนไลน์) + ช่องหลัก ──
  const erp = new Map<string, number>(); const fg = new Map<string, number>(); const bin = new Map<string, string>();
  const whId = (wh.data as { id?: string } | null)?.id;
  const [{ data: fgWh }, { data: spWh }] = await Promise.all([FG_WAREHOUSE_CODE, SHOPEE_WAREHOUSE_CODE].map((c) => admin.from("erp_playground_warehouses").select("id").eq("code", c).maybeSingle()));
  const fgId = (fgWh as { id?: string } | null)?.id;
  const spId = (spWh as { id?: string } | null)?.id;
  type Bal = { product_id: string; qty_on_hand: number | string | null; location_code: string | null };
  const [balOnline, balFg, balSp] = await Promise.all([whId, fgId, spId].map((id) => id ? fetchAllPages<Bal>((from, to) => admin.from("erp_playground_stock_balances")
    .select("product_id, qty_on_hand, location_code").eq("warehouse_id", id).order("product_id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: Bal[] | null; error: unknown }>) : Promise.resolve([] as Bal[])));
  for (const b of balOnline) { erp.set(b.product_id, num(b.qty_on_hand)); if (b.location_code?.trim()) bin.set(b.product_id, b.location_code.trim()); }
  for (const b of balFg) fg.set(b.product_id, num(b.qty_on_hand));
  // คลัง Shopee ของเรา (ของฝาก Shopee) — ยอดที่ Shopee โชว์รวมของนี้ด้วย → ตัวเติมคลังจากยอดร้านหักออก (lib/online-stock-fill)
  const pwh = new Map<string, number>();
  for (const b of balSp) if (num(b.qty_on_hand) !== 0) pwh.set(b.product_id, num(b.qty_on_hand));
  // 🎁 ชุดสินค้า (ชุดเสมือน · lib/sku-set): ชุดไม่มีแถวใน ledger → ยอดชุด = ชิ้นที่เหลือน้อยสุดในคลังออนไลน์ (ใช้ส่งยอดชุดขึ้นร้าน)
  //   คิดจาก "พร้อมขาย" ของชิ้น (คลังออนไลน์ − จองแล้ว รวมจองจากออเดอร์ชุด) · เก็บเป็น ยอดชุดพร้อมขาย + จองของชุดเอง → แถวชุด พร้อมขาย = ยอดชุดพร้อมขาย (ไม่หักจองซ้ำ)
  const pieceAvail = new Map<string, number>();
  for (const r of recipes.values()) for (const p of r.items) if (erp.has(p.sku_id)) pieceAvail.set(p.sku_id, erp.get(p.sku_id)! - (pending.get(p.sku_id) ?? 0));
  for (const [id, a] of setStockFrom(recipes, pieceAvail)) if (a.sets != null && !erp.has(id)) erp.set(id, Math.max(0, a.sets) + (pending.get(id) ?? 0));

  // ── ประกอบแถว ──
  const unmatched: Partial<Record<StockShop, number>> = {};
  const codes: ShopCodeStock[] = [];
  const rowsById = new Map<string, OnlineStockRow>();
  const ensure = (s: SkuInfo): OnlineStockRow => {
    const cur = rowsById.get(s.id); if (cur) return cur;
    const lo = lowAtFor(rules, s.parent_sku_id);
    const r: OnlineStockRow = {
      sku_id: s.id, code: s.code, name: s.name_th && s.name_th !== s.code ? s.name_th : null, color: s.color_th, parent_id: s.parent_sku_id, parent_code: null, brand_id: null,
      image_key: s.cover_image_r2_key, shops: {}, sold: 0, pending: 0, pending_orders: 0, erp: erp.has(s.id) ? erp.get(s.id)! : null, fg: fg.has(s.id) ? fg.get(s.id)! : null, bin: bin.get(s.id) ?? null, low_at: lo.lowAt, low_at_custom: lo.custom,
      float_qty: s.parent_sku_id && floats.parents[s.parent_sku_id] != null ? floats.parents[s.parent_sku_id] : null,
      ...(recipes.has(s.id) ? { is_set: true } : {}), ...(pwh.has(s.id) ? { pwh: pwh.get(s.id)! } : {}),
    };
    rowsById.set(s.id, r); return r;
  };
  for (const c of perCode.values()) {
    const res = resolveSku(c.shop, c.code, maps, skuCodeMap);
    const s = res.skuId ? byId.get(res.skuId) : undefined;
    codes.push({ shop: c.shop, code: c.code, brand_id: c.brand, stock: c.stock, sku_id: s?.id ?? null, via: s ? res.via : res.via === "ignored" ? "ignored" : "none", listing_ids: c.ids });
    if (!s) { if (res.via !== "ignored") unmatched[c.shop] = (unmatched[c.shop] ?? 0) + 1; continue; }
    const r = ensure(s);
    if (!r.brand_id && c.brand) r.brand_id = c.brand;
    if (c.erp && !(r.erp_listed ?? []).includes(c.shop)) r.erp_listed = [...(r.erp_listed ?? []), c.shop];
    // หลายรหัสบนร้านชี้ SKU เดียว (เช่น ไซซ์ต่างกันของสีเดียว) = รวมยอด
    const cur = r.shops[c.shop];
    r.shops[c.shop] = cur ? { stock: cur.stock == null ? c.stock : c.stock == null ? cur.stock : cur.stock + c.stock, listings: Math.max(cur.listings, c.listings) } : { stock: c.stock, listings: c.listings };
  }
  for (const id of new Set([...sold.keys(), ...pending.keys()])) {
    const s = byId.get(id); if (!s) continue;
    const r = ensure(s);
    r.sold = sold.get(id) ?? 0; r.sold14 = sold14.get(id) ?? 0; r.pending = pending.get(id) ?? 0; r.pending_orders = pendingOrd.get(id)?.size ?? 0;
  }

  // สต๊อกรวม (2026-12-03): SKU ที่มีของในคลังออนไลน์/คลังสินค้าสำเร็จ แต่ยังไม่อยู่บนร้าน ก็ต้องเห็นในหน้ารวม
  const stockOnly = [...new Set([...erp].filter(([, q]) => q !== 0).map(([id]) => id).concat([...fg].filter(([, q]) => q > 0).map(([id]) => id)))].filter((id) => !rowsById.has(id));
  const missingInfo = stockOnly.filter((id) => !byId.has(id));
  for (const [id, s] of await skusById(admin, missingInfo)) byId.set(id, s);
  for (const id of stockOnly) { const s = byId.get(id); if (s && s.is_active !== false) ensure(s); }

  // รหัสรุ่น + รูปรุ่น (SKU ไม่มีรูป) + แบรนด์จากรุ่น
  const parentIds = [...new Set([...rowsById.values()].map((r) => r.parent_id).filter((x): x is string => !!x))];
  type Par = { id: string; code: string | null; name_th: string | null; cover_image_r2_key: string | null; brand_id: string | null };
  const parents = new Map((await inChunks(parentIds, 300, async (part) => ((await admin.from("parent_skus_v2").select("id, code, name_th, cover_image_r2_key, brand_id").in("id", part)).data ?? []) as Par[])).map((p) => [p.id, p]));
  for (const r of rowsById.values()) {
    const p = r.parent_id ? parents.get(r.parent_id) : undefined;
    if (!p) continue;
    r.parent_code = p.code;
    r.parent_name = p.name_th && p.name_th !== p.code ? p.name_th.slice(0, 80) : null;   // ตัดยาวกันข้อมูลหน้าโต (~8 พันแถว)
    if (!r.image_key) r.image_key = p.cover_image_r2_key;
    if (p.brand_id) r.brand_id = p.brand_id;
  }

  const rows = [...rowsById.values()].sort((a, b) => b.sold - a.sold || a.code.localeCompare(b.code));
  return {
    rows, codes, unmatched, variants, fresh: Object.fromEntries(freshRows) as Partial<Record<StockShop, string | null>>,
    rules, window_days: SALES_WINDOW_DAYS, erp_warehouse: ONLINE_WAREHOUSE_CODE, generated_at: new Date().toISOString(),
  };
}

// ───────── ลิ้นชัก: SKU เดียว ─────────

export type SkuShopListing = { shop: StockShop; listing_id: string; title: string | null; status: string | null; label: string; stock: number | null };
export type SkuPendingOrder = { id: string; order_no: string | null; shop: string | null; status: string; ordered_at: string | null; qty: number };
export type OnlineStockSkuDetail = {
  sku: { id: string; code: string; name: string | null; color: string | null; parent_id: string | null; image_key: string | null };
  listings: SkuShopListing[];
  pending: SkuPendingOrder[];
  events: StockEvent[];
  erp: { warehouse: string; qty: number }[];
};

export async function loadOnlineStockSku(admin: Admin, skuId: string): Promise<OnlineStockSkuDetail | null> {
  const { data: s } = await admin.from("skus_v2").select("id, code, name_th, color_th, parent_sku_id, cover_image_r2_key").eq("id", skuId).maybeSingle();
  if (!s) return null;
  const sku = s as { id: string; code: string; name_th: string | null; color_th: string | null; parent_sku_id: string | null; cover_image_r2_key: string | null };
  const code = sku.code;
  const pids = await platformIds(admin);
  const codeOfPid = new Map([...pids].map(([c, id]) => [id, c]));
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();

  // รายการบนร้านที่มีรหัสนี้: รายการที่ sku_code ตรง + รายการของรุ่นเดียวกัน (ตัวเลือกอยู่ในรายการของรุ่น)
  const listingIds = new Set<string>();
  const [{ data: byCode }, { data: byParent }] = await Promise.all([
    admin.from("platform_catalog_listings").select("id").eq("sku_code", code).limit(50),
    sku.parent_sku_id ? admin.from("platform_catalog_listings").select("id").eq("matched_parent_sku_id", sku.parent_sku_id).limit(200) : Promise.resolve({ data: [] }),
  ]);
  for (const r of [...(byCode ?? []), ...(byParent ?? [])] as { id: string }[]) listingIds.add(r.id);
  const listings: SkuShopListing[] = [];
  for (const shop of ONLINE_STOCK_SHOPS) {
    const pid = pids.get(shop); if (!pid || !listingIds.size) continue;
    const { data } = await admin.from("platform_catalog_listings").select(`id, brand_id, status, title, ${VARIANT_SELECT[shop]}`).eq("platform_id", pid).in("id", [...listingIds]);
    for (const l of (data ?? []) as unknown as ListingSlim[]) {
      for (const v of shopVariantsOf(shop, rawFromSlim(shop, l))) {
        if (v.sku?.trim() !== code) continue;
        listings.push({ shop, listing_id: l.id, title: l.title ?? null, status: l.status, label: v.label, stock: v.stock });
      }
    }
  }

  // ออเดอร์ 90 วันที่มีรหัสนี้
  const [{ data: itById }, { data: itByCode }] = await Promise.all([
    admin.from("platform_order_items").select("order_id, qty").eq("matched_sku_id", skuId).limit(2000),
    admin.from("platform_order_items").select("order_id, qty, matched_sku_id").eq("sku_code", code).is("matched_sku_id", null).limit(2000),
  ]);
  const qtyByOrder = new Map<string, number>();
  for (const it of [...(itById ?? []), ...(itByCode ?? [])] as { order_id: string; qty: number | string | null }[]) qtyByOrder.set(it.order_id, (qtyByOrder.get(it.order_id) ?? 0) + num(it.qty));
  // 🔁 เปลี่ยนสินค้าก่อนส่ง → ย้ายจำนวนจากตัวเดิมไปตัวที่ส่งจริง
  for (const [oid, o] of await loadOrderSwaps(admin)) for (const s of activeBefore(o.swaps)) {
    const d = (s.to_id === skuId ? s.qty : 0) - (s.from_id === skuId ? s.qty : 0);
    if (!d) continue;
    const q = (qtyByOrder.get(oid) ?? 0) + d;
    if (q > 0) qtyByOrder.set(oid, q); else qtyByOrder.delete(oid);
  }
  const orders: OrderLite[] = [];
  for (const part of chunks([...qtyByOrder.keys()], 150)) {
    const { data } = await admin.from("platform_orders").select("id, status, source, order_no, ordered_at, platform_id").in("id", part).gte("ordered_at", since);
    orders.push(...((data ?? []) as OrderLite[]));
  }
  const shopName = (pid: string | null) => { const c = pid ? codeOfPid.get(pid) : null; return c ? STOCK_SHOP_LABEL[c] : null; };
  const events: StockEvent[] = [];
  const pending: SkuPendingOrder[] = [];
  for (const o of orders) {
    const qty = qtyByOrder.get(o.id) ?? 0;
    const shop = shopName(o.platform_id);
    const href = null;   // ศูนย์ออเดอร์ยังไม่รับลิงก์ค้นเลขออเดอร์ → ลิ้นชักโชว์เลขให้คัดลอก
    const at = o.ordered_at ?? "";
    if (o.status === "cancelled") events.push({ at, kind: "cancel", qty: 0, label: `ออเดอร์ ${o.order_no ?? "-"} ยกเลิก`, sub: shop, href });
    else events.push({ at, kind: "sale", qty: -qty, label: `ออเดอร์ ${o.order_no ?? "-"}`, sub: [shop, isReportOnly(o.source) ? "จากเมล" : null].filter(Boolean).join(" · ") || null, href });
    if (PENDING_STATUSES.includes(o.status) && !isReportOnly(o.source)) pending.push({ id: o.id, order_no: o.order_no, shop, status: o.status, ordered_at: o.ordered_at, qty });
  }

  // รับคืน (หน้ารับคืน & ยกเลิก)
  const { data: rets } = await admin.from("after_sales_cases").select("id, order_no, status, received_at, created_at, return_items")
    .eq("kind", "return").is("deleted_at", null).contains("return_items", [{ sku_code: code }]).limit(100);
  for (const c of (rets ?? []) as { id: string; order_no: string | null; status: string | null; received_at: string | null; created_at: string; return_items: { sku_code?: string; qty?: number; ok?: number; damaged?: number }[] | null }[]) {
    const lines = (c.return_items ?? []).filter((x) => x.sku_code === code);
    const qty = lines.reduce((a, x) => a + num(x.qty), 0);
    const ok = lines.reduce((a, x) => a + num(x.ok), 0); const bad = lines.reduce((a, x) => a + num(x.damaged), 0);
    events.push({ at: c.received_at ?? c.created_at, kind: "return", qty, label: `รับคืน ${c.order_no ?? ""}`.trim(), sub: c.received_at ? `ดี ${ok} · เสีย ${bad}` : "รอของกลับ", href: "/order-ops/returns" });
  }

  // ปรับ/โอน ใน ledger กลาง
  const { data: moves } = await admin.from("erp_playground_stock_movements").select("movement_type, movement_date, created_at, qty, from_warehouse_code, to_warehouse_code, reference_label, note")
    .eq("product_id", skuId).order("created_at", { ascending: false }).limit(50);
  for (const m of (moves ?? []) as { movement_type: string; movement_date: string | null; created_at: string; qty: number | string; from_warehouse_code: string | null; to_warehouse_code: string | null; reference_label: string | null; note: string | null }[]) {
    const q = num(m.qty);
    const signed = m.movement_type === "out" ? -q : q;
    events.push({ at: m.movement_date ?? m.created_at, kind: "move", qty: signed, label: [m.from_warehouse_code, m.to_warehouse_code].filter(Boolean).join(" → ") || m.movement_type, sub: m.reference_label ?? m.note ?? null, href: "/inventory" });
  }

  const { data: bal } = await admin.from("erp_playground_stock_balances").select("qty_on_hand, warehouse:erp_playground_warehouses(code)").eq("product_id", skuId);
  const erp = ((bal ?? []) as unknown as { qty_on_hand: number | string | null; warehouse: { code: string } | { code: string }[] | null }[])
    .map((b) => ({ warehouse: (Array.isArray(b.warehouse) ? b.warehouse[0]?.code : b.warehouse?.code) ?? "-", qty: num(b.qty_on_hand) }))
    .filter((b) => b.qty !== 0);

  return {
    sku: { id: sku.id, code, name: sku.name_th, color: sku.color_th, parent_id: sku.parent_sku_id, image_key: sku.cover_image_r2_key },
    listings, pending: pending.sort((a, b) => String(b.ordered_at).localeCompare(String(a.ordered_at))), events: sortEvents(events), erp,
  };
}

// ───────── แท็บสต็อกของ Parent SKU (เจ้าของขอ 2026-12-01) ─────────

/**
 * ยอดสต็อกของ SKU ลูกทุกตัวในรุ่นเดียว: คลังในระบบ (แยกรหัสคลัง + จอง) · ยอดบนร้าน (รหัสตรง/คู่ที่จับไว้) · ขาย 30 วัน · รอส่ง
 *   withCost = ใส่ต้นทุนเฉลี่ยต่อชิ้น (ผู้เรียกเช็กสิทธิ์ products.cost.view ก่อน)
 *   คำนวณ/จัดกลุ่มไซซ์ฝั่งหน้าจอ = lib/parent-stock
 */
export async function loadParentStock(admin: Admin, parentId: string, opts: { withCost?: boolean } = {}): Promise<ParentStockData> {
  const { data: skuData } = await admin.from("skus_v2").select("id, code, color_th, color, cover_image_r2_key, is_active").eq("parent_sku_id", parentId).limit(500);
  const skus = ((skuData ?? []) as { id: string; code: string; color_th: string | null; color: string | null; cover_image_r2_key: string | null; is_active: boolean | null }[]).filter((s) => s.code?.trim());
  const ids = skus.map((s) => s.id);
  const byCode = new Map(skus.map((s) => [s.code.trim(), { id: s.id }]));
  const idSet = new Set(ids);
  if (!ids.length) return { rows: [], warehouses: [], shops: [], can_cost: !!opts.withCost, window_days: SALES_WINDOW_DAYS };

  const since = new Date(Date.now() - SALES_WINDOW_DAYS * 86400_000).toISOString();
  const pendingSince = new Date(Date.now() - PENDING_MAX_DAYS * 86400_000).toISOString();
  const [pids, balRes, mapRes, itemsById, itemsByCode, swaps] = await Promise.all([
    platformIds(admin),
    admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand, qty_reserved, avg_cost, warehouse:erp_playground_warehouses(code)").in("product_id", ids),
    admin.from("marketplace_sku_mappings").select("platform, marketplace_sku, sku_id, is_active").in("sku_id", ids).limit(2000),
    admin.from("platform_order_items").select("order_id, qty, matched_sku_id, sku_code").in("matched_sku_id", ids).limit(5000),
    admin.from("platform_order_items").select("order_id, qty, matched_sku_id, sku_code").in("sku_code", [...byCode.keys()]).is("matched_sku_id", null).limit(5000),
    loadOrderSwaps(admin),
  ]);

  // ── คลังในระบบ ──
  const wh = new Map<string, Record<string, number>>(); const reserved = new Map<string, number>(); const cost = new Map<string, number[]>();
  const whCodes = new Set<string>();
  for (const b of (balRes.data ?? []) as unknown as { product_id: string; qty_on_hand: unknown; qty_reserved: unknown; avg_cost: unknown; warehouse: { code?: string } | { code?: string }[] | null }[]) {
    const w = Array.isArray(b.warehouse) ? b.warehouse[0] : b.warehouse;
    const code = w?.code ?? "—";
    whCodes.add(code);
    const cur = wh.get(b.product_id) ?? {}; cur[code] = (cur[code] ?? 0) + num(b.qty_on_hand); wh.set(b.product_id, cur);
    reserved.set(b.product_id, (reserved.get(b.product_id) ?? 0) + num(b.qty_reserved));
    if (b.avg_cost != null && num(b.avg_cost) > 0) (cost.get(b.product_id) ?? cost.set(b.product_id, []).get(b.product_id)!).push(num(b.avg_cost));
  }

  // ── ยอดบนร้าน: รายการของรุ่นนี้ + รายการที่ใช้รหัส/รหัสที่จับคู่ไว้ ──
  const maps = new Map<string, StoredMapping>();
  for (const m of (mapRes.data ?? []) as StoredMapping[]) maps.set(mapKey(m.platform, m.marketplace_sku), m);
  const codes = [...new Set([...byCode.keys(), ...[...maps.values()].map((m) => m.marketplace_sku)])].slice(0, 300);
  const shopStock = new Map<string, Partial<Record<StockShop, number | null>>>();
  const shopsSeen = new Set<StockShop>();
  await Promise.all(ONLINE_STOCK_SHOPS.map(async (shop) => {
    const pid = pids.get(shop); if (!pid) return;
    const sel = `id, brand_id, status, ${VARIANT_SELECT[shop]}`;
    const [{ data: a }, { data: b }] = await Promise.all([
      admin.from("platform_catalog_listings").select(sel).eq("platform_id", pid).eq("matched_parent_sku_id", parentId).limit(200),
      codes.length ? admin.from("platform_catalog_listings").select(sel).eq("platform_id", pid).in("sku_code", codes).limit(200) : Promise.resolve({ data: [] }),
    ]);
    const seenListing = new Set<string>();
    const best = new Map<string, number | null>();   // sku_id → ยอด (รหัสเดียวลงหลายรายการ = ค่ามากสุด)
    for (const l of [...(a ?? []), ...(b ?? [])] as unknown as ListingSlim[]) {
      if (seenListing.has(l.id) || !countsAsDuplicate(l.status)) continue;
      seenListing.add(l.id);
      for (const v of shopVariantsOf(shop, rawFromSlim(shop, l))) {
        const code = v.sku?.trim(); if (!code) continue;
        const res = resolveSku(shop, code, maps, byCode);
        if (!res.skuId || !idSet.has(res.skuId)) continue;
        const cur = best.get(res.skuId);
        best.set(res.skuId, v.stock == null ? (cur ?? null) : cur == null ? v.stock : Math.max(cur, v.stock));
      }
    }
    if (best.size) shopsSeen.add(shop);
    for (const [sid, n] of best) { const cur = shopStock.get(sid) ?? {}; cur[shop] = n; shopStock.set(sid, cur); }
  }));

  // ── ขาย 30 วัน / รอส่ง ──
  const items = [...(itemsById.data ?? []), ...(itemsByCode.data ?? [])] as { order_id: string; qty: unknown; matched_sku_id: string | null; sku_code: string | null }[];
  // 🔁 เปลี่ยนสินค้าก่อนส่ง → หักตัวเดิม เพิ่มตัวที่ส่งจริง (เฉพาะ SKU ของรุ่นนี้)
  for (const [oid, o] of swaps) for (const s of activeBefore(o.swaps)) for (const [sid, qty] of [[s.from_id, -s.qty], [s.to_id, s.qty]] as const) if (sid && idSet.has(sid)) items.push({ order_id: oid, qty, matched_sku_id: sid, sku_code: null });
  const orderIds = [...new Set(items.map((i) => i.order_id))];
  const orders = await inChunks(orderIds, 150, async (part) => ((await admin.from("platform_orders").select("id, status, source, ordered_at").in("id", part).gte("ordered_at", pendingSince)).data ?? []) as { id: string; status: string; source: string | null; ordered_at: string | null }[]);
  const oMap = new Map(orders.map((o) => [o.id, o]));
  const sold = new Map<string, number>(); const pend = new Map<string, number>();
  for (const it of items) {
    const sid = it.matched_sku_id ?? (it.sku_code ? byCode.get(it.sku_code.trim())?.id : undefined);
    const o = oMap.get(it.order_id);
    if (!sid || !o) continue;
    const q = num(it.qty);
    if (o.status !== "cancelled" && (o.ordered_at ?? "") >= since) sold.set(sid, (sold.get(sid) ?? 0) + q);
    if (PENDING_STATUSES.includes(o.status) && !isReportOnly(o.source)) pend.set(sid, (pend.get(sid) ?? 0) + q);
  }

  const rows: ParentStockRow[] = skus.map((s) => {
    const c = cost.get(s.id);
    return {
      sku_id: s.id, code: s.code, color: s.color_th ?? s.color ?? null, image_key: s.cover_image_r2_key, is_active: s.is_active !== false,
      wh: wh.get(s.id) ?? {}, reserved: reserved.get(s.id) ?? 0, shops: shopStock.get(s.id) ?? {},
      sold30: sold.get(s.id) ?? 0, pending: pend.get(s.id) ?? 0,
      ...(opts.withCost ? { avg_cost: c?.length ? c.reduce((x, y) => x + y, 0) / c.length : null } : {}),
    };
  });
  return { rows, warehouses: [...whCodes].sort(), shops: ONLINE_STOCK_SHOPS.filter((s) => shopsSeen.has(s)), can_cost: !!opts.withCost, window_days: SALES_WINDOW_DAYS };
}
