/**
 * จับคู่รหัสบนร้าน ↔ SKU ฝั่ง server (ข้อเสนอ 1 รอบซิงก์) — คิวรายการที่ยังไม่จับคู่ + ตัวเดา · บันทึก/ยกเลิก/ไม่ต้องจับคู่
 * ใช้: GET/POST /api/online-stock/match · กติกา lib/online-stock-match · ตัวอ่านรายการบนร้านใช้ตัวเดียวกับหน้าสต็อก (lib/online-stock-server)
 * ที่เก็บ = marketplace_sku_mappings (platform = ร้าน · channel_id = ร้าน×แบรนด์ใน stock_sync_channels · source 'online-stock')
 *   แถวที่ไม่มี channel_id = ของหน้าการตลาด → ไม่แตะ
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { shopVariantsOf } from "@/lib/platform-variant-match";
import { countsAsDuplicate } from "@/lib/platform-listing-health";
import { ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL, type StockShop } from "@/lib/online-stock";
import { suggestSku, mapKey, normalizeShopCode, slashlessKey, engraveBase, normalizeEngraveRules, ENGRAVE_RULES_KEY, type MatchSku, type MatchConfidence, type EngraveRules } from "@/lib/online-stock-match";
import { baseOfCode } from "@/lib/product-listing-context";
import { platformIds, rawFromSlim, loadStockMappings, ONLINE_WAREHOUSE_CODE } from "@/lib/online-stock-server";
import { applyMappingsToOrderItems } from "@/lib/sku-match-orders-server";
import { loadSoldMap } from "@/lib/sku-sale-signal-server";
import { listingState } from "@/lib/sku-auto-match";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
async function inChunks<T, R>(xs: T[], size: number, fn: (part: T[]) => PromiseLike<R[]>, conc = 6): Promise<R[]> {
  const parts = chunks(xs, size); const out: R[] = [];
  for (let i = 0; i < parts.length; i += conc) for (const r of await Promise.all(parts.slice(i, i + conc).map(fn))) out.push(...r);
  return out;
}

const SELECT: Record<StockShop, string> = {
  lazada: "lz:raw->lazada->skus",
  tiktok: "tt:raw->tiktok->skus",
  line_shopping: "ln:raw->line->variants",
  shopee: "spm:raw->shopee->models, spsku:raw->shopee->item_sku, spid:raw->shopee->item_id, spst:raw->shopee->stock, spi:raw->sales_info->variations",
};

export type MatchQueueItem = {
  key: string; shop: StockShop; code: string; brand_id: string | null;
  listing_id: string; title: string | null; label: string; stock: number | null; listings: number;
  suggestion: { sku_id: string; code: string; color: string | null; confidence: MatchConfidence; why: string; score: number } | null;
  /** ขายอยู่ไหม (เจ้าของเลือก 2026-12-02): สถานะรายการบนร้าน · ยอดขาย 1 ปี · ขายล่าสุด */
  listing_status: string | null; sold_365: number; last_sold: string | null;
  /** ขาย 30 วันล่าสุด (เรียงตัวขายดีก่อน · สเปก 6 ธ.ค. ข้อ 4.4) */
  sold_30: number;
};
export type MatchedItem = { key: string; shop: StockShop; code: string; sku_id: string | null; sku_code: string | null; ignored: boolean; method: string | null; updated_at: string | null };
export type MatchQueue = {
  items: MatchQueueItem[];
  stats: Record<StockShop, { unmatched: number; high: number; medium: number; low: number; none: number; matched: number; ignored: number }>;
  matched: MatchedItem[];
  /** กฎรหัสสลักชื่อที่ใช้อยู่ (ตั้งได้ในแท็บนี้) */
  engrave: EngraveRules;
};

/** กฎรหัสสลักชื่อจาก ui_config (ไม่มี = ค่าเริ่ม D G N · เลข 1 หลัก) */
export async function loadEngraveRules(admin: Admin): Promise<EngraveRules> {
  const { data } = await admin.from("ui_config").select("value").eq("key", ENGRAVE_RULES_KEY).maybeSingle();
  return normalizeEngraveRules((data as { value?: unknown } | null)?.value);
}

