/**
 * 🎨 Creative Studio รอบ 10 — AI เขียนข้อความทั้งแบนเนอร์ทีละหลายชุด (เจ้าของเลือกข้อเสนอ 1–6 · 2026-12-05)
 *   กล่องข้อความในแบบร่าง (ทุกขนาด) → รายการ "ช่อง" (key k1..kn) พร้อมชนิด · ข้อความเดิม · ความยาวที่พอดี · ล็อก
 *   AI ตอบ { sets: [{ k1: "...", k2: "..." }, …] } → ดูตัวอย่าง → ใช้ชุดนี้ = แทนข้อความทุกช่องที่ไม่ล็อก (ย้อนได้)
 *   ข้อ 1 ล็อกช่อง · ข้อ 2 ความยาวพอดีกล่อง (fitInfo) · ข้อ 3 จุดขายสินค้า + การ์ดแบรนด์ (คำห้ามใช้)
 *   ข้อ 4 คลังข้อความ (studio_copy_sets) · ข้อ 5 ทุกขนาดพร้อมกัน · ข้อ 6 ดาว → ตัวอย่างที่ชอบใส่ใน prompt
 *   ไม่ส่งรูปให้ AI (รูปสินค้าอาจยังไม่เปิดตัว) — ส่งแค่ข้อความ
 */
import { PT_MM, type CardDoc, type CardEl } from "@/lib/gift-card-design";
import { renderPrompt } from "@/lib/subtask-prompt";
import type { StudioSize } from "@/lib/creative-studio";

export const STUDIO_COPY_SETS_KEY = "ai.studio_copy_sets";
export const COPY_SETS_TABLE = "studio_copy_sets";
export const COPY_SET_COUNTS = [3, 5, 8, 10] as const;

/** ชนิดช่องข้อความ (ตรงกับชนิดกล่องตัวหนังสือในรูปตัวอย่าง) */
export const COPY_SLOTS = [
  { key: "headline", th: "หัวข้อหลัก", en: "Headline", guide: "short punchy headline" },
  { key: "subhead", th: "หัวข้อรอง", en: "Subhead", guide: "supporting line" },
  { key: "price", th: "ราคา/โปร", en: "Price / promo", guide: "price or promo line — keep the given numbers exactly" },
  { key: "cta", th: "ปุ่ม", en: "Button", guide: "call-to-action button label, 1-4 words" },
  { key: "pill", th: "ป้ายแคปซูล", en: "Pill label", guide: "tiny label, 1-3 words" },
  { key: "textbar", th: "แถบรอง", en: "Text bar", guide: "short line on a colored bar" },
  { key: "text", th: "ข้อความ", en: "Text", guide: "short supporting text" },
] as const;
export type CopySlot = (typeof COPY_SLOTS)[number]["key"];
export const isCopySlot = (v: unknown): v is CopySlot => COPY_SLOTS.some((s) => s.key === v);
export const slotInfo = (k: string) => COPY_SLOTS.find((s) => s.key === k) ?? COPY_SLOTS[COPY_SLOTS.length - 1];

export const COPY_LANGS = [
  { key: "th", th: "ไทย", en: "Thai", ai: "Thai (English brand/product words are OK)" },
  { key: "en", th: "อังกฤษ", en: "English", ai: "English" },
  { key: "both", th: "ไทย+อังกฤษ", en: "Thai + English", ai: "Thai headline with a short English accent line where natural" },
] as const;
export type CopyLang = (typeof COPY_LANGS)[number]["key"];
export const COPY_TONES = [
  { key: "luxury", th: "หรู", en: "Luxury", ai: "premium, calm, confident" },
  { key: "sale", th: "ลดแรง", en: "Big sale", ai: "urgent, deal-focused, energetic" },
  { key: "gift", th: "ของขวัญ", en: "Gift", ai: "warm, gifting occasion" },
  { key: "fun", th: "สนุก", en: "Playful", ai: "playful, friendly, casual" },
  { key: "info", th: "บอกจุดเด่น", en: "Features", ai: "clear, feature/benefit focused" },
] as const;
export type CopyTone = (typeof COPY_TONES)[number]["key"];
const pick = <T extends { key: string }>(list: readonly T[], v: unknown, d: T["key"]): T["key"] => (list.some((x) => x.key === v) ? (v as T["key"]) : d);

