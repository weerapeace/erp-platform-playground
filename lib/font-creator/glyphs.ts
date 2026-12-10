/**
 * สร้างฟอนต์เอง — ชุดตัวอักษร · ชนิดตัว (ใช้จัดตำแหน่ง) · เส้นอ้างอิง · ตัวสร้าง prompt ChatGPT (pure ใช้ได้ทั้งหน้าจอ/API/เทสต์)
 *   ข้อความ prompt ตรงกับแบบที่เจ้าของอนุมัติ (docs/vector-editor/design/FontCreator.dc.html)
 *   ใช้ที่: app/design/vector/font-creator/* · lib/font-creator/* · app/api/font-creator/*
 */

export type SetKey = "thc" | "thv" | "tht" | "thn" | "up" | "lo" | "num" | "sym";
export type GlyphSet = { key: SetKey; th: string; chars: string; lang: "th" | "en" };

/** ชุดตัวอักษร (เรียงตามแบบ) · สระเพิ่ม ั (ไม้หันอากาศ) เพราะพิมพ์ไทยขาดไม่ได้ */
export const GLYPH_SETS: GlyphSet[] = [
  { key: "thc", th: "พยัญชนะไทย", chars: "กขฃคฅฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ", lang: "th" },
  { key: "thv", th: "สระ", chars: "ะัาำิีึืุูเแโใไๅ", lang: "th" },
  { key: "tht", th: "วรรณยุกต์ + เครื่องหมาย", chars: "่้๊๋็์ๆฯ", lang: "th" },
  { key: "thn", th: "ตัวเลขไทย", chars: "๐๑๒๓๔๕๖๗๘๙", lang: "th" },
  { key: "up", th: "A–Z", chars: "ABCDEFGHIJKLMNOPQRSTUVWXYZ", lang: "en" },
  { key: "lo", th: "a–z", chars: "abcdefghijklmnopqrstuvwxyz", lang: "en" },
  { key: "num", th: "0–9", chars: "0123456789", lang: "en" },
  { key: "sym", th: "เครื่องหมาย", chars: ".,:;!?&@#%+-()/", lang: "en" },
];
export const SET_KEYS = GLYPH_SETS.map((s) => s.key);
export const setOf = (k: string) => GLYPH_SETS.find((s) => s.key === k) ?? null;
export const cleanSets = (v: unknown): SetKey[] => (Array.isArray(v) ? SET_KEYS.filter((k) => v.includes(k)) : []);

export type GlyphItem = { ch: string; set: SetKey; lang: "th" | "en" };
/** ตัวอักษรทั้งหมด เรียงตามชุด */
export const ALL_GLYPHS: GlyphItem[] = GLYPH_SETS.flatMap((s) => Array.from(s.chars).map((ch) => ({ ch, set: s.key, lang: s.lang })));
export const ALL_CHARS = new Set(ALL_GLYPHS.map((g) => g.ch));
export const isKnownChar = (ch: unknown): ch is string => typeof ch === "string" && ALL_CHARS.has(ch);
export const glyphsOfSets = (sets: readonly string[]) => ALL_GLYPHS.filter((g) => sets.includes(g.set));

