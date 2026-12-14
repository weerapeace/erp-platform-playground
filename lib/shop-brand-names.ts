/**
 * ชื่อแบรนด์ที่ส่งขึ้นแต่ละร้าน (ของกลาง · pure ยกเว้น loadShopBrandSetting · เทสต์ lib/__tests__/shop-brand-names.test.ts)
 * --------------------------------------------------------------------------
 * ทำไม: แบรนด์ใน ERP ใช้บอกว่า "ส่งขึ้นร้านบัญชีไหน" (กุญแจร้านผูกกับแบรนด์) — ห้ามแก้เพื่อให้ร้านรับ
 *   แต่ละร้านลงทะเบียนชื่อแบรนด์ไม่เหมือนกัน เช่น Louis Montini:
 *     Lazada (LazMall) = "Louis Montini" · Shopee = "Louis Montini(หลุยส์ มอนตินี่)" · ร้าน IG บน Lazada = "No Brand"
 *   ส่งชื่อผิด/ส่ง "No Brand" ให้ร้าน LazMall → Lazada ปัด (E500 brandProp C025, เจอ 2026-12-04 KCPB018)
 *
 * ลำดับการเลือกชื่อ (resolveShopBrand):
 *   1) ร่างของร้านนั้นตั้งไว้ (เช่น extra.lazada_brand = "none" → No Brand · ข้อความอื่น = ชื่อนั้นตรง ๆ)  ← ผู้ช่วย Claude: edit_listing_draft brand
 *   2) ตั้งชื่อต่อแบรนด์×ร้านไว้ (ui_config "shop_brand_names" = { brands: { <brand_id>: { lazada?, shopee?, tiktok? } } })
 *   3) ชื่อที่สินค้าเดิมของแบรนด์นี้บนร้านนั้นใช้มากที่สุด (เรียนจาก platform_catalog_listings)
 *   4) ชื่อแบรนด์ใน ERP ตัดข้อความในวงเล็บออก ("Louis Montini(หลุยส์ มอนตินี่)" → "Louis Montini")
 * ใช้ที่: app/api/lazada/create-product/load.ts (ชื่อที่ส่งจริง) · app/api/tiktok-shop/create-product/load.ts (ชื่อที่ใช้ค้นแบรนด์ของร้าน)
 *   · app/api/shopee/create-product/load.ts — Shopee ต้องการรหัสแบรนด์ (เอาจากสินค้าแบบบนร้าน) → ชื่อที่ตั้งไว้ใช้หาสินค้าแบบที่แบรนด์ตรง
 *     ("ไม่มีแบรนด์" ในร่าง = extra.shopee_brand)
 *   ตั้งค่าต่อแบรนด์: หน้า /master/brands ⋯ → "ชื่อบนร้าน" (app/master/brands/shop-names-modal.tsx · API /api/brands/shop-names)
 *   ตั้งต่อสินค้า (Lazada): หน้าลงสินค้า Lazada ช่องแบรนด์ (components/platform-listing/lazada-create-preview BrandEditor) หรือ Claude edit_listing_draft
 * docs: docs/lazada-connector.md (หัวข้อแบรนด์) · docs/ai-connect.md (edit_listing_draft brand)
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type BrandShop = "lazada" | "shopee" | "tiktok";
/** ui_config key ของชื่อแบรนด์ต่อร้าน (ค่าเดียวทั้งระบบ — ทุกแบรนด์อยู่ในก้อนเดียว) */
export const SHOP_BRAND_NAMES_KEY = "shop_brand_names";
/** ค่าในร่างที่แปลว่า "ไม่มีแบรนด์" */
export const SHOP_BRAND_NONE = "none";
/** ชื่อ "ไม่มีแบรนด์" ที่แต่ละร้านรับ */
export const SHOP_NO_BRAND: Record<BrandShop, string> = { lazada: "No Brand", shopee: "NoBrand", tiktok: "" };

export type ShopBrandNames = Record<string, Partial<Record<BrandShop, string>>>;
export type ShopBrandFrom = "draft" | "setting" | "shop" | "erp" | "none";
export type ShopBrandChoice = {
  /** ชื่อที่จะส่ง · null = ไม่มีแบรนด์ */
  name: string | null;
  noBrand: boolean;
  from: ShopBrandFrom;
  /** มาจากไหน (ภาษาคน · โชว์ในหน้าดูก่อนส่ง) */
  src: string;
};

