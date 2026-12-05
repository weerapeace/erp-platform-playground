// ============================================================
// 🎨 Creative Studio รอบ 8 — ป้าย/สติกเกอร์/องค์ประกอบ + AI คิดข้อความจากรูป + ลิงก์ Freepik (กติกาบริสุทธิ์)
//   ป้าย/สติกเกอร์ เก็บตาราง studio_type_items (kind = "element") ร่วมกับตัวหนังสือศิลป์ → ใช้ ดาว/แก้/ลบ/ถังขยะ/เพดาน ชุดเดียวกัน
//   3 ทางได้รูป: AI สร้าง (ศูนย์ AI "ai.studio_element_art" · พื้นใส) · โหมด prompt (คัดลอกไป ChatGPT/Gemini แล้ววางกลับ)
//                Freepik — เปิดหน้าค้นหาพร้อมคำ (ฟรี ไม่ต้องสมัคร) แล้วลากไฟล์กลับ · หรือ Freepik API (ต้องสมัคร Freepik + เปิด "freepik.search")
//   ข้อความในกล่อง: "AI คิดให้จากรูป" (ศูนย์ AI "ai.studio_copy") ได้ 3 แบบให้เลือก · ปิด/งบหมด = โหมด prompt
// ============================================================
import { renderPrompt } from "@/lib/subtask-prompt";
import { zoneInfo, type ZoneType } from "@/lib/creative-studio-refs";

export const STUDIO_ELEMENT_KEY = "ai.studio_element_art";
export const STUDIO_COPY_KEY = "ai.studio_copy";
export const FREEPIK_KEY = "freepik.search";
export const STUDIO_ELEMENT_TAG = "Studio element";
export type ItemKind = "type" | "element";
export const isItemKind = (v: unknown): v is ItemKind => v === "type" || v === "element";

// ── สไตล์ป้าย/สติกเกอร์ ──
export type ElementStyle = { key: string; th: string; en: string; hint: string };
export const ELEMENT_STYLES: ElementStyle[] = [
  { key: "sticker", th: "สติกเกอร์ไดคัท", en: "Die-cut sticker", hint: "die-cut vinyl sticker with a thick white border and soft drop shadow" },
  { key: "badge", th: "ป้ายโปร / ตรา", en: "Promo badge / seal", hint: "round promotional badge or seal, bold and clean, flat vector look" },
  { key: "y2k", th: "Y2K วิบวับ", en: "Y2K sparkle", hint: "glossy Y2K style element with chrome highlights and four-point sparkles" },
  { key: "3d", th: "ไอคอน 3D", en: "3D icon", hint: "soft glossy 3D rendered icon, rounded shapes, studio lighting" },
  { key: "doodle", th: "ลายเส้นวาดมือ", en: "Hand-drawn doodle", hint: "hand-drawn doodle with playful marker lines" },
  { key: "ribbon", th: "ริบบิ้น / แถบ", en: "Ribbon / banner", hint: "decorative ribbon banner shape, elegant and clean" },
];
export const elementStyle = (k: string | null | undefined) => ELEMENT_STYLES.find((s) => s.key === k) ?? null;

