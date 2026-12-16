/**
 * สตูดิโอวิดีโอโปรโมท — ชนิดข้อมูลกลาง (ใช้ทั้งหน้าเว็บและ API) · คู่มือ docs/promo-video.md
 */
export type PromoAspect = "9:16" | "4:5" | "1:1" | "16:9";
export const PROMO_ASPECTS: PromoAspect[] = ["9:16", "4:5", "1:1", "16:9"];

/** ของในงาน 1 ชิ้น (สินค้าที่เลือกจาก SkuMultiPickerModal) */
export type PromoItem = { sku_id: string; code: string; name: string; image_key: string | null; color?: string | null };
export type PromoTexts = { title?: string; subtitle?: string; price?: string; old_price?: string; cta?: string };
export type PromoOptions = { bg?: string; accent?: string; card?: boolean };

export type PromoProject = {
  id: string; name: string; template_key: string; aspect: PromoAspect;
  items: PromoItem[]; texts: PromoTexts; options: PromoOptions; note: string | null;
  created_by_name: string | null; updated_by_name: string | null;
  created_at: string; updated_at: string; deleted_at: string | null; deleted_by_name: string | null;
};

export type PromoTemplate = {
  id: string; key: string; engine: string; name: string; name_en: string | null;
  description: string | null; description_en: string | null; is_system: boolean; sort_order: number;
};

export const PROMO_MAX_ITEMS = 8;
