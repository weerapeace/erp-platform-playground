// ============================================================
// ประกอบข้อความแคปชั่นที่จะโพสต์ (ของกลาง) — แม่แบบ + แคปชั่น + แฮชแท็ก + ตัวแปรสินค้า (ราคา/สี/ลิงก์ร้าน/หลายสินค้า)
// ใช้ร่วม: drawer คอนเทนต์ (ปุ่ม 📋 / 👁 ของแต่ละแพลตฟอร์ม) + ปฏิทินคอนเทนต์ (ปุ่ม 📋 ในการ์ดลอย)
// → กดคัดลอกที่ไหนก็ได้ข้อความเดียวกันเป๊ะ · แก้กติกาที่นี่ที่เดียว
// ============================================================

import { renderCaption, type ShopChannel } from "@/lib/caption-template";
import {
  getContent, getCaptionTemplates, getParentSkuChildren, getPlatformSettings, getCaptionConfig, defaultHashtags,
  type ContentCaption, type ContentDetail, type CaptionTemplate, type PlatformSetting, type PlatformSettings, type ParentSkuChild, type CaptionConfig,
} from "../data";
import { platformLabel } from "../use-options";
import { multiProductVars, activeChildren, extrasFromDetail, type ExtraProduct } from "./content-products-editor";
import { replaceWithShortLinks, extractUrls } from "@/lib/short-links";
import { ensureShortLinks, readAutoShortLinks } from "@/lib/short-links-client";
import { linkItems, linkVars, tplLinkPlatforms, normalizeTplLinks, CAPTION_TPL_LINKS_KEY, type LinkItem, type ProductLinkEntry, type ShopLinkLite } from "@/lib/caption-links";
import { apiFetch } from "@/lib/api";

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
  /** ลิงก์ร้านที่สินค้าลงขายอยู่ (ชิปร้าน · /api/creative-content/shop-links) — เติมร้านที่ไม่ได้พิมพ์เอง */
  shopLinks?: ShopLinkLite[] | null;
  extras: ExtraProduct[];
  shopChannels: ShopChannel[];
};

/** ราคา/สี/ลิงก์ → ตัวแปรแม่แบบ (+ ค่าที่หน้าจอใช้โชว์ต่อ) — pure ไม่ยิง API */
export function buildCaptionVars(i: CaptionVarsInput) {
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
  const multiVars = multiProductVars({ code: i.sku?.code ?? i.parent?.code ?? null, name: i.sku?.name ?? i.parent?.name ?? i.productName ?? null, color: colorText, price: realSelling, fake: fakeVal, links: liveLinks }, i.extras, i.colorSource);
  const vars: SharedVars = {
    shop: i.shopChannels, fake_price: fakeVal, real_price: realSelling,
    price: realSelling, color: colorText, sku: i.sku?.code ?? null, product: i.sku?.name ?? i.productName ?? null,
    // {link} = ลิงก์ทุกร้านเป็นบล็อก (Shopee: … ต่อบรรทัด · เว็บไซต์ = ลิงก์อย่างเดียว) — ตอนประกอบกรองตามแม่แบบอีกรอบ
    ...linkVars(items, null, (pf) => platformLabel(pf) || ""),
    link_items: multiVars ? undefined : items,   // หลายสินค้า = ใช้บล็อกลิงก์ต่อสินค้าของ multiProductVars
    ...(multiVars ?? {}),
  };
  return { vars, usedChildren, colorText, realSelling, fakeVal };
}

/** แม่แบบของแพลตฟอร์มนี้: ที่เลือกไว้ในแคปชั่น → ค่าเริ่มต้นของแพลตฟอร์ม → แม่แบบแรก */
export function captionTemplateFor(cap: Pick<ContentCaption, "caption_type">, setting: PlatformSetting | undefined, templates: CaptionTemplate[]): CaptionTemplate | undefined {
  const typeKey = cap.caption_type ?? setting?.template_key ?? templates[0]?.key ?? "short";
  return templates.find((x) => x.key === typeKey) ?? templates[0];
}

/** ข้อความที่จะโพสต์ของ 1 แพลตฟอร์ม (ตัดแคปชั่น/แฮชแท็กออกถ้าตั้งปิดไว้) — ตัวเดียวกับปุ่ม 📋 ใน drawer */
export function assembleCaption(cap: ContentCaption, setting: PlatformSetting | undefined, templates: CaptionTemplate[], allVars: SharedVars): string {
  const { short_links, ...vars } = allVars;
  return replaceWithShortLinks(assembleRaw(cap, setting, templates, vars), short_links);
}
function assembleRaw(cap: ContentCaption, setting: PlatformSetting | undefined, templates: CaptionTemplate[], allVars: SharedVars): string {
  const useCaption = setting?.use_caption !== false;
  const useHashtags = setting?.use_hashtags !== false;
  const tpl = captionTemplateFor(cap, setting, templates);
  // ร้านใน {link} ตามค่าเริ่มของแม่แบบนี้ (ร้านที่เปิดเองต่อโพสต์ยังโชว์) — ไม่มีลิงก์รายการ = ใช้ link เดิม
  const { link_items, link_tpl, brand_id, ...base } = allVars;
  const vars = link_items && tpl
    ? { ...base, ...linkVars(link_items, tplLinkPlatforms(link_tpl, brand_id, tpl.key), (pf) => platformLabel(pf) || "") } : base;
  return tpl
    ? renderCaption(tpl.body, { caption: useCaption ? cap.caption : "", hashtags: useHashtags ? cap.hashtags : "", ...vars })
    : `${useCaption ? (cap.caption ?? "") : ""}\n\n${useHashtags ? (cap.hashtags ?? "") : ""}`.trim();
}

