/**
 * "ขายอยู่ไหม" ของรหัสบนร้าน (เจ้าของเลือก 2026-12-02 — เช็กรหัส /1 ว่ายังขายไหม ไม่ขาย = ไม่ต้องจับคู่)
 *   loadSoldMap      = ยอดขาย 1 ปีต่อ "ร้าน|รหัส" (ออเดอร์จากร้าน ไม่นับออเดอร์จากเมล · ~5 พันบรรทัด/ปี โหลดทีเดียว)
 *   loadListingStock = สถานะรายการ + สต็อกบนร้านของรหัสในรายการที่ระบุ (อ่าน raw ย่อเฉพาะรายการนั้น)
 *   กติกาเปิด/ปิดขาย + "ไม่ได้ขาย" = lib/sku-auto-match (listingState · notSelling)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { shopVariantsOf } from "@/lib/platform-variant-match";
import { platformIds, rawFromSlim, VARIANT_SELECT } from "@/lib/online-stock-server";
import { isStockShop, type StockShop } from "@/lib/online-stock";
import { listingState } from "@/lib/sku-auto-match";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };

/** qty = ในช่วง days วัน · qty30 = 30 วันล่าสุด (เรียงคิวจับคู่ตัวขายดีก่อน · สเปก 6 ธ.ค. ข้อ 4.4) */
export type Sold = { qty: number; last: string | null; qty30?: number };

/** ยอดขายย้อนหลัง (ค่าเริ่ม 365 วัน) ต่อ "ร้าน|รหัส" (รหัสตัดช่องว่างหัวท้าย) */
export async function loadSoldMap(admin: Admin, days = 365): Promise<Map<string, Sold>> {
  const pids = await platformIds(admin);
  const shopOf = new Map([...pids].map(([code, id]) => [id, code]));
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  type R = { sku_code: string | null; qty: number | null; po: { platform_id: string | null; ordered_at: string | null; source: string | null } | { platform_id: string | null; ordered_at: string | null; source: string | null }[] | null };
  const rows = await fetchAllPages<R>((a, b) => admin.from("platform_order_items")
    .select("sku_code, qty, po:platform_orders!inner(platform_id, ordered_at, source)")
    .not("sku_code", "is", null).gte("po.ordered_at", since).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: R[] | null; error: unknown }>);
  const out = new Map<string, Sold>();
  const since30 = new Date(Date.now() - 30 * 86400_000).toISOString();
  for (const r of rows) {
    const o = Array.isArray(r.po) ? r.po[0] : r.po;
    if (!o || (o.source ?? "") === "email" || !r.sku_code?.trim()) continue;
    const shop = o.platform_id ? shopOf.get(o.platform_id) : undefined;
    if (!shop) continue;
    const k = `${shop}|${r.sku_code.trim()}`;
    const s = out.get(k) ?? { qty: 0, last: null, qty30: 0 };
    s.qty += Number(r.qty) || 0;
    if (o.ordered_at && o.ordered_at >= since30) s.qty30 = (s.qty30 ?? 0) + (Number(r.qty) || 0);
    if (o.ordered_at && (!s.last || o.ordered_at > s.last)) s.last = o.ordered_at;
    out.set(k, s);
  }
  return out;
}

export type ListingStock = { status: string | null; stock: number | null };

/** สถานะรายการ + สต็อกบนร้านของ "ร้าน|รหัส" (ต้องรู้ listing_id) */
export async function loadListingStock(admin: Admin, rows: { shop: string; code: string; listing_id: string | null | undefined }[]): Promise<Map<string, ListingStock>> {
  const out = new Map<string, ListingStock>();
  const byShop = new Map<StockShop, Set<string>>();
  for (const r of rows) if (r.listing_id && isStockShop(r.shop)) (byShop.get(r.shop) ?? byShop.set(r.shop, new Set()).get(r.shop)!).add(r.listing_id);
  const want = new Set(rows.map((r) => `${r.shop}|${r.code.trim()}`));
  await Promise.all([...byShop].flatMap(([shop, ids]) => chunks([...ids], 150).map(async (c) => {
    const { data } = await admin.from("platform_catalog_listings").select(`id, brand_id, status, ${VARIANT_SELECT[shop]}`).in("id", c);
    for (const l of (data ?? []) as unknown as ({ id: string; brand_id: string | null; status: string | null } & Record<string, unknown>)[]) {
      for (const v of shopVariantsOf(shop, rawFromSlim(shop, l as never))) {
        const code = v.sku?.trim(); if (!code) continue;
        const k = `${shop}|${code}`;
        if (!want.has(k)) continue;
        const cur = out.get(k);
        // หลายรายการมีรหัสเดียวกัน: เปิดขายตัวไหนก็ถือว่าเปิด · สต็อกเอาค่ามากสุด
        if (!cur) out.set(k, { status: l.status, stock: v.stock });
        else out.set(k, { status: listingState(cur.status) === "open" ? cur.status : l.status ?? cur.status, stock: Math.max(cur.stock ?? 0, v.stock ?? 0) });
      }
    }
  })));
  return out;
}
