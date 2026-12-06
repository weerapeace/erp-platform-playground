/**
 * ขนาดรูปตอนอัปโหลด แยกตามจุด (ของกลาง · pure ใช้ได้ทั้งหน้าจอและ API) — เจ้าของสั่ง 2026-12-05
 *   ค่าเริ่มต้นของแต่ละจุดอยู่ที่ UPLOAD_SPOTS · แอดมินแก้ได้ที่ /master/storage-rules แท็บ "ขนาดรูปตอนอัปโหลด"
 *   ที่แก้แล้วเก็บในตาราง erp_image_upload_rules (เฉพาะจุดที่แก้) · "กลับค่าเริ่มต้น" = ลบแถว
 *   ตอนอัปแต่ละครั้ง ผู้ใช้สลับ "ย่อรอบนี้ / เก็บต้นฉบับ" ได้ (components/upload-resize)
 * คู่มือ docs/image-upload-rules.md
 */

export type ResizeRuleMode = "resize" | "none" | "ask";

export const UPLOAD_SPOT_KEYS = ["parent_gallery", "sku_gallery", "parent_description", "product_router", "image_attach", "asset_library", "image_input"] as const;
export type UploadSpotKey = (typeof UPLOAD_SPOT_KEYS)[number];

/** max_kb = ไฟล์ไม่เกินกี่ KB (null = ไม่จำกัด) · เกิน → ลดคุณภาพทีละขั้นจนถึง min_quality แล้วค่อยลดขนาด px */
/** only_over_kb = ย่อเฉพาะไฟล์ที่ใหญ่กว่ากี่ KB (null = ย่อทุกไฟล์) · ไฟล์เล็กกว่านี้อัปตามเดิม (เจ้าของสั่ง 2026-12-06 · คลังไฟล์ค่าเริ่ม 1 MB) */
type RuleValues = { mode: ResizeRuleMode; max_px: number | null; quality: number; max_kb: number | null; min_quality: number; only_over_kb: number | null };

export const DEFAULT_MIN_QUALITY = 60;
export const MAX_KB_RANGE = [50, 20000] as const;

export type UploadSpotDef = {
  key: UploadSpotKey;
  label: string; label_en: string;
  hint: string; hint_en: string;
  defaults: RuleValues;
  /** วัดด้านไหน: width = ด้านกว้าง (แกลเลอรีสินค้า/คลัง) · long = ด้านยาวสุด */
  side: "width" | "long";
  /** true = เว้นช่องขนาดว่างได้ = "ตามช่อง (อัตโนมัติ)" */
  allowAuto?: boolean;
};

export const UPLOAD_SPOTS: UploadSpotDef[] = [
  { key: "parent_gallery", label: "รูปสินค้า Parent SKU", label_en: "Parent SKU images", hint: "แกลเลอรีในลิ้นชัก Parent", hint_en: "Gallery in the Parent drawer", side: "width", defaults: { mode: "resize", max_px: 1500, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null } },
  { key: "sku_gallery", label: "รูปสินค้า SKU ลูก", label_en: "SKU images", hint: "แกลเลอรีในลิ้นชัก SKU · ลากรูปลงการ์ด SKU", hint_en: "Gallery in the SKU drawer · drop onto SKU cards", side: "width", defaults: { mode: "resize", max_px: 1500, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null } },
  { key: "parent_description", label: "รูป Description", label_en: "Description images", hint: "ใต้แกลเลอรี Parent", hint_en: "Below the Parent gallery", side: "width", defaults: { mode: "resize", max_px: 1500, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null } },
  { key: "product_router", label: "ตัวจัดรูปสินค้าหลายรูป", label_en: "Product image router", hint: "ลากโฟลเดอร์ลงหลายช่องทีเดียว · เว้นว่าง = ขนาดตามช่อง", hint_en: "Drop folders into many slots · blank = per-slot size", side: "width", allowAuto: true, defaults: { mode: "resize", max_px: null, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null } },
  { key: "image_attach", label: "แนบรูปงาน / บรีฟ / คอนเทนต์", label_en: "Task / brief / content images", hint: "ช่องแนบรูปกลาง · ค่าเดิม = แต่ละช่องใช้ขนาดของตัวเอง", hint_en: "Shared attach box · default = each box keeps its own size", side: "long", defaults: { mode: "resize", max_px: 1600, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null } },
  { key: "asset_library", label: "อัปเข้าคลังรูปกลาง", label_en: "Asset library upload", hint: "ป๊อปอัปโหลดในหน้าคลังรูป", hint_en: "Upload popup on the library page", side: "width", defaults: { mode: "resize", max_px: 1200, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: 1024 } },
  { key: "image_input", label: "ช่องรูปเดี่ยว", label_en: "Single image field", hint: "โลโก้ ปก ไอคอน ในฟอร์ม", hint_en: "Logo, cover, icon fields in forms", side: "long", defaults: { mode: "none", max_px: 2400, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null } },
];

