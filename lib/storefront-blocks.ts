/**
 * 🏪 ตารางจับคู่บล็อกแต่งหน้าร้าน 3 ร้าน (ของกลาง · ไฟล์เดียว) — Shopee / Lazada / TikTok Shop
 *
 * เจ้าของแต่งหน้าร้านชุดเดียวด้วย "บล็อกกลาง" → ไฟล์นี้บอกว่าบล็อกกลางแต่ละตัวในแต่ละร้านชื่ออะไร ใส่ได้กี่อัน (โควต้า)
 * ร้านที่ไม่มีบล็อกนั้น = ข้าม + แนะนำตัวแทน (alt) · ระบบไม่โพสต์ขึ้นร้าน — พนักงานดูแล้วไปแต่งในหน้าผู้ขายจริงเอง
 *
 * ใช้ที่: ตัวแต่งหน้าร้าน (components/storefront-designer) · API /api/storefront-designs (กรองบล็อกที่ไม่รู้จักทิ้ง)
 * แก้ชื่อ/โควต้า = แก้ที่นี่ที่เดียว · ชื่อที่ยังเดาอยู่ (ยึดจากภาพที่ถูกตัด) ติด unsure: true → หน้าจอขึ้นป้าย "รอยืนยัน"
 * ยึด Shopee เป็นหลัก · LINE ยังไม่ได้เทียบ · โมดูลพิเศษ 13 แบบของ Lazada (เทมเพลตสำเร็จ) ยังไม่ทำ
 * คู่มือ: docs/storefront-designer.md
 */
import { tr } from "@/lib/lang";

export const STOREFRONT_PLATFORMS = ["shopee", "lazada", "tiktok"] as const;
export type StorefrontPlatform = (typeof STOREFRONT_PLATFORMS)[number];
export const isStorefrontPlatform = (v: unknown): v is StorefrontPlatform => typeof v === "string" && (STOREFRONT_PLATFORMS as readonly string[]).includes(v);

export const PLATFORM_LABEL: Record<StorefrontPlatform, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok Shop" };

export type BlockCategory = "banner" | "product" | "promo" | "media" | "other";
/** ป้ายหมวด — เรียกตอน render (สลับภาษาได้) · ลำดับนี้ = ลำดับหมวดในคลังบล็อก */
export const blockCategories = (): { key: BlockCategory; label: string; icon: string }[] => [
  { key: "banner", label: tr("รูป / แบนเนอร์", "Images / banners"), icon: "i:photo" },
  { key: "product", label: tr("สินค้า", "Products"), icon: "i:package" },
  { key: "promo", label: tr("โปรโมชั่น", "Promotions"), icon: "i:discount" },
  { key: "media", label: tr("วิดีโอ / ข้อความ", "Video / text"), icon: "i:movie" },
  { key: "other", label: tr("อื่น ๆ", "Others"), icon: "i:category" },
];

/** บล็อกนี้ขยับแบบไหนในหน้าร้านจำลอง */
export type BlockMotion = "none" | "carousel" | "regions" | "tabs" | "accordion" | "countdown" | "video";

export type PlatformSlot = {
  /** ชื่อบล็อกในหน้าผู้ขายของร้านนั้น (ไทย) */
  name: string;
  name_en?: string;
  /** ใส่ได้สูงสุดกี่อันในหน้าร้าน */
  max: number;
  /** ชื่อยังเดาอยู่ — รอเจ้าของยืนยัน */
  unsure?: boolean;
};

