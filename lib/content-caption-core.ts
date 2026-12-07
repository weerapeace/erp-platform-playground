// ============================================================
// ประกอบข้อความโพสต์ — แกนกลาง (pure · ใช้ได้ทั้งหน้าเว็บและเซิร์ฟเวอร์)
//  แม่แบบ + แคปชั่น + แฮชแท็ก + ตัวแปรสินค้า (ราคา/สี/ลิงก์ร้าน/หลายสินค้า)
//  หน้าเว็บ: app/tasks/content/caption-assemble.ts (โหลดข้อมูลผ่าน API แล้วเรียกตัวนี้)
//  เซิร์ฟเวอร์: lib/social-publish/post-build-server.ts (โหลดจาก DB แล้วเรียกตัวนี้ — ผู้ช่วย AI โพสต์ได้ข้อความเดียวกับที่เห็นในเว็บ)
//  ชื่อแพลตฟอร์มส่งเข้ามาเป็นฟังก์ชัน (labelOf) — หน้าเว็บใช้ชื่อที่โหลดไว้ · เซิร์ฟเวอร์อ่านจากตาราง erp_platforms
// ============================================================

import { renderCaption, type ShopChannel } from "@/lib/caption-template";
import { replaceWithShortLinks } from "@/lib/short-links";
import { linkItems, linkVars, tplLinkPlatforms, type LinkItem, type ProductLinkEntry, type ShopLinkLite } from "@/lib/caption-links";
import type { ContentCaption, ContentDetail, CaptionTemplate, PlatformSetting, ParentSkuChild, ContentProduct, CaptionConfig } from "@/app/tasks/data";

export type LabelFn = (platform: string) => string;

// ── สินค้าเพิ่มเติม (หลายสินค้าต่อโพสต์) ─────────────────────
export type ProductLink = { platform: string; url: string };
export type ExtraProduct = {
  key: string;
  parent: { id: string; code: string; name: string; image_key?: string | null; image_url?: string | null } | null;   // = ParentSkuPickerValue
  sku: ParentSkuChild | null;          // เลือกสีเดียว (null = ทุกสีของ Parent หรือตาม skuIds)
  skuIds: string[];                    // เลือกหลายสี (ว่าง = ทุกสี) — ใช้เมื่อ sku เป็น null
  children: ParentSkuChild[];          // SKU ลูกของ Parent (โหลดให้เองเมื่อยังไม่มี)
  childrenLoaded?: boolean;
  links: ProductLink[];                // ลิงก์ร้านที่เก็บไว้ที่ Parent (shopee/lazada/tiktok) — ใช้ใน {link}
};

/** แปลงแถวจาก API (products) → รายการ "สินค้าเพิ่มเติม" (ตัดตัวหลักออก — ตัวหลักอยู่ที่ช่อง SKU/Parent เดิม) */
export function extrasFromDetail(products: ContentProduct[] | null | undefined): ExtraProduct[] {
  return (products ?? []).filter((p) => !p.is_primary).map((p) => ({
    key: p.id ?? `${p.parent_sku_id ?? ""}|${p.sku_id ?? ""}`,
    parent: p.parent_sku_id ? { id: p.parent_sku_id, code: p.parent_code ?? "", name: p.parent_name ?? "", image_url: p.parent_image_url ?? null } : null,
    sku: p.sku_id ? { id: p.sku_id, code: p.sku_code ?? "", name: p.sku_name ?? "", color_en: p.sku_color_en ?? null, color_th: p.sku_color_th ?? null, list_price: p.sku_price ?? null, fake_price: p.sku_fake_price ?? null, image_key: null } : null,
    skuIds: p.sku_id ? [] : (p.sku_ids ?? []),
    children: [], childrenLoaded: false, links: p.parent_links ?? [],
  }));
}

/** สีลูกที่ "ใช้จริง" ของรายการ (ทุกสี / ที่เลือก) */
export const activeChildren = (children: ParentSkuChild[], skuIds: string[]) => (skuIds.length ? children.filter((c) => skuIds.includes(c.id)) : children);

const money = (n: number | null | undefined) => (n == null ? "" : Number(n).toLocaleString("th-TH"));
const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.map((x) => (x ?? "").trim()).filter(Boolean))];

