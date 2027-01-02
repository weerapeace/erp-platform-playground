// ============================================================
// 🎨 ธีมประจำ (Creative Studio) — ธีมแบรนด์ + ธีมเทศกาล · กติกาบริสุทธิ์ ใช้ทั้ง API · หน้าเว็บ · มีเทสต์ (เจ้าของเลือกแบบ A + ข้อ 1–4 · 2027-01-01)
//   ธีม = สี 3 สี · ฟอนต์หัวเรื่อง/ลายมือ · ระยะตัวอักษร · โทนแสง 5 ค่า · คำประจำธีม · (เทศกาล) ช่วงวันที่
//   mergeTheme: เลือกแบรนด์ + เทศกาลพร้อมกัน → สี/โทน/คำของเทศกาล + ฟอนต์ของแบรนด์ (ปิดได้ที่ธีมเทศกาล font_from_brand)
//   โทนแสงในเว็บกับ Photoshop ใช้จุดเส้นโค้งชุดเดียวกัน (toneCurves) — แผงสร้างชั้นปรับ Curves + Hue/Saturation ในช่องรูป แก้ต่อได้
//   คู่มือ docs/studio-themes.md
// ============================================================
import { isUuid } from "@/lib/creative-studio";
import { curveAt, type CurvePt } from "@/lib/photo-fx";
import { cleanWords, type WordSet } from "@/lib/studio-tpl-words";
import { tr } from "@/lib/lang";

export const THEMES_TABLE = "studio_themes";
export type ThemeKind = "brand" | "festival";
/** font_id = ฟอนต์จากคลังฟอนต์ของทีม · ไม่มี = Google Fonts */
export type ThemeFont = { family: string; weight: number; font_id: string | null };
export type ThemeColors = { main: string; second: string; mid: string };
export type ToneKey = "bright" | "contrast" | "fade" | "sat" | "temp";
export type ThemeTone = Record<ToneKey, number>;
export const TONE_FIELDS: { key: ToneKey; th: string; en: string; min: number; max: number }[] = [
  { key: "bright", th: "สว่าง", en: "Brightness", min: -50, max: 50 }, { key: "contrast", th: "คอนทราสต์", en: "Contrast", min: -50, max: 50 },
  { key: "fade", th: "หมอกนุ่ม", en: "Soft haze", min: 0, max: 50 }, { key: "sat", th: "ความสดสี", en: "Saturation", min: -50, max: 50 },
  { key: "temp", th: "เย็น ↔ อุ่น", en: "Cool ↔ warm", min: -50, max: 50 },
];
export const NO_TONE: ThemeTone = { bright: 0, contrast: 0, fade: 0, sat: 0, temp: 0 };
export const SPACING = { min: -5, max: 30 };
export const MAX_THEME_WORDS = 12;
export type ThemeInput = {
  kind: ThemeKind; brand_id: string | null; name: string; name_en: string | null; colors: ThemeColors; font_head: ThemeFont; font_script: ThemeFont; spacing: number;
  tone: ThemeTone; words: WordSet[]; date_from: string | null; date_to: string | null; yearly: boolean; font_from_brand: boolean;
};
/** รหัสเทมเพลตที่ใส่ในเทศกาลได้ (รูป = code · ภาพขยับ = motion:<key>) */
export const TEMPLATE_CODE = /^[\w:-]{1,80}$/;
export const cleanTemplateCodes = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && TEMPLATE_CODE.test(x)))] : []);
export const withTemplate = (list: readonly string[], code: string, on: boolean): string[] => (on ? (list.includes(code) ? [...list] : [...list, code]) : list.filter((x) => x !== code));
export type StudioTheme = ThemeInput & { /** เทมเพลตที่อยู่ในเทศกาลนี้ */ template_codes: string[]; id: string; created_at: string; updated_at: string; deleted_at: string | null };
export const THEME_FIELDS = ["kind", "brand_id", "name", "name_en", "colors", "font_head", "font_script", "spacing", "tone", "words", "date_from", "date_to", "yearly", "font_from_brand"] as const;

