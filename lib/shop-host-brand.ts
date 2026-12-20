/**
 * "ขายผ่านร้านของแบรนด์ไหน" (ของกลาง · pure ยกเว้น load* · เทสต์ lib/__tests__/shop-host-brand.test.ts)
 * --------------------------------------------------------------------------
 * ทำไม (เจ้าของสั่ง 2026-12-14): แบรนด์ในระบบ/เว็บไซต์ = Pixie Dustie แต่ตอนนี้ยังขายในร้าน Shopee/Lazada/TikTok ของ Louis Montini
 *   เดิมบัญชีร้าน (platform_credentials) ผูกกับแบรนด์ของสินค้าตรง ๆ → Pixie Dustie ไม่มีร้านของตัวเอง = ลงสินค้าไม่ได้
 *   ค่านี้บอกว่า "แบรนด์ X บนร้าน Y ใช้บัญชีร้านของแบรนด์ Z" · อนาคตแยกร้าน = เปลี่ยนที่หน้าแบรนด์ที่เดียว
 * เก็บ: ui_config "shop_host_brands" = { brands: { <brand_id>: { shopee?: <brand_id ร้าน>, lazada?, tiktok? } } } (ไม่ตั้ง = ใช้ร้านของแบรนด์ตัวเอง)
 * ใช้ที่: ตัวโหลดลงสินค้าใหม่ app/api/{shopee,lazada,tiktok-shop}/create-product/load.ts + ตารางยืนยันหมวด Shopee (./categories)
 *   ตั้งค่า: หน้า /master/brands → ลิ้นชักแบรนด์ แท็บร้าน → การ์ด "ลงขายในร้านของแบรนด์" (app/master/brands/shop-host-card.tsx · API /api/brands/shop-names · ลิงก์ตรง ?brand=<id>&tab=shops)
 *   โชว์: แท็บแพลตฟอร์มของสินค้า (แถบ "ลงในร้านของ X" + ชื่อร้านใต้แถว · accounts[].host_brand_*) · ลิ้นชักแบรนด์ (ใช้ร้าน X / แบรนด์ที่ฝากขาย)
 * ไม่ใช้กับ: ดึงออเดอร์/สต๊อก/สินค้าบนร้าน (วนตามบัญชีร้านที่เชื่อมอยู่แล้ว — ไม่ผูกแบรนด์สินค้า)
 * ชื่อแบรนด์ที่ส่งขึ้นร้าน = เรื่องแยก (lib/shop-brand-names · ตั้งต่อแบรนด์ของสินค้า)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { tr } from "@/lib/lang";

export type HostShop = "shopee" | "lazada" | "tiktok";
export const HOST_SHOPS: HostShop[] = ["shopee", "lazada", "tiktok"];
export const SHOP_HOST_BRANDS_KEY = "shop_host_brands";
export type ShopHostBrands = Record<string, Partial<Record<HostShop, string>>>;

const str = (v: unknown) => (v == null ? "" : String(v)).trim();
const isId = (v: string) => /^[0-9a-f-]{8,64}$/i.test(v);

/** อ่านค่า ui_config (รูปแบบผิด = ว่าง) · ตัดค่าที่ชี้ตัวเอง */
export function shopHostBrandsOf(value: unknown): ShopHostBrands {
  const v = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const brands = v.brands && typeof v.brands === "object" && !Array.isArray(v.brands) ? (v.brands as Record<string, unknown>) : {};
  const out: ShopHostBrands = {};
  for (const [id, row] of Object.entries(brands)) {
    if (!row || typeof row !== "object") continue;
    const e: Partial<Record<HostShop, string>> = {};
    for (const s of HOST_SHOPS) { const h = str((row as Record<string, unknown>)[s]); if (h && h !== id && isId(h)) e[s] = h; }
    if (Object.keys(e).length) out[id] = e;
  }
  return out;
}

/** ใส่ค่าของแบรนด์หนึ่ง (ว่าง/ชี้ตัวเอง = ลบ → ใช้ร้านของตัวเอง) · คืนก้อนใหม่ */
export function withShopHostBrands(value: unknown, brandId: string, hosts: Partial<Record<HostShop, unknown>>): { brands: ShopHostBrands } {
  const all = shopHostBrandsOf(value);
  const cur: Partial<Record<HostShop, string>> = { ...(all[brandId] ?? {}) };
  for (const s of HOST_SHOPS) {
    if (!(s in hosts)) continue;
    const h = str(hosts[s]);
    if (h && h !== brandId && isId(h)) cur[s] = h; else delete cur[s];
  }
  if (Object.keys(cur).length) all[brandId] = cur; else delete all[brandId];
  return { brands: all };
}

