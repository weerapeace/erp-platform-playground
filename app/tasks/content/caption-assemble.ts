// ============================================================
// ประกอบข้อความแคปชั่นที่จะโพสต์ (ของกลาง) — แม่แบบ + แคปชั่น + แฮชแท็ก + ตัวแปรสินค้า (ราคา/สี/ลิงก์ร้าน/หลายสินค้า)
// ใช้ร่วม: drawer คอนเทนต์ (ปุ่ม 📋 / 👁 ของแต่ละแพลตฟอร์ม) + ปฏิทินคอนเทนต์ (ปุ่ม 📋 ในการ์ดลอย)
// → กดคัดลอกที่ไหนก็ได้ข้อความเดียวกันเป๊ะ · แก้กติกาที่นี่ที่เดียว
// ============================================================

import type { ShopChannel } from "@/lib/caption-template";
import {
  getContent, getCaptionTemplates, getParentSkuChildren, getPlatformSettings, getCaptionConfig,
  type ContentCaption, type CaptionTemplate, type PlatformSetting, type PlatformSettings, type ParentSkuChild, type CaptionConfig,
} from "../data";
import { platformLabel } from "../use-options";
import { extrasFromDetail } from "./content-products-editor";
import { replaceWithShortLinks, extractUrls } from "@/lib/short-links";
import { ensureShortLinks, readAutoShortLinks } from "@/lib/short-links-client";
import { normalizeTplLinks, CAPTION_TPL_LINKS_KEY, type ShopLinkLite } from "@/lib/caption-links";
import { apiFetch } from "@/lib/api";
import {
  buildCaptionVars as coreBuildCaptionVars, assembleCaption as coreAssembleCaption,
  type CaptionVarsInput, type SharedVars,
} from "@/lib/content-caption-core";

// ตัวคิดจริง (pure) อยู่ที่แกนกลาง lib/content-caption-core — ที่นี่ผูกชื่อแพลตฟอร์มตามที่หน้าเว็บโหลดไว้ + โหลดข้อมูลผ่าน API
export type { SharedVars, CaptionVarsInput } from "@/lib/content-caption-core";
export { captionTemplateFor, captionsForDetail, varsInputFromDetail } from "@/lib/content-caption-core";
import { captionsForDetail, varsInputFromDetail } from "@/lib/content-caption-core";

/** ราคา/สี/ลิงก์ → ตัวแปรแม่แบบ (+ ค่าที่หน้าจอใช้โชว์ต่อ) — pure ไม่ยิง API */
export const buildCaptionVars = (i: CaptionVarsInput) => coreBuildCaptionVars(i, platformLabel);
/** ข้อความที่จะโพสต์ของ 1 แพลตฟอร์ม — ตัวเดียวกับปุ่ม 📋 ใน drawer */
export const assembleCaption = (cap: ContentCaption, setting: PlatformSetting | undefined, templates: CaptionTemplate[], allVars: SharedVars): string =>
  coreAssembleCaption(cap, setting, templates, allVars, platformLabel);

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