const gf = (family: string, weight = 400): ThemeFont => ({ family, weight, font_id: null });
export const HEAD_FONTS: ThemeFont[] = [gf("Libre Caslon Display"), gf("Playfair Display"), gf("Bodoni Moda"), gf("Cinzel"), gf("DM Serif Display"), gf("Cormorant Garamond", 500), gf("Anton"), gf("Bebas Neue"), gf("Oswald", 600), gf("Poppins", 700), gf("Montserrat", 700), gf("Josefin Sans", 600)];
export const SCRIPT_FONTS: ThemeFont[] = [gf("Yellowtail"), gf("Pinyon Script"), gf("Great Vibes"), gf("Dancing Script", 600), gf("Pacifico"), gf("Caveat", 700), gf("Sacramento"), gf("Allura")];
export const googleCss = (fonts: ThemeFont[]): string | null => {
  const g = fonts.filter((f) => !f.font_id);
  return g.length ? `https://fonts.googleapis.com/css2?${g.map((f) => `family=${encodeURIComponent(f.family).replace(/%20/g, "+")}${f.weight === 400 ? "" : `:wght@${f.weight}`}`).join("&")}&display=swap` : null;
};
export const newTheme = (kind: ThemeKind): ThemeInput => ({
  kind, brand_id: null, name: "", name_en: null, colors: { main: "#4a12ff", second: "#1e293b", mid: "#ffffff" }, font_head: HEAD_FONTS[0], font_script: SCRIPT_FONTS[0], spacing: 0,
  tone: NO_TONE, words: [], date_from: null, date_to: null, yearly: true, font_from_brand: true,
});

