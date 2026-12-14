/**
 * เปลี่ยนสินค้าเดี่ยวบน Shopee ให้เป็นสินค้ามีตัวเลือก (สี / สี × ไซซ์) — กติกา pure (หน้าเว็บ + API ใช้ตัวเดียวกัน · เทสต์ lib/__tests__/shopee-convert-plan.test.ts)
 * เจ้าของเลือก 2026-12-14 "รอบ 2 · ข้อเสนอ 1, 2, 3, 5, 6, 7":
 *   1 ล็อกปุ่มส่งถ้ายังติดโปร · 2 ติ๊กเฉพาะสีที่เปิดขายในระบบ · 3 คัดลอกรหัสใหม่ไปผูก BigSeller · 5 รองรับ 2 ชั้น · 7 กล่องโปร + ลิงก์ Seller Centre
 *   (6 ร้านอื่น = รอบถัดไป ทีละร้าน)
 * ⚠️ ไม่ใช่ตัวจัดชั้นตัวเลือกชุดที่ 2 — ชั้น/ค่า/ราคา/รูป มาจากแผนลงสินค้าใหม่ (lib/shopee-create-plan planShopeeCreate: dims + variants)
 *   ที่นี่แค่ "เลือกบางตัว + แก้ชื่อ/ราคา" แล้วประกอบ body ของ v2.product.init_tier_variation (ตัวเดียวกับตอนลงสินค้าใหม่)
 * Shopee: init_tier_variation ใช้กับสินค้าที่ "ยังไม่มีตัวเลือก" เท่านั้น · เปลี่ยนกลับเป็นสินค้าเดี่ยวไม่ได้ · ≤2 ชั้น · ≤50 ตัวเลือก
 *   รหัสเดิมระดับสินค้า (item_sku) ไม่ใช่รหัสตัวเลือก → BigSeller ต้องผูกรหัสใหม่ · สต๊อกตัวเลือกใหม่ = 0 (BigSeller ยังคุมสต๊อก)
 * client-safe: ห้าม import lib/shopee
 */
import type { ShopeeCreateDim, ShopeeCreateVariantRow } from "@/lib/shopee-create-plan";
import { SHOPEE_CREATE_MAX_MODELS, SHOPEE_CREATE_STOCK } from "@/lib/shopee-create-plan";
import { shopeeTextLength } from "@/lib/shopee-listing-edit";
import { tr } from "@/lib/lang";

export const SHOPEE_CONVERT_OPTION_MAX = 20;
export const SHOPEE_CONVERT_TIER_NAME_MAX = 14;

/** สิ่งที่คนเลือก/แก้ในหน้าต่าง (ไม่ส่ง = ค่าตามระบบ) */
export type ShopeeConvertWant = {
  /** sku_id ที่จะขึ้นร้าน */
  picked: string[];
  /** ชื่อชั้น (index → ชื่อ) */
  tierNames?: Record<number, string>;
  /** ชื่อค่าในชั้น: "ชั้น|ค่าเดิม" → ชื่อใหม่ (เช่น "0|แดง (01)" → "แดง") */
  valueNames?: Record<string, string>;
  /** ราคาตั้งต่อ sku_id */
  prices?: Record<string, number | null>;
};
export type ShopeeConvertRow = { sku_id: string; code: string; values: string[]; price: number | null; image_ref: string | null };
export type ShopeeConvertPlan = {
  /** body ของ init_tier_variation (ไม่มี item_id · รูปยังเป็น image_ref ที่ route ต้องฝากก่อน) · null = ส่งไม่ได้ */
  body: { standardise_tier_variation: Record<string, unknown>[]; model: Record<string, unknown>[] } | null;
  rows: ShopeeConvertRow[];
  tiers: { name: string; values: string[] }[];
  /** รหัสใหม่ที่จะขึ้นร้าน (ข้อ 3 คัดลอกไปผูก BigSeller) */
  newSkus: string[];
  optionImages: boolean;
  errors: string[];
  warnings: string[];
};

const clean = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

/**
 * ประกอบแผนเปลี่ยนเป็นสินค้ามีตัวเลือก
 * view = สินค้าบนร้านตอนนี้ (ต้องยังไม่มีตัวเลือก) · promoBlocked = ยังติดโปร (ข้อ 1 ล็อกปุ่มส่ง)
 */
