/**
 * 🎞️ ชุดไอคอนขยับในระบบ (ของกลาง · pure) — รวมรายการให้ตัวเลือกไอคอนกลาง (IconPickerModal แท็บ "ขยับ") และหน้าคลัง (/admin/icons) ใช้ชุดเดียวกัน
 *   ฉาก = lib/icon-scenes ("a:sc-*") · งานผลิต = lib/lottie-library ("img:/lottie/library/*.json") · อัปโหลดเอง = lib/anim-icons ("a:u-*")
 *   แอนิเมชันเต็ม (FULL_ANIMS) / ขยับพิเศษ (LOTTIE_OSS) / ทั้งชุดเส้น — ตัวเลือกไอคอนทำรายการเอง (มีหมวดย่อยของตัวเอง)
 */
import { SCENE_ICONS } from "@/lib/icon-scenes";
import { LOTTIE_LIBRARY, lottieLibraryValue } from "@/lib/lottie-library";
import { animUploadValue, type AnimIconRef } from "@/lib/anim-icons";

export type AnimCatalogItem = { value: string; th: string; en: string };

export const sceneAnimItems = (): AnimCatalogItem[] =>
  Object.entries(SCENE_ICONS).map(([k, v]) => ({ value: `a:${k}`, th: v.label, en: v.label_en }));

export const craftAnimItems = (): AnimCatalogItem[] =>
  LOTTIE_LIBRARY.map((x) => ({ value: lottieLibraryValue(x.key), th: x.th, en: x.en }));

/** ไอคอนที่อัปโหลดเอง (ไม่รวมในถังขยะ) · category = กรองหมวด */
export const uploadAnimItems = (refs: AnimIconRef[], category?: string | null): AnimCatalogItem[] =>
  refs.filter((r) => !r.deleted && (!category || r.category === category)).map((r) => ({ value: animUploadValue(r.code), th: r.name, en: r.name_en || r.name }));
