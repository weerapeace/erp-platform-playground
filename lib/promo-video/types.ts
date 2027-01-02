import type { PromoSceneFx } from "./motion-catalog";
import type { SceneDoc } from "@/lib/studio-scene";
import type { PromoElement } from "./elements";
export type { PromoElement } from "./elements";
export type { PromoSceneFx } from "./motion-catalog";
/**
 * สตูดิโอวิดีโอโปรโมท — ชนิดข้อมูลกลาง (ใช้ทั้งหน้าเว็บและ API) · คู่มือ docs/promo-video.md
 */
export type PromoAspect = "9:16" | "4:5" | "1:1" | "16:9";
export const PROMO_ASPECTS: PromoAspect[] = ["9:16", "4:5", "1:1", "16:9"];

/** ของในงาน 1 ชิ้น (สินค้าที่เลือกจาก SkuMultiPickerModal) */
export type PromoItem = { sku_id: string; code: string; name: string; image_key: string | null; color?: string | null; cutout_key?: string | null };
/** brand = ชื่อแบรนด์ (แกะกล่อง/ฉากปิดแคมเปญ) · hl1-hl3 = จุดเด่น 3 บรรทัด (ซูมช้า + ข้อความลอย) */
export type PromoTexts = { title?: string; subtitle?: string; price?: string; old_price?: string; cta?: string; brand?: string; hl1?: string; hl2?: string; hl3?: string };
export type PromoPoint = { x: number; y: number };
/** ตำแหน่งที่ผู้ใช้ลากบนจอ (สัดส่วน 0-1 ของกว้าง/สูง) · ไม่มี = ตามค่าตั้งต้นของสัดส่วนจอ */
export type PromoLayout = { title?: PromoPoint; price?: PromoPoint; cta?: PromoPoint; items?: PromoPoint & { s?: number } };
/** เวลาเริ่มที่ผู้ใช้เลื่อนในแถบเวลาละเอียด (วินาทีในฉาก) · ไม่มี = ตามเทมเพลต */
/** out / loop / deco = เวลาเริ่มท่าออก / ท่าวน / ของตกแต่ง ที่ผู้ใช้เลื่อนบนไทม์ไลน์ (ไม่ใส่ = ระบบคิดให้ · render.ts fxTimes) */
export type PromoTiming = { title?: number; subtitle?: number; items?: (number | null)[]; price?: number; cta?: number; out?: number; loop?: number; deco?: number };
export type PromoLockKey = "title" | "price" | "cta" | "items";
/** เพลงประกอบ (ไฟล์ WAV สั้นใน R2 · ตัดให้เหลือเท่าที่ใช้ตอนอัป) · beats = จังหวะที่ตรวจได้ (วินาทีในไฟล์) */
export type PromoMusic = { key: string; name: string; volume: number; offset: number; duration: number; bpm: number | null; beats: number[] };
export type PromoOptions = {
  bg?: string; accent?: string; card?: boolean; layout?: PromoLayout; locks?: PromoLockKey[]; safe?: "tiktok" | "reels" | "off";
  /** ระยะ 3: ขนาดที่ติ๊กไว้ส่งออกพร้อมกัน · ส่งออกแล้วเข้าอัลบั้มที่ผูกไว้อัตโนมัติ */
  sizes?: PromoAspect[]; autoAlbum?: boolean;
  /** ระยะ 5: แบรนด์ (ให้ AI เขียนตามโทนแบรนด์) */
  brandId?: string | null;
  /** ระยะ 6: ชุดเทศกาล · เพลง */
  festival?: string | null; music?: PromoMusic | null;
  /** เสียงประกอบท่า (วูบ/ป๊อป/ติ๊ง/ตุบ · lib/promo-video/sfx.ts) · ไม่มี/ปิด = เงียบ */
  sfx?: { on: boolean; volume: number } | null;
  /** เทมเพลตภาพขยับใน Creative Studio (template_key = load_reveal · lib/studio-reveal.ts) */
  reveal?: { n: number; blur: number; hold: number };
  /** เทมเพลตภาพขยับแบบฉากหลายชิ้น (template_key = goat_clouds · lib/studio-scene.ts) */
  scene?: SceneDoc;
};

/** ฉาก 1 ฉากที่บันทึก · item_ids = null แปลว่าใช้สินค้าทุกชิ้นในงาน · duration = null ตามเทมเพลต */
export type PromoSceneData = { id: string; template_key: string; item_ids: string[] | null; duration: number | null; timing?: PromoTiming; motion?: string | null;
  /** ท่าหมวดอื่นของฉากนี้ (key ใน motion-catalog หรือ "c:<id>") */
  fx?: PromoSceneFx;
  /** ชิ้นอิสระแบบ Canva (ข้อความ/รูปทรง/สติกเกอร์/ป้าย/รูป) · ลำดับ = ชั้น (ท้าย = บนสุด) · lib/promo-video/elements.ts */
  elements?: PromoElement[];
  /** ท่าเข้า/ท่าออกรายชิ้นของสินค้าในฉากนี้ (key = sku_id) · ไม่ใส่ = ตามท่าของฉาก · lib/promo-video/item-fx.ts */
  item_fx?: Record<string, PromoItemFx> };
/** in = ท่าโผล่ · out = ท่าออก (key ใน motion-catalog หรือ "c:<id>") · out_at = วินาทีในฉากที่เริ่มออก (ไม่ใส่ = ก่อนจบฉาก) */
export type PromoItemFx = { in?: string; out?: string; out_at?: number };
export const PROMO_MAX_SCENES = 12;

export type PromoProject = {
  id: string; name: string; template_key: string; aspect: PromoAspect;
  items: PromoItem[]; texts: PromoTexts; options: PromoOptions; scenes: PromoSceneData[]; note: string | null;
  album_id: string | null; caption: string | null;
  created_by_name: string | null; updated_by_name: string | null;
  created_at: string; updated_at: string; deleted_at: string | null; deleted_by_name: string | null;
};

export type PromoTemplate = {
  id: string; key: string; engine: string; name: string; name_en: string | null;
  description: string | null; description_en: string | null; is_system: boolean; sort_order: number;
};

export const PROMO_MAX_ITEMS = 8;

/** ท่าเคลื่อนไหวที่ผู้ใช้บันทึกเอง (ตาราง erp_promo_video_motions) · ท่าตั้งต้นอยู่ใน motions.ts */
export type PromoMotionParams = { speed?: number; overshoot?: number; dir?: "up" | "down" | "left" | "right" };
export type PromoMotion = {
  id: string; name: string; name_en: string | null; base: string; params: PromoMotionParams; sort_order: number;
  created_by_name: string | null; updated_at: string; deleted_at: string | null;
};
