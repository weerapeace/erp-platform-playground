/**
 * 🎨 ชุดสี "แม่สี → เฉดย่อย" — ของกลาง (ไม่มี import ฝั่งเซิร์ฟเวอร์ ใช้ได้ทั้ง API / หน้าจอ / เทสต์)
 *
 * ใช้กับตัวเลือกสี ColorFamilyPicker (components/color-picker/family-picker) — กดแม่สีแล้วกางเฉดย่อยให้เลือก
 * ชุด (set): hardware = สีอะไหล่ (โทนโลหะ) · edge = สีเพ้นท์ขอบ · general = สีทั่วไป
 * แอดมินแก้ชุดสีเองได้ที่ /admin/color-families → เก็บใน china_app_settings skey "color_families"
 *   { [set]: ColorFamily[] } · ชุดไหนยังไม่เคยแก้ = ใช้ค่าเริ่มต้นในไฟล์นี้
 * เริ่มใช้ 2026-12-10 (แผนวางผ้า: สีอะไหล่ + สีเพ้นท์ขอบ)
 */

export type ColorShade = { color: string; th: string; en: string };
export type ColorFamily = { key: string; label: string; shades: ColorShade[] };
/** ชื่อแม่สีภาษาอังกฤษ — ชื่อตั้งต้นมีคำแปล · ชื่อที่แอดมินตั้งเอง = ใช้ชื่ออังกฤษของเฉดกลาง (ไม่มีคำไทย = ชื่อเดิม) */
const FAMILY_EN: Record<string, string> = { "น้ำตาล": "Brown", "แดง": "Red", "ชมพู": "Pink", "ส้ม / เหลือง": "Orange / yellow", "เขียว": "Green", "น้ำเงิน": "Blue", "ม่วง": "Purple", "เทา / ดำ / ขาว": "Grey / black / white", "ทอง": "Gold", "ทองชมพู": "Rose gold", "เงิน": "Silver", "รมดำ": "Gunmetal", "ดำ": "Black", "ทองแดง": "Copper", "ทองเหลือง": "Brass" };
export const familyLabelEn = (f: ColorFamily): string => FAMILY_EN[f.label] ?? (/[ก-๙]/.test(f.label) ? f.shades[Math.floor(f.shades.length / 2)]?.en || f.label : f.label);
export type ColorFamilySet = "hardware" | "edge" | "general";
export type ColorFamilyMap = Record<ColorFamilySet, ColorFamily[]>;

export const COLOR_FAMILIES_KEY = "color_families";
export const COLOR_FAMILY_SETS: { key: ColorFamilySet; label: string; hint: string }[] = [
  { key: "hardware", label: "สีอะไหล่", hint: "หัวซิป · ห่วง · ตัวล็อก (โทนโลหะ)" },
  { key: "edge", label: "สีเพ้นท์ขอบ", hint: "ทาขอบหนัง / ขอบชิ้น" },
  { key: "general", label: "สีทั่วไป", hint: "สีพื้น / วัสดุ / อื่น ๆ" },
];
export const MAX_FAMILIES = 16;
export const MAX_SHADES = 16;

const s = (color: string, th: string, en: string): ColorShade => ({ color, th, en });
const f = (key: string, label: string, shades: ColorShade[]): ColorFamily => ({ key, label, shades });

const GENERAL: ColorFamily[] = [
  f("brown", "น้ำตาล", [s("#3b2314", "น้ำตาลเข้ม", "dark brown"), s("#5c3a21", "ช็อกโกแลต", "chocolate"), s("#8b5a2b", "คาราเมล", "caramel"), s("#a0522d", "อิฐ", "sienna"), s("#c19a6b", "แทน", "tan"), s("#d2b48c", "เบจ", "beige")]),
  f("red", "แดง", [s("#6d1a1f", "แดงเลือดหมู", "burgundy"), s("#8b0000", "แดงเข้ม", "dark red"), s("#b22222", "แดงอิฐ", "brick red"), s("#d32f2f", "แดงสด", "red"), s("#e57373", "แดงอ่อน", "light red")]),
  f("pink", "ชมพู", [s("#ad1457", "บานเย็น", "magenta"), s("#d81b60", "ชมพูเข้ม", "deep pink"), s("#f06292", "ชมพู", "pink"), s("#f8bbd0", "ชมพูอ่อน", "light pink"), s("#c7afaf", "ชมพูเทา", "dusty pink")]),
  f("orange", "ส้ม / เหลือง", [s("#e65100", "ส้มเข้ม", "dark orange"), s("#fb8c00", "ส้ม", "orange"), s("#f9a825", "มัสตาร์ด", "mustard"), s("#fdd835", "เหลือง", "yellow")]),
  f("green", "เขียว", [s("#1b5e20", "เขียวเข้ม", "dark green"), s("#556b2f", "เขียวขี้ม้า", "olive"), s("#2e7d32", "เขียว", "green"), s("#81c784", "เขียวอ่อน", "light green")]),
  f("blue", "น้ำเงิน", [s("#1f2a44", "กรมท่า", "navy"), s("#0d47a1", "น้ำเงิน", "blue"), s("#1976d2", "ฟ้าเข้ม", "royal blue"), s("#64b5f6", "ฟ้า", "sky blue")]),
  f("purple", "ม่วง", [s("#4a148c", "ม่วงเข้ม", "dark purple"), s("#7b1fa2", "ม่วง", "purple"), s("#ba68c8", "ม่วงอ่อน", "light purple"), s("#b39ddb", "ลาเวนเดอร์", "lavender")]),
  f("neutral", "เทา / ดำ / ขาว", [s("#1f1f1f", "ดำ", "black"), s("#424242", "เทาเข้ม", "dark grey"), s("#9e9e9e", "เทา", "grey"), s("#e0e0e0", "เทาอ่อน", "light grey"), s("#f1efe8", "ขาวครีม", "cream"), s("#ffffff", "ขาว", "white")]),
];

