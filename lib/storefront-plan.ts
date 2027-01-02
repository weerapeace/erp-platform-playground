/**
 * 🏪 ดึงแผนคอนเทนต์มาเป็นบล็อกแต่งหน้าร้าน (เจ้าของเลือก 2027-01-02 · แบบ A แท็บ "จากแผน") — ตรรกะล้วน ไม่แตะฐานข้อมูล
 *  • แผนที่เข้าข่าย = ลงร้าน Shopee / Lazada / TikTok Shop หรือประเภทงาน "แบนเนอร์หน้าร้าน" · ไม่เอาสตอรี่/ไลฟ์
 *    ("tiktok" ในแผน = ช่องโซเชียล ไม่ใช่ร้าน → ไม่นับ)
 *  • วิดีโอ/Reels → บล็อกวิดีโอ · อัลบั้มหรือหลายรูป → แบนเนอร์เลื่อน · ที่เหลือ → รูปเดี่ยว
 *  • บล็อกจำที่มาไว้ใน plan_content_id → ใช้บอก "ใช้ในหน้าร้านแล้ว" โดยไม่ต้องมีคอลัมน์เพิ่ม
 * ใช้ที่: /api/storefront-designs/plan-items · components/storefront-designer/plan-library · เทสต์ lib/__tests__/storefront-plan.test.ts
 */
import { newBlock, type StorefrontBlock, type StorefrontPlatform, type StorefrontProduct } from "@/lib/storefront-blocks";

/** รหัสช่องทางในแผน → ร้านในตัวแต่ง */
export const PLAN_SHOP: Record<string, StorefrontPlatform> = { shopee: "shopee", lazada: "lazada", tiktok_shop: "tiktok" };
const NOT_BLOCK = new Set(["story", "live"]);
const VIDEO = new Set(["video", "reel"]);
const typesOf = (v: string | null | undefined) => String(v ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export type PlanUse = { design_id: string; name: string; name_en: string | null; status: string };
export type StorefrontPlanItem = {
  id: string; content_no: string | null; title: string; post_type: string | null; job_type: string | null;
  brand_id: string | null; brand_label: string | null; campaign_label: string | null;
  /** วันลง (scheduled_at) ไม่มี = กำหนดส่ง */
  date: string | null;
  shops: StorefrontPlatform[];
  images: string[];
  /** รูปที่เลือกแยกรายร้าน */
  shop_images: Partial<Record<StorefrontPlatform, string[]>>;
  products: StorefrontProduct[];
  video_url: string | null;
  /** อยู่ในหน้าร้านเวอร์ชันไหนแล้วบ้าง (ที่บันทึกแล้ว) */
  used_in: PlanUse[];
};

export const planShops = (platforms: unknown): StorefrontPlatform[] =>
  [...new Set((Array.isArray(platforms) ? platforms : []).flatMap((p) => (PLAN_SHOP[String(p)] ? [PLAN_SHOP[String(p)]] : [])))];

/** แผนนี้เอามาทำบล็อกหน้าร้านได้ไหม */
export function isStorefrontPlan(c: { platforms?: unknown; job_type?: string | null; post_type?: string | null }): boolean {
  const types = typesOf(c.post_type);
  if (types.length && types.every((x) => NOT_BLOCK.has(x))) return false;
  return c.job_type === "shop_banner" || planShops(c.platforms).length > 0;
}

/** แผนนี้จะกลายเป็นบล็อกชนิดไหน */
export function planBlockKind(p: { post_type: string | null; images: string[] }): "video" | "carousel" | "single_image" {
  const types = typesOf(p.post_type).filter((x) => !NOT_BLOCK.has(x));
  if (types.length && types.every((x) => VIDEO.has(x))) return "video";
  return types.includes("album") || p.images.length > 1 ? "carousel" : "single_image";
}

export function blockFromPlan(p: StorefrontPlanItem): StorefrontBlock {
  const kind = planBlockKind(p);
  const cut = (k: string[]) => (kind === "carousel" ? k : k.slice(0, 1));
  const images: NonNullable<StorefrontBlock["images"]> = {};
  if (p.images.length) images.all = cut(p.images);
  for (const [s, k] of Object.entries(p.shop_images) as [StorefrontPlatform, string[]][]) if (k.length) images[s] = cut(k);
  return { ...newBlock(kind), title: p.title, images, products: p.products, ...(p.video_url ? { video_url: p.video_url } : {}), plan_content_id: p.id };
}

/** หน้าร้านที่บันทึกไว้ → แผนไหนถูกใช้ในเวอร์ชันไหน */
export function planUsage(designs: { id: string; name: string | null; name_en?: string | null; status: string | null; blocks: unknown }[]): Map<string, PlanUse[]> {
  const out = new Map<string, PlanUse[]>();
  for (const d of designs) {
    const ids = new Set((Array.isArray(d.blocks) ? d.blocks : []).flatMap((b) => { const v = (b as StorefrontBlock | null)?.plan_content_id; return typeof v === "string" && v ? [v] : []; }));
    for (const id of ids) (out.get(id) ?? out.set(id, []).get(id)!).push({ design_id: d.id, name: d.name ?? "", name_en: d.name_en ?? null, status: d.status ?? "draft" });
  }
  return out;
}