type Slim = { id: string; brand_id: string | null; status: string | null; title: string | null; matched_parent_sku_id: string | null } & Record<string, unknown>;

/** ตัวเลือกบนร้านทุกร้าน (ร้าน|รหัส ไม่ซ้ำ · เก็บรายการแรกไว้โชว์) — ใช้ร่วมกับจับคู่อัตโนมัติ (ซ่อมคู่ที่ค้าง) */
export type ShopVariantRow = { shop: StockShop; code: string; brand: string | null; listing: Slim; label: string; stock: number | null; listings: number; /** สถานะรายการ (มีหลายรายการ = เปิดขายตัวไหนก็ถือว่าเปิด) */ listing_status: string | null };
export async function loadShopVariants(admin: Admin): Promise<Map<string, ShopVariantRow>> {
  return (await loadShopVariantsAndMaps(admin, false)).vs;
}
async function loadShopVariantsAndMaps(admin: Admin, withMaps: boolean) {
  const pids = await platformIds(admin);
  const [sets, maps] = await Promise.all([
    Promise.all(ONLINE_STOCK_SHOPS.map(async (shop) => {
      const pid = pids.get(shop); if (!pid) return [shop, [] as Slim[]] as const;
      const rows = await fetchAllPages<Slim>((from, to) => admin.from("platform_catalog_listings")
        .select(`id, brand_id, status, title, matched_parent_sku_id, ${SELECT[shop]}`).eq("platform_id", pid)
        .order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: Slim[] | null; error: unknown }>, { page: 500 });
      return [shop, rows] as const;
    })),
    withMaps ? loadStockMappings(admin) : Promise.resolve(new Map() as Awaited<ReturnType<typeof loadStockMappings>>),
  ]);

  // ตัวเลือกบนร้าน (ร้าน|รหัส ไม่ซ้ำ) — เก็บรายการแรกไว้โชว์
  const vs = new Map<string, ShopVariantRow>();
  for (const [shop, listings] of sets) for (const l of listings) {
    if (!countsAsDuplicate(l.status)) continue;
    for (const v of shopVariantsOf(shop, rawFromSlim(shop, l as never))) {
      const code = v.sku?.trim(); if (!code) continue;
      const k = mapKey(shop, code);
      const cur = vs.get(k);
      if (cur) { cur.listings++; if (v.stock != null) cur.stock = Math.max(cur.stock ?? 0, v.stock); if (listingState(cur.listing_status) !== "open" && l.status) cur.listing_status = l.status; continue; }
      vs.set(k, { shop, code, brand: l.brand_id, listing: l, label: v.label, stock: v.stock, listings: 1, listing_status: l.status });
    }
  }
  return { vs, maps };
}

