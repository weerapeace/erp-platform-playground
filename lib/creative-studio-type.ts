/**
 * 🎨 Creative Studio รอบ 5 — แท็บ "ตัวหนังสือ" (ไฟล์ pure: หน้าจอ + API + เทสต์ใช้ร่วมกัน)
 *   1) ฟอนต์ใกล้เคียง = จับคู่ฟอนต์ที่ AI อ่านจากรูปตัวอย่าง (รอบ 2) กับฟอนต์ที่เรามี — ฟรี แก้คำได้
 *   2) ตัวหนังสือศิลป์ AI = รูปพื้นใส (เป็นรูป แก้คำไม่ได้) · มีงบ = GPT Image ผ่านศูนย์ AI · ไม่มีงบ = โหมด prompt (components/ai-prompt-mode)
 *   3) ทะเบียนฟอนต์ + สิทธิ์ = ตาราง gift_card_fonts เดิม (ใช้ร่วมกับการ์ดของขวัญ) + ฟอนต์ฟรีในระบบ (สิทธิ์เปิด = ใช้ขายได้)
 *   4) เพดานรูป AI ต่อโปรเจกต์ (studio_projects.type_cap) · 5) กดดาว = เก็บเข้าคลังรูป แท็ก "Studio type"
 * เทสต์ lib/__tests__/creative-studio-type.test.ts · คู่มือ docs/creative-studio.md
 */
import { CARD_FONTS, CARD_FONT_LABEL_EN, findCardFont, isUploadFont, type CardDoc } from "@/lib/gift-card-design";
import { renderPrompt } from "@/lib/subtask-prompt";
import { tr } from "@/lib/lang";

export const STUDIO_TYPE_TABLE = "studio_type_items";
export const BRAND_FONTS_TABLE = "gift_card_fonts";
/** key ในศูนย์ AI (lib/paid-services.ts) */
export const STUDIO_TYPE_KEY = "ai.studio_type_art";
export const STUDIO_TYPE_TAG = "Studio type";
export const TYPE_DEFAULT_MODEL = "gpt-image-1";
export const TYPE_CAP_DEFAULT = 40;
export const TYPE_CAP_MAX = 500;
/** สร้างครั้งละกี่แบบ */
export const TYPE_PER_RUN = 4;
export const TYPE_WORDS_MAX = 120;

// ── สไตล์ตัวหนังสือศิลป์ ──
export type TypeStyle = { key: string; th: string; en: string; hint: string };
export const TYPE_STYLES: TypeStyle[] = [
  { key: "gold", th: "ทองเงา", en: "Glossy gold", hint: "luxury glossy gold metallic lettering with subtle bevel and soft highlights" },
  { key: "neon", th: "นีออน", en: "Neon", hint: "glowing neon tube lettering with soft outer glow" },
  { key: "3d", th: "3D", en: "3D", hint: "bold extruded 3D lettering with soft shadow, playful and punchy" },
  { key: "script", th: "ลายมือหรู", en: "Elegant script", hint: "elegant flowing brush script with graceful swashes" },
  { key: "editorial", th: "นิตยสาร", en: "Magazine", hint: "high-contrast editorial italic serif with elegant swash capitals" },
  { key: "y2k", th: "Y2K", en: "Y2K", hint: "bold slanted rounded Y2K display letters with thick outline and small four-point sparkle stars" },
];
export const typeStyle = (k: string | null | undefined) => TYPE_STYLES.find((s) => s.key === k) ?? null;

// ── ขนาดรูป (GPT Image) · ราคาโดยประมาณต่อรูป (คุณภาพ medium · 36 บาท/USD · ราคา ณ 2026-12) ──
export type TypeShape = { key: "wide" | "square"; th: string; en: string; size: string; w: number; h: number; thb: number };
export const TYPE_SHAPES: TypeShape[] = [
  { key: "wide", th: "แนวนอน", en: "Landscape", size: "1536x1024", w: 1536, h: 1024, thb: 2.27 },
  { key: "square", th: "จัตุรัส", en: "Square", size: "1024x1024", w: 1024, h: 1024, thb: 1.51 },
];
export const typeShape = (k: unknown): TypeShape => TYPE_SHAPES.find((s) => s.key === k) ?? TYPE_SHAPES[0];