const s = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");
const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : null);
const num = (v: unknown, lo: number, hi: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0; };
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
export function cleanFont(v: unknown): ThemeFont | null {
  const r = (v ?? {}) as Record<string, unknown>, family = s(r.family, 80);
  if (!family || /["\\;{}<>]/.test(family)) return null;
  return { family, weight: num(r.weight ?? 400, 100, 900) || 400, font_id: isUuid(r.font_id) ? r.font_id : null };
}
export const cleanTone = (v: unknown): ThemeTone => { const r = (v ?? {}) as Record<string, unknown>; return Object.fromEntries(TONE_FIELDS.map((f) => [f.key, num(r[f.key] ?? 0, f.min, f.max)])) as ThemeTone; };

/** ตรวจธีมทั้งใบก่อนบันทึก · ผิด = บอกเป็นภาษาคน */
export function cleanTheme(raw: Record<string, unknown>): { ok: true; theme: ThemeInput } | { ok: false; error: string } {
  const kind: ThemeKind = raw.kind === "festival" ? "festival" : "brand", name = s(raw.name, 60);
  if (!name) return { ok: false, error: tr("ใส่ชื่อธีมก่อน", "Name the theme first") };
  const c = (raw.colors ?? {}) as Record<string, unknown>, main = hex(c.main), second = hex(c.second), mid = hex(c.mid);
  if (!main || !second || !mid) return { ok: false, error: tr("เลือกสีให้ครบ 3 สี", "Pick all 3 colours") };
  const head = cleanFont(raw.font_head), script = cleanFont(raw.font_script);
  if (!head || !script) return { ok: false, error: tr("เลือกฟอนต์หัวเรื่องและฟอนต์ลายมือก่อน", "Pick the headline and handwriting fonts first") };
  const w = cleanWords(Array.isArray(raw.words) ? raw.words : []);
  if (!w.ok) return { ok: false, error: w.error };
  if (w.words.length > MAX_THEME_WORDS) return { ok: false, error: tr(`คำประจำธีมใส่ได้ไม่เกิน ${MAX_THEME_WORDS} สำนวน`, `A theme can have up to ${MAX_THEME_WORDS} phrases`) };
  const from = kind === "festival" && raw.date_from ? raw.date_from : null, to = kind === "festival" && raw.date_to ? raw.date_to : null, yearly = raw.yearly !== false;
  if ((from && !isDate(from)) || (to && !isDate(to))) return { ok: false, error: tr("วันที่ไม่ถูกต้อง", "The date is not valid") };
  if (!!from !== !!to) return { ok: false, error: tr("ใส่ทั้งวันเริ่มและวันจบ หรือเว้นว่างทั้งคู่", "Enter both start and end dates, or leave both empty") };
  if (from && to && (from as string) > (to as string)) return { ok: false, error: tr("วันจบต้องไม่มาก่อนวันเริ่ม", "The end date cannot be before the start date") };
  if (from && to && yearly && Date.parse(to as string) - Date.parse(from as string) > 364 * 864e5) return { ok: false, error: tr("ธีมที่วนทุกปีต้องยาวไม่เกิน 1 ปี", "A theme that repeats every year must be 1 year or shorter") };
  return { ok: true, theme: {
    kind, brand_id: kind === "brand" && isUuid(raw.brand_id) ? raw.brand_id : null, name, name_en: s(raw.name_en, 60) || null, colors: { main, second, mid }, font_head: head, font_script: script,
    spacing: num(raw.spacing ?? 0, SPACING.min, SPACING.max), tone: cleanTone(raw.tone), words: w.words, date_from: from as string | null, date_to: to as string | null, yearly, font_from_brand: raw.font_from_brand !== false,
  } };
}

// ─── ช่วงวันของเทศกาล ───
export type ThemeWhen = "now" | "soon" | "later" | "over" | "always";
/** วันที่ตามเวลาไทย YYYY-MM-DD */
export const bkkToday = (now = new Date()): string => new Date(now.getTime() + 7 * 36e5).toISOString().slice(0, 10);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
/** รอบที่กำลังอยู่หรือรอบถัดไป (วนทุกปี = เลื่อนปีให้เอง) · left = อีกกี่วันเริ่ม */
export function themeWhen(t: Pick<ThemeInput, "kind" | "date_from" | "date_to" | "yearly">, today: string): { when: ThemeWhen; from: string | null; to: string | null; left: number } {
  if (t.kind !== "festival" || !t.date_from || !t.date_to) return { when: "always", from: null, to: null, left: 0 };
  let from = t.date_from, to = t.date_to;
  if (t.yearly) {
    const shift = (d: string, n: number) => { const [y, m, dd] = d.split("-").map(Number), last = new Date(Date.UTC(y + n, m, 0)).getUTCDate(); return `${y + n}-${String(m).padStart(2, "0")}-${String(Math.min(dd, last)).padStart(2, "0")}`; };
    const base = Number(today.slice(0, 4)) - Number(t.date_from.slice(0, 4));
    for (const n of [base - 1, base, base + 1]) { from = shift(t.date_from, n); to = shift(t.date_to, n); if (to >= today) break; }
  }
  if (to < today) return { when: "over", from, to, left: 0 };
  const left = Math.max(0, days(today, from));
  return { when: left === 0 ? "now" : left <= 30 ? "soon" : "later", from, to, left };
}
const ORDER: Record<ThemeWhen, number> = { now: 0, soon: 1, always: 2, later: 3, over: 4 };
/** เทศกาลที่กำลังมาถึงขึ้นก่อน */
export function sortFestivals<T extends ThemeInput>(list: T[], today: string): T[] {
  return list.map((t) => ({ t, w: themeWhen(t, today) })).sort((a, b) => ORDER[a.w.when] - ORDER[b.w.when] || a.w.left - b.w.left || a.t.name.localeCompare(b.t.name, "th")).map((x) => x.t);
}

// ─── ธีมที่ใช้กับงาน ───
/** ค่าที่ใช้จริงของงาน 1 ชิ้น (เก็บเป็นสำเนาในงาน แก้ธีมทีหลังไม่กระทบงานเก่า) */
export type AppliedTheme = { brand_theme_id: string | null; festival_id: string | null; name: string; name_en: string; colors: ThemeColors; head: ThemeFont; script: ThemeFont; spacing: number; tone: ThemeTone };
export function mergeTheme(brand: StudioTheme | null, festival: StudioTheme | null): AppliedTheme | null {
  const base = festival ?? brand;
  if (!base) return null;
  const f = brand && festival && !festival.font_from_brand ? festival : brand ?? base, both = [festival, brand].filter((x): x is StudioTheme => !!x);
  return {
    brand_theme_id: brand?.id ?? null, festival_id: festival?.id ?? null, name: both.map((x) => x.name).join(" · "), name_en: both.map((x) => x.name_en || x.name).join(" · "),
    colors: base.colors, head: f.font_head, script: f.font_script, spacing: f.spacing, tone: base.tone,
  };
}
export const previewTheme = (t: ThemeInput): AppliedTheme => ({ brand_theme_id: null, festival_id: null, name: t.name, name_en: t.name_en || t.name, colors: t.colors, head: t.font_head, script: t.font_script, spacing: t.spacing, tone: t.tone });
export function appliedFrom(v: unknown): AppliedTheme | null {
  const r = (v ?? null) as Partial<AppliedTheme> | null;
  if (!r || typeof r !== "object" || !r.colors || !cleanFont(r.head) || !cleanFont(r.script)) return null;
  return { ...(r as AppliedTheme), tone: cleanTone(r.tone), brand_theme_id: r.brand_theme_id ?? null, festival_id: r.festival_id ?? null };
}

// ─── ช่องไหนใช้ฟอนต์/สีไหน (ต้องตรงกับ TP.theme ใน throw.jsx) ───
/** เมนูจิ๋ว ตัวเส้นประดับ และอักษรจีน คงฟอนต์ของแบบไว้ */
export const fontRole = (layer: string, font: string): "head" | "script" | null =>
  /เมนู|ตัวเส้น|จีน/.test(layer) ? null : /คำกลาง|ลายมือ/.test(layer) || /script|yellowtail|vibes|caveat|pacifico|allura|sacramento|brush|hand/i.test(font) ? "script" : "head";
export const colorRole = (layer: string): keyof ThemeColors | null =>
  /คำกลาง/.test(layer) ? "mid" : !/\{สีหลัก\}/.test(layer) ? null : /^\[ข้อความ\]/.test(layer) && !/หัวเรื่อง/.test(layer) ? "second" : "main";

/** ตัวหนังสือที่ชื่อมี {ตัดพื้น}: ฉากเข้ม = ทองอ่อน · ฉากสว่าง = แดงเข้ม (ต้องตรงกับ ink ใน throw.jsx) */
export const INK_LIGHT = "#f7ddb0", INK_DARK = "#8e1016";
export const sceneInk = (hex: string): string => {
  const n = parseInt(hex.replace("#", ""), 16);
  return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 140 ? INK_DARK : INK_LIGHT;
};

// ─── โทนแสง ───
const XS = [0, 32, 64, 96, 128, 160, 192, 224, 255];
/** จุดเส้นโค้งของช่องแดง/เขียว/น้ำเงิน — เว็บและ Photoshop ใช้ชุดนี้ชุดเดียว */
export function toneCurves(t: ThemeTone): { r: CurvePt[]; g: CurvePt[]; b: CurvePt[] } {
  const at = (x: number, warm: number) => {
    let y = Math.pow(x / 255, Math.pow(2, -t.bright / 50));
    const c = t.contrast / 50, soft = y * y * (3 - 2 * y);
    y = c >= 0 ? y + (soft - y) * c : y + (0.5 - y) * -c * 0.4;
    y += (t.temp / 50) * warm * 4 * y * (1 - y);
    const f = t.fade / 50;
    return Math.round(Math.min(1, Math.max(0, f * 0.22 + y * (1 - f * 0.26))) * 255);
  };
  const line = (w: number): CurvePt[] => XS.map((x) => [x, at(x, w)]);
  return { r: line(0.09), g: line(0.012), b: line(-0.09) };
}
export const hasTone = (t: ThemeTone) => TONE_FIELDS.some((f) => t[f.key] !== 0);
export function applyTone(px: Uint8ClampedArray, t: ThemeTone): void {
  if (!hasTone(t)) return;
  const c = toneCurves(t), tab = [c.r, c.g, c.b].map((p) => Uint8ClampedArray.from({ length: 256 }, (_, x) => curveAt(p, x))), k = 1 + t.sat / 50 * (t.sat < 0 ? 0.9 : 0.8);
  for (let i = 0; i < px.length; i += 4) {
    const r = tab[0][px[i]], g = tab[1][px[i + 1]], b = tab[2][px[i + 2]];
    if (k === 1) { px[i] = r; px[i + 1] = g; px[i + 2] = b; continue; }
    const l = (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
    px[i] = l + (r - l) * k; px[i + 1] = l + (g - l) * k; px[i + 2] = l + (b - l) * k;
  }
}
/** เดาโทนแสงจากรูปต้นแบบ (พิกเซล RGBA) — จุดตั้งต้นให้ปรับต่อ ไม่ใช่ค่าเป๊ะ */
export function toneFromPixels(px: ArrayLike<number>): ThemeTone {
  const lum: number[] = []; let sat = 0, warm = 0, nw = 0;
  for (let i = 0; i + 3 < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const r = px[i], g = px[i + 1], b = px[i + 2], hi = Math.max(r, g, b), lo = Math.min(r, g, b);
    lum.push(0.299 * r + 0.587 * g + 0.114 * b); sat += hi ? (hi - lo) / hi : 0;
    if (hi - lo < 70 && hi > 40) { warm += r - b; nw++; }
  }
  if (!lum.length) return { ...NO_TONE };
  lum.sort((a, b) => a - b);
  const q = (p: number) => lum[Math.min(lum.length - 1, Math.floor(p * lum.length))], mean = lum.reduce((a, b) => a + b, 0) / lum.length, clip = (v: number, m: number) => Math.round(Math.min(m, Math.max(-m, v)));
  return { bright: clip((mean - 128) / 4, 25), contrast: clip((q(0.9) - q(0.1) - 150) / 4, 25), fade: Math.round(Math.min(40, Math.max(0, (q(0.02) - 12) * 0.8))), sat: clip((sat / lum.length - 0.35) * 60, 25), temp: nw ? clip((warm / nw - 8) / 1.2, 40) : 0 };
}
/** สี 3 ช่องจากสีหลักของรูป: สด = สีหลัก · เข้มสุด = สีรอง · คำกลาง = ขาวหรือสีอ่อน */
export function colorsFromPalette(list: string[]): ThemeColors {
  const info = list.filter((h) => hex(h)).map((h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hi = Math.max(r, g, b), lo = Math.min(r, g, b); return { h: h.toLowerCase(), sat: hi ? (hi - lo) / hi : 0, l: (0.299 * r + 0.587 * g + 0.114 * b) / 255 }; });
  const d = newTheme("brand").colors;
  if (!info.length) return d;
  const vivid = [...info].sort((a, b) => b.sat * (1 - Math.abs(b.l - 0.45)) - a.sat * (1 - Math.abs(a.l - 0.45)))[0], dark = [...info].filter((x) => x !== vivid && x.l < 0.45).sort((a, b) => a.l - b.l)[0], pale = info.filter((x) => x.l > 0.8).sort((a, b) => b.l - a.l)[0];
  return { main: vivid.h, second: dark?.h ?? d.second, mid: pale?.h ?? d.mid };
}