export type StorefrontBlockDef = {
  kind: string;
  th: string;
  en: string;
  category: BlockCategory;
  /** อธิบายสั้น ๆ ว่าบล็อกนี้ทำอะไร */
  hint_th: string;
  hint_en: string;
  motion: BlockMotion;
  /** ร้านเลือกสินค้า/เนื้อหาให้เอง (หน้าจริงอาจต่างจากตัวอย่าง) */
  smart?: boolean;
  /** ต้องใส่อะไร */
  needs: { images?: "single" | "multi"; products?: boolean; text?: boolean; video?: boolean };
  platforms: Partial<Record<StorefrontPlatform, PlatformSlot>>;
  /** บล็อกตัวแทนเมื่อร้านไม่มีบล็อกนี้ (ไล่ตามลำดับ เอาตัวแรกที่ร้านนั้นมี) */
  alt?: string[];
  /** สัดส่วนรูปแนะนำ กว้าง/สูง (ใช้กับปุ่มครอป) — ไม่ใส่ = ไม่บังคับ · ⚠️ ค่าประมาณ ยังไม่ได้เทียบขนาดทางการของแต่ละร้าน */
  aspect?: number;
  /** รูปแต่ละรูปมีป้ายชื่อ (แถบสลับ / แผงพับได้ / หมวด) */
  captions?: boolean;
};

const S = (name: string, max: number, extra: Partial<PlatformSlot> = {}): PlatformSlot => ({ name, max, ...extra });