// ── ช่องข้อความในแบบร่าง ──
/** ตัวอักษรที่กินที่จริง (สระบน/ล่าง/วรรณยุกต์ไทยไม่นับ) */
export const visibleLen = (s: string) => s.replace(/[ัิ-ฺ็-๎]/g, "").replace(/\s+/g, " ").trim().length;

/** ความยาวที่พอดีกล่อง (ประมาณ): กว้างตัวอักษร ~0.55 em · บรรทัดตามระยะบรรทัด */
export function fitChars(el: Pick<CardEl, "w" | "h" | "style">): number {
  const size = Math.max(4, el.style?.size ?? 16) * PT_MM;
  const perLine = Math.max(1, Math.floor(el.w / (size * 0.55)));
  const lines = Math.max(1, Math.floor(el.h / (size * (el.style?.lineHeight || 1.35))));
  return perLine * lines;
}
/** ok = พอดี · long = เกินกล่อง (ล้น/ต้องย่อตัว) · short = สั้นมากจนดูโหรง (เฉพาะหัวข้อ) */
export function fitInfo(text: string, max: number, slot: string): { level: "ok" | "long" | "short"; len: number } {
  const len = visibleLen(text);
  if (len > max) return { level: "long", len };
  if (slot === "headline" && max >= 16 && len < max * 0.2) return { level: "short", len };
  return { level: "ok", len };
}

/** ชนิดช่องของชิ้นข้อความ: slot ที่แบบร่างจด (จาก AI อ่านรูป) · ไม่มี = เดาจากขนาดตัว/ข้อความ */
export function slotOf(el: CardEl, doc: CardDoc): CopySlot | "span" | null {
  if (el.kind !== "text") return null;
  if (el.slot === "span") return "span";
  if (isCopySlot(el.slot)) return el.slot;
  const texts = doc.els.filter((e) => e.kind === "text" && !e.hidden);
  const biggest = Math.max(...texts.map((e) => e.style?.size ?? 0));
  const txt = el.text ?? "";
  if (/฿|\d+\s*%|บาท|\bTHB\b/i.test(txt)) return "price";
  if ((el.style?.size ?? 0) >= biggest && texts.length > 1) return "headline";
  const onShape = doc.els.some((s) => s.kind === "shape" && s.fill && s.x <= el.x + 1 && s.y <= el.y + 1 && s.x + s.w >= el.x + el.w - 1 && s.y + s.h >= el.y + el.h - 1);
  if (onShape && visibleLen(txt) <= 20) return "cta";
  return "text";
}

export type CopyBox = { key: string; sizeKey: string; elId: string; slot: CopySlot; text: string; max: number; locked: boolean };

/** ช่องทั้งหมดของแบบร่าง (ทุกขนาด หรือเฉพาะขนาดเดียว) · ข้ามชิ้นซ่อน/ช่วงฟอนต์ · ล็อก = ชิ้นที่ล็อกในตัวออกแบบ หรือราคา (ค่าเริ่ม) */
export function copyBoxes(docs: Record<string, CardDoc>, sizes: Pick<StudioSize, "key">[], opts: { sizeKey?: string | null; locked?: Set<string> } = {}): CopyBox[] {
  const out: CopyBox[] = [];
  for (const s of sizes) {
    if (opts.sizeKey && s.key !== opts.sizeKey) continue;
    const doc = docs[s.key]; if (!doc) continue;
    for (const el of doc.els) {
      const slot = slotOf(el, doc);
      if (!slot || slot === "span" || el.hidden) continue;
      const key = `k${out.length + 1}`;
      const id = `${s.key}:${el.id}`;
      out.push({ key, sizeKey: s.key, elId: el.id, slot, text: (el.text ?? "").slice(0, 300), max: fitChars(el), locked: opts.locked ? opts.locked.has(id) : (slot === "price" || !!el.locked) });
    }
  }
  return out;
}
export const boxId = (b: Pick<CopyBox, "sizeKey" | "elId">) => `${b.sizeKey}:${b.elId}`;

