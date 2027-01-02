/**
 * ขนาดรูปตอนอัปโหลด แยกตามจุด (ของกลาง · pure ใช้ได้ทั้งหน้าจอและ API) — เจ้าของสั่ง 2026-12-05
 *   ค่าเริ่มต้นของแต่ละจุดอยู่ที่ UPLOAD_SPOTS · แอดมินแก้ได้ที่ /master/storage-rules แท็บ "ขนาดรูปตอนอัปโหลด"
 *   ที่แก้แล้วเก็บในตาราง erp_image_upload_rules (เฉพาะจุดที่แก้) · "กลับค่าเริ่มต้น" = ลบแถว
 *   ตอนอัปแต่ละครั้ง ผู้ใช้สลับ "ย่อรอบนี้ / เก็บต้นฉบับ" ได้ (components/upload-resize)
 * คู่มือ docs/image-upload-rules.md
 */

import { tr } from "@/lib/lang";

export type ResizeRuleMode = "resize" | "none" | "ask";

export const UPLOAD_SPOT_KEYS = ["parent_gallery", "sku_gallery", "parent_description", "product_router", "image_attach", "asset_library", "image_input", "gift_card", "content_plan_photos", "content_plan_brief", "stock_count"] as const;
export type UploadSpotKey = (typeof UPLOAD_SPOT_KEYS)[number];

/** max_kb = ไฟล์ไม่เกินกี่ KB (null = ไม่จำกัด) · เกิน → ลดคุณภาพทีละขั้นจนถึง min_quality แล้วค่อยลดขนาด px */
/** only_over_kb = ย่อเฉพาะไฟล์ที่ใหญ่กว่ากี่ KB (null = ย่อทุกไฟล์) · ไฟล์เล็กกว่านี้อัปตามเดิม (เจ้าของสั่ง 2026-12-06 · คลังไฟล์ค่าเริ่ม 1 MB) */
/** format = ชนิดไฟล์ที่เก็บ (keep = ชนิดเดิม · webp = WebP พื้นใส) · keep_drive = ส่งไฟล์เต็มไปเก็บ Google Drive ด้วยเมื่อไฟล์ในระบบถูกย่อ
 *  drive_folder = รหัสโฟลเดอร์ Drive ที่แอดมินเลือก (null = โฟลเดอร์เริ่มต้นของจุด) — เจ้าของเลือก 2026-12-14 "ย่อรูปในการ์ด รอบ 2" */
type RuleValues = {
  mode: ResizeRuleMode; max_px: number | null; quality: number; max_kb: number | null; min_quality: number; only_over_kb: number | null;
  format: ImageFormat; keep_drive: boolean; drive_folder: string | null; drive_folder_name: string | null;
};
export type ImageFormat = "keep" | "webp";
/** ค่าเริ่มของช่องใหม่ (ชนิดไฟล์/Drive) สำหรับจุดที่ยังไม่รองรับ */
const PLAIN = { format: "keep" as ImageFormat, keep_drive: false, drive_folder: null, drive_folder_name: null };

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
  /** ช่องตั้งค่าเพิ่มที่จุดนี้รองรับจริง (ต่อโค้ดอัปแล้ว) — format = เลือกชนิดไฟล์ · drive = เก็บต้นฉบับที่ Drive */
  features?: { format?: boolean; drive?: boolean };
  /** ชื่อโฟลเดอร์ต้นฉบับเริ่มต้นใน Drive (ใต้โฟลเดอร์หลักของ ERP · แยกโฟลเดอร์ย่อยรายเดือน) */
  driveFolder?: string; driveFolder_en?: string;
};