export type PrimaryProductVars = { code: string | null; name: string | null; color: string | null; price: number | null; fake: number | null; links: ProductLink[] };
/**
 * ตัวแปรแคปชั่นเมื่อมีหลายสินค้า — คืน null ถ้าไม่มีสินค้าเพิ่มเติม (ใช้ค่าเดิมของตัวหลักตามปกติ หน้าตาเหมือนเดิมเป๊ะ)
 * มีหลายตัว: {product} = ชื่อคั่น " / " · {color}/{price}/{fake_price}/{real_price} = บรรทัดละสินค้า "ชื่อ: ค่า"
 * {link} = "แพลตฟอร์ม (ชื่อสินค้า): ลิงก์" ต่อบรรทัด
 */
export function multiProductVars(primary: PrimaryProductVars, extras: ExtraProduct[], colorSource: "th" | "en", labelOf: LabelFn) {
  if (extras.length === 0) return null;
  type Row = { code: string; name: string; color: string | null; price: number | null; fake: number | null; links: ProductLink[] };
  const rows: Row[] = [
    { code: primary.code ?? "", name: primary.name ?? "", color: primary.color, price: primary.price, fake: primary.fake, links: primary.links },
    ...extras.map((e): Row => {
      const pick = (c: ParentSkuChild) => (colorSource === "en" ? c.color_en : c.color_th) ?? c.color_th ?? c.color_en ?? null;
      const subset = activeChildren(e.children, e.skuIds);   // เลือกหลายสี → เฉพาะสีที่เลือก
      const color = e.sku ? pick(e.sku) : (uniq(subset.map(pick)).join(", ") || null);
      const priceFrom = e.sku ?? subset[0] ?? null;
      return { code: e.sku?.code ?? e.parent?.code ?? "", name: e.sku?.name ?? e.parent?.name ?? "", color, price: priceFrom?.list_price ?? null, fake: priceFrom?.fake_price ?? null, links: e.links };
    }),
  ];
  const label = (r: Row) => r.name || r.code;
  const lines = (f: (r: Row) => string | null) => { const ls = rows.map((r) => { const v = f(r); return v ? `${label(r)}: ${v}` : null; }).filter(Boolean) as string[]; return ls.length ? (ls.length > 1 ? "\n" : "") + ls.join("\n") : null; };
  return {
    product: rows.map(label).filter(Boolean).join(" / ") || null,
    sku: rows.map((r) => r.code).filter(Boolean).join(", ") || null,
    color: lines((r) => r.color),
    price: lines((r) => (r.price != null ? money(r.price) : null)),
    real_price: lines((r) => (r.price != null ? money(r.price) : null)),
    fake_price: lines((r) => (r.fake != null ? money(r.fake) : null)),
    link: rows.flatMap((r) => r.links.filter((l) => l.url.trim()).map((l) => `${labelOf(l.platform)} (${label(r)}): ${l.url.trim()}`)).join("\n") || null,
  };
}

// ── ตัวแปรแม่แบบ ─────────────────────────────────────────
/** ตัวแปรสินค้าที่ใช้ร่วมทุกแพลตฟอร์ม (ไม่รวม caption/hashtags ที่ต่างกันต่อแพลตฟอร์ม) */
export type SharedVars = {
  shop: ShopChannel[]; fake_price: number | string | null; real_price: number | string | null; price: number | string | null; color: string | null; sku: string | null; product: string | null; link?: string | null;
  link_shopee?: string | null; link_lazada?: string | null; link_tiktok?: string | null; link_line?: string | null; link_website?: string | null;
  /** 🔗 ลิงก์ยาว → ลิงก์สั้น (ย่ออัตโนมัติ · lib/short-links) — แทนในข้อความสุดท้าย ไม่ใช่ตัวแปรแม่แบบ */
  short_links?: Record<string, string> | null;
  /** ลิงก์ทุกร้านของโพสต์ (lib/caption-links) — ตอนประกอบจะกรองตามค่าเริ่มของแม่แบบที่เลือก */
  link_items?: LinkItem[];
  /** ค่าเริ่มของแม่แบบ: ร้านไหนโชว์ใน {link} (ui_config CAPTION_TPL_LINKS_KEY) + แบรนด์ของโพสต์ */
  link_tpl?: Record<string, Record<string, string[]>> | null;
  brand_id?: string | null;
};