// ── prompt ──
export type CopyProduct = { code: string; name: string; highlights?: string; description?: string; materials?: string; price?: string };
export type CopyPromptInput = {
  boxes: CopyBox[]; sizes: Pick<StudioSize, "key" | "label" | "w" | "h">[]; lang: CopyLang; tone: CopyTone; count: number;
  project?: string; products?: CopyProduct[]; brand?: string; liked?: Record<string, string>[]; extra?: string;
};
export const COPY_SETS_PROMPT_DEFAULT = [
  "You write marketing copy for an online fashion/accessories brand banner.",
  "Write {{count}} DIFFERENT complete copy sets for the banner boxes below. Language: {{lang}}. Tone: {{tone}}.",
  "Project: {{project}}",
  "Products (use real selling points only, never invent specs):\n{{products}}",
  "{{brand}}",
  "Boxes (key · size · role · max visible characters · current text). Keep each text within its max. Boxes marked LOCKED keep their text — do not output them.",
  "{{boxes}}",
  "{{liked}}",
  "{{extra}}",
  "When the same role appears in several sizes, keep the message consistent but shorten it to fit smaller boxes.",
  'Return JSON only: {"sets":[{"k1":"...","k2":"..."}, ...]} with exactly {{count}} sets.',
].join("\n");

export function copySetsPrompt(inp: CopyPromptInput, template?: string | null): string {
  const lang = COPY_LANGS.find((l) => l.key === inp.lang) ?? COPY_LANGS[0];
  const tone = COPY_TONES.find((x) => x.key === inp.tone) ?? COPY_TONES[0];
  const sizeLabel = (k: string) => { const s = inp.sizes.find((x) => x.key === k); return s ? `${s.w}x${s.h}` : k; };
  const boxes = inp.boxes.map((b) => `${b.key} · ${sizeLabel(b.sizeKey)} · ${slotInfo(b.slot).guide} · max ${b.max} · "${b.text.replace(/\s+/g, " ").slice(0, 120)}"${b.locked ? " · LOCKED" : ""}`).join("\n");
  const products = (inp.products ?? []).slice(0, 3).map((p) => [
    `- ${p.code} ${p.name}`.trim(),
    p.price ? `  price: ${p.price}` : "", p.highlights ? `  highlights: ${p.highlights.slice(0, 500)}` : "",
    p.materials ? `  materials: ${p.materials.slice(0, 200)}` : "", p.description ? `  description: ${p.description.replace(/\s+/g, " ").slice(0, 500)}` : "",
  ].filter(Boolean).join("\n")).join("\n") || "(none)";
  const liked = (inp.liked ?? []).slice(0, 5).map((v) => `- ${Object.values(v).join(" | ").slice(0, 200)}`).join("\n");
  return renderPrompt(template?.trim() ? template : COPY_SETS_PROMPT_DEFAULT, {
    count: String(Math.max(1, Math.min(10, inp.count))), lang: lang.ai, tone: tone.ai,
    project: (inp.project ?? "").trim().slice(0, 200) || "(untitled)", products,
    brand: (inp.brand ?? "").trim().slice(0, 1500), boxes,
    liked: liked ? `Copy the team starred before (match this style, don't repeat it word for word):\n${liked}` : "",
    extra: (inp.extra ?? "").trim() ? `Extra request: ${inp.extra!.trim().slice(0, 300)}` : "",
  } as never).replace(/\n{3,}/g, "\n\n");
}

