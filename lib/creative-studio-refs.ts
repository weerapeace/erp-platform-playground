// ============================================================
// 🎨 Creative Studio รอบ 2 — รูปตัวอย่าง + ผล "AI อ่านรูป" (กติกาบริสุทธิ์ ใช้ทั้งหน้าและ API)
//   ผลอ่าน = { palette, zones, fonts, mood, notes } · zones เป็นสัดส่วน 0–1 ของรูป (ลากแก้บนรูปใหญ่ได้)
//   คนแก้ทับได้ทุกช่อง (ai_edited_at) · อ่านใหม่ = ทับผลเดิม (ย้อนได้จาก audit)
// ============================================================

import { tr } from "@/lib/lang";

export const STUDIO_REFS_TABLE = "studio_references";
export const STUDIO_READ_KEY = "ai.studio_read_image";
export const STUDIO_READ_DEFAULT_MODEL = "gpt-4.1-mini";
export const STUDIO_REF_TAG = "Studio reference";
export const STUDIO_REFS_MAX = 30;
/** รอบ 9: ผล AI อ่านรูปทุกครั้ง (ผลดิบ · โมเดล · ค่าใช้จ่าย · chosen = ผลที่ใช้อยู่) — ใช้เทียบว่าคนแก้อะไร + เทียบโมเดล */
export const STUDIO_READS_TABLE = "studio_ref_reads";
/** รุ่นที่ให้เลือกในหน้าเทียบโมเดล (GPT เท่านั้น — เจ้าของเลือก 2026-12-05) */
export const STUDIO_COMPARE_MODELS = ["gpt-4.1-mini", "gpt-4.1", "gpt-5.4-mini", "gpt-5.4"] as const;
export type StudioRead = { id: string; ref_id: string; model: string | null; result: RefAiResult; cost_thb: number | null; chosen: boolean; created_at: string };

export const ZONE_TYPES = [
  { key: "headline", th: "หัวข้อหลัก", en: "Headline", color: "#7c3aed" },
  { key: "subhead",  th: "ข้อความรอง", en: "Subhead", color: "#2563eb" },
  { key: "product",  th: "สินค้า",     en: "Product", color: "#059669" },
  { key: "price",    th: "ราคา/โปร",   en: "Price / promo", color: "#dc2626" },
  { key: "cta",      th: "ปุ่ม/CTA",   en: "Button / CTA", color: "#ea580c" },
  { key: "logo",     th: "โลโก้",      en: "Logo", color: "#0f172a" },
  { key: "badge",    th: "ป้าย/สติกเกอร์", en: "Badge / sticker", color: "#db2777" },
  { key: "image",    th: "รูปประกอบ",  en: "Supporting image", color: "#0891b2" },
  { key: "icon",     th: "ไอคอน",      en: "Icon", color: "#4f46e5" },
  { key: "deco",     th: "ประกาย/ตกแต่ง", en: "Sparkle / decoration", color: "#a16207" },
  { key: "pill",     th: "ป้ายแคปซูล", en: "Pill label", color: "#be185d" },
  { key: "textbar",  th: "แถบรองข้อความ", en: "Text highlight bar", color: "#9333ea" },
  { key: "line",     th: "เส้น/กริด/กรอบ", en: "Lines / grid / frame", color: "#475569" },
  { key: "barcode",  th: "บาร์โค้ด/QR", en: "Barcode / QR", color: "#334155" },
  { key: "text",     th: "ข้อความอื่น", en: "Other text", color: "#64748b" },
] as const;