export type CaptionVarsInput = {
  sku: { code: string; name: string; color?: string | null; list_price?: number | null; fake_price?: number | null } | null;
  parent: { code: string; name: string } | null;
  productName: string | null;
  skuColorTh: string | null; skuColorEn: string | null;   // สีของ SKU เดี่ยว (จาก detail)
  children: ParentSkuChild[];        // SKU ลูกของ Parent ตัวหลัก
  skuIds: string[];                  // เลือกหลายสี (ว่าง = ทุกสี)
  priceSkuId: string;                // ราคาจาก SKU ลูกตัวไหน ("" = ตัวแรก)
  colorSource: "th" | "en";
  links: ProductLinkEntry[];
  /** ลิงก์ร้านที่สินค้าลงขายอยู่ (ชิปร้าน) — เติมร้านที่ไม่ได้พิมพ์เอง */
  shopLinks?: ShopLinkLite[] | null;
  extras: ExtraProduct[];
  shopChannels: ShopChannel[];
};

/** ราคา/สี/ลิงก์ → ตัวแปรแม่แบบ (+ ค่าที่หน้าจอใช้โชว์ต่อ) — pure ไม่ยิง API */
export function buildCaptionVars(i: CaptionVarsInput, labelOf: LabelFn) {
  // สี: Parent → รวมสีลูก (ไทย/อังกฤษ) · SKU เดี่ยว → สีของตัวเอง
  const usedChildren = activeChildren(i.children, i.skuIds);
  const childColors = [...new Set(usedChildren.map((c) => ((i.colorSource === "en" ? c.color_en : c.color_th) ?? "").trim()).filter(Boolean))];
  const singleColor = i.colorSource === "en" ? (i.skuColorEn ?? i.sku?.color ?? null) : (i.skuColorTh ?? i.sku?.color ?? null);
  const colorText = childColors.length ? childColors.join(", ") : (i.sku ? singleColor : null);
  // ราคา: SKU เดี่ยว → ราคาตัวเอง · Parent → ราคาจาก SKU ลูกที่เลือก (default ตัวแรก)
  const priceChild = usedChildren.find((c) => c.id === i.priceSkuId) ?? usedChildren[0] ?? null;
  const realSelling = i.sku?.list_price ?? priceChild?.list_price ?? null;   // ราคาขายจริง
  const fakeVal = i.sku?.fake_price ?? priceChild?.fake_price ?? null;        // ราคาขีดฆ่า
  const items = linkItems(i.links, i.shopLinks);
  const liveLinks = items.map((l) => ({ platform: l.platform, url: l.url }));
  const multiVars = multiProductVars({ code: i.sku?.code ?? i.parent?.code ?? null, name: i.sku?.name ?? i.parent?.name ?? i.productName ?? null, color: colorText, price: realSelling, fake: fakeVal, links: liveLinks }, i.extras, i.colorSource, labelOf);
  const vars: SharedVars = {
    shop: i.shopChannels, fake_price: fakeVal, real_price: realSelling,
    price: realSelling, color: colorText, sku: i.sku?.code ?? null, product: i.sku?.name ?? i.productName ?? null,
    // {link} = ลิงก์ทุกร้านเป็นบล็อก (Shopee: … ต่อบรรทัด · เว็บไซต์ = ลิงก์อย่างเดียว) — ตอนประกอบกรองตามแม่แบบอีกรอบ
    ...linkVars(items, null, (pf) => labelOf(pf) || ""),
    link_items: multiVars ? undefined : items,   // หลายสินค้า = ใช้บล็อกลิงก์ต่อสินค้าของ multiProductVars
    ...(multiVars ?? {}),
  };
  return { vars, usedChildren, colorText, realSelling, fakeVal };
}

// ── ประกอบข้อความ ─────────────────────────────────────────
/** แม่แบบของแพลตฟอร์มนี้: ที่เลือกไว้ในแคปชั่น → ค่าเริ่มต้นของแพลตฟอร์ม → แม่แบบแรก */
export function captionTemplateFor(cap: Pick<ContentCaption, "caption_type">, setting: PlatformSetting | undefined, templates: CaptionTemplate[]): CaptionTemplate | undefined {
  const typeKey = cap.caption_type ?? setting?.template_key ?? templates[0]?.key ?? "short";
  return templates.find((x) => x.key === typeKey) ?? templates[0];
}