export async function loadMatchQueue(admin: Admin): Promise<MatchQueue> {
  const [{ vs, maps }, sold, engrave] = await Promise.all([loadShopVariantsAndMaps(admin, true), loadSoldMap(admin), loadEngraveRules(admin)]);

  // SKU ด้วยรหัส (รหัสเดิม + รหัสที่ตัดตัวเลขนำหน้า) + SKU ของรุ่นที่รายการจับคู่ไว้
  type Sku = { id: string; code: string; color_th: string | null; parent_sku_id: string | null; is_active: boolean | null };
  const codes = new Set<string>();
  for (const v of vs.values()) { const n = normalizeShopCode(v.code); codes.add(v.code); codes.add(n); const b = baseOfCode(n); if (b) codes.add(b); const e = engraveBase(n, engrave); if (e) codes.add(e.base); }
  const skuRows = await inChunks([...codes], 300, async (part) => ((await admin.from("skus_v2").select("id, code, color_th, parent_sku_id, is_active").in("code", part)).data ?? []) as Sku[]);
  const parentIds = [...new Set([...vs.values()].map((v) => v.listing.matched_parent_sku_id).filter((x): x is string => !!x))];
  const parentSkuRows = await inChunks(parentIds, 200, async (part) => ((await admin.from("skus_v2").select("id, code, color_th, parent_sku_id, is_active").in("parent_sku_id", part)).data ?? []) as Sku[]);
  const toM = (s: Sku): MatchSku => ({ id: s.id, code: s.code, color: s.color_th, parent_id: s.parent_sku_id });
  const byCode = new Map<string, MatchSku>();
  for (const s of skuRows) { const cur = byCode.get(s.code); if (!cur || s.is_active !== false) byCode.set(s.code, toM(s)); }
  const byParent = new Map<string, MatchSku[]>();
  for (const s of parentSkuRows) if (s.parent_sku_id && s.is_active !== false) (byParent.get(s.parent_sku_id) ?? byParent.set(s.parent_sku_id, []).get(s.parent_sku_id)!).push(toM(s));
  // SKU ที่รหัสมี "/เลข" (เช่น MGN236-02/1L ~1.8 พันตัว) → เดาให้รหัสร้านที่ไม่มี /เลข (เดาเท่านั้น ไม่นับเป็นจับคู่แล้ว)
  const slashRows = await fetchAllPages<Sku>((a, b) => admin.from("skus_v2").select("id, code, color_th, parent_sku_id, is_active").like("code", "%/%").eq("is_active", true).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: Sku[] | null; error: unknown }>);
  const bySlashless = new Map<string, MatchSku>();
  for (const s of slashRows) { const k = slashlessKey(s.code); if (k !== s.code.toUpperCase() && !bySlashless.has(k)) bySlashless.set(k, toM(s)); }

  const blank = () => ({ unmatched: 0, high: 0, medium: 0, low: 0, none: 0, matched: 0, ignored: 0 });
  const stats = Object.fromEntries(ONLINE_STOCK_SHOPS.map((s) => [s, blank()])) as MatchQueue["stats"];
  const items: MatchQueueItem[] = [];
  for (const [k, v] of vs) {
    const m = maps.get(k);
    if (m && m.is_active === false) { stats[v.shop].ignored++; continue; }
    if (m?.sku_id || byCode.has(v.code)) { stats[v.shop].matched++; continue; }
    const sug = suggestSku(v.code, v.label, byCode, v.listing.matched_parent_sku_id ? byParent.get(v.listing.matched_parent_sku_id) ?? [] : [], bySlashless, engrave);
    stats[v.shop].unmatched++;
    stats[v.shop][sug ? sug.confidence : "none"]++;
    items.push({
      key: k, shop: v.shop, code: v.code, brand_id: v.brand, listing_id: v.listing.id, title: v.listing.title, label: v.label, stock: v.stock, listings: v.listings,
      listing_status: v.listing_status, sold_365: sold.get(mapKey(v.shop, v.code.trim()))?.qty ?? 0, sold_30: sold.get(mapKey(v.shop, v.code.trim()))?.qty30 ?? 0, last_sold: sold.get(mapKey(v.shop, v.code.trim()))?.last ?? null,
      suggestion: sug ? { sku_id: sug.sku.id, code: sug.sku.code, color: sug.sku.color, confidence: sug.confidence, why: sug.why, score: sug.score } : null,
    });
  }
  const rank: Record<string, number> = { high: 0, medium: 1, low: 2, none: 3 };
  // ขายดี 30 วันก่อน (สเปก 6 ธ.ค. ข้อ 4.4) → ความมั่นใจ → ยอดขาย 1 ปี → ยอดบนร้าน
  items.sort((a, b) => b.sold_30 - a.sold_30 || rank[a.suggestion?.confidence ?? "none"] - rank[b.suggestion?.confidence ?? "none"] || b.sold_365 - a.sold_365 || (b.stock ?? -1) - (a.stock ?? -1) || a.code.localeCompare(b.code));

  // คู่ที่บันทึกไว้แล้ว (ไว้ดู/แก้/ยกเลิก)
  const stored = [...maps.entries()].filter(([, m]) => m.sku_id || m.is_active === false);
  const skuCodeOf = new Map<string, string>();
  const ids = [...new Set(stored.map(([, m]) => m.sku_id).filter((x): x is string => !!x))];
  for (const s of await inChunks(ids, 300, async (part) => ((await admin.from("skus_v2").select("id, code").in("id", part)).data ?? []) as { id: string; code: string }[])) skuCodeOf.set(s.id, s.code);
  const matched: MatchedItem[] = stored.map(([k, m]) => ({
    key: k, shop: m.platform as StockShop, code: m.marketplace_sku, sku_id: m.sku_id, sku_code: m.sku_id ? skuCodeOf.get(m.sku_id) ?? null : null,
    ignored: m.is_active === false, method: m.match_method ?? null, updated_at: m.updated_at ?? null,
  }));
  return { items, stats, matched, engrave };
}