export const STOREFRONT_BLOCKS: StorefrontBlockDef[] = [
  // ── ใช้ได้ทั้ง 3 ร้าน (12) ──
  { kind: "single_image", aspect: 2, th: "รูปเดี่ยว", en: "Single image", category: "banner", motion: "none", needs: { images: "single" },
    hint_th: "แบนเนอร์รูปเดียว กดแล้วไปหน้าสินค้า/หมวด", hint_en: "One banner image that links to a product or category",
    platforms: { shopee: S("รูปภาพเดี่ยว", 10), lazada: S("แบนเนอร์แบบเดี่ยว", 32, { unsure: true }), tiktok: S("ภาพเดียว", 10) } },
  { kind: "carousel", aspect: 2, th: "แบนเนอร์เลื่อน", en: "Carousel banner", category: "banner", motion: "carousel", needs: { images: "multi" },
    hint_th: "หลายรูปเลื่อนเองเป็นสไลด์ มีจุดบอกหน้า", hint_en: "Several images that slide automatically",
    platforms: { shopee: S("Carousel", 10), lazada: S("แบบหมุน", 3, { unsure: true }), tiktok: S("ภาพแบบสไลด์", 5) } },
  { kind: "multi_image", aspect: 0.8, th: "หลายรูป", en: "Multiple images", category: "banner", motion: "none", needs: { images: "multi" },
    hint_th: "รูปเรียงหลายช่องในแถวเดียว", hint_en: "Several images side by side",
    platforms: { shopee: S("หลายรูป", 10), lazada: S("แบบ 3-4-5", 32), tiktok: S("หลายภาพ", 10) } },
  { kind: "hotspot", aspect: 1, th: "รูปกดได้หลายจุด", en: "Image with hotspots", category: "banner", motion: "regions", needs: { images: "single", products: true },
    hint_th: "รูปเดียว แต่ละจุดกดไปสินค้าคนละตัว", hint_en: "One image with several clickable spots",
    platforms: { shopee: S("บริเวณที่คลิกได้", 10), lazada: S("แบนเนอร์หลายจุด", 3, { unsure: true }), tiktok: S("เพิ่มหลายลิงก์ในรูป", 10) } },
  { kind: "featured_products", th: "สินค้าไฮไลต์", en: "Featured products", category: "product", motion: "none", needs: { products: true },
    hint_th: "เลือกสินค้าเด่นมาโชว์เป็นแถว", hint_en: "Hand-picked products in a row",
    platforms: { shopee: S("สินค้าไฮไลต์", 10), lazada: S("สินค้าไฮไลต์", 5, { unsure: true }), tiktok: S("สินค้าเด่น", 10) } },
  { kind: "category_products", th: "สินค้าตามหมวด", en: "Products by category", category: "product", motion: "none", needs: { products: true, text: true },
    hint_th: "สินค้าในหมวดเดียวกัน มีหัวข้อหมวด", hint_en: "Products from one category with a heading",
    platforms: { shopee: S("สินค้าตามหมวด", 10), lazada: S("โมดูลสินค้าแบบคอลัมน์", 32), tiktok: S("ตามหมวดหมู่", 3) } },
  { kind: "category_list", captions: true, aspect: 1, th: "รายการหมวดหมู่", en: "Category list", category: "product", motion: "none", needs: { images: "multi" },
    hint_th: "ไอคอน/รูปหมวดสินค้า กดเข้าหมวด", hint_en: "Category tiles that open each category",
    platforms: { shopee: S("รายการหมวดหมู่", 10), lazada: S("รายการหมวดหมู่", 2, { unsure: true }), tiktok: S("หมวดหมู่สินค้า", 1) } },
  { kind: "smart_reco", th: "แนะนำอัตโนมัติ", en: "Auto recommendations", category: "product", motion: "none", smart: true, needs: {},
    hint_th: "ร้านเลือกสินค้าแนะนำให้เอง", hint_en: "The marketplace picks products automatically",
    platforms: { shopee: S("แนะนำสำหรับคุณ", 1), lazada: S("โมดูลอัจฉริยะ", 1), tiktok: S("สิ่งที่เราคัดสรรมาเพื่อคุณ", 1) } },
  { kind: "best_sellers", th: "ขายดี", en: "Best sellers", category: "product", motion: "none", smart: true, needs: {},
    hint_th: "สินค้าขายดีของร้าน (ร้านจัดให้เอง)", hint_en: "Top-selling products (picked by the marketplace)",
    platforms: { shopee: S("ขายดี", 2), lazada: S("สินค้าแนะนำ", 1), tiktok: S("สินค้ายอดนิยม", 1) } },
  { kind: "voucher", th: "คูปอง", en: "Vouchers", category: "promo", motion: "none", smart: true, needs: {},
    hint_th: "โชว์โค้ดส่วนลดที่ร้านเปิดไว้", hint_en: "Shows the shop's active vouchers",
    platforms: { shopee: S("โค้ดส่วนลด", 1), lazada: S("คูปอง", 3), tiktok: S("คูปอง", 1) } },
  { kind: "flash_sale", th: "Flash Sale", en: "Flash Sale", category: "promo", motion: "countdown", smart: true, needs: {},
    hint_th: "สินค้าลดราคาช่วงเวลาสั้น ๆ พร้อมนับถอยหลัง", hint_en: "Time-limited deals with a countdown",
    platforms: { shopee: S("Flash Sale", 1), lazada: S("Flash Sale", 1), tiktok: S("Flash Sale", 1) } },
  { kind: "bundle", th: "ซื้อเยอะลดเพิ่ม", en: "Bundle deals", category: "promo", motion: "none", smart: true, needs: {},
    hint_th: "ซื้อหลายชิ้นได้ส่วนลดเพิ่ม", hint_en: "Buy more, save more",
    platforms: { shopee: S("Bundle Deals", 5), lazada: S("FlexiCombo", 1), tiktok: S("ยิ่งซื้อยิ่งคุ้ม", 1) } },

  // ── ใช้ได้ 2 ร้าน (8) ──
  { kind: "new_arrivals", th: "สินค้าใหม่", en: "New arrivals", category: "product", motion: "none", smart: true, needs: {},
    hint_th: "สินค้าที่เพิ่งลงร้าน", hint_en: "Recently listed products", alt: ["category_products"],
    platforms: { shopee: S("สินค้าใหม่", 1), tiktok: S("สินค้าใหม่", 1) } },
  { kind: "special_offer", th: "ข้อเสนอพิเศษ", en: "Special offers", category: "promo", motion: "none", smart: true, needs: {},
    hint_th: "โปรโมชั่นที่ร้านเปิดไว้", hint_en: "The shop's running promotions", alt: ["voucher"],
    platforms: { shopee: S("โปรโมชั่นแนะนำ", 1), tiktok: S("ข้อเสนอพิเศษ", 1) } },
  { kind: "tagged_banner", aspect: 1, th: "แบนเนอร์ติดแท็ก", en: "Tagged banner", category: "banner", motion: "none", needs: { images: "single", products: true },
    hint_th: "รูปที่ติดป้ายสินค้าไว้บนรูป", hint_en: "Banner with product tags on it", alt: ["hotspot", "single_image"],
    platforms: { shopee: S("แบนเนอร์ติดแท็ก", 10), lazada: S("แบนเนอร์ติดแท็ก", 5, { unsure: true }) } },
  { kind: "banner_group", captions: true, aspect: 2, th: "กลุ่มแบนเนอร์", en: "Banner group", category: "banner", motion: "accordion", needs: { images: "multi", text: true },
    hint_th: "แบนเนอร์หลายอันพับ/กางได้", hint_en: "Several banners that fold and unfold", alt: ["multi_image"],
    platforms: { shopee: S("กลุ่มแบนเนอร์", 1), lazada: S("แผงพับได้", 5) } },
  { kind: "video", aspect: 16 / 9, th: "วิดีโอ", en: "Video", category: "media", motion: "video", needs: { video: true, images: "single" },
    hint_th: "วิดีโอเล่นในหน้าร้าน", hint_en: "A video that plays on the shop page", alt: ["single_image"],
    platforms: { shopee: S("วิดีโอ", 3), lazada: S("วิดีโอ", 2) } },
  { kind: "text", th: "ข้อความ", en: "Text", category: "media", motion: "none", needs: { text: true },
    hint_th: "ข้อความประกาศ/หัวข้อ", hint_en: "A heading or announcement text", alt: ["single_image"],
    platforms: { shopee: S("ข้อความ", 10), lazada: S("ข้อความ", 5) } },
  { kind: "tabs", captions: true, aspect: 2, th: "แถบสลับ", en: "Tabs", category: "banner", motion: "tabs", needs: { images: "multi", text: true },
    hint_th: "แถบหัวข้อ กดสลับรูป/สินค้า", hint_en: "Tabs that switch between images", alt: ["carousel"],
    platforms: { shopee: S("แถบ Interactive", 3), lazada: S("ป้ายสลับแถบได้", 5) } },
  { kind: "membership", th: "สมาชิกร้าน", en: "Shop membership", category: "other", motion: "none", smart: true, needs: {},
    hint_th: "ชวนสมัครสมาชิกร้าน", hint_en: "Invites shoppers to join the membership", alt: ["voucher"],
    platforms: { shopee: S("สมาชิกร้าน", 1), lazada: S("Homepage Membership", 1) } },

  // ── ร้านเดียว ──
  { kind: "collection", aspect: 3, th: "คอลเล็คชั่น", en: "Collection", category: "product", motion: "none", needs: { images: "single", products: true, text: true },
    hint_th: "ชุดสินค้าตามธีม", hint_en: "A themed set of products", alt: ["category_products"],
    platforms: { tiktok: S("คอลเล็คชั่น", 10) } },
  { kind: "addon_deal", th: "Add-on Deal", en: "Add-on Deal", category: "promo", motion: "none", smart: true, needs: {},
    hint_th: "ซื้อคู่ในราคาพิเศษ", hint_en: "Special price when bought together", alt: ["bundle"],
    platforms: { shopee: S("Add-on Deal", 2) } },
  { kind: "carousel_interactive", aspect: 2, th: "Carousel Interactive", en: "Interactive carousel", category: "banner", motion: "carousel", needs: { images: "multi" },
    hint_th: "แบนเนอร์เลื่อนแบบมีลูกเล่น", hint_en: "A carousel with interactive effects", alt: ["carousel"],
    platforms: { shopee: S("Carousel Interactive", 1) } },
  { kind: "ar_tryon", th: "AR ลองสินค้า", en: "AR try-on", category: "other", motion: "none", needs: { products: true },
    hint_th: "ลองสินค้าด้วยกล้อง", hint_en: "Try products on with the camera", alt: ["featured_products"],
    platforms: { lazada: S("AR try-on", 5) } },
  { kind: "countdown", aspect: 3, th: "โปรนับถอยหลัง", en: "Countdown promo", category: "promo", motion: "countdown", needs: { images: "single" },
    hint_th: "นับถอยหลังถึงวันจบแคมเปญ", hint_en: "Counts down to the campaign end date", alt: ["flash_sale", "single_image"],
    platforms: { lazada: S("โปรนับถอยหลัง", 1) } },
  { kind: "shoppable_video", aspect: 16 / 9, th: "วิดีโอช้อปได้", en: "Shoppable video", category: "media", motion: "video", needs: { video: true, images: "single", products: true },
    hint_th: "วิดีโอที่กดซื้อสินค้าได้", hint_en: "A video with buyable products", alt: ["video", "featured_products"],
    platforms: { lazada: S("วิดีโอช้อปได้", 5) } },
  { kind: "announcement", th: "ประกาศจากร้าน", en: "Shop announcement", category: "media", motion: "none", needs: { text: true },
    hint_th: "ข้อความประกาศสั้น ๆ", hint_en: "A short notice from the shop", alt: ["text", "single_image"],
    platforms: { lazada: S("ประกาศจากร้าน", 2) } },
];