/** ข้อความที่จะโพสต์ของ 1 แพลตฟอร์ม (ตัดแคปชั่น/แฮชแท็กออกถ้าตั้งปิดไว้) */
export function assembleCaption(cap: ContentCaption, setting: PlatformSetting | undefined, templates: CaptionTemplate[], allVars: SharedVars, labelOf: LabelFn): string {
  const { short_links, ...vars } = allVars;
  return replaceWithShortLinks(assembleRaw(cap, setting, templates, vars, labelOf), short_links);
}
function assembleRaw(cap: ContentCaption, setting: PlatformSetting | undefined, templates: CaptionTemplate[], allVars: SharedVars, labelOf: LabelFn): string {
  const useCaption = setting?.use_caption !== false;
  const useHashtags = setting?.use_hashtags !== false;
  const tpl = captionTemplateFor(cap, setting, templates);
  // ร้านใน {link} ตามค่าเริ่มของแม่แบบนี้ (ร้านที่เปิดเองต่อโพสต์ยังโชว์) — ไม่มีลิงก์รายการ = ใช้ link เดิม
  const { link_items, link_tpl, brand_id, ...base } = allVars;
  const vars = link_items && tpl
    ? { ...base, ...linkVars(link_items, tplLinkPlatforms(link_tpl, brand_id, tpl.key), (pf) => labelOf(pf) || "") } : base;
  return tpl
    ? renderCaption(tpl.body, { caption: useCaption ? cap.caption : "", hashtags: useHashtags ? cap.hashtags : "", ...vars })
    : `${useCaption ? (cap.caption ?? "") : ""}\n\n${useHashtags ? (cap.hashtags ?? "") : ""}`.trim();
}

/** แฮชแท็กเริ่มต้น = ของแบรนด์ + ของแพลตฟอร์ม (ตัดซ้ำ) */
export function defaultHashtags(cfg: CaptionConfig, brandId: string | null, platform: string): string {
  const parts: string[] = [];
  if (brandId && cfg.hashtags_by_brand?.[brandId]) parts.push(cfg.hashtags_by_brand[brandId]);
  if (cfg.hashtags_by_platform?.[platform]) parts.push(cfg.hashtags_by_platform[platform]);
  const seen = new Set<string>(); const out: string[] = [];
  for (const tag of parts.join(" ").split(/\s+/).filter(Boolean)) { const k = tag.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(tag); } }
  return out.join(" ");
}

/** แคปชั่นของทุกแพลตฟอร์มในคอนเทนต์ — แพลตฟอร์มที่ยังไม่มีแถวแคปชั่น = แฮชแท็กเริ่มต้น (เหมือนตอนเปิด drawer) */
export function captionsForDetail(detail: Pick<ContentDetail, "captions" | "platforms" | "brand_id">, cfg: CaptionConfig): ContentCaption[] {
  const byPlat = new Map(detail.captions.map((c) => [c.platform, c]));
  return (detail.platforms ?? []).map((p) => byPlat.get(p) ?? { platform: p, caption: "", hashtags: defaultHashtags(cfg, detail.brand_id ?? null, p) });
}

/** ค่าตั้งต้นของตัวแปรสินค้าจากข้อมูลที่บันทึกไว้ (ไม่รวม children/extras/shopChannels ที่ต้องโหลดเพิ่ม) */
export function varsInputFromDetail(detail: ContentDetail): Omit<CaptionVarsInput, "children" | "extras" | "shopChannels" | "priceSkuId"> {
  const prim = (detail.products ?? []).find((p) => p.is_primary);
  return {
    sku: detail.sku_id ? { code: detail.sku_code ?? "", name: detail.sku_name ?? detail.product_name ?? "", color: detail.sku_color, list_price: detail.sku_price, fake_price: detail.sku_fake_price ?? null } : null,
    parent: detail.parent_sku_id ? { code: String(detail.parent_sku_code ?? ""), name: String(detail.parent_sku_name ?? "") } : null,
    productName: detail.product_name ?? null,
    skuColorTh: (detail.sku_color_th as string | null | undefined) ?? null, skuColorEn: (detail.sku_color_en as string | null | undefined) ?? null,
    skuIds: detail.sku_id ? [] : (prim?.sku_ids ?? []),
    colorSource: detail.color_source === "en" ? "en" : "th",
    // ลิงก์ของโพสต์ (พิมพ์เอง + เปิด/ปิดรายร้าน) ก่อน · ร้านที่ไม่ได้ระบุ ใช้ลิงก์ที่เก็บไว้กับ Parent SKU (ร้านที่เหลือเติมจากชิปร้านตอนประกอบ)
    links: (() => {
      const own = (Array.isArray(detail.product_links) ? detail.product_links : []) as ProductLinkEntry[];
      const par = ((detail.parent_links as { platform: string; url: string }[] | undefined) ?? []).filter((p) => !own.some((o) => o.platform === p.platform));
      return [...own, ...par];
    })(),
  };
}