/** รหัส U+0E01 */
export const uniCode = (ch: string) => "U+" + (ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");

// ── สถานะ ──
export type GlyphStatus = 0 | 1 | 2 | 3;
export const STATUS_LABEL = ["ว่าง", "ร่าง AI", "แปลงเป็นเส้นแล้ว", "อนุมัติ"] as const;
export const STATUS_DOT = ["#D8D7D2", "#E0A526", "#3F72D8", "#2E7D4F"] as const;

// ── เส้นอ้างอิง (หน่วยฟอนต์ 1000/em · เส้นฐาน 0 · y ขึ้น) ──
export const UPM = 1000;
export const METRICS = {
  baseline: 0,
  xHeight: 500,          // ความสูงตัวไทย / ตัวเล็กอังกฤษ ~ (ใช้ 500 ทั้งคู่ให้เข้ากัน)
  capHeight: 700,        // ตัวใหญ่อังกฤษ · ตัวเลข · ไทยตัวสูง (ป ฝ ฟ ฬ โ ใ ไ)
  aboveBase: 540,        // ก้นสระบน (ิ ี ึ ื ั ็ ํ)
  toneBase: 700,         // ก้นวรรณยุกต์ (่ ้ ๊ ๋ ์) — ยกสูงกันชนสระบน
  top: 880,              // เส้นบนสุด
  belowTop: -40,         // หัวสระล่าง (ุ ู)
  bottom: -260,          // เส้นล่างสุด
  ascender: 920, descender: -300,
  sideBearing: 40,       // ระยะซ้าย/ขวาเริ่มต้น
  markCenter: -280,      // จุดกึ่งกลางเครื่องหมายบน/ล่าง (ซ้อนกับตัวก่อนหน้า · ความกว้างตัวไทยเฉลี่ย ~560)
  spaceAdvance: 260,
} as const;

/**
 * ชนิดตัว = วิธีวางลงกล่องอัตโนมัติ
 *   base   ก้นวางบนเส้นฐาน · ใช้คิดสเกล (สูงควร = h)
 *   desc   หัวชิดเส้น top (หางลงใต้เส้นฐาน) เช่น ฎ ฏ ญ ฐ g p q y ,
 *   above  เครื่องหมายบน (ไม่กินที่) ก้นที่ y · below = เครื่องหมายล่าง หัวที่ y
 *   mid    กึ่งกลางที่ y เช่น + - ( ) /
 */
export type GlyphClass =
  | { kind: "base"; h?: number }
  | { kind: "desc"; top: number }
  | { kind: "above"; y: number }
  | { kind: "below"; y: number }
  | { kind: "mid"; y: number };

const THAI_ASC = "ปฝฟฬ";
const THAI_DESC = "ฎฏญฐ";
const LATIN_ASC = "bdfhkl";
const LATIN_DESC = "gpqy";

export function glyphClass(ch: string): GlyphClass {
  const M = METRICS;
  if ("ิีึืั็ํ".includes(ch)) return { kind: "above", y: M.aboveBase };
  if ("่้๊๋์".includes(ch)) return { kind: "above", y: M.toneBase };
  if ("ฺุู".includes(ch)) return { kind: "below", y: M.belowTop };
  if (THAI_DESC.includes(ch)) return { kind: "desc", top: M.xHeight };
  if (ch === "ๅ") return { kind: "desc", top: M.xHeight };
  if (THAI_ASC.includes(ch) || "โใไ".includes(ch)) return { kind: "base" };
  if (ch === "ำ") return { kind: "base" };
  if (/[ก-ฮ]/.test(ch)) return { kind: "base", h: M.xHeight };
  if (/[๐-๙]/.test(ch)) return { kind: "base", h: M.xHeight };
  if ("ะาเแๆฯ".includes(ch)) return { kind: "base" };
  if (/[A-Z0-9]/.test(ch)) return { kind: "base", h: M.capHeight };
  if (LATIN_DESC.includes(ch)) return { kind: "desc", top: M.xHeight };
  if (ch === "j") return { kind: "desc", top: M.capHeight - 40 };
  if (LATIN_ASC.includes(ch)) return { kind: "base", h: M.capHeight };
  if (ch === "i" || ch === "t") return { kind: "base" };
  if (/[a-z]/.test(ch)) return { kind: "base", h: M.xHeight };
  if (ch === ",") return { kind: "desc", top: 90 };
  if (ch === ";") return { kind: "desc", top: M.xHeight - 60 };
  if ("+-".includes(ch)) return { kind: "mid", y: 300 };
  if ("()/".includes(ch)) return { kind: "mid", y: 290 };
  return { kind: "base" };
}
/** เครื่องหมายที่ไม่กินที่ (วางซ้อนตัวก่อนหน้า) */
export const isMark = (ch: string) => { const k = glyphClass(ch).kind; return k === "above" || k === "below"; };
/** ตัวที่ใน prompt ต้องเขียนพร้อม ◌ (สระบน/ล่าง · วรรณยุกต์) — ตรงกับแบบ */
export const PROMPT_MARKS = "่้๊๋็์ิีึืุูั";

// ── สไตล์ ──
export type StyleTag = { key: string; th: string; en: string };
export const STYLE_TAGS: StyleTag[] = [
  { key: "head", th: "มีหัว", en: "Thai letters have small round head loops" },
  { key: "loopless", th: "ไม่มีหัว", en: "modern loopless Thai letterforms" },
  { key: "serif", th: "Serif", en: "classic serif details" },
  { key: "sans", th: "Sans", en: "clean sans-serif construction" },
  { key: "contrast", th: "เส้นหนาบางชัด", en: "clear thick-thin stroke contrast" },
  { key: "mono", th: "เส้นหนาเท่ากัน", en: "even monoline strokes" },
  { key: "pointed", th: "ปลายแหลม", en: "slightly pointed stroke ends" },
  { key: "round", th: "ปลายมน", en: "rounded stroke ends" },
  { key: "script", th: "ลายมือ", en: "handwritten script feel" },
  { key: "luxury", th: "หรู", en: "elegant classic luxury lettering" },
  { key: "leather", th: "งานสลักหนัง", en: "suitable for leather engraving" },
];
export const WEIGHTS: { w: number; th: string; en: string }[] = [
  { w: 300, th: "Light 300", en: "light weight" }, { w: 400, th: "Regular 400", en: "regular weight" },
  { w: 500, th: "Medium 500", en: "medium weight" }, { w: 600, th: "SemiBold 600", en: "semi-bold weight" },
  { w: 700, th: "Bold 700", en: "bold weight" },
];
export const weightLabel = (w: number) => WEIGHTS.find((x) => x.w === w)?.th ?? `${w}`;
export const weightName = (w: number) => (WEIGHTS.find((x) => x.w === w)?.th ?? "Regular 400").split(" ")[0];

/** สไตล์ภาษาอังกฤษในprompt: ที่เขียนเอง → ไม่งั้นต่อจากแท็ก */
export function styleSentence(p: { style_prompt?: string | null; style_tags?: readonly string[] | null; weight?: number | null }): string {
  const own = (p.style_prompt ?? "").trim();
  if (own) return own.endsWith(".") ? own : own + ".";
  const parts = (p.style_tags ?? []).map((k) => STYLE_TAGS.find((t) => t.key === k)?.en).filter(Boolean) as string[];
  const w = WEIGHTS.find((x) => x.w === (p.weight ?? 400))?.en;
  if (w) parts.push(w);
  if (!parts.length) return "Clean, legible display lettering.";
  const s = parts.join("; ");
  return s.charAt(0).toUpperCase() + s.slice(1) + ".";
}

// ── prompt ทั้งแผ่น (ตรงกับแบบ) ──
export const PER_IMAGE_CHOICES = [12, 24, 36] as const;
export const gridCols = (n: number) => (n <= 12 ? 4 : 6);
export const gridRows = (n: number) => Math.max(1, Math.ceil(n / gridCols(n)));
export function chunk<T>(list: readonly T[], per: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += per) out.push(list.slice(i, i + per));
  return out;
}

