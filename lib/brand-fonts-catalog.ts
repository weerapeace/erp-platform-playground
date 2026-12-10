/**
 * คลังฟอนต์ฟรี Google Fonts ภาษาไทย (ของกลาง · ข้อมูลล้วน) — Creative Studio รอบ 8
 *   ไฟล์มาจาก github.com/google/fonts (สัญญา OFL = ใช้ขายได้ ฝังในงานได้ · ห้ามขายตัวฟอนต์เอง)
 *   เพิ่มเข้าทะเบียนฟอนต์แบรนด์ (gift_card_fonts) ผ่าน POST /api/studio/fonts/google → ใช้บนผืนผ้าใบ + ดาวน์โหลดลงคอม + ชื่อ Photoshop ตั้งให้เอง
 *   ตรวจรายชื่อไฟล์จริงแล้ว 2026-12-04 (ofl/<dir>/<ไฟล์>.ttf)
 */
export type FontGroup = "modern" | "read" | "formal" | "fun" | "script";
export type GoogleFont = { dir: string; family: string; th: string; group: FontGroup; weights: string[]; variable?: string };

export const FONT_GROUP_LABEL: Record<FontGroup, { th: string; en: string }> = {
  modern: { th: "ทันสมัย", en: "Modern" }, read: { th: "อ่านง่าย", en: "Readable" }, formal: { th: "มีหัว / หรู", en: "Formal" },
  fun: { th: "น่ารัก / สนุก", en: "Fun" }, script: { th: "ลายมือ", en: "Script" },
};