const BY_KIND = new Map(STOREFRONT_BLOCKS.map((b) => [b.kind, b]));
export const blockDef = (kind: string): StorefrontBlockDef | undefined => BY_KIND.get(kind);
export const blockLabel = (def: StorefrontBlockDef): string => tr(def.th, def.en);
export const slotName = (slot: PlatformSlot): string => tr(slot.name, slot.name_en || slot.name);
/** ใช้ได้ทุกร้าน (3 ร้าน) */
export const isAllPlatforms = (def: StorefrontBlockDef): boolean => STOREFRONT_PLATFORMS.every((p) => !!def.platforms[p]);

/** บล็อกตัวแทนสำหรับร้านที่ไม่มีบล็อกนี้ (null = ไม่มีตัวแทน / ร้านมีอยู่แล้ว) */
export function suggestAlt(kind: string, platform: StorefrontPlatform): StorefrontBlockDef | null {
  const def = BY_KIND.get(kind);
  if (!def || def.platforms[platform]) return null;
  const seen = new Set<string>([kind]);
  const queue = [...(def.alt ?? [])];
  while (queue.length) {
    const k = queue.shift()!;
    if (seen.has(k)) continue;
    seen.add(k);
    const d = BY_KIND.get(k);
    if (!d) continue;
    if (d.platforms[platform]) return d;
    queue.push(...(d.alt ?? []));
  }
  return null;
}