/** รอบ 9: กล่องอยู่หน้าหรือหลังตัวแบบ (คน/สินค้า) */
export type ZoneLayer = "front" | "back";
/** รอบ 9: เอฟเฟกต์ตัวหนังสือ (ชุดทดสอบ 50 แบบ ข้อ 3–23) — ps = ส่งเป็น Layer Style ใน Photoshop ได้ */
export const TEXT_FX = [
  { key: "outline",  th: "เส้นขอบ",   en: "Outline", ps: true },
  { key: "ghost",    th: "จาง/ลายน้ำ", en: "Ghost / watermark", ps: true },
  { key: "shadow",   th: "เงา",       en: "Shadow", ps: true },
  { key: "glow",     th: "เรืองแสง",   en: "Glow", ps: true },
  { key: "gradient", th: "ไล่สี",     en: "Gradient", ps: true },
  { key: "grain",    th: "เกรน",      en: "Grain", ps: false },
  { key: "flip",     th: "กลับด้าน",   en: "Mirrored", ps: true },
  { key: "curve",    th: "โค้ง",      en: "Curved", ps: true },
] as const;
export type TextFx = (typeof TEXT_FX)[number]["key"];
export const isTextFx = (v: unknown): v is TextFx => TEXT_FX.some((f) => f.key === v);
/** รอบ 9: รูปทรงที่ตัดรูป (ชุดทดสอบ ข้อ 25–26) */
export const MASK_SHAPES = [
  { key: "rect",   th: "สี่เหลี่ยม", en: "Rectangle" },
  { key: "round",  th: "มุมมน",     en: "Rounded" },
  { key: "circle", th: "วงกลม",     en: "Circle" },
  { key: "star",   th: "ดาว",       en: "Star" },
  { key: "arch",   th: "โค้งบน",    en: "Arch" },
  { key: "window", th: "กรอบหน้าต่าง", en: "Window frame" },
  { key: "free",   th: "ไดคัท/อิสระ", en: "Cut-out / free" },
] as const;
export type MaskShape = (typeof MASK_SHAPES)[number]["key"];
/** ฟอนต์ต่อช่วงตัวอักษร (คำเดียวหลายฟอนต์) */
export type ZoneSpan = { s: string; font: string };
/** กล่องชนิดตัวหนังสือ (มีฟอนต์ · เอฟเฟกต์ · ช่วงตัวอักษร) */
export const TEXT_ZONES: readonly string[] = ["headline", "subhead", "price", "cta", "pill", "textbar", "text"];
export const IMAGE_ZONES: readonly string[] = ["product", "image", "logo"];
export type ZoneType = (typeof ZONE_TYPES)[number]["key"];
export const zoneInfo = (t: string) => ZONE_TYPES.find((z) => z.key === t) ?? ZONE_TYPES[ZONE_TYPES.length - 1];

export type RefColor = { hex: string; name: string };
/**
 * ของจริงที่ใส่ในกล่อง (รอบ 8) — ส่งต่อเข้าแบบร่างให้อัตโนมัติ (docFromRead)
 *   r2 = รูปที่ใส่ (โลโก้/สินค้า/รูปประกอบ/สติกเกอร์) · src = มาจากไหน · price/compare = ราคาจาก Parent SKU
 */
export type ZoneFill = {
  r2?: string; label?: string;
  src?: { kind: "asset" | "sku" | "parent" | "element"; id: string; code?: string };
  price?: number; compare?: number;
};
/** t = ชนิด · x,y,w,h = สัดส่วน 0–1 · c = ข้อความ/คำอธิบายในกรอบ · f = ของจริงที่ใส่ (ไม่มี = กรอบจาง "วางรูป") */
export type RefZone = {
  t: ZoneType; x: number; y: number; w: number; h: number; c: string; f?: ZoneFill;
  /** รอบ 9 */ layer?: ZoneLayer; fx?: TextFx[]; mask?: MaskShape; font?: string; spans?: ZoneSpan[]; n?: number;
  /** รอบ 14: กล่องป้าย/ไอคอน/ของตกแต่ง — คำบรรยายภาษาอังกฤษไว้สั่ง AI วาดชิ้นนี้ใหม่ (พื้นใส) */ art?: string;
};