/** คำตอบ AI / ที่ผู้ใช้วางกลับ → ชุดข้อความ (เก็บเฉพาะ key ที่ขอ · ข้ามชุดว่าง/ซ้ำ · ไม่เกิน 10) */
export function parseCopySets(raw: unknown, keys: string[]): Record<string, string>[] {
  let j: unknown = raw;
  if (typeof raw === "string") {
    const m = raw.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!m) return [];
    try { j = JSON.parse(m[0]); } catch { return []; }
  }
  const list = Array.isArray(j) ? j : j && typeof j === "object" && Array.isArray((j as { sets?: unknown }).sets) ? (j as { sets: unknown[] }).sets : [];
  const want = new Set(keys);
  const out: Record<string, string>[] = [];
  const seen = new Set<string>();
  for (const s of list) {
    if (!s || typeof s !== "object") continue;
    const set: Record<string, string> = {};
    for (const [k, v] of Object.entries(s as Record<string, unknown>)) {
      if (!want.has(k) || typeof v !== "string") continue;
      const t = v.replace(/^["'“”]+|["'“”]+$/g, "").trim().slice(0, 300);
      if (t) set[k] = t;
    }
    const sig = JSON.stringify(set);
    if (!Object.keys(set).length || seen.has(sig)) continue;
    seen.add(sig); out.push(set);
    if (out.length >= 10) break;
  }
  return out;
}

/** ใส่ชุดข้อความลงแบบร่าง (เฉพาะช่องที่ไม่ล็อก) → docs ใหม่ (ขนาดที่ไม่แตะ = เหมือนเดิม) */
export function applyCopySet(docs: Record<string, CardDoc>, boxes: CopyBox[], set: Record<string, string>): Record<string, CardDoc> {
  const bySize = new Map<string, Map<string, string>>();
  for (const b of boxes) {
    const v = set[b.key];
    if (b.locked || v === undefined) continue;
    if (!bySize.has(b.sizeKey)) bySize.set(b.sizeKey, new Map());
    bySize.get(b.sizeKey)!.set(b.elId, v);
  }
  const out: Record<string, CardDoc> = { ...docs };
  for (const [sk, m] of bySize) {
    const d = docs[sk]; if (!d) continue;
    out[sk] = { ...d, els: d.els.map((e) => (e.kind === "text" && m.has(e.id) ? { ...e, text: m.get(e.id)! } : e)) };
  }
  return out;
}

/** ชุดในคลัง: เก็บตามชนิดช่อง (ไม่ผูก key) → ใช้กับแบบร่างอื่นได้ */
export type CopyLibValues = Partial<Record<CopySlot, string>>;
export type CopyLibItem = { id: string; brand_id: string | null; project_id: string | null; lang: CopyLang; tone: CopyTone; values: CopyLibValues; starred: boolean; note: string; created_by_name: string | null; created_at: string };
/** ชุดจาก AI (ตาม key) → ค่าตามชนิดช่อง (ช่องชนิดเดียวกันหลายขนาด = เอาอันยาวสุด) */
export function setToLib(boxes: CopyBox[], set: Record<string, string>): CopyLibValues {
  const out: CopyLibValues = {};
  for (const b of boxes) {
    const v = set[b.key] ?? (b.locked ? b.text : undefined);
    if (!v) continue;
    if (!out[b.slot] || v.length > out[b.slot]!.length) out[b.slot] = v.slice(0, 300);
  }
  return out;
}
/** ชุดในคลัง → ชุดตาม key ของแบบร่างนี้ (ช่องที่ยาวเกินกล่อง = ยังใส่ แต่จะขึ้นเตือนความยาว) */
export function libToSet(boxes: CopyBox[], values: CopyLibValues): Record<string, string> {
  const out: Record<string, string> = {};
  for (const b of boxes) { const v = values[b.slot]; if (v && !b.locked) out[b.key] = v; }
  return out;
}
export function cleanLibValues(raw: unknown): CopyLibValues | null {
  if (!raw || typeof raw !== "object") return null;
  const out: CopyLibValues = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) if (isCopySlot(k) && typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 300);
  return Object.keys(out).length ? out : null;
}
export const cleanLang = (v: unknown) => pick(COPY_LANGS, v, "th") as CopyLang;
export const cleanTone = (v: unknown) => pick(COPY_TONES, v, "luxury") as CopyTone;