export const UPLOAD_SPOTS: UploadSpotDef[] = [
  { key: "parent_gallery", label: "รูปสินค้า Parent SKU", label_en: "Parent SKU images", hint: "แกลเลอรีในลิ้นชัก Parent", hint_en: "Gallery in the Parent drawer", side: "width", defaults: { mode: "resize", max_px: 1500, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  { key: "sku_gallery", label: "รูปสินค้า SKU ลูก", label_en: "SKU images", hint: "แกลเลอรีในลิ้นชัก SKU · ลากรูปลงการ์ด SKU", hint_en: "Gallery in the SKU drawer · drop onto SKU cards", side: "width", defaults: { mode: "resize", max_px: 1500, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  { key: "parent_description", label: "รูป Description", label_en: "Description images", hint: "ใต้แกลเลอรี Parent", hint_en: "Below the Parent gallery", side: "width", defaults: { mode: "resize", max_px: 1500, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  { key: "product_router", label: "ตัวจัดรูปสินค้าหลายรูป", label_en: "Product image router", hint: "ลากโฟลเดอร์ลงหลายช่องทีเดียว · เว้นว่าง = ขนาดตามช่อง", hint_en: "Drop folders into many slots · blank = per-slot size", side: "width", allowAuto: true, defaults: { mode: "resize", max_px: null, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  { key: "image_attach", label: "แนบรูปงาน / บรีฟ / คอนเทนต์", label_en: "Task / brief / content images", hint: "ช่องแนบรูปกลาง · ค่าเดิม = แต่ละช่องใช้ขนาดของตัวเอง", hint_en: "Shared attach box · default = each box keeps its own size", side: "long", defaults: { mode: "resize", max_px: 1600, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  { key: "asset_library", label: "อัปเข้าคลังรูปกลาง", label_en: "Asset library upload", hint: "ป๊อปอัปโหลดในหน้าคลังรูป", hint_en: "Upload popup on the library page", side: "width", defaults: { mode: "resize", max_px: 1200, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: 1024, ...PLAIN } },
  { key: "content_plan_photos", label: "รูป → แผนคอนเทนต์", label_en: "Photos → content plans", hint: "ป๊อปวางแผนแบบ Mass ขั้นเริ่มจากรูป · ลากรูปลงช่องวันในปฏิทิน", hint_en: "Mass plan \u2018start from photos\u2019 step · drop photos on a calendar day", side: "long", defaults: { mode: "resize", max_px: 1600, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  // รูปอ้างอิงในแผน/บรีฟ (ป๊อปเพิ่ม/แก้แผนในปฏิทินคอนเทนต์) — เจ้าของสั่ง 2026-12-15: ไฟล์ไม่เกิน 600KB ตั้งครั้งเดียว เปลี่ยนทีหลังได้
  { key: "content_plan_brief", label: "รูปอ้างอิงในแผน / บรีฟ", label_en: "Plan / brief reference images", hint: "กล่องบรีฟในป๊อปเพิ่ม/แก้แผน (ปฏิทินคอนเทนต์)", hint_en: "Brief box in the add/edit plan popup (content calendar)", side: "long", defaults: { mode: "resize", max_px: 1600, quality: 85, max_kb: 600, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  { key: "stock_count", label: "รูปจากหน้านับสต๊อก", label_en: "Stock count photos", hint: "ฟอร์มสินค้าใหม่ / ข้อมูลสินค้าในหน้านับ", hint_en: "New product form / product info on the count page", side: "long", defaults: { mode: "resize", max_px: 1600, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  { key: "image_input", label: "ช่องรูปเดี่ยว", label_en: "Single image field", hint: "โลโก้ ปก ไอคอน ในฟอร์ม", hint_en: "Logo, cover, icon fields in forms", side: "long", defaults: { mode: "none", max_px: 2400, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, ...PLAIN } },
  { key: "gift_card", label: "รูปในการ์ด", label_en: "Card images", hint: "ตัวออกแบบการ์ด · โยนรูป / รูป PNG / รูปพื้น · Creative Studio", hint_en: "Card designer · dropped images / PNG / background · Creative Studio", side: "long",
    features: { format: true, drive: true }, driveFolder: "รูปการ์ด (ต้นฉบับ)", driveFolder_en: "Card images (originals)",
    defaults: { mode: "resize", max_px: 1800, quality: 85, max_kb: null, min_quality: DEFAULT_MIN_QUALITY, only_over_kb: null, format: "webp", keep_drive: true, drive_folder: null, drive_folder_name: null } },
];

export const UPLOAD_SPOT_BY_KEY = Object.fromEntries(UPLOAD_SPOTS.map((s) => [s.key, s])) as Record<UploadSpotKey, UploadSpotDef>;

export type ImageUploadRule = RuleValues & {
  spot: UploadSpotKey;
  /** true = ยังเป็นค่าเริ่มต้น (ไม่มีแถวในตาราง) */
  is_default: boolean;
  updated_by: string | null;
  updated_at: string | null;
};

export type ImageUploadRuleRow = {
  spot_key: string; mode: string; max_px: number | null; quality: number; max_kb?: number | null; min_quality?: number | null; only_over_kb?: number | null;
  format?: string | null; keep_drive?: boolean | null; drive_folder?: string | null; drive_folder_name?: string | null;
  updated_by: string | null; updated_at: string | null;
};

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
    const format: ImageFormat = s.features?.format && (r.format === "webp" || r.format === "keep") ? r.format : s.defaults.format;
    const keep_drive = s.features?.drive ? r.keep_drive ?? s.defaults.keep_drive : false;
    const drive_folder = s.features?.drive ? r.drive_folder ?? null : null;
    return {
      spot: s.key, mode, max_px: r.max_px ?? (s.allowAuto ? null : s.defaults.max_px), quality: r.quality || 85, max_kb: r.max_kb ?? null, min_quality: r.min_quality ?? DEFAULT_MIN_QUALITY, only_over_kb: r.only_over_kb ?? null,
      format, keep_drive, drive_folder, drive_folder_name: drive_folder ? r.drive_folder_name ?? null : null,
      is_default: false, updated_by: r.updated_by, updated_at: r.updated_at,
    };
  });
}

export type RulePatch = { mode?: unknown; max_px?: unknown; quality?: unknown; max_kb?: unknown; min_quality?: unknown; only_over_kb?: unknown; format?: unknown; keep_drive?: unknown; drive_folder?: unknown };

/** ลิงก์/รหัสโฟลเดอร์ Drive ที่วางมา → รหัสโฟลเดอร์ (ไม่ใช่ลิงก์โฟลเดอร์ = null) */
export function parseDriveFolderInput(v: string): string | null {
  const s = v.trim();
  const m = /\/folders\/([A-Za-z0-9_-]{10,})/.exec(s) ?? /[?&]id=([A-Za-z0-9_-]{10,})/.exec(s);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{10,}$/.test(s) ? s : null;
}

/** จุดนี้เก็บต้นฉบับที่ Drive ไหม (เปิดในกฎ + จุดรองรับ) */
export function keepsOriginalOnDrive(rule: ImageUploadRule): boolean {
  return !!UPLOAD_SPOT_BY_KEY[rule.spot].features?.drive && rule.keep_drive;
}

/** ตรวจค่าที่ส่งมาแก้ → ค่าที่บันทึกได้ หรือข้อความผิดพลาดภาษาคน */
export function validateImageRulePatch(spot: UploadSpotKey, cur: ImageUploadRule, p: RulePatch): { values: RuleValues; error?: undefined } | { error: string } {
  const def = UPLOAD_SPOT_BY_KEY[spot];
  const mode = p.mode === undefined ? cur.mode : p.mode;
  if (mode !== "resize" && mode !== "none" && mode !== "ask") return { error: tr("เลือกโหมดไม่ถูกต้อง", "The selected mode is not valid") };
  let max_px: number | null = cur.max_px;
  if (p.max_px !== undefined) {
    if (p.max_px === null || p.max_px === "") {
      if (!def.allowAuto) return { error: tr("ใส่ขนาดเป็นตัวเลข (400 – 8000 px)", "Enter the size as a number (400 – 8000 px)") };
      max_px = null;
    } else {
      const n = Math.round(Number(p.max_px));
      if (!Number.isFinite(n) || n < 400 || n > 8000) return { error: tr("ขนาดต้องอยู่ระหว่าง 400 – 8000 px", "The size must be 400 – 8000 px") };
      max_px = n;
    }
  }
  let quality = cur.quality;
  if (p.quality !== undefined) {
    const q = Math.round(Number(p.quality));
    if (!Number.isFinite(q) || q < 50 || q > 100) return { error: tr("คุณภาพรูปต้องอยู่ระหว่าง 50 – 100%", "Image quality must be 50 – 100%") };
    quality = q;
  }
  let max_kb = cur.max_kb;
  if (p.max_kb !== undefined) {
    if (p.max_kb === null || p.max_kb === "") max_kb = null;
    else {
      const n = Math.round(Number(p.max_kb));
      if (!Number.isFinite(n) || n < MAX_KB_RANGE[0] || n > MAX_KB_RANGE[1]) return { error: tr("ขนาดไฟล์ต้องอยู่ระหว่าง 50 KB – 20 MB (หรือเว้นว่าง = ไม่จำกัด)", "File size must be 50 KB – 20 MB (or leave empty = no limit)") };
      max_kb = n;
    }
  }
  let min_quality = cur.min_quality;
  if (p.min_quality !== undefined) {
    const q = Math.round(Number(p.min_quality));
    if (!Number.isFinite(q) || q < 30 || q > 100) return { error: tr("คุณภาพต่ำสุดต้องอยู่ระหว่าง 30 – 100%", "Minimum quality must be 30 – 100%") };
    min_quality = q;
  }
  let only_over_kb = cur.only_over_kb;
  if (p.only_over_kb !== undefined) {
    if (p.only_over_kb === null || p.only_over_kb === "") only_over_kb = null;
    else {
      const n = Math.round(Number(p.only_over_kb));
      if (!Number.isFinite(n) || n < MAX_KB_RANGE[0] || n > MAX_KB_RANGE[1]) return { error: tr("“ย่อเฉพาะไฟล์ที่ใหญ่กว่า” ต้องอยู่ระหว่าง 50 KB – 20 MB (หรือเว้นว่าง = ย่อทุกไฟล์)", "“Only reduce files larger than” must be 50 KB – 20 MB (or leave empty = reduce every file)") };
      only_over_kb = n;
    }
  }
  let format = cur.format;
  if (p.format !== undefined) {
    if (!def.features?.format) return { error: tr("จุดนี้ยังเลือกชนิดไฟล์ไม่ได้", "File types cannot be chosen here yet") };
    if (p.format !== "keep" && p.format !== "webp") return { error: tr("เลือกชนิดไฟล์ไม่ถูกต้อง", "The selected file type is not valid") };
    format = p.format;
  }
  let keep_drive = cur.keep_drive;
  if (p.keep_drive !== undefined) {
    if (!def.features?.drive) return { error: tr("จุดนี้ยังเก็บต้นฉบับที่ Drive ไม่ได้", "Originals cannot be kept in Drive here yet") };
    if (typeof p.keep_drive !== "boolean") return { error: tr("ค่าเก็บต้นฉบับไม่ถูกต้อง", "The keep-original setting is not valid") };
    keep_drive = p.keep_drive;
  }
  let drive_folder = cur.drive_folder, drive_folder_name = cur.drive_folder_name;
  if (p.drive_folder !== undefined) {
    if (!def.features?.drive) return { error: tr("จุดนี้ยังเก็บต้นฉบับที่ Drive ไม่ได้", "Originals cannot be kept in Drive here yet") };
    if (p.drive_folder === null || p.drive_folder === "") { drive_folder = null; drive_folder_name = null; }
    else {
      const id = typeof p.drive_folder === "string" ? parseDriveFolderInput(p.drive_folder) : null;
      if (!id) return { error: tr("วางลิงก์โฟลเดอร์ Google Drive (drive.google.com/drive/folders/…)", "Paste a Google Drive folder link (drive.google.com/drive/folders/…)") };
      if (id !== cur.drive_folder) { drive_folder = id; drive_folder_name = null; }   // ชื่อโฟลเดอร์ API เติมหลังเช็กสิทธิ์
    }
  }
  return { values: { mode, max_px, quality, max_kb, min_quality, only_over_kb, format, keep_drive, drive_folder, drive_folder_name } };
}

/** ตอนอัป ผู้ใช้เลือกเอง: rule = ตามที่ตั้ง · resize = ย่อรอบนี้ · original = เก็บต้นฉบับรอบนี้ · ตัวเลข = ย่อเหลือ px นี้รอบนี้ (ปุ่มขนาดในกล่องโยนรูป) */
export type ResizeOverride = "rule" | "resize" | "original" | number;

/** ปุ่มขนาดให้กดเลือกเฉพาะรอบ (px) — ใช้ทุกช่องอัปรูป (ResizeToggle / ImageDropBox) */
export const RESIZE_SIZE_CHOICES = [800, 1200, 1600, 2400] as const;

export type ResizeDecision =
  | { kind: "resize"; px: number | null; quality: number; maxKb: number | null; minQuality: number; onlyOverKb?: number | null; format?: ImageFormat }   // px null = ตามช่อง (ตัวจัดรูปสินค้า) · onlyOverKb = ไฟล์เล็กกว่านี้ไม่ย่อ · format webp = แปลงเป็น WebP พื้นใส
  | { kind: "original" }
  | { kind: "ask"; px: number | null; quality: number; maxKb: number | null; minQuality: number; onlyOverKb?: number | null; format?: ImageFormat };

/** ตัดสินว่ารอบนี้ย่อหรือไม่ · fallbackPx = ขนาดของช่องเอง (ใช้เมื่อกฎยังเป็นค่าเริ่ม หรือกดย่อเองแต่กฎตั้งไม่ย่อ) */
export function decideResize(rule: ImageUploadRule, override: ResizeOverride = "rule", fallbackPx?: number | null): ResizeDecision {
  const px = rule.is_default && fallbackPx !== undefined ? fallbackPx : rule.max_px;
  const quality = rule.quality;
  const cap = { maxKb: rule.max_kb, minQuality: Math.min(rule.min_quality, quality), onlyOverKb: rule.only_over_kb, ...(rule.format === "webp" ? { format: "webp" as const } : {}) };
  if (override === "original") return { kind: "original" };
  if (typeof override === "number" && override > 0) return { kind: "resize", px: Math.round(override), quality, ...cap, onlyOverKb: null };   // กดปุ่มขนาด = ย่อทุกไฟล์ตามนั้น
  if (override === "resize") return { kind: "resize", px: px ?? fallbackPx ?? UPLOAD_SPOT_BY_KEY[rule.spot].defaults.max_px, quality, ...cap, onlyOverKb: null };   // กดย่อเอง = ย่อทุกไฟล์
  if (rule.mode === "none") return { kind: "original" };
  if (rule.mode === "ask") return { kind: "ask", px, quality, ...cap };
  return { kind: "resize", px, quality, ...cap };
}

/** ข้อความสั้นบอกว่ารอบนี้จะทำอะไร เช่น "ย่อ ≤1500px" / "เก็บต้นฉบับ" */
export function decisionLabel(d: ResizeDecision, lang: "th" | "en" = "th"): string {
  if (d.kind === "original") return lang === "th" ? tr("เก็บต้นฉบับ", "Keep original") : "Keep original";
  if (d.kind === "ask") return lang === "th" ? tr("ถามตอนอัป", "Ask on upload") : "Ask on upload";
  if (d.px == null) return lang === "th" ? tr("ย่อตามช่อง", "Reduce to fit") : "Per-slot size";
  const over = d.onlyOverKb ? (lang === "th" ? tr(` (เกิน ${formatKb(d.onlyOverKb)})`, ` (over ${formatKb(d.onlyOverKb)})`) : ` (over ${formatKb(d.onlyOverKb)})`) : "";
  return (lang === "th" ? tr(`ย่อ ≤${d.px.toLocaleString()}px`, `Reduce ≤${d.px.toLocaleString()}px`) : `Resize ≤${d.px.toLocaleString()}px`) + over + (d.format === "webp" ? " · WebP" : "");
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
  const how = tr(`คุณภาพ ${c.quality}%${c.px ? ` · ย่อเหลือ ${c.px.toLocaleString()}px` : ""}`, `quality ${c.quality}%${c.px ? ` · reduced to ${c.px.toLocaleString()}px` : ""}`);
  return c.over
    ? tr(`${name}: ลดสุดแล้วยัง ${formatKb(c.kb)} (เกิน ${formatKb(maxKb)}) · ${how}`, `${name}: still ${formatKb(c.kb)} at the lowest setting (over ${formatKb(maxKb)}) · ${how}`)
    : tr(`${name}: ลดเหลือ ${formatKb(c.kb)} (${how})`, `${name}: reduced to ${formatKb(c.kb)} (${how})`);
}
