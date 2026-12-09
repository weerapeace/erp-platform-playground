/**
 * คลังฟอนต์แบบใหม่ (Vector Editor R-D) — ของกลาง ข้อมูลล้วน ใช้ได้ทั้ง browser/เซิร์ฟเวอร์
 *   ฟอนต์ 1 ตระกูล = หลายแถวใน gift_card_fonts (family เดียวกัน) แต่ละแถว = 1 น้ำหนัก/1 ไฟล์
 *   - FONT_TYPE_LIST / FONT_WEIGHTS          ป้ายภาษาไทยของประเภท 6 แบบ + ชื่อน้ำหนัก
 *   - styleFromName("Prompt-SemiBoldItalic") → { family: "Prompt", weight: 600, italic: true } (เดาจากชื่อไฟล์/ชื่อฟอนต์)
 *   - guessFontType(name)                    เดาประเภทจากชื่อ (แก้ได้ตอนอัป)
 *   - fontRowName(family, weight, italic)    ชื่อแถว เช่น "Kanit Bold" (Regular = ชื่อตระกูล) — Studio/การ์ดเห็นชื่อนี้เหมือนเดิม
 *   - groupFontFamilies(fonts)               รวมแถวเป็นตระกูล (เรียงน้ำหนัก)
 *   - FONT_SAMPLES                           ข้อความตัวอย่าง 5 แบบ (หรู · ชื่อคน · แบรนด์ · ตรวจวรรณยุกต์ · ตัวเลข)
 */
import { FONT_USES, type BrandFont, type FontLicense, type FontType, type FontUse } from "@/lib/creative-studio-type";

export const FONT_TYPE_LIST: { key: FontType; th: string; short: string }[] = [
  { key: "head", th: "มีหัว", short: "มีหัว" },
  { key: "modern", th: "ไม่มีหัว (โมเดิร์น)", short: "ไม่มีหัว (โมเดิร์น)" },
  { key: "hand", th: "ลายมือ", short: "ลายมือ" },
  { key: "script", th: "ตัวเขียน (Script)", short: "ตัวเขียน" },
  { key: "serif", th: "Serif อังกฤษ", short: "Serif" },
  { key: "display", th: "ประดิษฐ์ (Display)", short: "ประดิษฐ์" },
];
export const fontTypeLabel = (t: FontType | null | undefined) => FONT_TYPE_LIST.find((x) => x.key === t)?.th ?? "ยังไม่ระบุประเภท";

export const FONT_WEIGHTS: { w: number; label: string; th: string }[] = [
  { w: 100, label: "Thin", th: "บางสุด" }, { w: 200, label: "ExtraLight", th: "บางมาก" }, { w: 300, label: "Light", th: "บาง" },
  { w: 400, label: "Regular", th: "ปกติ" }, { w: 500, label: "Medium", th: "กลาง" }, { w: 600, label: "SemiBold", th: "ค่อนหนา" },
  { w: 700, label: "Bold", th: "หนา" }, { w: 800, label: "ExtraBold", th: "หนามาก" }, { w: 900, label: "Black", th: "หนาสุด" },
];
export const weightLabel = (w: number) => FONT_WEIGHTS.find((x) => x.w === w)?.label ?? String(w);
/** ป้ายน้ำหนักเต็ม เช่น "Bold Italic" */
export const styleLabel = (w: number, italic: boolean) => (italic ? (w === 400 ? "Italic" : `${weightLabel(w)} Italic`) : weightLabel(w));

// คำบอกน้ำหนักในชื่อไฟล์ (เรียงยาวก่อน กัน "Bold" กิน "ExtraBold")
const WEIGHT_WORDS: [RegExp, number][] = [
  [/extra[\s_-]?light|ultra[\s_-]?light/i, 200], [/semi[\s_-]?bold|demi[\s_-]?bold/i, 600], [/extra[\s_-]?bold|ultra[\s_-]?bold/i, 800],
  [/hairline|thin/i, 100], [/light/i, 300], [/medium/i, 500], [/black|heavy/i, 900], [/bold/i, 700], [/regular|normal|book|roman/i, 400],
];

/** เดาตระกูล/น้ำหนัก/ตัวเอียง จากชื่อไฟล์หรือชื่อฟอนต์ เช่น "Prompt-SemiBold.ttf" */
export function styleFromName(raw: string): { family: string; weight: number; italic: boolean } {
  let s = raw.replace(/\.(ttf|otf|woff2?|zip)$/i, "").replace(/\[[^\]]*\]/g, "").trim();
  const italic = /italic|oblique/i.test(s);
  let weight = 400;
  const parts = s.split(/[-_]/);
  // ส่วนท้ายหลังขีด = สไตล์ (Prompt-SemiBoldItalic) · ไม่มีขีด = ดูคำท้าย (Kanit Bold)
  const style = parts.length > 1 ? parts.slice(1).join(" ") : (s.match(/\s((?:extra|ultra|semi|demi)?\s?(?:thin|hairline|light|regular|normal|book|medium|bold|black|heavy)(?:\s?italic)?|italic|oblique)$/i)?.[1] ?? "");
  let matched = /italic|oblique/i.test(style);
  for (const [re, w] of WEIGHT_WORDS) if (re.test(style)) { weight = w; matched = true; break; }
  if (parts.length > 1) s = matched ? parts[0] : parts.join(" ");   // "TH-Sarabun" ไม่มีคำบอกน้ำหนัก = ชื่อเต็ม
  else if (style) s = s.slice(0, s.length - style.length);
  const family = s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim() || raw.trim();
  return { family: family.slice(0, 60), weight, italic };
}