// ── รอบ 15: หมวดป้าย/สติกเกอร์ (เจ้าของเลือก 2026-12-05) — กดหมวด = เติมคำบรรยาย + สไตล์ + คำค้น Freepik ให้ · "ที่ทำไว้" กรองตามหมวด ──
export type ElementCategory = {
  key: string; th: string; en: string; icon: string;
  /** คำบรรยายตั้งต้น (ภาษาไทย) ตอนช่องว่าง */ what: string;
  /** สไตล์ที่เหมาะ (ELEMENT_STYLES) */ style: string;
  /** คำค้น Freepik ตั้งต้น (อังกฤษ สั้น) */ terms: string[];
  /** คำที่บอกว่าเป็นหมวดนี้ (เดาหมวดจากคำบรรยาย) */ match: RegExp;
};
export const ELEMENT_CATEGORIES: ElementCategory[] = [
  { key: "sale", th: "ป้ายลดราคา", en: "Sale badge", icon: "i:discount", what: "ป้ายลดราคา SALE", style: "badge", terms: ["sale badge", "discount tag", "price tag"], match: /sale|discount|price|tag|off|%|ลด|ราคา|โปร|ถูก/i },
  { key: "ribbon", th: "ริบบิ้น / แถบ", en: "Ribbon / banner", icon: "i:bookmark", what: "ริบบิ้นแถบป้าย", style: "ribbon", terms: ["ribbon banner", "label banner", "ribbon"], match: /ribbon|banner|label|strip|ริบบิ้น|แถบ/i },
  { key: "sparkle", th: "ประกาย / ดาว", en: "Sparkle / star", icon: "i:sparkles", what: "ประกายวิบวับ", style: "y2k", terms: ["sparkle", "four point star", "glitter"], match: /sparkl|glitter|shine|twinkle|star|ประกาย|วิบวับ|ดาว|แวว/i },
  { key: "icon", th: "ไอคอน", en: "Icon", icon: "i:star", what: "ไอคอนน่ารัก", style: "3d", terms: ["icon", "cute icon", "3d icon"], match: /icon|symbol|emoji|ไอคอน|สัญลักษณ์/i },
  { key: "frame", th: "กรอบ / เส้น", en: "Frame / line", icon: "i:crop", what: "กรอบตกแต่ง", style: "doodle", terms: ["frame", "border", "line decoration"], match: /frame|border|line|corner|กรอบ|เส้น|ขอบ/i },
  { key: "arrow", th: "ลูกศร / ชี้", en: "Arrow", icon: "i:arrow-forward-up", what: "ลูกศรชี้วาดมือ", style: "doodle", terms: ["hand drawn arrow", "arrow", "pointer"], match: /arrow|pointer|ลูกศร|ชี้/i },
  { key: "bubble", th: "บับเบิลคำพูด", en: "Speech bubble", icon: "i:message-circle", what: "บับเบิลคำพูด", style: "sticker", terms: ["speech bubble", "chat bubble", "callout"], match: /bubble|speech|callout|chat|บับเบิล|คำพูด/i },
  { key: "festive", th: "เทศกาล", en: "Festive", icon: "i:confetti", what: "ของตกแต่งเทศกาล", style: "sticker", terms: ["confetti", "christmas", "gift"], match: /confetti|christmas|xmas|new year|valentine|gift|heart|festiv|เทศกาล|ปีใหม่|คริสต์มาส|วาเลนไทน์|ของขวัญ|หัวใจ|สงกรานต์/i },
];
export const elementCategory = (k: string | null | undefined) => ELEMENT_CATEGORIES.find((c) => c.key === k) ?? null;
export const isElementCategory = (v: unknown): v is string => typeof v === "string" && ELEMENT_CATEGORIES.some((c) => c.key === v);
/** เดาหมวดจากคำบรรยาย (เช่น art จาก ChatGPT) · ชนิดกล่อง icon = ไอคอน · ไม่เข้า = null */
export function guessCategory(text: string, zoneType?: string | null): string | null {
  const s = String(text ?? "");
  for (const c of ELEMENT_CATEGORIES) if (c.match.test(s)) return c.key;
  if (zoneType === "icon") return "icon";
  if (zoneType === "badge") return "sale";
  if (zoneType === "deco") return "sparkle";
  return null;
}

const STOP = new Set(["a", "an", "the", "and", "or", "with", "without", "of", "in", "on", "at", "to", "for", "from", "by", "as", "is", "are", "its", "it", "that", "this", "very", "slightly", "softly", "soft", "irregular", "small", "large", "big", "little", "tiny", "standalone", "transparent", "background", "isolated", "piece", "element", "style", "shape", "shaped", "looking", "like", "some", "few", "tips", "edges", "edge", "rounded", "clean", "crisp", "subtle", "elongated", "centered", "centred", "white-ish", "high", "resolution", "quality", "text", "saying", "says", "bold", "flat", "bright", "dark", "light", "red", "blue", "green", "yellow", "pink", "purple", "orange", "black", "white", "gold", "golden", "silver", "colour", "color", "colours", "colors"]);
/**
 * คำค้น Freepik สั้น ๆ (ข้อเสนอ 3) — คำบรรยายยาวจาก ChatGPT ค้นแล้วไม่เจอ → แตกเป็น 2-3 คำ
 *   ตัดรหัสสี/ตัวเลข/คำฟุ่มเฟือย · คำไทยล้วน = ใช้คำค้นตั้งต้นของหมวด · คืนไม่เกิน 4 ชุด (ไม่ซ้ำ)
 */