export const GOOGLE_THAI_FONTS: GoogleFont[] = [
  { dir: "kanit", family: "Kanit", th: "คณิต", group: "modern", weights: ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold", "ExtraBold", "Black"] },
  { dir: "prompt", family: "Prompt", th: "พร้อมท์", group: "modern", weights: ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold", "ExtraBold", "Black"] },
  { dir: "sarabun", family: "Sarabun", th: "สารบรรณ", group: "read", weights: ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold", "ExtraBold"] },
  { dir: "mitr", family: "Mitr", th: "มิตร", group: "modern", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "itim", family: "Itim", th: "ไอติม", group: "fun", weights: ["Regular"] },
  { dir: "chakrapetch", family: "Chakra Petch", th: "จักรเพชร", group: "modern", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "baijamjuree", family: "Bai Jamjuree", th: "ใบจามจุรี", group: "modern", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "notosansthai", family: "Noto Sans Thai", th: "โนโต้ แซนส์", group: "read", variable: "NotoSansThai[wdth,wght].ttf", weights: ["Regular"] },
  { dir: "ibmplexsansthai", family: "IBM Plex Sans Thai", th: "ไอบีเอ็ม เพล็กซ์", group: "read", weights: ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "anuphan", family: "Anuphan", th: "อนุพันธ์", group: "read", variable: "Anuphan[wght].ttf", weights: ["Regular"] },
  { dir: "mali", family: "Mali", th: "มะลิ", group: "fun", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "pridi", family: "Pridi", th: "ปรีดี", group: "formal", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "taviraj", family: "Taviraj", th: "ทวิราช", group: "formal", weights: ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold", "ExtraBold", "Black"] },
  { dir: "trirong", family: "Trirong", th: "ตรีรงค์", group: "formal", weights: ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold", "ExtraBold", "Black"] },
  { dir: "athiti", family: "Athiti", th: "อธิติ", group: "modern", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "krub", family: "Krub", th: "ครับ", group: "modern", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "k2d", family: "K2D", th: "เคทูดี", group: "modern", weights: ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold", "ExtraBold"] },
  { dir: "niramit", family: "Niramit", th: "นิรมิต", group: "read", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "charm", family: "Charm", th: "ชาร์ม", group: "script", weights: ["Regular", "Bold"] },
  { dir: "charmonman", family: "Charmonman", th: "ชาร์มมนแมน", group: "script", weights: ["Regular", "Bold"] },
  { dir: "srisakdi", family: "Srisakdi", th: "ศรีศักดิ์", group: "script", weights: ["Regular", "Bold"] },
  { dir: "fahkwang", family: "Fahkwang", th: "ฟ้าขวาง", group: "formal", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "kodchasan", family: "Kodchasan", th: "กชสาร", group: "fun", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "koho", family: "KoHo", th: "โคโฮ", group: "modern", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "thasadith", family: "Thasadith", th: "ทัศดิษฐ์", group: "read", weights: ["Regular", "Bold"] },
  { dir: "sriracha", family: "Sriracha", th: "ศรีราชา", group: "fun", weights: ["Regular"] },
  { dir: "pattaya", family: "Pattaya", th: "พัทยา", group: "fun", weights: ["Regular"] },
  { dir: "chonburi", family: "Chonburi", th: "ชลบุรี", group: "fun", weights: ["Regular"] },
  { dir: "maitree", family: "Maitree", th: "ไมตรี", group: "formal", weights: ["ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
  { dir: "notoserifthai", family: "Noto Serif Thai", th: "โนโต้ เซริฟ", group: "formal", variable: "NotoSerifThai[wdth,wght].ttf", weights: ["Regular"] },
  { dir: "notosansthailooped", family: "Noto Sans Thai Looped", th: "โนโต้ มีหัว", group: "read", variable: "NotoSansThaiLooped[wdth,wght].ttf", weights: ["Regular"] },
  { dir: "ibmplexsansthailooped", family: "IBM Plex Sans Thai Looped", th: "ไอบีเอ็ม เพล็กซ์ มีหัว", group: "read", weights: ["Thin", "ExtraLight", "Light", "Regular", "Medium", "SemiBold", "Bold"] },
];

export const GOOGLE_FONT_LICENSE_NOTE = "Google Fonts · OFL (ใช้ขายได้)";
const RAW = "https://raw.githubusercontent.com/google/fonts/main/ofl";

/** ฟอนต์อังกฤษที่ทีมใช้บ่อย (ไม่โชว์ในรายการฟอนต์ไทยของ Creative Studio · ใช้ในชุด "ฟอนต์ที่ทีมใช้บ่อย") */
export const GOOGLE_EXTRA_FONTS: GoogleFont[] = [
  { dir: "playfairdisplay", family: "Playfair Display", th: "เพลย์แฟร์", group: "formal", variable: "PlayfairDisplay[wght].ttf", weights: ["Regular"] },
  // เจ้าของเลือก 2026-12-10 (ตัวอังกฤษสำหรับงานสลัก/ปัก)
  { dir: "greatvibes", family: "Great Vibes", th: "เกรทไวบ์ส", group: "script", weights: ["Regular"] },
  { dir: "dancingscript", family: "Dancing Script", th: "แดนซิ่ง สคริปต์", group: "script", variable: "DancingScript[wght].ttf", weights: ["Regular"] },
  { dir: "cinzel", family: "Cinzel", th: "ซินเซล", group: "formal", variable: "Cinzel[wght].ttf", weights: ["Regular"] },
  { dir: "bebasneue", family: "Bebas Neue", th: "บีบาส นีว", group: "modern", weights: ["Regular"] },
  { dir: "montserrat", family: "Montserrat", th: "มอนต์เซอร์รัต", group: "modern", variable: "Montserrat[wght].ttf", weights: ["Regular"] },
];

export const findGoogleFont = (dir: string) => GOOGLE_THAI_FONTS.find((f) => f.dir === dir) ?? GOOGLE_EXTRA_FONTS.find((f) => f.dir === dir) ?? null;

/**
 * ชุด "นำเข้าฟอนต์ที่ทีมใช้บ่อย" (คลังฟอนต์ Vector Editor · แอดมิน) — ทุกน้ำหนักที่มี · ใบอนุญาต OFL ใส่ให้เอง
 *   type = ประเภทในคลัง (lib/font-family) · uses = ใช้กับ สลัก/ปัก/พิมพ์ (แก้ทีหลังได้ในคลัง)
 */
export const TEAM_FONT_SET: { dir: string; type: "head" | "modern" | "hand" | "script" | "serif" | "display"; uses: ("engrave" | "embroider" | "print")[]; weights?: string[] }[] = [
  { dir: "sarabun", type: "modern", uses: ["print", "engrave"] },
  { dir: "kanit", type: "head", uses: ["print", "embroider", "engrave"] },
  { dir: "prompt", type: "modern", uses: ["print", "embroider", "engrave"] },
  { dir: "notosansthai", type: "modern", uses: ["print"] },
  { dir: "notoserifthai", type: "serif", uses: ["print"] },
  { dir: "chakrapetch", type: "display", uses: ["print", "engrave"] },
  { dir: "charm", type: "script", uses: ["print", "embroider", "engrave"] },
  { dir: "mitr", type: "head", uses: ["print", "embroider"] },
  { dir: "baijamjuree", type: "modern", uses: ["print", "engrave"] },
  { dir: "playfairdisplay", type: "serif", uses: ["print", "engrave"] },
  // ── เจ้าของเลือก 2026-12-10 (ฟอนต์ฟรีใช้ขายได้ 28 ตระกูล) · นำเข้าแค่ปกติ + หนา (เพิ่มน้ำหนักอื่นทีหลังที่ "เพิ่มจาก Google Fonts" ใน Creative Studio)
  { dir: "anuphan", type: "modern", uses: ["print"] },
  { dir: "ibmplexsansthai", type: "modern", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "ibmplexsansthailooped", type: "modern", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "notosansthailooped", type: "modern", uses: ["print"] },
  { dir: "athiti", type: "modern", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "k2d", type: "modern", uses: ["print", "embroider"], weights: ["Regular", "Bold"] },
  { dir: "krub", type: "modern", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "niramit", type: "modern", uses: ["print"], weights: ["Regular", "Bold"] },
  { dir: "taviraj", type: "serif", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "trirong", type: "serif", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "pridi", type: "serif", uses: ["print"], weights: ["Regular", "Bold"] },
  { dir: "maitree", type: "serif", uses: ["print"], weights: ["Regular", "Bold"] },
  { dir: "chonburi", type: "display", uses: ["print", "embroider"] },
  { dir: "pattaya", type: "display", uses: ["print", "embroider"] },
  { dir: "kodchasan", type: "display", uses: ["print", "embroider"], weights: ["Regular", "Bold"] },
  { dir: "fahkwang", type: "head", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "koho", type: "modern", uses: ["print"], weights: ["Regular", "Bold"] },
  { dir: "thasadith", type: "modern", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "sriracha", type: "hand", uses: ["print", "embroider", "engrave"] },
  { dir: "itim", type: "hand", uses: ["print", "embroider"] },
  { dir: "mali", type: "hand", uses: ["print", "embroider"], weights: ["Regular", "Bold"] },
  { dir: "charmonman", type: "script", uses: ["print", "engrave", "embroider"], weights: ["Regular", "Bold"] },
  { dir: "srisakdi", type: "script", uses: ["print", "engrave"], weights: ["Regular", "Bold"] },
  { dir: "greatvibes", type: "script", uses: ["engrave", "embroider", "print"] },
  { dir: "dancingscript", type: "script", uses: ["engrave", "embroider", "print"] },
  { dir: "cinzel", type: "serif", uses: ["engrave", "print"] },
  { dir: "bebasneue", type: "display", uses: ["print", "embroider"] },
  { dir: "montserrat", type: "modern", uses: ["print", "engrave", "embroider"] },
];
/** น้ำหนักชื่อ Google → ตัวเลข (Regular = 400) */
export const GOOGLE_WEIGHT_NUM: Record<string, number> = { Thin: 100, ExtraLight: 200, Light: 300, Regular: 400, Medium: 500, SemiBold: 600, Bold: 700, ExtraBold: 800, Black: 900 };
/** ทุกไฟล์ในชุดทีม (ทุกน้ำหนัก) */
export function teamFontPicks(): GooglePick[] {
  const out: GooglePick[] = [];
  for (const t of TEAM_FONT_SET) { const f = findGoogleFont(t.dir); if (f) for (const w of f.weights) if (!t.weights || t.weights.includes(w)) out.push({ dir: f.dir, weight: w }); }
  return out;
}
/** ชื่อในทะเบียน เช่น "Kanit Bold" (Regular = ชื่อ family เฉย ๆ) */
export const googleFontName = (f: GoogleFont, weight: string) => (weight === "Regular" ? f.family : `${f.family} ${weight}`);
/** ชื่อ Photoshop (PostScript) เช่น "Kanit-Bold" */
export const googlePsName = (f: GoogleFont, weight: string) => `${f.family.replace(/ /g, "")}-${weight}`;
/** ที่อยู่ไฟล์ — สร้างจากคลังนี้เท่านั้น (ไม่รับ URL จากผู้ใช้) · ไม่มีน้ำหนักนี้ = null */
export function googleFontUrl(f: GoogleFont, weight: string): string | null {
  if (!f.weights.includes(weight)) return null;
  const file = f.variable ?? `${f.family.replace(/ /g, "")}-${weight}.ttf`;
  return `${RAW}/${f.dir}/${encodeURIComponent(file)}`;
}
/** ค่าเริ่มที่ติ๊กให้: Regular + Bold (ถ้ามี) */
export const defaultWeights = (f: GoogleFont) => f.weights.filter((w) => w === "Regular" || w === "Bold");

export type GooglePick = { dir: string; weight: string };
export const GOOGLE_PICK_MAX = 12; // ต่อครั้ง (ไฟล์ละ ~80–400 KB · กันเวลาเกินบนเซิร์ฟเวอร์)
/** ตรวจ/ล้างรายการที่ส่งมา: ต้องอยู่ในคลัง · ไม่ซ้ำ · ไม่เกินเพดาน */
export function cleanGooglePicks(input: unknown): GooglePick[] {
  const out: GooglePick[] = []; const seen = new Set<string>();
  for (const r of Array.isArray(input) ? input : []) {
    const o = (r ?? {}) as Record<string, unknown>;
    const f = findGoogleFont(String(o.dir ?? "")); const w = String(o.weight ?? "");
    if (!f || !googleFontUrl(f, w)) continue;
    const k = `${f.dir}:${w}`; if (seen.has(k)) continue; seen.add(k);
    out.push({ dir: f.dir, weight: w });
    if (out.length >= GOOGLE_PICK_MAX) break;
  }
  return out;
}