const str = (v: unknown) => (v == null ? "" : String(v)).replace(/\s+/g, " ").trim();
const SHOP_LABEL: Record<BrandShop, string> = { lazada: "Lazada", shopee: "Shopee", tiktok: "TikTok" };

/** ชื่อนี้แปลว่า "ไม่มีแบรนด์" ไหม (No Brand / NoBrand / none / ไม่มีแบรนด์) */
export const isNoBrandName = (v: unknown): boolean => /^(no\s*brand|none|ไม่มีแบรนด์)$/i.test(str(v));

/** ตัดข้อความในวงเล็บ (ทั้ง () และ （）) — "Pixie Dustie( พิกซี่ ดัสตี้)" → "Pixie Dustie" */
export function stripBrandBrackets(name: unknown): string {
  return str(str(name).replace(/[(（][^()（）]*[)）]/g, " "));
}

/** อ่านค่า ui_config (รูปแบบผิด = ว่าง) · เก็บเฉพาะชื่อที่ไม่ว่าง */
export function shopBrandNamesOf(value: unknown): ShopBrandNames {
  const v = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const brands = v.brands && typeof v.brands === "object" && !Array.isArray(v.brands) ? (v.brands as Record<string, unknown>) : {};
  const out: ShopBrandNames = {};
  for (const [id, row] of Object.entries(brands)) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const e: Partial<Record<BrandShop, string>> = {};
    for (const s of ["lazada", "shopee", "tiktok"] as BrandShop[]) { const n = str(r[s]).slice(0, 120); if (n) e[s] = n; }
    if (Object.keys(e).length) out[id] = e;
  }
  return out;
}

export const BRAND_SHOPS: BrandShop[] = ["lazada", "shopee", "tiktok"];
/** ช่อง jsonb ของชื่อแบรนด์ใน platform_catalog_listings.raw ของแต่ละร้าน (null = ร้านไม่เก็บชื่อแบรนด์ → ไม่เรียน) */
export const SHOP_BRAND_LEARN_PATH: Record<BrandShop, string | null> = { lazada: "raw->lazada->>brand", shopee: "raw->shopee->>brand", tiktok: null };

/** ใส่ชื่อของแบรนด์หนึ่งลงก้อนค่าตั้ง (ชื่อว่าง = ลบ → กลับไปอัตโนมัติ) · คืนก้อนใหม่ (ไม่แก้ของเดิม) */
export function withShopBrandNames(value: unknown, brandId: string, names: Partial<Record<BrandShop, unknown>>): { brands: ShopBrandNames } {
  const all = shopBrandNamesOf(value);
  const cur: Partial<Record<BrandShop, string>> = { ...(all[brandId] ?? {}) };
  for (const s of BRAND_SHOPS) {
    if (!(s in names)) continue;
    const n = str(names[s]).slice(0, 120);
    if (n) cur[s] = n; else delete cur[s];
  }
  if (Object.keys(cur).length) all[brandId] = cur; else delete all[brandId];
  return { brands: all };
}

/** ชื่อที่สินค้าเดิมบนร้านใช้มากที่สุด (เสมอกัน = ตัวที่เจอก่อน) · ไม่มี = null */
export function learnedShopBrand(names: unknown[]): string | null {
  const count = new Map<string, { n: number; name: string; first: number }>();
  names.forEach((raw, i) => {
    const n = str(raw); if (!n) return;
    const k = isNoBrandName(n) ? "\u0000none" : n.toLowerCase();
    const cur = count.get(k);
    if (cur) cur.n += 1; else count.set(k, { n: 1, name: n, first: i });
  });
  let best: { n: number; name: string; first: number } | null = null;
  for (const c of count.values()) if (!best || c.n > best.n || (c.n === best.n && c.first < best.first)) best = c;
  return best?.name ?? null;
}

/**
 * เลือกชื่อแบรนด์ที่จะส่งร้าน — ลำดับ: ร่าง → ตั้งค่าต่อแบรนด์ → สินค้าเดิมบนร้าน → ชื่อ ERP ตัดวงเล็บ
 * draft: ค่าในร่าง (SHOP_BRAND_NONE = ไม่มีแบรนด์ · ข้อความอื่น = ชื่อนั้น · ว่าง = อัตโนมัติ)
 */