/** แคปชั่นของทุกแพลตฟอร์มในคอนเทนต์ — แพลตฟอร์มที่ยังไม่มีแถวแคปชั่น = แฮชแท็กเริ่มต้น (เหมือนตอนเปิด drawer) */
export function captionsForDetail(detail: ContentDetail, cfg: CaptionConfig): ContentCaption[] {
  const byPlat = new Map(detail.captions.map((c) => [c.platform, c]));
  return (detail.platforms ?? []).map((p) => byPlat.get(p) ?? { platform: p, caption: "", hashtags: defaultHashtags(cfg, detail.brand_id, p) });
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

/** ลิงก์ร้านของ Parent SKU (ชิปร้าน) — ไม่มี parent / โหลดไม่ได้ = ว่าง */
export async function loadShopLinks(parentId: string | null, brandId: string | null): Promise<ShopLinkLite[]> {
  if (!parentId) return [];
  try {
    const j = await apiFetch(`/api/creative-content/shop-links?parent_id=${parentId}${brandId ? `&brand_id=${brandId}` : ""}`).then((r) => r.json());
    return Array.isArray(j?.data) ? (j.data as ShopLinkLite[]) : [];
  } catch { return []; }
}
/** ค่าเริ่มของแม่แบบ: ร้านไหนโชว์ใน {link} */
export async function loadTplLinks(): Promise<Record<string, Record<string, string[]>>> {
  try { const j = await apiFetch(`/api/ui-config?key=${CAPTION_TPL_LINKS_KEY}`).then((r) => r.json()); return normalizeTplLinks(j?.value); } catch { return {}; }
}

/**
 * โหลดทุกอย่างแล้วประกอบข้อความที่จะโพสต์ของทุกแพลตฟอร์ม (ใช้ข้อมูลที่ "บันทึกแล้ว") — สำหรับหน้าที่ไม่ได้เปิด drawer เช่น การ์ดลอยในปฏิทิน
 * คืน { platform: ข้อความ } — แพลตฟอร์มที่ไม่ใช้แคปชั่น/ไม่มีข้อความ = ""
 */
export async function loadCaptionTexts(contentId: string, pset?: PlatformSettings | null): Promise<Record<string, string>> {
  const detail = await getContent(contentId);
  const [settings, cfg, tpl, children, extras] = await Promise.all([
    pset ? Promise.resolve(pset) : getPlatformSettings().catch(() => ({} as PlatformSettings)),
    getCaptionConfig().catch(() => ({} as CaptionConfig)),
    getCaptionTemplates(detail.brand_id ?? null).catch(() => ({ templates: [] as CaptionTemplate[], shop_channels: [] as ShopChannel[] })),
    detail.parent_sku_id ? getParentSkuChildren(detail.parent_sku_id).catch(() => [] as ParentSkuChild[]) : Promise.resolve([] as ParentSkuChild[]),
    // สินค้าเพิ่มเติม: โหลดสีลูกเหมือนตัวแก้สินค้า (ExtraProductsEditor) ทำ
    Promise.all(extrasFromDetail(detail.products).map(async (e) => {
      if (!e.parent?.id) return e;
      const cs = await getParentSkuChildren(e.parent.id).catch(() => [] as ParentSkuChild[]);
      return { ...e, children: cs, childrenLoaded: true, sku: e.sku ? (cs.find((c) => c.id === e.sku!.id) ?? e.sku) : null };
    })),
  ]);
  const [shopLinks, linkTpl] = await Promise.all([loadShopLinks(detail.parent_sku_id ?? null, detail.brand_id ?? null), loadTplLinks()]);
  const { vars: v0 } = buildCaptionVars({ ...varsInputFromDetail(detail), shopLinks, children, extras, shopChannels: tpl.shop_channels, priceSkuId: "" });
  const vars: SharedVars = { ...v0, link_tpl: linkTpl, brand_id: detail.brand_id ?? null };
  const out: Record<string, string> = {};
  for (const cap of captionsForDetail(detail, cfg)) out[cap.platform] = settings[cap.platform]?.use_caption === false ? "" : assembleCaption(cap, settings[cap.platform], tpl.templates, vars).trim();
  // 🔗 ย่อลิงก์ร้านอัตโนมัติ (ตัวเดียวกับใน drawer — ใช้ลิงก์เดิมซ้ำ ไม่สร้างใหม่)
  if (readAutoShortLinks()) {
    const map = await ensureShortLinks(Object.values(out).flatMap(extractUrls), { sourceModule: "content", sourceId: contentId, label: detail.content_no ?? detail.title ?? null });
    for (const k of Object.keys(out)) out[k] = replaceWithShortLinks(out[k], map);
  }
  return out;
}
