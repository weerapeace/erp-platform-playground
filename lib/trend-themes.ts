/**
 * เทรนด์ 2 ชั้น (pure · ใช้ร่วมกันทั้งหน้าจอและ API) — ประเภท → หมวดย่อย → รูป
 *   ประเภท/หมวดย่อย = erp_trend_themes (ผ่าน /api/options kind trend_type / trend_theme)
 *   รูป = รูปอ้างอิงของเทรนด์เดิม (erp_creative_trends) · รูปอยู่หมวดไหนเก็บใน ref_meta[รูป].themes (ได้หลายหมวด)
 *   เทรนด์เดิม 1 ใบ เช่น "2027 Q1" = "ช่วง" ของรูป
 */
import type { TrendRefInfo, TrendRefMeta } from "@/lib/creative-trends-meta";

/** รหัสหมวดเวลาส่งขึ้นกระดานแคมเปญ — ใช้ช่องเดียวกับเทรนด์เดิม (?add_trends=theme:<id>) */
export const THEME_CARD_PREFIX = "theme:";

export type TrendImage = { id: string; trendId: string; trendTitle: string; key: string; themes: string[]; info: TrendRefInfo };
type TrendLike = { id: string; title: string; is_active: boolean; ref_images: string[]; ref_meta: TrendRefMeta };

export const trendImageId = (trendId: string, key: string) => `${trendId}|${key}`;

/** รูปทั้งหมดของทุกช่วงที่ไม่อยู่ในกรุ (เรียงตามลำดับเทรนด์ที่ส่งมา) */
export function flattenTrendImages(trends: TrendLike[]): TrendImage[] {
  return trends.filter((t) => t.is_active).flatMap((t) => t.ref_images.map((key) => {
    const info = t.ref_meta[key] ?? {};
    return { id: trendImageId(t.id, key), trendId: t.id, trendTitle: t.title, key, themes: info.themes ?? [], info };
  }));
}

/** แบ่งรูปตามหมวดย่อย · หมวดที่ถูกลบ/ซ่อนไม่นับ → รูปที่ไม่เหลือหมวดเลย = "ยังไม่แยกหมวด" */
export function groupByTheme(images: TrendImage[], activeThemeIds: Iterable<string>): { byTheme: Map<string, TrendImage[]>; unsorted: TrendImage[] } {
  const byTheme = new Map<string, TrendImage[]>([...activeThemeIds].map((id) => [id, []]));
  const unsorted: TrendImage[] = [];
  for (const im of images) {
    const hit = im.themes.filter((id) => byTheme.has(id));
    for (const id of hit) byTheme.get(id)!.push(im);
    if (!hit.length) unsorted.push(im);
  }
  return { byTheme, unsorted };
}

/** จำนวนรูปไม่ซ้ำของหลายหมวดรวมกัน (รูปเดียวอยู่ 2 หมวด = นับ 1) */
export function countImages(byTheme: Map<string, TrendImage[]>, themeIds: string[]): number {
  return new Set(themeIds.flatMap((id) => (byTheme.get(id) ?? []).map((x) => x.id))).size;
}

/** หมวดใหม่ของรูป = เอา remove ออกแล้วเพิ่ม add — หมวดอื่นที่รูปอยู่แล้วไม่หาย (ย้าย = remove หมวดนี้ + add หมวดใหม่) */
export function nextThemes(cur: string[], add: string[], remove: string[] = []): string[] {
  return [...new Set([...cur.filter((x) => !remove.includes(x)), ...add])];
}

/** ใส่หมวดลง ref_meta ของรูปหนึ่ง (ไม่แตะโน้ต/ลิงก์) */
export function withThemes(meta: TrendRefMeta, key: string, themes: string[]): TrendRefMeta {
  const info: TrendRefInfo = { ...meta[key] };
  if (themes.length) info.themes = themes; else delete info.themes;
  const out = { ...meta };
  if (Object.keys(info).length) out[key] = info; else delete out[key];
  return out;
}

/** คำค้น Pinterest ของหมวด: สูงสุด 20 คำ · คำละไม่เกิน 80 ตัวอักษร · ตัดช่องว่าง/คำซ้ำ (ไม่สนตัวพิมพ์เล็กใหญ่) — ใช้ตัวเดียวกันทั้งหน้าจอและ API */
export const SEARCH_TERM_MAX = 20;
export function cleanSearchTerms(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>(), out: string[] = [];
  for (const x of v) {
    const s = typeof x === "string" ? x.trim().replace(/\s+/g, " ").slice(0, 80).trim() : "";
    const k = s.toLowerCase();
    if (!s || seen.has(k)) continue;
    seen.add(k); out.push(s);
    if (out.length >= SEARCH_TERM_MAX) break;
  }
  return out;
}
export const pinterestSearchUrl = (term: string) => `https://www.pinterest.com/search/pins/?q=${encodeURIComponent(term)}`;