/** กล่องชนิดนี้ใส่อะไรได้ → แผงข้างโชว์ปุ่มตามนี้ */
export type ZoneFillKind = "asset" | "sku" | "price" | "copy" | "element";
export function zoneFillKind(t: ZoneType): ZoneFillKind {
  if (t === "logo" || t === "image") return "asset";
  if (t === "product") return "sku";
  if (t === "price") return "price";
  if (t === "badge" || t === "icon" || t === "deco") return "element";
  if (t === "barcode" || t === "line") return "asset";
  return "copy";
}
const R2_KEY_RE = /^[\w./-]{3,300}$/;
export function cleanFill(raw: unknown): ZoneFill | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const f: ZoneFill = {};
  if (typeof o.r2 === "string" && R2_KEY_RE.test(o.r2) && !o.r2.includes("..")) f.r2 = o.r2;
  const label = str(o.label, 120); if (label) f.label = label;
  const s = o.src as Record<string, unknown> | undefined;
  if (s && typeof s === "object" && ["asset", "sku", "parent", "element"].includes(String(s.kind)) && /^[0-9a-f-]{36}$/i.test(String(s.id ?? ""))) {
    f.src = { kind: s.kind as NonNullable<ZoneFill["src"]>["kind"], id: String(s.id) };
    const code = str(s.code, 60); if (code) f.src.code = code;
  }
  const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n < 10_000_000 ? Math.round(n * 100) / 100 : undefined; };
  const price = num(o.price); if (price) f.price = price;
  const compare = num(o.compare); if (compare && (!price || compare > price)) f.compare = compare;
  return Object.keys(f).length ? f : undefined;
}
/** ราคาจากรายการ SKU ลูกของ Parent: ราคาขายต่ำสุด + ราคาเต็ม (ขีดฆ่า) ถ้าสูงกว่า · ไม่มีราคา = null */
export function priceFromSkus(rows: { list_price?: number | null; fake_price?: number | null }[]): { price: number; compare?: number; range: boolean } | null {
  const ps = rows.map((r) => Number(r.list_price)).filter((n) => Number.isFinite(n) && n > 0);
  if (!ps.length) return null;
  const price = Math.min(...ps);
  const fakes = rows.map((r) => Number(r.fake_price)).filter((n) => Number.isFinite(n) && n > price);
  return { price, ...(fakes.length ? { compare: Math.max(...fakes) } : {}), range: Math.max(...ps) > price };
}
export const baht = (n: number) => `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;
export type RefFont = { name: string; role: string };
export type RefAiResult = { palette: RefColor[]; zones: RefZone[]; fonts: RefFont[]; mood: string; notes: string };

export type StudioRef = {
  id: string; project_id: string; asset_id: string;
  r2_key: string | null; title: string | null; width: number | null; height: number | null;
  source_url: string | null; sort_order: number;
  ai_result: RefAiResult | null; ai_model: string | null; ai_read_at: string | null; ai_edited_at: string | null;
  created_by: string | null; deleted_at: string | null; created_at: string;
};

export const EMPTY_RESULT: RefAiResult = { palette: [], zones: [], fonts: [], mood: "", notes: "" };

const clamp01 = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0; };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const HEX_RE = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** #abc / abc / #AABBCC → #aabbcc · ผิดรูป = null */
export function normHex(v: unknown): string | null {
  const s = str(v, 9);
  const m = HEX_RE.exec(s);
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1];
  return `#${h.toLowerCase()}`;
}

/** ค่าเป็น 0–100 (เปอร์เซ็นต์) หรือ 0–1 ก็รับ → 0–1 */
const frac = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 1 ? clamp01(n / 100) : clamp01(n); };

/** ทำความสะอาดผลอ่าน (จาก AI หรือที่คนแก้ส่งมา) — ค่าแปลก ๆ ถูกตัดทิ้ง ไม่ทำให้พัง */
export function normalizeResult(raw: unknown): RefAiResult {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const palette: RefColor[] = [];
  for (const p of Array.isArray(o.palette) ? o.palette : []) {
    const r = (p && typeof p === "object" ? p : { hex: p }) as Record<string, unknown>;
    const hex = normHex(r.hex);
    if (hex && !palette.some((x) => x.hex === hex)) palette.push({ hex, name: str(r.name, 40) });
    if (palette.length >= 10) break;
  }
  const zones: RefZone[] = [];
  for (const z of Array.isArray(o.zones) ? o.zones : []) {
    if (!z || typeof z !== "object") continue;
    const r = z as Record<string, unknown>;
    const t = ZONE_TYPES.some((k) => k.key === r.t) ? (r.t as ZoneType) : "text";
    let x = frac(r.x), y = frac(r.y), w = frac(r.w), h = frac(r.h);
    if (w < 0.01 || h < 0.01) continue;
    if (x + w > 1) w = 1 - x;
    if (y + h > 1) h = 1 - y;
    x = Math.round(x * 1000) / 1000; y = Math.round(y * 1000) / 1000; w = Math.round(w * 1000) / 1000; h = Math.round(h * 1000) / 1000;
    const zone: RefZone = { t, x, y, w, h, c: str(r.c, 200) };
    const f = cleanFill(r.f); if (f) zone.f = f;
    // รอบ 9: หน้า/หลังตัวแบบ · เอฟเฟกต์ · ทรงตัดรูป · ฟอนต์ · ช่วงตัวอักษร · จำนวนชิ้น
    if (r.layer === "front" || r.layer === "back") zone.layer = r.layer;
    const fx = (Array.isArray(r.fx) ? r.fx : []).filter(isTextFx);
    if (fx.length) zone.fx = [...new Set(fx)];
    if (MASK_SHAPES.some((m) => m.key === r.mask) && r.mask !== "rect") zone.mask = r.mask as MaskShape;
    const font = str(r.font, 60); if (font) zone.font = font;
    const spans: ZoneSpan[] = [];
    for (const sp of Array.isArray(r.spans) ? r.spans : []) {
      const o2 = (sp && typeof sp === "object" ? sp : {}) as Record<string, unknown>;
      const s = typeof o2.s === "string" ? o2.s.slice(0, 120) : ""; const sf = str(o2.font, 60);
      if (s.trim() && sf) spans.push({ s, font: sf });
      if (spans.length >= 6) break;
    }
    if (spans.length >= 2) zone.spans = spans;
    const n = Math.round(Number(r.n)); if (Number.isFinite(n) && n > 1 && n <= 50) zone.n = n;
    const art = str(r.art, 300); if (art && zoneFillKind(t) === "element") zone.art = art;
    zones.push(zone);
    if (zones.length >= 20) break;
  }
  const fonts: RefFont[] = [];
  for (const f of Array.isArray(o.fonts) ? o.fonts : []) {
    const r = (f && typeof f === "object" ? f : { name: f }) as Record<string, unknown>;
    const name = str(r.name, 60);
    if (name && !fonts.some((x) => x.name === name)) fonts.push({ name, role: str(r.role, 40) });
    if (fonts.length >= 5) break;
  }
  return { palette, zones, fonts, mood: str(o.mood, 300), notes: str(o.notes, 600) };
}