export const UPLOAD_SPOT_BY_KEY = Object.fromEntries(UPLOAD_SPOTS.map((s) => [s.key, s])) as Record<UploadSpotKey, UploadSpotDef>;

export type ImageUploadRule = RuleValues & {
  spot: UploadSpotKey;
  /** true = ยังเป็นค่าเริ่มต้น (ไม่มีแถวในตาราง) */
  is_default: boolean;
  updated_by: string | null;
  updated_at: string | null;
};

export type ImageUploadRuleRow = { spot_key: string; mode: string; max_px: number | null; quality: number; max_kb?: number | null; min_quality?: number | null; only_over_kb?: number | null; updated_by: string | null; updated_at: string | null };

export function isUploadSpotKey(k: unknown): k is UploadSpotKey {
  return typeof k === "string" && (UPLOAD_SPOT_KEYS as readonly string[]).includes(k);
}

export function defaultRule(spot: UploadSpotKey): ImageUploadRule {
  return { spot, ...UPLOAD_SPOT_BY_KEY[spot].defaults, is_default: true, updated_by: null, updated_at: null };
}

/** รวมค่าเริ่มต้นในโค้ด + แถวที่แอดมินแก้ → ครบทุกจุด เรียงตาม UPLOAD_SPOTS */
export function mergeRules(rows: ImageUploadRuleRow[]): ImageUploadRule[] {
  const byKey = new Map(rows.map((r) => [r.spot_key, r]));
  return UPLOAD_SPOTS.map((s) => {
    const r = byKey.get(s.key);
    if (!r) return defaultRule(s.key);
    const mode: ResizeRuleMode = r.mode === "none" || r.mode === "ask" ? r.mode : "resize";
    return { spot: s.key, mode, max_px: r.max_px ?? (s.allowAuto ? null : s.defaults.max_px), quality: r.quality || 85, max_kb: r.max_kb ?? null, min_quality: r.min_quality ?? DEFAULT_MIN_QUALITY, only_over_kb: r.only_over_kb ?? null, is_default: false, updated_by: r.updated_by, updated_at: r.updated_at };
  });
}

export type RulePatch = { mode?: unknown; max_px?: unknown; quality?: unknown; max_kb?: unknown; min_quality?: unknown; only_over_kb?: unknown };

/** ตรวจค่าที่ส่งมาแก้ → ค่าที่บันทึกได้ หรือข้อความผิดพลาดภาษาคน */
export function validateImageRulePatch(spot: UploadSpotKey, cur: ImageUploadRule, p: RulePatch): { values: RuleValues; error?: undefined } | { error: string } {
  const def = UPLOAD_SPOT_BY_KEY[spot];
  const mode = p.mode === undefined ? cur.mode : p.mode;
  if (mode !== "resize" && mode !== "none" && mode !== "ask") return { error: "เลือกโหมดไม่ถูกต้อง" };
  let max_px: number | null = cur.max_px;
  if (p.max_px !== undefined) {
    if (p.max_px === null || p.max_px === "") {
      if (!def.allowAuto) return { error: "ใส่ขนาดเป็นตัวเลข (400 – 8000 px)" };
      max_px = null;
    } else {
      const n = Math.round(Number(p.max_px));
      if (!Number.isFinite(n) || n < 400 || n > 8000) return { error: "ขนาดต้องอยู่ระหว่าง 400 – 8000 px" };
      max_px = n;
    }
  }
  let quality = cur.quality;
  if (p.quality !== undefined) {
    const q = Math.round(Number(p.quality));
    if (!Number.isFinite(q) || q < 50 || q > 100) return { error: "คุณภาพรูปต้องอยู่ระหว่าง 50 – 100%" };
    quality = q;
  }
  let max_kb = cur.max_kb;
  if (p.max_kb !== undefined) {
    if (p.max_kb === null || p.max_kb === "") max_kb = null;
    else {
      const n = Math.round(Number(p.max_kb));
      if (!Number.isFinite(n) || n < MAX_KB_RANGE[0] || n > MAX_KB_RANGE[1]) return { error: "ขนาดไฟล์ต้องอยู่ระหว่าง 50 KB – 20 MB (หรือเว้นว่าง = ไม่จำกัด)" };
      max_kb = n;
    }
  }
  let min_quality = cur.min_quality;
  if (p.min_quality !== undefined) {
    const q = Math.round(Number(p.min_quality));
    if (!Number.isFinite(q) || q < 30 || q > 100) return { error: "คุณภาพต่ำสุดต้องอยู่ระหว่าง 30 – 100%" };
    min_quality = q;
  }
  let only_over_kb = cur.only_over_kb;
  if (p.only_over_kb !== undefined) {
    if (p.only_over_kb === null || p.only_over_kb === "") only_over_kb = null;
    else {
      const n = Math.round(Number(p.only_over_kb));
      if (!Number.isFinite(n) || n < MAX_KB_RANGE[0] || n > MAX_KB_RANGE[1]) return { error: "“ย่อเฉพาะไฟล์ที่ใหญ่กว่า” ต้องอยู่ระหว่าง 50 KB – 20 MB (หรือเว้นว่าง = ย่อทุกไฟล์)" };
      only_over_kb = n;
    }
  }
  return { values: { mode, max_px, quality, max_kb, min_quality, only_over_kb } };
}