/** prompt ค่าเริ่มของปุ่มนี้ (แอดมินแก้ได้ที่ศูนย์ AI → ai_prompts.kind = template) · ตัวแปร {{words}} {{style}} {{colors}} {{mood}} {{shape}} */
export const TYPE_PROMPT_DEFAULT = [
  "Create typography artwork only — no people, no products, no photo, no extra words.",
  "Render exactly this text, spelled correctly letter by letter (keep Thai vowels and tone marks exactly): \"{{words}}\".",
  "Style: {{style}}.",
  "Colors: {{colors}}.",
  "Mood: {{mood}}.",
  "Transparent background (PNG with alpha), lettering centered with generous padding, {{shape}} canvas, crisp clean edges.",
].join("\n");

export type TypePromptInput = { words: string; styleKey: string | null; colors?: string[]; mood?: string; shape?: TypeShape["key"] };
/** ประกอบ prompt จริง (ใช้ทั้งตอนเรียก AI และตอนคัดลอกในโหมด prompt — ข้อความเดียวกันเสมอ) */
export function typePrompt(inp: TypePromptInput, template?: string | null): string {
  const st = typeStyle(inp.styleKey);
  const shape = typeShape(inp.shape);
  const colors = (inp.colors ?? []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 4);
  return renderPrompt(template?.trim() ? template : TYPE_PROMPT_DEFAULT, {
    words: cleanWords(inp.words),
    style: st ? st.hint : "clean modern display lettering",
    colors: colors.length ? colors.join(", ") : "choose colors that suit the mood",
    mood: (inp.mood ?? "").trim().slice(0, 200) || "modern fashion brand",
    shape: shape.key === "wide" ? "wide 3:2" : "square 1:1",
  } as never);
}

export const cleanWords = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, TYPE_WORDS_MAX);

// ── เพดานต่อโปรเจกต์ ──
export function cleanCap(v: unknown): number | null {
  const n = Number(v);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > TYPE_CAP_MAX) return null;
  return n;
}
/** สร้างได้อีกกี่รูป (ครั้งละ TYPE_PER_RUN) — เหลือน้อยกว่า 1 รอบ = สร้างเท่าที่เหลือ */
export function capLeft(used: number, cap: number): number { return Math.max(0, cap - Math.max(0, used)); }
export function runCount(used: number, cap: number, want = TYPE_PER_RUN): number { return Math.min(Math.max(1, Math.min(TYPE_PER_RUN, want)), capLeft(used, cap)); }

// ── รายการตัวหนังสือที่สร้างแล้ว ──
export type TypeItem = {
  id: string; project_id: string; kind: "type" | "element"; words: string; style_key: string | null; /** รอบ 15 หมวดป้าย (ELEMENT_CATEGORIES) */ category?: string | null; prompt: string | null;
  source: "ai" | "manual" | "freepik"; r2_key: string; width: number | null; height: number | null;
  model: string | null; cost_thb: number; asset_id: string | null; starred_at: string | null;
  requested_by: string | null; requested_by_name: string | null;
  deleted_at: string | null; created_at: string; updated_at: string;
};
export type TypeAction = "star" | "unstar" | "restore" | "edit";
/** แก้ได้: คำ/สไตล์ที่จดไว้ (ไม่เปลี่ยนรูป) · ลบแล้ว = กู้คืนก่อนจึงทำอย่างอื่นได้ */
export function canTypeAction(item: Pick<TypeItem, "deleted_at" | "starred_at">, a: TypeAction): boolean {
  if (a === "restore") return !!item.deleted_at;
  if (item.deleted_at) return false;
  if (a === "star") return !item.starred_at;
  if (a === "unstar") return !!item.starred_at;
  return true;
}

// ── ทะเบียนฟอนต์ + สิทธิ์ ──
export type FontLicense = "commercial" | "no_commercial" | "unknown";
export const FONT_LICENSES: { key: FontLicense; th: string; en: string; tone: "success" | "danger" | "neutral" }[] = [
  { key: "commercial", th: "ใช้ขายได้", en: "Commercial OK", tone: "success" },
  { key: "no_commercial", th: "ห้ามใช้ขาย", en: "No commercial use", tone: "danger" },
  { key: "unknown", th: "ยังไม่ระบุสิทธิ์", en: "License not set", tone: "neutral" },
];
export const isFontLicense = (v: unknown): v is FontLicense => FONT_LICENSES.some((l) => l.key === v);
export const licenseInfo = (v: unknown) => FONT_LICENSES.find((l) => l.key === v) ?? FONT_LICENSES[2];