/** ลิงก์หน้าต้นทาง — ต้องเป็น http(s) · ว่าง = null · ผิด = error */
export function cleanSourceUrl(v: unknown): { ok: true; url: string | null } | { ok: false; error: string } {
  const s = str(v, 2000);
  if (!s) return { ok: true, url: null };
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, error: tr("ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://", "The link must start with http:// or https://") };
    return { ok: true, url: u.toString() };
  } catch { return { ok: false, error: tr("ลิงก์หน้าต้นทางไม่ถูกต้อง", "The source page link is not valid") }; }
}

/** ลิงก์รูปที่ให้ระบบไปดึง — https เท่านั้น · ห้ามที่อยู่ภายใน */
export function isFetchableImageUrl(v: string): boolean {
  try {
    const u = new URL(v);
    if (u.protocol !== "https:") return false;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".internal") || h.endsWith(".local") || h.startsWith("[")) return false;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
    return true;
  } catch { return false; }
}

/** ระบบอ่านผล AI — ส่งรายชื่อฟอนต์ในคลังเราไปให้เลือกใกล้เคียง */
export function readSystemPrompt(fontNames: string[]): string {
  const types = ZONE_TYPES.map((z) => z.key).join("|");
  return [
    "You are a senior graphic designer analysing a reference banner/ad image for a Thai fashion brand team.",
    "Return ONLY JSON: {\"palette\":[{\"hex\":\"#RRGGBB\",\"name\":\"ชื่อสีภาษาไทยสั้น ๆ\"}],",
    `"zones":[{"t":"${types}","x":0-1,"y":0-1,"w":0-1,"h":0-1,"c":"ข้อความที่เห็นหรือคำอธิบายสั้น ภาษาไทย","layer":"front|back","fx":["${TEXT_FX.map((f) => f.key).join("\",\"")}"],"mask":"${MASK_SHAPES.map((m) => m.key).join("|")}","font":"font from the list","spans":[{"s":"part of the text","font":"font from the list"}],"n":1}],`,
    "\"fonts\":[{\"name\":\"font name from the list\",\"role\":\"หัวข้อ|ข้อความ|ราคา\"}],\"mood\":\"อารมณ์/สไตล์ 1-2 ประโยค ภาษาไทย\",\"notes\":\"เทคนิคการจัดวางที่น่าเอาไปใช้ 2-4 ข้อ ภาษาไทย\"}",
    "palette: 4-7 dominant colours, most used first. zones: every layout block, x/y = top-left corner as a fraction of image width/height.",
    "Split overlapping things into separate zones: a person/product cut-out is its own \"product\" or \"image\" zone, separate from the background and from text behind it.",
    "Zone types: icon = small symbol; deco = sparkles/dots/stars/shapes (set n = how many); pill = capsule label with text; textbar = solid bar behind text; line = thin lines, grid, crop marks or frames; barcode = barcode/QR.",
    "layer: only when a zone overlaps the main person/product — \"back\" if it is behind it (e.g. headline behind the model), else \"front\".",
    "fx (text zones only, omit if none): outline = stroke without fill, ghost = faded watermark, shadow, glow/neon, gradient, grain/grunge, flip = mirrored, curve = text on a path.",
    "mask (image/product zones only, omit for a normal rectangle): the cut shape of the photo; window = inside a UI window frame; free = cut-out with no background.",
    "font: the closest match for that zone. spans: only when ONE word/line mixes different fonts (e.g. script first letter + serif rest) — list the parts in order.",
    "fonts / font / spans: use ONLY names from this list, exactly as written: " + fontNames.join(", ") + ".",
    "Never invent prices or text you cannot see.",
  ].join("\n");
}

