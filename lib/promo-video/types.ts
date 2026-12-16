/**
 * สตูดิโอวิดีโอโปรโมท — ชนิดข้อมูลกลาง (ใช้ทั้งหน้าเว็บและ API) · คู่มือ docs/promo-video.md
 */
export type PromoAspect = "9:16" | "4:5" | "1:1" | "16:9";
export const PROMO_ASPECTS: PromoAspect[] = ["9:16", "4:5", "1:1", "16:9"];

/** ของในงาน 1 ชิ้น (สินค้าที่เลือกจาก SkuMultiPickerModal) */
export type PromoItem = { sku_id: string; code: string; name: string; image_key: string | null; color?: string | null };
export type PromoTexts = { title?: string; subtitle?: string; price?: string; old_price?: string; cta?: string };
export type PromoPoint = { x: number; y: number };
/** ตำแหน่งที่ผู้ใช้ลากบนจอ (สัดส่วน 0-1 ของกว้าง/สูง) · ไม่มี = ตามค่าตั้งต้นของสัดส่วนจอ */
export type PromoLayout = { title?: PromoPoint; price?: PromoPoint; cta?: PromoPoint; items?: PromoPoint & { s?: number } };
/** เวลาเริ่มที่ผู้ใช้เลื่อนในแถบเวลาละเอียด (วินาทีในฉาก) · ไม่มี = ตามเทมเพลต */
export type PromoTiming = { title?: number; subtitle?: number; items?: (number | null)[]; price?: number; cta?: number };
export type PromoLockKey = "title" | "price" | "cta" | "items";
export type PromoOptions = { bg?: string; accent?: string; card?: boolean; layout?: PromoLayout; locks?: PromoLockKey[]; safe?: "tiktok" | "reels" | "off" };

/** ฉาก 1 ฉากที่บันทึก · item_ids = null แปลว่าใช้สินค้าทุกชิ้นในงาน · duration = null ตามเทมเพลต */
export type PromoSceneData = { id: string; template_key: string; item_ids: string[] | null; duration: number | null; timing?: PromoTiming };
export const PROMO_MAX_SCENES = 12;

export type PromoProject = {
  id: string; name: string; template_key: string; aspect: PromoAspect;
  items: PromoItem[]; texts: PromoTexts; options: PromoOptions; scenes: PromoSceneData[]; note: string | null;
  created_by_name: string | null; updated_by_name: string | null;
  created_at: string; updated_at: string; deleted_at: string | null; deleted_by_name: string | null;
};

export type PromoTemplate = {
  id: string; key: string; engine: string; name: string; name_en: string | null;
  description: string | null; description_en: string | null; is_system: boolean; sort_order: number;
};

export const PROMO_MAX_ITEMS = 8;