/** ชื่อแถวในทะเบียน (Studio/การ์ดของขวัญเห็นชื่อนี้) */
export const fontRowName = (family: string, weight: number, italic: boolean) => {
  const st = styleLabel(weight, italic);
  return (st === "Regular" ? family : `${family} ${st}`).slice(0, 60);
};

const TYPE_HINTS: [RegExp, FontType][] = [
  [/script|charm|srisakdi|signature|callig|brush|ตัวเขียน|อาลักษณ์/i, "script"],
  [/hand|sriracha|mali|itim|kodchasan|marker|ลายมือ|pen\b/i, "hand"],
  [/looped|sarabun|noto serif thai|taviraj|trirong|pridi|maitree|fahkwang|angsana|cordia|browallia|มีหัว/i, "head"],
  [/playfair|garamond|times|serif|bodoni|didot|baskerville|cormorant|lora|merriweather/i, "serif"],
  [/display|deco|pattaya|chonburi|chakra|stencil|ประดิษฐ์|poster/i, "display"],
];
/** เดาประเภทจากชื่อ (แก้ได้ตอนอัป) · ไม่เจอคำบอก = ไม่มีหัว (โมเดิร์น) ถ้ามีไทย / Serif อังกฤษ ถ้าไม่มีไทยและชื่อบอก serif */
export function guessFontType(name: string): FontType {
  for (const [re, t] of TYPE_HINTS) if (re.test(name)) return t;
  return "modern";
}

export type FontFamily = {
  /** lower(family) — ใช้เป็นกุญแจ (ฟอนต์โปรด) */ key: string;
  name: string;
  weights: BrandFont[];
  /** น้ำหนักที่ใช้โชว์แถวหลัก (ใกล้ Regular ที่สุด ไม่เอียง) */ main: BrandFont;
  font_type: FontType | null;
  uses: FontUse[];
  license: FontLicense;
  /** ไทย + อังกฤษ / อังกฤษ / ไม่ทราบ */ lang: "th" | "en" | "unknown";
  old: boolean;
  by: string | null;
  created_at: string;
};
export const familyKey = (s: string) => s.trim().toLowerCase().slice(0, 80);

/** รวมแถวฟอนต์เป็นตระกูล — ค่าระดับตระกูล (ประเภท/หมวด/สิทธิ์) เอาจากแถวหลัก ถ้าไม่ตรงกัน */
export function groupFontFamilies(fonts: BrandFont[]): FontFamily[] {
  const map = new Map<string, BrandFont[]>();
  for (const f of fonts) {
    const k = familyKey(f.family || f.name);
    const l = map.get(k); if (l) l.push(f); else map.set(k, [f]);
  }
  return [...map.entries()].map(([key, list]) => {
    const weights = [...list].sort((a, b) => a.weight - b.weight || Number(a.italic) - Number(b.italic));
    const main = [...weights].sort((a, b) => Number(a.italic) - Number(b.italic) || Math.abs(a.weight - 400) - Math.abs(b.weight - 400))[0];
    const uses = FONT_USES.map((u) => u.key).filter((k) => weights.some((w) => w.uses.includes(k)));
    const thai = weights.some((w) => w.covers_thai === true), known = weights.some((w) => w.covers_thai != null);
    return {
      key, name: main.family || main.name, weights, main, font_type: main.font_type, uses, license: main.license,
      lang: thai ? "th" : known ? "en" : "unknown", old: weights.some((w) => w.thai_no_gpos === true),
      by: main.created_by_name, created_at: weights.reduce((m, w) => (w.created_at < m ? w.created_at : m), main.created_at),
    } satisfies FontFamily;
  }).sort((a, b) => a.name.localeCompare(b.name, "th"));
}

export const FONT_SAMPLES: { key: string; label: string; text: string }[] = [
  { key: "lux", label: "หรู", text: "ศิลปะแห่งความประณีต  The Art of Fine Craft" },
  { key: "name", label: "ชื่อคน", text: "คุณณัฐธิดา ศรีสุวรรณ์  Natthida S." },
  { key: "brand", label: "แบรนด์", text: "หนังแท้ทุกตะเข็บ  Genuine Leather" },
  { key: "tone", label: "ตรวจวรรณยุกต์", text: "กิ่ก้ก๊ก๋ ปั่นป้าน ฎีกา ฏุฏู ญ้า ฐิติ" },
  { key: "num", label: "ตัวเลข", text: "0123456789 ๐๑๒๓๔๕๖๗๘๙ No.12" },
];
export const FONT_GLYPH_SET = "กขฃคฅฆงจฉชซฌญฎฏ ่ ้ ๊ ๋ ิ ี ึ ื ุ ู ABCDEFG abcdefg 0123456789";
