/** 🔤 ฟอนต์ของธีม/ของคำ → ชื่อใน CSS + ตัวเลือกให้ FontSelect (Google + ฟอนต์ที่ทีมอัปโหลด) */
import type { FontOption } from "@/components/font-select";
import type { BrandFont } from "@/lib/creative-studio-type";
import { uploadFontFamily } from "@/lib/gift-card-design";
import { HEAD_FONTS, SCRIPT_FONTS, type ThemeFont } from "@/lib/studio-themes";

const gf = (family: string, weight = 400): ThemeFont => ({ family, weight, font_id: null });
/** ฟอนต์ที่มีตัวไทย */
export const THAI_FONTS: ThemeFont[] = [gf("Kanit", 500), gf("Prompt", 500), gf("Sarabun", 600), gf("Mitr", 500), gf("Noto Serif Thai", 600), gf("Chonburi"), gf("Trirong", 500), gf("Pridi", 500), gf("Itim"), gf("Sriracha"), gf("Mali", 500), gf("Charm", 700)];
export const fontKey = (f: ThemeFont) => `${f.font_id ?? ""}|${f.family}|${f.weight}`;
export const cssFamily = (f: ThemeFont) => `"${f.font_id ? uploadFontFamily(f.font_id) : f.family}", serif`;
export const teamFonts = (fonts: BrandFont[]): ThemeFont[] => fonts.filter((f) => !f.italic && !f.deleted_at).map((f) => ({ family: f.family || f.name, weight: f.weight || 400, font_id: f.id }));
export function fontChoices(fonts: BrandFont[], t: (th: string, en: string) => string): { f: ThemeFont; o: FontOption }[] {
  const row = (group: string) => (f: ThemeFont) => ({ f, o: { value: fontKey(f), label: `${f.family}${f.weight !== 400 ? ` ${f.weight}` : ""}`, family: cssFamily(f), group } });
  return [...teamFonts(fonts).map(row(t("ฟอนต์ของทีม", "Team fonts"))), ...THAI_FONTS.map(row(t("ไทย + อังกฤษ", "Thai + English"))), ...HEAD_FONTS.map(row(t("หัวเรื่อง (อังกฤษ)", "Headline (English)"))), ...SCRIPT_FONTS.map(row(t("ลายมือ (อังกฤษ)", "Script (English)")))];
}