export const DEFAULT_COLOR_FAMILIES: ColorFamilyMap = {
  hardware: [
    f("gold", "ทอง", [s("#d4a72c", "ทอง", "gold"), s("#e6c35c", "ทองอ่อน", "light gold"), s("#b8860b", "ทองเข้ม", "dark gold"), s("#8a6d3b", "ทองเหลืองรมดำ", "antique brass")]),
    f("silver", "เงิน", [s("#c0c4c8", "เงิน", "silver"), s("#e5e4e2", "แพลทินัม", "platinum"), s("#8c8c8c", "เงินรมดำ", "antique silver"), s("#71797e", "กันเมทัล", "gunmetal")]),
    f("rose", "โรสโกลด์ / ทองแดง", [s("#d8a39d", "โรสโกลด์", "rose gold"), s("#b87333", "ทองแดง", "copper"), s("#996515", "บรอนซ์", "bronze")]),
    f("black", "ดำ", [s("#222222", "ดำเงา", "glossy black"), s("#2c2c2c", "ดำด้าน", "matte black")]),
  ],
  edge: GENERAL,
  general: GENERAL,
};

const HEX = /^#[0-9a-f]{6}$/i;
const txt = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** อ่านชุดสีแบบปลอดภัย · ชุดที่ไม่มี/เสีย = ค่าเริ่มต้น */
export function cleanColorFamilies(raw: unknown): ColorFamilyMap {
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const out = {} as ColorFamilyMap;
  for (const { key } of COLOR_FAMILY_SETS) {
    const list = cleanFamilyList(src[key]);
    out[key] = list ?? DEFAULT_COLOR_FAMILIES[key];
  }
  return out;
}

/** ชุดเดียว → null ถ้าไม่มีแม่สีที่ใช้ได้เลย */
export function cleanFamilyList(raw: unknown): ColorFamily[] | null {
  if (!Array.isArray(raw)) return null;
  const fams: ColorFamily[] = [];
  const keys = new Set<string>();
  for (const r of raw.slice(0, MAX_FAMILIES)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const label = txt(o.label, 40);
    if (!label) continue;
    let key = txt(o.key, 40) || `f${fams.length + 1}`;
    while (keys.has(key)) key = `${key}_`;
    const seen = new Set<string>();
    const shades: ColorShade[] = [];
    for (const x of Array.isArray(o.shades) ? o.shades.slice(0, MAX_SHADES) : []) {
      if (!x || typeof x !== "object") continue;
      const sx = x as Record<string, unknown>;
      const color = txt(sx.color, 7).toLowerCase();
      if (!HEX.test(color) || seen.has(color)) continue;
      seen.add(color);
      shades.push({ color, th: txt(sx.th, 40) || color, en: txt(sx.en, 40) || "custom" });
    }
    if (!shades.length) continue;
    keys.add(key);
    fams.push({ key, label, shades });
  }
  return fams.length ? fams : null;
}

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** แม่สีที่มีสีนี้ (ตรงเป๊ะ) หรือใกล้สุด — ใช้เปิดโทนของสีปัจจุบันให้อัตโนมัติ */
export function familyOfColor(fams: ColorFamily[], hex: string | null | undefined): { family: string | null; exact: boolean } {
  if (!hex || !HEX.test(hex)) return { family: null, exact: false };
  const h = hex.toLowerCase();
  for (const fm of fams) if (fm.shades.some((x) => x.color === h)) return { family: fm.key, exact: true };
  const [r, g, b] = rgb(h);
  let best: string | null = null, bd = Infinity;
  for (const fm of fams) for (const x of fm.shades) {
    const [r2, g2, b2] = rgb(x.color);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bd) { bd = d; best = fm.key; }
  }
  return { family: best, exact: false };
}

/** สีที่ใช้โชว์บนปุ่มแม่สี = เฉดกลาง */
export const familySwatch = (fm: ColorFamily) => fm.shades[Math.min(Math.floor(fm.shades.length / 2), fm.shades.length - 1)]?.color ?? "#999999";