/** แบรนด์ที่เป็นเจ้าของบัญชีร้าน (ไม่ตั้ง = แบรนด์ตัวเอง) · ไม่ไล่ต่อเป็นทอด (A→B→C ใช้ B) กันวน */
export function shopBrandIdFor(map: ShopHostBrands, brandId: string | null, shop: HostShop): string | null {
  if (!brandId) return null;
  return map[brandId]?.[shop] ?? brandId;
}

export type ShopAccount = {
  /** แบรนด์เจ้าของบัญชีร้านที่จะใช้ */
  brand_id: string | null; brand_name: string | null;
  /** แบรนด์ของสินค้า (ต่างจาก brand_id = ขายผ่านร้านของแบรนด์อื่น) */
  product_brand_id: string | null; product_brand_name: string | null;
  via_host: boolean;
  /** ชื่อร้านจากตอนเชื่อมต่อ (ถ้ามี) */
  shop_name: string | null;
};

/** ข้อความบอกที่มาของบัญชีร้าน (โชว์ในหน้าดูก่อนส่ง) */
export function shopAccountSrc(a: ShopAccount): string {
  if (!a.brand_id) return tr("สินค้ายังไม่มีแบรนด์", "This product has no brand yet");
  return a.via_host
    ? tr(`บัญชีร้านของ ${a.brand_name ?? "—"} (ตั้งที่หน้าแบรนด์ ${a.product_brand_name ?? "—"})`, `${a.brand_name ?? "—"}'s shop account (set on brand ${a.product_brand_name ?? "—"})`)
    : tr(`บัญชีร้านของแบรนด์ ${a.brand_name ?? "—"}`, `${a.brand_name ?? "—"}'s own shop account`);
}

/** อ่านค่าตั้งทั้งก้อน (พลาด = ว่าง · ไม่ล้มหน้า) */
export async function loadShopHostBrands(admin: SupabaseClient): Promise<ShopHostBrands> {
  try {
    const { data } = await admin.from("ui_config").select("value").eq("key", SHOP_HOST_BRANDS_KEY).maybeSingle();
    return shopHostBrandsOf((data as { value?: unknown } | null)?.value);
  } catch { return {}; }
}

/** บัญชีร้านที่สินค้าแบรนด์นี้ใช้บนร้านนั้น + ชื่อไว้โชว์ (ใช้ในตัวโหลดลงสินค้าใหม่ทั้ง 3 ร้าน) */
export async function resolveShopAccount(admin: SupabaseClient, a: { productBrandId: string | null; shop: HostShop; platformId: string }): Promise<ShopAccount> {
  const map = await loadShopHostBrands(admin);
  const brandId = shopBrandIdFor(map, a.productBrandId, a.shop);
  const viaHost = !!brandId && brandId !== a.productBrandId;
  const ids = [...new Set([brandId, a.productBrandId].filter((x): x is string => !!x))];
  const [{ data: bs }, { data: cred }] = await Promise.all([
    ids.length ? admin.from("brands").select("id, name").in("id", ids) : Promise.resolve({ data: [] as unknown[] }),
    brandId ? admin.from("platform_credentials").select("meta").eq("brand_id", brandId).eq("platform_id", a.platformId).maybeSingle() : Promise.resolve({ data: null }),
  ]).catch(() => [{ data: [] as unknown[] }, { data: null }] as const);
  const nameOf = new Map(((bs ?? []) as { id: string; name: string | null }[]).map((b) => [b.id, b.name ?? null]));
  const meta = ((cred as { meta?: Record<string, unknown> } | null)?.meta ?? {}) as Record<string, unknown>;
  const shopName = str(meta.shop_name) || str(meta.seller_name) || str(meta.name) || null;
  return {
    brand_id: brandId, brand_name: brandId ? nameOf.get(brandId) ?? null : null,
    product_brand_id: a.productBrandId, product_brand_name: a.productBrandId ? nameOf.get(a.productBrandId) ?? null : null,
    via_host: viaHost, shop_name: shopName,
  };
}