export function freepikTerms(text: string, categoryKey?: string | null): string[] {
  const cat = elementCategory(categoryKey ?? guessCategory(text));
  const words = String(text ?? "").toLowerCase()
    .replace(/#[0-9a-f]{3,8}/g, " ").replace(/[^a-z\s-]/g, " ")
    .split(/\s+/).map((w) => w.replace(/^-+|-+$/g, "")).filter((w) => w.length > 2 && !STOP.has(w));
  const out: string[] = [];
  const add = (s: string) => { const v = s.trim().replace(/\s+/g, " "); if (v && !out.includes(v)) out.push(v); };
  if (words.length) {
    const nouns = words.slice(0, 6);
    // คำหลักมักอยู่ท้ายวลีแรก ("four-point sparkle") — เอาคู่ท้าย + คำเดี่ยวที่ตรงหมวด
    const key = nouns.find((w) => cat?.match.test(w)) ?? nouns[Math.min(nouns.length - 1, 2)];
    add(nouns.slice(0, 3).join(" "));
    if (key) add(key);
    if (nouns.length >= 2) add(nouns.slice(0, 2).join(" "));
  }
  for (const t of cat?.terms ?? []) add(t);
  return out.slice(0, 4);
}

/** prompt ค่าเริ่ม (แอดมินแก้ที่ศูนย์ AI) · ตัวแปร {{what}} {{style}} {{colors}} {{mood}} */
export const ELEMENT_PROMPT_DEFAULT = [
  "Create one single graphic element only — no people, no products, no photo background.",
  "Element: {{what}}.",
  "Style: {{style}}.",
  "Colors: {{colors}}.",
  "Mood: {{mood}}.",
  "Transparent background (PNG with alpha), element centered with padding, square 1:1 canvas, crisp clean edges. If there is any text, spell it exactly.",
].join("\n");
export const ELEMENT_WHAT_MAX = 200;
export const cleanWhat = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, ELEMENT_WHAT_MAX);

export type ElementPromptInput = { what: string; styleKey: string | null; colors?: string[]; mood?: string };
/** prompt จริง (ใช้ทั้งเรียก AI และคัดลอกในโหมด prompt — ข้อความเดียวกันเสมอ) */
export function elementPrompt(inp: ElementPromptInput, template?: string | null): string {
  const st = elementStyle(inp.styleKey);
  const colors = (inp.colors ?? []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 4);
  return renderPrompt(template?.trim() ? template : ELEMENT_PROMPT_DEFAULT, {
    what: cleanWhat(inp.what) || "a cute decorative sticker",
    style: st ? st.hint : "clean modern sticker",
    colors: colors.length ? colors.join(", ") : "choose colors that suit the mood",
    mood: (inp.mood ?? "").trim().slice(0, 200) || "modern fashion brand",
  } as never);
}
/** ราคาโดยประมาณ (gpt-image-1 จัตุรัส คุณภาพกลาง) */
export const ELEMENT_THB = 1.51;