// ── ข้อมูลบล็อกที่เก็บในเวอร์ชันหน้าร้าน (erp_storefront_designs.blocks) ──

export type StorefrontProduct = { parent_sku_id: string; code: string; name: string; image_key: string | null };
/** จุดกดบนรูป (บล็อก hotspot / แบนเนอร์ติดแท็ก) — พิกัด % ของรูป · ผูกสินค้า 1 ตัวจาก products ของบล็อก */
export type StorefrontRegion = { id: string; x: number; y: number; w: number; h: number; parent_sku_id?: string | null };
/** ป้ายของรูปแต่ละรูป (แถบสลับ / แผงพับได้ / หมวด) — ตามลำดับรูป · อังกฤษว่าง = ใช้ไทย */
export type StorefrontCaption = { th?: string; en?: string };
export type StorefrontBlock = {
  id: string;
  kind: string;
  /** หัวข้อ/ข้อความบนบล็อก (2 ภาษา · อังกฤษว่าง = ใช้ไทย) */
  title?: string;
  title_en?: string;
  text?: string;
  text_en?: string;
  /** รูป: all = ใช้ทุกร้าน · ใส่รายร้าน = ทับเฉพาะร้านนั้น (R2 key) */
  images?: Partial<Record<"all" | StorefrontPlatform, string[]>>;
  products?: StorefrontProduct[];
  regions?: StorefrontRegion[];
  captions?: StorefrontCaption[];
  video_url?: string;
  /** วันจบสำหรับนับถอยหลัง (ว่าง = ใช้วันจบแคมเปญที่ผูก) */
  ends_at?: string;
  note?: string;
  /** ดึงมาจากแผนคอนเทนต์ใบไหน (erp_creative_content.id) — lib/storefront-plan */
  plan_content_id?: string;
};