// ───────── บันทึก ─────────

export type MatchSave = { shop: StockShop; code: string; brand_id: string | null; sku_id: string | null; ignore?: boolean; /** วิธีจับคู่ (ค่าเริ่ม manual · จับคู่อัตโนมัติ = auto) */ method?: string };
export type MatchPrev = { shop: StockShop; code: string; brand_id: string | null; sku_id: string | null; ignore: boolean; existed: boolean };

/** หา/สร้างแถวร้าน×แบรนด์ใน stock_sync_channels (สร้างใหม่ = โหมด "ปิด" · คลังออนไลน์) */
export async function ensureChannels(admin: Admin, pairs: { shop: StockShop; brand_id: string }[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const uniq = [...new Map(pairs.map((p) => [`${p.brand_id}|${p.shop}`, p])).values()];
  if (!uniq.length) return out;
  const { data: wh } = await admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle();
  const { data: brands } = await admin.from("brands").select("id, name").in("id", [...new Set(uniq.map((p) => p.brand_id))]);
  const nameOf = new Map(((brands ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  await admin.from("stock_sync_channels").upsert(uniq.map((p) => ({
    brand_id: p.brand_id, provider: p.shop, label: `${nameOf.get(p.brand_id) ?? "แบรนด์"} · ${STOCK_SHOP_LABEL[p.shop]}`,
    warehouse_id: (wh as { id?: string } | null)?.id ?? null, mode: "off", buffer_qty: 0, is_active: true,
    note: "สร้างอัตโนมัติจากหน้าสต็อกขายออนไลน์ (จับคู่รหัส) — โหมดปิด ยังไม่ส่งอะไรขึ้นร้าน",
  })), { onConflict: "brand_id,provider", ignoreDuplicates: true });
  const { data } = await admin.from("stock_sync_channels").select("id, brand_id, provider").in("brand_id", [...new Set(uniq.map((p) => p.brand_id))]);
  for (const c of (data ?? []) as { id: string; brand_id: string; provider: string }[]) out.set(`${c.brand_id}|${c.provider}`, c.id);
  return out;
}

/** บันทึกหลายคู่ — คืนค่าก่อนแก้ (ไว้ย้อนกลับ) · ข้ามแถวของหน้าการตลาด (ไม่มี channel_id) */
export async function saveMatches(admin: Admin, list: MatchSave[], opts?: { /** เก็บ [id รายการออเดอร์, sku] ที่เติมให้ (ไว้ย้อนกลับ) */ collectOrderItems?: [string, string, string][] }): Promise<{ saved: number; skipped: string[]; previous: MatchPrev[]; changes: { field: string; old: unknown; new: unknown }[]; order_items: number }> {
  type Ex = { marketplace_sku: string; channel_id: string | null; brand_id: string | null; sku_id: string | null; is_active: boolean | null; internal_sku: string | null };
  const inShop = list.filter((x) => x.code && (ONLINE_STOCK_SHOPS as readonly string[]).includes(x.shop));
  // ค่าเดิม (ไว้ย้อนกลับ + ใช้แบรนด์เดิมเมื่อหน้าจอไม่ได้ส่งมา เช่น เปลี่ยน/ยกเลิกคู่ที่บันทึกไว้)
  const existing = new Map<string, Ex>();
  for (const shop of ONLINE_STOCK_SHOPS) {
    const codes = inShop.filter((x) => x.shop === shop).map((x) => x.code);
    for (const part of chunks(codes, 200)) {
      const { data } = await admin.from("marketplace_sku_mappings").select("marketplace_sku, channel_id, brand_id, sku_id, is_active, internal_sku").eq("platform", shop).in("marketplace_sku", part);
      for (const r of (data ?? []) as Ex[]) existing.set(mapKey(shop, r.marketplace_sku), r);
    }
  }
  const valid = inShop.map((x) => ({ ...x, brand_id: x.brand_id ?? existing.get(mapKey(x.shop, x.code))?.brand_id ?? null })).filter((x) => x.brand_id);
  const skipped = list.filter((x) => !valid.some((v) => v.shop === x.shop && v.code === x.code)).map((x) => `${x.shop}:${x.code} (ไม่รู้แบรนด์/ร้าน)`);
  if (!valid.length) return { saved: 0, skipped, previous: [], changes: [], order_items: 0 };
  const channels = await ensureChannels(admin, valid.map((x) => ({ shop: x.shop, brand_id: x.brand_id! })));
  const skuIds = [...new Set(valid.map((x) => x.sku_id).filter((x): x is string => !!x))];
  const { data: skus } = skuIds.length ? await admin.from("skus_v2").select("id, code").in("id", skuIds) : { data: [] };
  const codeOf = new Map(((skus ?? []) as { id: string; code: string }[]).map((s) => [s.id, s.code]));

  const rows: Record<string, unknown>[] = []; const previous: MatchPrev[] = []; const changes: { field: string; old: unknown; new: unknown }[] = [];
  const now = new Date().toISOString();
  for (const x of valid) {
    const k = mapKey(x.shop, x.code); const ex = existing.get(k);
    if (ex && !ex.channel_id) { skipped.push(`${x.shop}:${x.code} (เป็นรายการของหน้าการตลาด)`); continue; }
    if (x.sku_id && !codeOf.has(x.sku_id)) { skipped.push(`${x.shop}:${x.code} (ไม่พบ SKU)`); continue; }
    previous.push({ shop: x.shop, code: x.code, brand_id: x.brand_id, sku_id: ex?.sku_id ?? null, ignore: ex?.is_active === false, existed: !!ex });
    const newSku = x.ignore ? null : x.sku_id;
    rows.push({
      platform: x.shop, marketplace_sku: x.code, channel_id: channels.get(`${x.brand_id}|${x.shop}`) ?? null, brand_id: x.brand_id,
      sku_id: newSku, internal_sku: newSku ? codeOf.get(newSku) ?? null : null, match_method: newSku ? (x.method ?? "manual") : null,
      is_active: !x.ignore, source: "online-stock", updated_at: now,
    });
    changes.push({ field: `${x.shop}:${x.code}`, old: ex ? (ex.is_active === false ? "ไม่ต้องจับคู่" : ex.internal_sku) : null, new: x.ignore ? "ไม่ต้องจับคู่" : newSku ? codeOf.get(newSku) : null });
  }
  let saved = 0;
  for (const part of chunks(rows, 200)) {
    const { error } = await admin.from("marketplace_sku_mappings").upsert(part, { onConflict: "platform,marketplace_sku" });
    if (error) throw new Error(error.message);
    saved += part.length;
  }
  // เติม SKU ให้รายการออเดอร์ที่ยังว่างของรหัสเดียวกัน (ร้านเดียวกัน · ไม่แตะออเดอร์จากเมล)
  const pairs = rows.filter((r) => r.sku_id && r.is_active).map((r) => ({ shop: r.platform as StockShop, code: String(r.marketplace_sku), sku_id: String(r.sku_id) }));
  const order_items = pairs.length ? await applyMappingsToOrderItems(admin, { pairs, collect: opts?.collectOrderItems }).catch(() => 0) : 0;
  return { saved, skipped, previous, changes, order_items };
}