/** ฟอนต์ต้องอยู่ในคลังเรา (ตัวเล็ก/ใหญ่ไม่สน) — ชื่อที่ไม่มี = ตัดทิ้ง · keep = ชื่อที่คนเลือกเองไว้แล้ว (ไม่ตัด) */
export function snapFonts(res: RefAiResult, allowed: string[]): RefAiResult {
  const map = new Map(allowed.map((n) => [n.toLowerCase().replace(/\s+/g, " ").trim(), n]));
  const snap = (n?: string) => (n ? map.get(n.toLowerCase().replace(/\s+/g, " ").trim()) ?? null : null);
  const fonts = res.fonts.map((f) => ({ ...f, name: snap(f.name) ?? "" })).filter((f) => f.name);
  const zones = res.zones.map((z) => {
    const out: RefZone = { ...z };
    const f = snap(z.font); if (f) out.font = f; else delete out.font;
    if (z.spans) {
      const sp = z.spans.map((s) => ({ s: s.s, font: snap(s.font) ?? "" })).filter((s) => s.font);
      if (sp.length >= 2) out.spans = sp; else delete out.spans;
    }
    return out;
  });
  return { ...res, fonts: fonts.filter((f, i) => fonts.findIndex((x) => x.name === f.name) === i), zones };
}

// ── รอบ 9: เทียบผล AI กับที่คนแก้ (จดไว้วัดผล — แก้อะไรบ่อยสุด) ──
export type ReadChangeKind = "type" | "move" | "size" | "font" | "text" | "fx" | "layer" | "mask" | "added" | "removed" | "palette" | "fonts" | "mood";
export const READ_CHANGE_LABEL: Record<ReadChangeKind, { th: string; en: string }> = {
  type: { th: "ชนิดกล่อง", en: "Box type" }, move: { th: "ตำแหน่งกล่อง", en: "Box position" }, size: { th: "ขนาดกล่อง", en: "Box size" },
  font: { th: "ฟอนต์ในกล่อง", en: "Box font" }, text: { th: "ข้อความในกล่อง", en: "Box text" }, fx: { th: "เอฟเฟกต์", en: "Effects" },
  layer: { th: "หน้า/หลังตัวแบบ", en: "Front/back" }, mask: { th: "ทรงตัดรูป", en: "Cut shape" },
  added: { th: "เพิ่มกล่องที่ AI ไม่เห็น", en: "Box AI missed" }, removed: { th: "ลบกล่องที่ AI เกิน", en: "Extra box removed" },
  palette: { th: "สีหลัก", en: "Palette" }, fonts: { th: "ฟอนต์รวม", en: "Fonts" }, mood: { th: "อารมณ์ภาพ", en: "Mood" },
};
export type ReadChange = { kind: ReadChangeKind; zone?: number; from?: string; to?: string };