/** ตอนอัป ผู้ใช้เลือกเอง: rule = ตามที่ตั้ง · resize = ย่อรอบนี้ · original = เก็บต้นฉบับรอบนี้ */
export type ResizeOverride = "rule" | "resize" | "original";

export type ResizeDecision =
  | { kind: "resize"; px: number | null; quality: number; maxKb: number | null; minQuality: number; onlyOverKb?: number | null }   // px null = ตามช่อง (ตัวจัดรูปสินค้า) · onlyOverKb = ไฟล์เล็กกว่านี้ไม่ย่อ
  | { kind: "original" }
  | { kind: "ask"; px: number | null; quality: number; maxKb: number | null; minQuality: number; onlyOverKb?: number | null };

/** ตัดสินว่ารอบนี้ย่อหรือไม่ · fallbackPx = ขนาดของช่องเอง (ใช้เมื่อกฎยังเป็นค่าเริ่ม หรือกดย่อเองแต่กฎตั้งไม่ย่อ) */
export function decideResize(rule: ImageUploadRule, override: ResizeOverride = "rule", fallbackPx?: number | null): ResizeDecision {
  const px = rule.is_default && fallbackPx !== undefined ? fallbackPx : rule.max_px;
  const quality = rule.quality;
  const cap = { maxKb: rule.max_kb, minQuality: Math.min(rule.min_quality, quality), onlyOverKb: rule.only_over_kb };
  if (override === "original") return { kind: "original" };
  if (override === "resize") return { kind: "resize", px: px ?? fallbackPx ?? UPLOAD_SPOT_BY_KEY[rule.spot].defaults.max_px, quality, ...cap, onlyOverKb: null };   // กดย่อเอง = ย่อทุกไฟล์
  if (rule.mode === "none") return { kind: "original" };
  if (rule.mode === "ask") return { kind: "ask", px, quality, ...cap };
  return { kind: "resize", px, quality, ...cap };
}

/** ข้อความสั้นบอกว่ารอบนี้จะทำอะไร เช่น "ย่อ ≤1500px" / "เก็บต้นฉบับ" */
export function decisionLabel(d: ResizeDecision, lang: "th" | "en" = "th"): string {
  if (d.kind === "original") return lang === "th" ? "เก็บต้นฉบับ" : "Keep original";
  if (d.kind === "ask") return lang === "th" ? "ถามตอนอัป" : "Ask on upload";
  if (d.px == null) return lang === "th" ? "ย่อตามช่อง" : "Per-slot size";
  const over = d.onlyOverKb ? (lang === "th" ? ` (เกิน ${formatKb(d.onlyOverKb)})` : ` (over ${formatKb(d.onlyOverKb)})`) : "";
  return (lang === "th" ? `ย่อ ≤${d.px.toLocaleString()}px` : `Resize ≤${d.px.toLocaleString()}px`) + over;
}

/** ขั้นคุณภาพที่จะลองเมื่อไฟล์ใหญ่เกิน (ไฟล์เข้ามาที่คุณภาพ start แล้ว) เช่น 85,60 → [79,73,67,61,60] */
export function qualitySteps(start: number, min: number): number[] {
  const out: number[] = [];
  for (let q = Math.min(start, 95) - 6; q > min; q -= 6) out.push(q);
  if (min < start) out.push(min);
  return out;
}

/** แสดงขนาดไฟล์อ่านง่าย: 470 KB / 1.5 MB */
export function formatKb(kb: number): string {
  return kb >= 1024 ? `${(kb / 1024).toFixed(kb % 1024 === 0 ? 0 : 1)} MB` : `${Math.round(kb)} KB`;
}

/** ข้อความแจ้งมุมจอเมื่อระบบลดไฟล์ให้ไม่เกินเพดาน */
export function capNoteText(name: string, c: { kb: number; quality: number; px: number | null; over: boolean }, maxKb: number): string {
  const how = `คุณภาพ ${c.quality}%${c.px ? ` · ย่อเหลือ ${c.px.toLocaleString()}px` : ""}`;
  return c.over
    ? `${name}: ลดสุดแล้วยัง ${formatKb(c.kb)} (เกิน ${formatKb(maxKb)}) · ${how}`
    : `${name}: ลดเหลือ ${formatKb(c.kb)} (${how})`;
}
