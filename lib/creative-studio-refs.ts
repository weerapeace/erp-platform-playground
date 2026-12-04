// ============================================================
// 🎨 Creative Studio รอบ 2 — รูปตัวอย่าง + ผล "AI อ่านรูป" (กติกาบริสุทธิ์ ใช้ทั้งหน้าและ API)
//   ผลอ่าน = { palette, zones, fonts, mood, notes } · zones เป็นสัดส่วน 0–1 ของรูป (ลากแก้บนรูปใหญ่ได้)
//   คนแก้ทับได้ทุกช่อง (ai_edited_at) · อ่านใหม่ = ทับผลเดิม (ย้อนได้จาก audit)
// ============================================================

export const STUDIO_REFS_TABLE = "studio_references";
export const STUDIO_READ_KEY = "ai.studio_read_image";
export const STUDIO_READ_DEFAULT_MODEL = "gpt-4.1-mini";
export const STUDIO_REF_TAG = "Studio reference";
export const STUDIO_REFS_MAX = 30;

export const ZONE_TYPES = [
  { key: "headline", th: "หัวข้อหลัก", en: "Headline", color: "#7c3aed" },
  { key: "subhead",  th: "ข้อความรอง", en: "Subhead", color: "#2563eb" },
  { key: "product",  th: "สินค้า",     en: "Product", color: "#059669" },
  { key: "price",    th: "ราคา/โปร",   en: "Price / promo", color: "#dc2626" },
  { key: "cta",      th: "ปุ่ม/CTA",   en: "Button / CTA", color: "#ea580c" },
  { key: "logo",     th: "โลโก้",      en: "Logo", color: "#0f172a" },
  { key: "badge",    th: "ป้าย/สติกเกอร์", en: "Badge / sticker", color: "#db2777" },
  { key: "image",    th: "รูปประกอบ",  en: "Supporting image", color: "#0891b2" },
  { key: "text",     th: "ข้อความอื่น", en: "Other text", color: "#64748b" },
] as const;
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
export type RefZone = { t: ZoneType; x: number; y: number; w: number; h: number; c: string; f?: ZoneFill };

/** กล่องชนิดนี้ใส่อะไรได้ → แผงข้างโชว์ปุ่มตามนี้ */
export type ZoneFillKind = "asset" | "sku" | "price" | "copy" | "element";
export function zoneFillKind(t: ZoneType): ZoneFillKind {
  if (t === "logo" || t === "image") return "asset";
  if (t === "product") return "sku";
  if (t === "price") return "price";
  if (t === "badge") return "element";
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
    const f = cleanFill(r.f);
    zones.push(f ? { t, x, y, w, h, c: str(r.c, 200), f } : { t, x, y, w, h, c: str(r.c, 200) });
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
    if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, error: "ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://" };
    return { ok: true, url: u.toString() };
  } catch { return { ok: false, error: "ลิงก์หน้าต้นทางไม่ถูกต้อง" }; }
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
  return [
    "You are a senior graphic designer analysing a reference banner/ad image for a Thai fashion brand team.",
    "Return ONLY JSON: {\"palette\":[{\"hex\":\"#RRGGBB\",\"name\":\"ชื่อสีภาษาไทยสั้น ๆ\"}],",
    "\"zones\":[{\"t\":\"headline|subhead|product|price|cta|logo|badge|image|text\",\"x\":0-1,\"y\":0-1,\"w\":0-1,\"h\":0-1,\"c\":\"ข้อความที่เห็นหรือคำอธิบายสั้น ภาษาไทย\"}],",
    "\"fonts\":[{\"name\":\"font name from the list\",\"role\":\"หัวข้อ|ข้อความ|ราคา\"}],\"mood\":\"อารมณ์/สไตล์ 1-2 ประโยค ภาษาไทย\",\"notes\":\"เทคนิคการจัดวางที่น่าเอาไปใช้ 2-4 ข้อ ภาษาไทย\"}",
    "palette: 4-7 dominant colours, most used first. zones: every main layout block, x/y = top-left corner as a fraction of image width/height.",
    "fonts: pick 1-3 closest matches ONLY from this list: " + fontNames.join(", ") + ".",
    "Never invent prices or text you cannot see.",
  ].join("\n");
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