/** หมวดการใช้งานฟอนต์ (คลังกลางใช้ร่วม Studio + Vector Editor) — ติดได้หลายหมวด */
export type FontUse = "engrave" | "embroider" | "print";
export const FONT_USES: { key: FontUse; th: string; en: string }[] = [
  { key: "engrave", th: "สลัก", en: "Engrave" },
  { key: "embroider", th: "ปัก", en: "Embroider" },
  { key: "print", th: "พิมพ์", en: "Print" },
];
export const cleanFontUses = (v: unknown): FontUse[] =>
  Array.isArray(v) ? FONT_USES.map((u) => u.key).filter((k) => v.includes(k)) : [];

export type BrandFont = {
  id: string; name: string; format: string; size_bytes: number | null;
  license: FontLicense; license_note: string | null; ps_name: string | null;
  /** หมวด สลัก/ปัก/พิมพ์ */
  uses: FontUse[];
  /** true = ฟอนต์ไทยไม่มีตาราง GPOS (รุ่นเก่า) วรรณยุกต์อาจลอย · null = ตรวจไม่ได้ */
  thai_no_gpos: boolean | null;
  created_by_name: string | null; deleted_at: string | null; created_at: string; updated_at: string;
  /** คลังฟอนต์แบบใหม่ (Vector R-D): แถวที่ family เหมือนกัน = ตระกูลเดียวกัน · weight 100–1000 · italic */
  family: string; weight: number; italic: boolean;
  /** ประเภท 6 แบบ (lib/font-family.ts) · null = ยังไม่ระบุ */
  font_type: FontType | null;
  /** ไฟล์มีอักษรไทย · null = ตรวจไม่ได้ */
  covers_thai: boolean | null;
};
export type FontType = "head" | "modern" | "hand" | "script" | "serif" | "display";
export const FONT_TYPE_KEYS: FontType[] = ["head", "modern", "hand", "script", "serif", "display"];
export const isFontType = (v: unknown): v is FontType => FONT_TYPE_KEYS.includes(v as FontType);
/** ชื่อ PostScript ที่ Photoshop ใช้ได้ (ตัวอักษร ตัวเลข - _ เท่านั้น) · ว่าง = null */
export function cleanPsName(v: unknown): string | null {
  const s = String(v ?? "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 63);
  return s || null;
}

/** สิทธิ์ของฟอนต์ที่ชิ้นงานใช้ — ฟอนต์ฟรีในระบบ (Google Fonts สิทธิ์ OFL) = ใช้ขายได้ · ฟอนต์อัปโหลด = ตามทะเบียน */
export function fontLicenseOf(font: string, brandFonts: Pick<BrandFont, "id" | "license">[]): FontLicense {
  if (isUploadFont(font)) return brandFonts.find((f) => f.id === font.slice(7))?.license ?? "unknown";
  return findCardFont(font) ? "commercial" : "unknown";
}
/** ฟอนต์ในแบบร่างที่ "ห้ามใช้ขาย" / "ยังไม่ระบุ" → เตือนก่อนส่งออก (ข้อ 3) */
export function docFontWarnings(docs: CardDoc[], brandFonts: Pick<BrandFont, "id" | "name" | "license">[]): { blocked: string[]; unknown: string[] } {
  const used = new Set<string>();
  for (const d of docs) for (const e of d.els) if (e.kind === "text" && e.style?.font) used.add(e.style.font);
  const nameOf = (f: string) => (isUploadFont(f) ? brandFonts.find((b) => b.id === f.slice(7))?.name ?? tr("ฟอนต์แบรนด์", "Brand fonts") : f);
  const blocked: string[] = [], unknown: string[] = [];
  for (const f of used) {
    const l = fontLicenseOf(f, brandFonts);
    if (l === "no_commercial") blocked.push(nameOf(f));
    else if (l === "unknown") unknown.push(nameOf(f));
  }
  return { blocked, unknown };
}

// ── ฟอนต์ใกล้เคียง (ข้อ 1) ──
type Group = "read" | "formal" | "modern" | "fun" | "script";
/** กลุ่มของฟอนต์ฟรีในระบบ (CARD_FONTS) — ใช้จับคู่กับกลุ่มของฟอนต์ที่ AI อ่านได้ */
const CARD_GROUP: Record<string, Group> = {
  Charm: "script", Charmonman: "script", Itim: "fun", Sriracha: "fun", Mali: "fun", Sarabun: "read", Kanit: "modern",
  Prompt: "modern", Mitr: "modern", Pridi: "formal", Trirong: "formal", Chonburi: "fun", Niramit: "read",
  "Great Vibes": "script", "Dancing Script": "script", Pacifico: "fun", "Playfair Display": "formal",
  "Cormorant Garamond": "formal", Montserrat: "modern", "Bebas Neue": "modern",
};
/** คำในชื่อฟอนต์ / อารมณ์ภาพ → กลุ่ม (ฟอนต์ที่ AI อ่านมาจากคลังฟอนต์ธีม ซึ่งเราไม่มีครบทุกตัว) */
const HINTS: [RegExp, Group][] = [
  [/script|hand|brush|vibes|calli|ลายมือ|พู่กัน|เขียน/i, "script"],
  [/serif|garamond|playfair|pridi|trirong|taviraj|chakra|หรู|คลาสสิก|ทางการ|มีหัว|luxury|elegant/i, "formal"],
  [/cute|fun|itim|mali|sriracha|pacifico|chonburi|น่ารัก|สนุก|หัวโต|y2k/i, "fun"],
  [/sans|kanit|prompt|mitr|montserrat|bebas|modern|ทันสมัย|มินิมอล|minimal|bold/i, "modern"],
  [/sarabun|niramit|anuphan|plex|noto|อ่านง่าย|เรียบ/i, "read"],
];
const groupOf = (s: string): Group | null => HINTS.find(([re]) => re.test(s))?.[1] ?? null;

export type FontMatch = { font: string; label: string; reason: string; license: FontLicense; brand: boolean };
/**
 * เรียงฟอนต์ที่เรามี ให้ใกล้กับฟอนต์ที่ AI อ่านได้มากสุด:
 *   ชื่อตรงกัน → กลุ่มเดียวกัน (จากชื่อฟอนต์หรืออารมณ์ภาพ) → ฟอนต์แบรนด์ที่อัปโหลด (ใส่ไว้เสมอ) → ที่เหลือ
 */
export function fontMatches(readFonts: string[], mood: string, brandFonts: Pick<BrandFont, "id" | "name" | "license">[], limit = 6): FontMatch[] {
  const out: FontMatch[] = [];
  const push = (m: FontMatch) => { if (!out.some((x) => x.font === m.font)) out.push(m); };
  const names = readFonts.map((n) => n.trim()).filter(Boolean);
  for (const n of names) {
    const f = CARD_FONTS.find((c) => c.family.toLowerCase() === n.toLowerCase());
    if (f) push({ font: f.family, label: tr(f.label, CARD_FONT_LABEL_EN[f.family] ?? f.label), reason: tr(`ตรงกับที่ AI อ่าน (${n})`, `Matches the AI reading (${n})`), license: "commercial", brand: false });
  }
  const groups = [...names.map(groupOf), groupOf(mood)].filter((g): g is Group => !!g);
  for (const g of groups) {
    for (const f of CARD_FONTS) if (CARD_GROUP[f.family] === g) push({ font: f.family, label: tr(f.label, CARD_FONT_LABEL_EN[f.family] ?? f.label), reason: tr("สไตล์ใกล้เคียง", "Similar style"), license: "commercial", brand: false });
  }
  for (const b of brandFonts) push({ font: `upload:${b.id}`, label: tr(`${b.name} (แบรนด์)`, `${b.name} (brand)`), reason: tr("ฟอนต์แบรนด์", "Brand fonts"), license: b.license, brand: true });
  const head = out.slice(0, limit);
  if (head.length >= limit) return head;
  for (const f of CARD_FONTS) {
    if (head.length >= limit) break;
    if (!head.some((x) => x.font === f.family)) head.push({ font: f.family, label: tr(f.label, CARD_FONT_LABEL_EN[f.family] ?? f.label), reason: tr("ฟอนต์ในระบบ", "System fonts"), license: "commercial", brand: false });
  }
  return head;
}

/** ชิ้นที่จะใส่ลงแบบร่าง (ส่งจากแท็บตัวหนังสือ → แท็บแบบร่าง) */
export type DraftInsert =
  | { kind: "text"; text: string; font: string }
  | { kind: "image"; r2Key: string; ratio: number; label: string };