export function sheetPrompt(chars: readonly string[], style: string): string {
  if (!chars.length) return "";
  const cols = gridCols(chars.length), rows = gridRows(chars.length);
  const hasTh = chars.some((c) => /[฀-๿]/.test(c));
  const hasMark = chars.some((c) => PROMPT_MARKS.includes(c));
  const listTxt = chars.map((c, i) => `${i + 1}=${PROMPT_MARKS.includes(c) ? "◌" + c : c}`).join("  ");
  return [
    "Create a font design specimen sheet.",
    "",
    `Layout: a grid of ${cols} columns x ${rows} rows on a pure white background, thin light-grey lines between cells. Exactly one character per cell, in this exact order, left to right, top to bottom:`,
    listTxt,
    "",
    `Style (keep identical for every character): ${style}`,
    "",
    "Rules:",
    "- Solid pure black glyphs only. No outline, no shadow, no gradient, no texture, no decoration.",
    "- Same stroke weight, same baseline and same letter height in every cell.",
    "- Center each glyph in its cell, leave about 15% empty margin around it.",
    hasTh ? "- These are Thai script characters. Draw the exact Thai letterform shown; do not replace it with a similar-looking letter." : null,
    hasMark ? "- Characters shown with ◌ are Thai vowel or tone marks. Draw ONLY the mark (not the dotted circle), placed where it would sit above or below a letter." : null,
    "- Do not add labels, numbers, captions or any extra characters.",
    "- Square image, high resolution.",
  ].filter((l): l is string => l !== null).join("\n");
}

/** prompt ตัวเดียว (คัดลอกไป ChatGPT / ส่ง AI ในแอป) */
export function singlePrompt(ch: string, style: string): string {
  const shown = PROMPT_MARKS.includes(ch) ? "◌" + ch : ch;
  const markRule = PROMPT_MARKS.includes(ch) ? " This is a Thai vowel or tone mark: draw ONLY the mark (not the dotted circle)." : "";
  const thRule = /[฀-๿]/.test(ch) ? " Draw the exact Thai letterform; do not replace it with a similar-looking letter." : "";
  return `Draw a single character "${shown}" as a font glyph. ${style} Solid black on pure white, centered, no outline, no shadow, no text, square image.${thRule}${markRule}`;
}

// ── ขั้นตอนทำฟอนต์ (แถบ 4 ขั้นใต้หัวหน้า) ──
export const FONT_STEPS = [
  { n: 1, th: "สร้าง prompt", short: "prompt" },
  { n: 2, th: "วางรูปจาก ChatGPT", short: "วางรูป" },
  { n: 3, th: "ตรวจ / จัดทีละตัว", short: "ตรวจ" },
  { n: 4, th: "อนุมัติ / ส่งออก", short: "ส่งออก" },
] as const;
/**
 * ขั้นที่กำลังทำ — ดูจากสถานะตัวอักษรในชุดที่เลือก
 *   มีร่าง/แปลงแล้วที่ยังไม่อนุมัติ = 3 · อนุมัติครบ = 4 · ที่เหลือ: เพิ่งคัดลอก prompt (ยังไม่ได้วางรูป) = 2 ไม่งั้น 1
 */
export function fontStep(statuses: readonly number[], promptPending: boolean): 1 | 2 | 3 | 4 {
  if (statuses.some((s) => s === 1 || s === 2)) return 3;
  if (statuses.length > 0 && statuses.every((s) => s === 3)) return 4;
  return promptPending ? 2 : 1;
}