const iou = (a: RefZone, b: RefZone) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy; const uni = a.w * a.h + b.w * b.h - inter;
  return uni > 0 ? inter / uni : 0;
};
const pct = (n: number) => `${Math.round(n * 100)}%`;
/** จับคู่กล่อง AI ↔ กล่องที่แก้แล้ว (ทับกันมากสุดก่อน) แล้วบอกทีละเรื่องว่าเปลี่ยนอะไร · ขยับ/ขยาย < 3% ไม่นับ */
export function diffRead(ai: RefAiResult, edited: RefAiResult): ReadChange[] {
  const out: ReadChange[] = [];
  const pairs: { a: number; e: number; s: number }[] = [];
  ai.zones.forEach((a, i) => edited.zones.forEach((e, j) => { const s = iou(a, e); if (s > 0.15) pairs.push({ a: i, e: j, s }); }));
  pairs.sort((p, q) => q.s - p.s);
  const usedA = new Set<number>(), usedE = new Set<number>();
  for (const p of pairs) {
    if (usedA.has(p.a) || usedE.has(p.e)) continue;
    usedA.add(p.a); usedE.add(p.e);
    const a = ai.zones[p.a], e = edited.zones[p.e];
    const z = p.e;
    if (a.t !== e.t) out.push({ kind: "type", zone: z, from: a.t, to: e.t });
    const dx = Math.max(Math.abs(a.x - e.x), Math.abs(a.y - e.y)), ds = Math.max(Math.abs(a.w - e.w), Math.abs(a.h - e.h));
    if (dx >= 0.03) out.push({ kind: "move", zone: z, to: pct(dx) });
    if (ds >= 0.03) out.push({ kind: "size", zone: z, to: pct(ds) });
    if ((a.font ?? "") !== (e.font ?? "") || JSON.stringify(a.spans ?? []) !== JSON.stringify(e.spans ?? [])) out.push({ kind: "font", zone: z, from: a.font ?? "", to: e.font ?? "" });
    if (a.c.trim() !== e.c.trim() && !e.f) out.push({ kind: "text", zone: z, from: a.c, to: e.c });
    if ([...(a.fx ?? [])].sort().join() !== [...(e.fx ?? [])].sort().join()) out.push({ kind: "fx", zone: z, from: (a.fx ?? []).join(","), to: (e.fx ?? []).join(",") });
    if ((a.layer ?? "") !== (e.layer ?? "")) out.push({ kind: "layer", zone: z, from: a.layer ?? "", to: e.layer ?? "" });
    if ((a.mask ?? "") !== (e.mask ?? "")) out.push({ kind: "mask", zone: z, from: a.mask ?? "", to: e.mask ?? "" });
  }
  edited.zones.forEach((e, j) => { if (!usedE.has(j)) out.push({ kind: "added", zone: j, to: e.t }); });
  ai.zones.forEach((a, i) => { if (!usedA.has(i)) out.push({ kind: "removed", from: a.t }); });
  if (ai.palette.map((p) => p.hex).join() !== edited.palette.map((p) => p.hex).join()) out.push({ kind: "palette" });
  if (ai.fonts.map((f) => f.name).join() !== edited.fonts.map((f) => f.name).join()) out.push({ kind: "fonts", from: ai.fonts.map((f) => f.name).join(", "), to: edited.fonts.map((f) => f.name).join(", ") });
  if (ai.mood.trim() !== edited.mood.trim()) out.push({ kind: "mood" });
  return out;
}
/** สรุปหลายรูป: เรื่องไหนถูกแก้กี่รูป (เรียงมากไปน้อย) */
export function summarizeChanges(list: ReadChange[][]): { kind: ReadChangeKind; refs: number; times: number }[] {
  const m = new Map<ReadChangeKind, { refs: number; times: number }>();
  for (const changes of list) {
    const seen = new Set<ReadChangeKind>();
    for (const c of changes) {
      const v = m.get(c.kind) ?? { refs: 0, times: 0 };
      v.times++; if (!seen.has(c.kind)) { v.refs++; seen.add(c.kind); }
      m.set(c.kind, v);
    }
  }
  return [...m.entries()].map(([kind, v]) => ({ kind, ...v })).sort((a, b) => b.refs - a.refs || b.times - a.times);
}
export const READ_ASK = "อ่านรูปตัวอย่างนี้: สีหลัก · กล่องจัดวาง · ฟอนต์ใกล้เคียง · อารมณ์ภาพ";

/** เรียงลำดับใหม่ — ids ที่ส่งมาต้องเป็นชุดเดียวกับของเดิม */
export function reorderIds(current: string[], next: unknown): string[] | null {
  if (!Array.isArray(next)) return null;
  const ids = next.filter((x): x is string => typeof x === "string");
  if (ids.length !== current.length || new Set(ids).size !== ids.length) return null;
  const set = new Set(current);
  return ids.every((x) => set.has(x)) ? ids : null;
}
