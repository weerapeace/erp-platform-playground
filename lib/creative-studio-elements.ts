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