export function planShopeeConvert(input: {
  view: { hasModel: boolean; status: string; itemSku: string | null; limits?: { optionMax?: number | null; priceMin?: number | null; priceMax?: number | null } | null };
  dims: ShopeeCreateDim[];
  variants: ShopeeCreateVariantRow[];
  want: ShopeeConvertWant;
  promoBlocked?: boolean;
}): ShopeeConvertPlan {
  const { view, dims, variants, want } = input;
  const errors: string[] = []; const warnings: string[] = [];
  const out = (body: ShopeeConvertPlan["body"], rows: ShopeeConvertRow[], tiers: ShopeeConvertPlan["tiers"], optionImages: boolean): ShopeeConvertPlan =>
    ({ body: errors.length ? null : body, rows, tiers, newSkus: rows.map((r) => r.code), optionImages, errors, warnings });

  if (view.hasModel) errors.push(tr("สินค้านี้มีตัวเลือกอยู่แล้ว — ใช้ “เพิ่มสีจากระบบ” ในแท็บตัวเลือกแทน", "This product already has options — use “Add colors from system” instead"));
  if (view.status === "SELLER_DELETE" || view.status === "SHOPEE_DELETE") errors.push(tr("สินค้านี้ถูกลบแล้ว", "This product was deleted"));
  if (input.promoBlocked) errors.push(tr("สินค้ายังติดโปรโมชัน — เอาออกจากโปรใน Seller Centre ก่อน แล้วกด “ตรวจใหม่”", "Still in a promotion — remove it in Seller Centre first, then press “Check again”"));
  if (!dims.length) errors.push(tr("สินค้านี้ในระบบมี SKU ขายได้ตัวเดียว — ไม่มีสี/ตัวเลือกให้แยก", "Only one sellable SKU in the system — nothing to split into options"));

  const pickedSet = new Set(want.picked);
  const chosen = variants.filter((v) => pickedSet.has(v.sku_id));
  if (dims.length && !chosen.length) errors.push(tr("ยังไม่ได้ติ๊กตัวเลือก", "No options ticked"));
  if (chosen.length > SHOPEE_CREATE_MAX_MODELS) errors.push(tr(`ติ๊ก ${chosen.length} ตัว — Shopee รับไม่เกิน ${SHOPEE_CREATE_MAX_MODELS} ตัวเลือกต่อสินค้า`, `${chosen.length} ticked — Shopee allows at most ${SHOPEE_CREATE_MAX_MODELS} options`));

  const optMax = view.limits?.optionMax ?? SHOPEE_CONVERT_OPTION_MAX;
  const nameOf = (ti: number, raw: string) => clean(want.valueNames?.[`${ti}|${raw}`] ?? raw);
  // ชั้น: ค่าเฉพาะที่ติ๊ก เรียงตามลำดับในระบบ
  const tiers = dims.map((dm, ti) => {
    const name = clean(want.tierNames?.[ti] ?? dm.name);
    const used = dm.values.filter((val) => chosen.some((v) => v.attrs[dm.name] === val));
    return { name, raw: used, values: used.map((val) => nameOf(ti, val)) };
  });
  tiers.forEach((t, ti) => {
    if (!t.name) errors.push(tr(`ชื่อชั้นที่ ${ti + 1} ว่าง`, `Tier ${ti + 1} has no name`));
    else if (shopeeTextLength(t.name) > SHOPEE_CONVERT_TIER_NAME_MAX) errors.push(tr(`ชื่อชั้น “${t.name}” ยาวเกิน ${SHOPEE_CONVERT_TIER_NAME_MAX} ตัวอักษร`, `Tier name “${t.name}” is longer than ${SHOPEE_CONVERT_TIER_NAME_MAX} characters`));
    t.values.forEach((val) => {
      if (!val) errors.push(tr(`มีชื่อ${t.name || "ตัวเลือก"}ที่ว่าง`, `An option in “${t.name}” has no name`));
      else if (shopeeTextLength(val) > optMax) errors.push(tr(`“${val}” ยาวเกิน ${optMax} ตัวอักษร (Shopee)`, `“${val}” is longer than ${optMax} characters (Shopee)`));
    });
    const seen = new Set<string>();
    for (const val of t.values) { const k = val.toLowerCase(); if (val && seen.has(k)) errors.push(tr(`ชื่อซ้ำกันใน${t.name}: ${val}`, `Duplicate name in ${t.name}: ${val}`)); seen.add(k); }
  });
  if (tiers.length > 1 && tiers[0].name && tiers[0].name === tiers[1].name) errors.push(tr("ชื่อชั้นทั้งสองซ้ำกัน", "Both tiers have the same name"));

  const rows: ShopeeConvertRow[] = chosen.map((v) => {
    const p = want.prices && v.sku_id in want.prices ? want.prices[v.sku_id] : v.price;
    return { sku_id: v.sku_id, code: v.code, values: dims.map((dm, ti) => nameOf(ti, v.attrs[dm.name] ?? "")), price: p ?? null, image_ref: v.image_ref };
  });
  const combos = rows.map((r) => r.values.join("|"));
  if (new Set(combos).size < combos.length) errors.push(tr("มีตัวเลือกซ้ำกัน (ชื่อสี/ไซซ์เหมือนกันมากกว่า 1 รหัส)", "Duplicate options (same color/size on more than one code)"));
  const { priceMin, priceMax } = view.limits ?? {};
  for (const r of rows) {
    if (r.price == null || !(r.price > 0)) errors.push(tr(`${r.code}: ยังไม่มีราคา`, `${r.code}: no price`));
    else if (!Number.isInteger(r.price)) errors.push(tr(`${r.code}: Shopee ไทยรับราคาเป็นบาทเต็ม`, `${r.code}: Shopee Thailand needs whole-baht prices`));
    else if (priceMin != null && r.price < priceMin) errors.push(tr(`${r.code}: ราคาต่ำกว่าที่ Shopee รับ (${priceMin})`, `${r.code}: price below Shopee minimum (${priceMin})`));
    else if (priceMax != null && r.price > priceMax) errors.push(tr(`${r.code}: ราคาสูงกว่าที่ Shopee รับ (${priceMax})`, `${r.code}: price above Shopee maximum (${priceMax})`));
    if (r.code.length > 100) errors.push(tr(`${r.code}: รหัสยาวเกิน 100 ตัวอักษร`, `${r.code}: code longer than 100 characters`));
  }
  // รูปตัวเลือก: ชั้นแรกเป็นสี + ทุกค่ามีรูป → ใส่ · ไม่ครบ = ไม่ใส่ทั้งชุด (Shopee ต้องครบหรือไม่มีเลย)
  const colorTier = dims[0]?.key === "color";
  const imgOf = new Map<string, string>();
  for (const v of chosen) { const val = v.attrs[dims[0]?.name ?? ""]; if (val && v.image_ref && !imgOf.has(val)) imgOf.set(val, v.image_ref); }
  const optionImages = colorTier && tiers[0]?.raw.length > 0 && tiers[0].raw.every((val) => imgOf.has(val));
  if (colorTier && !optionImages && chosen.length) warnings.push(tr("บางสียังไม่มีรูป — ขึ้นร้านแบบไม่มีรูปตัวเลือก (เติมทีหลังได้ด้วย “อัปเดตให้ตรง”)", "Some colors have no image — options go up without images (add later with “Update to match”)"));
  if (view.itemSku && rows.length && !rows.some((r) => r.code === view.itemSku)) warnings.push(tr(`รหัส ${view.itemSku} เดิมจะไม่ใช้แล้ว — ผูกรหัสใหม่ใน BigSeller`, `The old code ${view.itemSku} will no longer be used — map the new codes in BigSeller`));

  const body = {
    standardise_tier_variation: tiers.map((t, ti) => ({
      variation_id: 0, variation_group_id: 0, variation_name: t.name,
      variation_option_list: t.raw.map((raw, k) => ({ variation_option_id: 0, variation_option_name: t.values[k], ...(ti === 0 && optionImages ? { image_ref: imgOf.get(raw) } : {}) })),
    })),
    model: rows.map((r) => ({
      tier_index: tiers.map((t, ti) => t.values.indexOf(r.values[ti])),
      original_price: r.price ?? 0, model_sku: r.code, seller_stock: [{ stock: SHOPEE_CREATE_STOCK }],
    })),
  };
  return out(body, rows, tiers.map((t) => ({ name: t.name, values: t.values })), optionImages);
}