/** รูปของบล็อกสำหรับร้านนี้ (มีรูปเฉพาะร้าน = ใช้อันนั้น ไม่งั้นใช้รูปรวม) */
export const blockImages = (b: StorefrontBlock, p: StorefrontPlatform): string[] => {
  const own = b.images?.[p];
  return own && own.length ? own : b.images?.all ?? [];
};

/** นับว่าแต่ละบล็อกใช้ไปกี่อันในร้านนี้ */
export function quotaUse(blocks: StorefrontBlock[], platform: StorefrontPlatform): Map<string, { used: number; max: number }> {
  const out = new Map<string, { used: number; max: number }>();
  for (const b of blocks) {
    const slot = BY_KIND.get(b.kind)?.platforms[platform];
    if (!slot) continue;
    const cur = out.get(b.kind) ?? { used: 0, max: slot.max };
    cur.used += 1;
    out.set(b.kind, cur);
  }
  return out;
}

/** บล็อกที่เกินโควต้าในร้านไหนบ้าง → [{ kind, platform, used, max }] */
export function quotaOverflows(blocks: StorefrontBlock[]): { kind: string; platform: StorefrontPlatform; used: number; max: number }[] {
  const out: { kind: string; platform: StorefrontPlatform; used: number; max: number }[] = [];
  for (const p of STOREFRONT_PLATFORMS) for (const [kind, q] of quotaUse(blocks, p)) if (q.used > q.max) out.push({ kind, platform: p, ...q });
  return out;
}

const str = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);
const keys = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length < 500).slice(0, 20) : []);

/** ทำความสะอาดก้อนบล็อกจากผู้ใช้ (ฝั่ง API) — ทิ้งชนิดที่ไม่รู้จัก · ตัดข้อความยาว · จำกัด 200 บล็อก */
export function sanitizeBlocks(raw: unknown): StorefrontBlock[] {
  if (!Array.isArray(raw)) return [];
  const out: StorefrontBlock[] = [];
  const ids = new Set<string>();
  for (const r of raw.slice(0, 200)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const kind = typeof o.kind === "string" ? o.kind : "";
    if (!BY_KIND.has(kind)) continue;
    let id = str(o.id, 60) ?? Math.random().toString(36).slice(2, 10);
    while (ids.has(id)) id = `${id}x`;
    ids.add(id);
    const imgIn = (o.images && typeof o.images === "object" ? o.images : {}) as Record<string, unknown>;
    const images: StorefrontBlock["images"] = {};
    for (const k of ["all", ...STOREFRONT_PLATFORMS] as const) { const v = keys(imgIn[k]); if (v.length) images[k] = v; }
    const products = Array.isArray(o.products)
      ? (o.products as unknown[]).slice(0, 60).flatMap((p) => {
        if (!p || typeof p !== "object") return [];
        const x = p as Record<string, unknown>;
        const pid = str(x.parent_sku_id, 60);
        return pid ? [{ parent_sku_id: pid, code: str(x.code, 120) ?? "", name: str(x.name, 300) ?? "", image_key: str(x.image_key, 500) ?? null }] : [];
      })
      : [];
    const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 0);
    const regions = Array.isArray(o.regions)
      ? (o.regions as unknown[]).slice(0, 30).flatMap((g) => {
        if (!g || typeof g !== "object") return [];
        const x = g as Record<string, unknown>;
        const rid = str(x.id, 40);
        return rid ? [{ id: rid, x: pct(x.x), y: pct(x.y), w: pct(x.w), h: pct(x.h), parent_sku_id: str(x.parent_sku_id, 60) ?? null }] : [];
      })
      : [];
    const captions = Array.isArray(o.captions)
      ? (o.captions as unknown[]).slice(0, 20).map((c) => {
        const x = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
        return { th: str(x.th, 200), en: str(x.en, 200) };
      })
      : [];
    out.push({
      id, kind, regions, captions,
      title: str(o.title, 300), title_en: str(o.title_en, 300),
      text: str(o.text, 2000), text_en: str(o.text_en, 2000),
      images, products,
      video_url: str(o.video_url, 1000), ends_at: str(o.ends_at, 40), note: str(o.note, 1000),
      plan_content_id: str(o.plan_content_id, 60),
    });
  }
  return out;
}