export function resolveShopBrand(input: {
  shop: BrandShop; erpName: string | null | undefined; draft?: unknown; setting?: string | null; learned?: string | null; learnedCount?: number;
}): ShopBrandChoice {
  const L = SHOP_LABEL[input.shop];
  const pick = (name: string, from: ShopBrandFrom, src: string): ShopBrandChoice =>
    isNoBrandName(name) ? { name: null, noBrand: true, from, src } : { name, noBrand: false, from, src };
  const d = str(input.draft);
  if (d) return d === SHOP_BRAND_NONE || isNoBrandName(d)
    ? { name: null, noBrand: true, from: "draft", src: `ตั้งไว้ในร่าง ${L} ว่า "ไม่มีแบรนด์"` }
    : pick(d, "draft", `ตั้งชื่อแบรนด์ไว้ในร่าง ${L}`);
  const s = str(input.setting);
  if (s) return pick(s, "setting", `ตั้งชื่อแบรนด์สำหรับ ${L} ไว้ที่แบรนด์ "${str(input.erpName) || "—"}"`);
  const l = str(input.learned);
  if (l) return pick(l, "shop", `ชื่อที่สินค้าเดิมของแบรนด์นี้บน ${L} ใช้${input.learnedCount ? ` (${input.learnedCount} รายการ)` : ""}`);
  const e = stripBrandBrackets(input.erpName);
  if (e) return pick(e, "erp", str(input.erpName) !== e ? `ชื่อแบรนด์ใน ERP ตัดวงเล็บออก ("${str(input.erpName)}")` : "ชื่อแบรนด์ใน ERP");
  return { name: null, noBrand: true, from: "none", src: "สินค้ายังไม่มีแบรนด์ — ใส่ \"ไม่มีแบรนด์\"" };
}

/**
 * โหลดข้อมูลสำหรับเลือกชื่อ (ชื่อแบรนด์ ERP · ค่าที่ตั้งไว้ · ชื่อที่สินค้าเดิมบนร้านใช้) — พลาดข้อไหน = ข้ามข้อนั้น (ไม่ล้มหน้า)
 * learnPath = ช่อง jsonb ของชื่อแบรนด์ใน platform_catalog_listings.raw ของร้านนั้น (ไม่ส่ง = ไม่เรียน)
 */
export async function loadShopBrandSetting(admin: SupabaseClient, args: { shop: BrandShop; brandId: string | null; platformId?: string | null; learnPath?: string | null; /** แบรนด์เจ้าของบัญชีร้าน (ขายผ่านร้านของแบรนด์อื่น · lib/shop-host-brand) — เรียนชื่อจากสินค้าในร้านนี้ · ไม่ส่ง = brandId */ learnBrandId?: string | null }): Promise<{ erpName: string | null; setting: string | null; learned: string | null; learnedCount: number }> {
  if (!args.brandId) return { erpName: null, setting: null, learned: null, learnedCount: 0 };
  const brandId = args.brandId;
  const nameP = Promise.resolve(admin.from("brands").select("name").eq("id", brandId).maybeSingle()).then((r) => str((r.data as { name?: unknown } | null)?.name) || null, () => null);
  const settingP = Promise.resolve(admin.from("ui_config").select("value").eq("key", SHOP_BRAND_NAMES_KEY).maybeSingle())
    .then((r) => shopBrandNamesOf((r.data as { value?: unknown } | null)?.value)[brandId]?.[args.shop] ?? null, () => null);
  const learnP = args.platformId && args.learnPath
    ? Promise.resolve(admin.from("platform_catalog_listings").select(`b:${args.learnPath}`).eq("platform_id", args.platformId).eq("brand_id", args.learnBrandId || brandId).order("updated_at", { ascending: false }).limit(300))
      .then((r) => ((r.data ?? []) as unknown as { b: unknown }[]).map((x) => x.b), () => [] as unknown[])
    : Promise.resolve([] as unknown[]);
  const [erpName, setting, learnedRaw] = await Promise.all([nameP, settingP, learnP]);
  const learned = learnedShopBrand(learnedRaw);
  const learnedCount = learned ? learnedRaw.filter((x) => (isNoBrandName(learned) ? isNoBrandName(x) : str(x).toLowerCase() === learned.toLowerCase())).length : 0;
  return { erpName, setting, learned, learnedCount };
}