// ── AI คิดข้อความในกล่องจากรูป ──
const ZONE_EN: Partial<Record<ZoneType, string>> = {
  headline: "a short punchy headline (max ~6 words)", subhead: "a supporting line (max ~12 words)", cta: "a call-to-action button label (2-4 words)",
  text: "a short supporting text", price: "a short price/promo line",
};
/** prompt ค่าเริ่ม · ตัวแปร {{zone}} {{current}} {{project}} {{mood}} {{brand}} — ตอบเป็น 3 บรรทัด */
export const COPY_PROMPT_DEFAULT = [
  "You write Thai marketing copy for an online fashion/accessories brand banner.",
  "Look at the attached reference banner image and write {{zone}} for our new banner.",
  "Project: {{project}}. Mood: {{mood}}. Current draft text: {{current}}.",
  "{{brand}}",
  "Give exactly 3 different options in Thai (English words are OK if natural), one per line, no numbering, no quotes, no explanation.",
].join("\n");
export function copyPrompt(inp: { zone: ZoneType; current?: string; project?: string; mood?: string; brand?: string }, template?: string | null): string {
  return renderPrompt(template?.trim() ? template : COPY_PROMPT_DEFAULT, {
    zone: ZONE_EN[inp.zone] ?? `text for the "${zoneInfo(inp.zone).en}" area`,
    current: (inp.current ?? "").trim().slice(0, 200) || "(none)",
    project: (inp.project ?? "").trim().slice(0, 200) || "(untitled)",
    mood: (inp.mood ?? "").trim().slice(0, 200) || "modern",
    brand: (inp.brand ?? "").trim().slice(0, 1500),
  } as never).replace(/\n{3,}/g, "\n\n");
}
/** ตัวเลือกข้อความจาก AI / ที่ผู้ใช้วางกลับ (โหมด prompt) → ไม่เกิน 5 บรรทัด ตัดเลขนำหน้า/เครื่องหมายคำพูด */
export function parseCopyOptions(raw: unknown): string[] {
  let lines: string[] = [];
  if (typeof raw === "string") {
    const m = raw.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (m) { try { const j = JSON.parse(m[0]); if (Array.isArray(j) || (j && typeof j === "object" && Array.isArray(j.options))) return parseCopyOptions(j); } catch { /* ไม่ใช่ JSON → อ่านทีละบรรทัด */ } }
  }
  if (Array.isArray(raw)) lines = raw.map(String);
  else if (raw && typeof raw === "object" && Array.isArray((raw as { options?: unknown }).options)) lines = ((raw as { options: unknown[] }).options).map(String);
  else lines = String(raw ?? "").split(/\r?\n/);
  const out: string[] = [];
  for (const l of lines) {
    const s = l.replace(/^\s*(?:[-*•]|\d+[.)]|ตัวเลือก\s*\d+[:.]?)\s*/, "").replace(/^["'“”]+|["'“”]+$/g, "").trim().slice(0, 200);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= 5) break;
  }
  return out;
}

// ── Freepik ──
/** หน้าค้นหาบนเว็บ Freepik (ฟรี ไม่ต้องสมัคร · ผู้ใช้ดาวน์โหลดเองแล้วลากกลับ) — ระวังเงื่อนไขไฟล์ฟรีต้องให้เครดิต */
export function freepikSearchUrl(term: string, kind: "sticker" | "png" | "vector" = "png"): string {
  const q = encodeURIComponent(term.trim().slice(0, 100) || "sticker");
  if (kind === "sticker") return `https://www.flaticon.com/search?word=${q}&type=sticker`;
  return `https://www.freepik.com/search?format=search&query=${q}&type=${kind === "vector" ? "vector" : "png"}`;
}
export const FREEPIK_TERM_MAX = 100;
export const cleanFreepikTerm = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, FREEPIK_TERM_MAX);
/** ผลค้นจาก Freepik API (ไอคอน/สติกเกอร์ PNG) — ตัดเหลือฟิลด์ที่ใช้ */
export type FreepikHit = { id: string; title: string; thumb: string };
export function cleanFreepikHits(raw: unknown): FreepikHit[] {
  const data = (raw && typeof raw === "object" ? (raw as { data?: unknown }).data : null);
  const out: FreepikHit[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    const o = (r ?? {}) as Record<string, unknown>;
    const thumbs = Array.isArray(o.thumbnails) ? o.thumbnails as Record<string, unknown>[] : [];
    const thumb = String(thumbs[0]?.url ?? "");
    const id = String(o.id ?? "");
    if (!/^\d{1,15}$/.test(id) || !/^https:\/\//.test(thumb)) continue;
    out.push({ id, title: String(o.name ?? o.title ?? "").slice(0, 120), thumb });
    if (out.length >= 24) break;
  }
  return out;
}