/** รูปตัวเลือกที่ต้องฝากก่อนส่ง */
export const shopeeConvertImageRefs = (body: NonNullable<ShopeeConvertPlan["body"]>): string[] =>
  [...new Set(body.standardise_tier_variation.flatMap((t) => ((t.variation_option_list as Record<string, unknown>[]) ?? []).map((o) => String(o.image_ref ?? ""))).filter(Boolean))];

/** แทน image_ref → image_id (ฝากไม่ครบ = ตัดรูปตัวเลือกทั้งชุด) */
export function shopeeConvertResolve(body: NonNullable<ShopeeConvertPlan["body"]>, idOf: Map<string, string>): { body: NonNullable<ShopeeConvertPlan["body"]>; optionImages: boolean } {
  const copy = JSON.parse(JSON.stringify(body)) as NonNullable<ShopeeConvertPlan["body"]>;
  const refs = shopeeConvertImageRefs(body);
  const allOk = refs.length > 0 && refs.every((r) => idOf.has(r));
  for (const t of copy.standardise_tier_variation) {
    for (const o of (t.variation_option_list as Record<string, unknown>[]) ?? []) {
      const r = String(o.image_ref ?? ""); delete o.image_ref;
      if (r && allOk) o.image_id = idOf.get(r);
    }
  }
  return { body: copy, optionImages: allOk };
}

/** สถานะโปรของสินค้า (ข้อ 7) — ใช้ทั้ง GET และหน้าต่าง */
export type ShopeeConvertPromo = { kind: string; id: string | null; name: string | null; endAt: string | null; source: "shopee" | "synced" };
/** หน้ารายการโปรโมชันใน Seller Centre (ไม่มีลิงก์ตรงเข้าโปรตัวเดียวที่ยืนยันได้) */
export const SHOPEE_SELLER_PROMO_URL = "https://seller.shopee.co.th/portal/marketing";