/** บล็อกใหม่ว่าง ๆ */
export const newBlock = (kind: string): StorefrontBlock => ({ id: Math.random().toString(36).slice(2, 10), kind, images: {}, products: [] });

export type StorefrontStatus = "draft" | "live" | "old";
export const storefrontStatusLabel = (s: string): string =>
  s === "live" ? tr("ใช้อยู่ตอนนี้", "Live now") : s === "old" ? tr("เวอร์ชันเก่า", "Old version") : tr("ร่าง", "Draft");

// ── โหลดรูปทั้งชุด (ให้พนักงานเอาไปแต่งร้านจริง) ──

export type ZipPlanFile = { path: string; key: string };
/**
 * วางแผนไฟล์ใน zip: โฟลเดอร์ละร้าน · ไฟล์ตั้งชื่อ ลำดับบล็อก-ชื่อบล็อกในร้าน-ลำดับรูป · ข้ามบล็อกที่ร้านไม่มี
 * + ไฟล์ "อ่านก่อน.txt" ต่อร้าน: ลำดับบล็อก · ชื่อบล็อกในหน้าผู้ขาย · หัวข้อ · รหัสสินค้าที่ต้องลิงก์
 */
export function storefrontZipPlan(blocks: StorefrontBlock[], ext = "jpg"): { files: ZipPlanFile[]; guides: { path: string; text: string }[] } {
  const files: ZipPlanFile[] = [];
  const guides: { path: string; text: string }[] = [];
  const safe = (v: string) => v.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 60);
  for (const p of STOREFRONT_PLATFORMS) {
    const lines: string[] = [`${PLATFORM_LABEL[p]} — ลำดับบล็อกจากบนลงล่าง`, ""];
    let n = 0;
    for (const b of blocks) {
      const def = BY_KIND.get(b.kind);
      const slot = def?.platforms[p];
      if (!def || !slot) continue;
      n += 1;
      const no = String(n).padStart(2, "0");
      const imgs = blockImages(b, p);
      imgs.forEach((key, i) => files.push({ key, path: `${PLATFORM_LABEL[p]}/${no}-${safe(slot.name)}${imgs.length > 1 ? `-${i + 1}` : ""}.${ext}` }));
      lines.push(`${no}. ${slot.name}${b.title ? ` — ${b.title}` : ""}${imgs.length ? ` (รูป ${imgs.length})` : ""}${def.smart ? " [ร้านเลือกให้เอง]" : ""}`);
      if (b.text) lines.push(`    ข้อความ: ${b.text.replace(/\n/g, " ")}`);
      if (b.products?.length) lines.push(`    สินค้า: ${b.products.map((x) => x.code).filter(Boolean).join(", ")}`);
      if (b.video_url) lines.push(`    วิดีโอ: ${b.video_url}`);
    }
    if (n) guides.push({ path: `${PLATFORM_LABEL[p]}/อ่านก่อน.txt`, text: lines.join("\r\n") });
  }
  return { files, guides };
}
