/**
 * 📥 ไฟล์จากลูกค้า — กติกาล้วน (ไม่มี "use client" · หน้าจอ/เซิร์ฟเวอร์/เทสต์ import ได้)
 *   รอบ 6 คลังไฟล์กลาง · เจ้าของเลือก 2026-12-06: ไม่เก็บไฟล์ทีมเรา · รูปธรรมดาเก็บเฉพาะกลุ่มที่ผูกออเดอร์ · ข้อเสนอ 1-4
 *   บอทในกลุ่มแชตลูกค้า → ไฟล์เข้าคลัง (assets.source = customer_file) · 1 การส่ง = 1 อัลบั้ม · ไฟล์ใหญ่/ไฟล์ออกแบบ → Google Drive
 *   ตัวทำงานจริง = lib/customer-files-server · ช่องทาง LINE = lib/customer-files-line · doc docs/customer-files.md
 */

export const CUSTOMER_FILES_SETTINGS_KEY = "customer_files_settings";
export const CUSTOMER_FILE_SOURCE = "customer_file";
export const CUSTOMER_FILES_BELL_EVENT = "customer_files.new";
export const CUSTOMER_FILES_UNLINKED_BELL = "customer_files.unlinked";

export type CustomerFilesSettings = {
  /** เปิดให้บอทเก็บไฟล์ไหม (ปิด = บอทไม่เก็บอะไรเลย) */
  enabled: boolean;
  /** นามสกุลที่รับ (ตัวเล็ก ไม่มีจุด) — นอกรายการ = ไม่เก็บ + บันทึกเหตุผล */
  allowed_exts: string[];
  /** นามสกุลที่ส่งไฟล์จริงไป Google Drive เสมอ (คลังเก็บแค่พรีวิว + ลิงก์) */
  drive_exts: string[];
  /** ไฟล์ใหญ่กว่านี้ (MB) ไป Drive แม้เป็นรูปธรรมดา */
  drive_cutoff_mb: number;
  /** ไฟล์ใหญ่กว่านี้ (MB) ไม่เก็บ (กันเครื่องเซิร์ฟเวอร์รับไม่ไหว) */
  max_mb: number;
  /** รูปธรรมดา: "order" = เก็บเฉพาะกลุ่มที่ผูกใบสั่งขาย/ลูกค้ามีใบสั่งขายค้าง · "all" = เก็บทุกรูป · "none" = ไม่เก็บรูป */
  image_rule: "order" | "all" | "none";
  /** ส่งรัวภายในกี่นาที = อัลบั้มเดียว */
  burst_min: number;
  /** บอทตอบในกลุ่ม "รับไฟล์ N ไฟล์แล้ว" (ตอบกลับ = ฟรี) — ปิดรายกลุ่มได้อีกชั้น */
  reply_on: boolean;
  /** แจ้งกระดิ่งทีม */
  notify_bell: boolean;
  /** โฟลเดอร์ Drive ฐาน (ว่าง = งาน ERP › ไฟล์จากลูกค้า) · ข้างในแยกโฟลเดอร์ตามชื่อลูกค้า */
  drive_folder_id: string;
  /** ข้อความวิธีส่งไฟล์ ไว้ปักหมุด/ใส่คำอธิบายกลุ่มรับไฟล์ (ปุ่ม "คัดลอกข้อความ" ในแท็บกลุ่มแชต) */
  group_note: string;
};

export const DEFAULT_ALLOWED_EXTS = ["ai", "psd", "pdf", "eps", "svg", "png", "jpg", "jpeg", "webp", "gif", "heic", "tif", "tiff", "zip", "cdr", "dxf", "dst"];
export const DEFAULT_DRIVE_EXTS = ["ai", "psd", "pdf", "eps", "svg", "zip", "cdr", "tif", "tiff", "dxf", "dst"];
/** ห้ามเก็บเด็ดขาด (ไฟล์ที่รันได้) — ต่อให้แอดมินพิมพ์ใส่รายการก็ไม่รับ */
export const BLOCKED_EXTS = ["exe", "bat", "cmd", "com", "msi", "scr", "js", "vbs", "ps1", "jar", "apk", "app", "dll", "sh", "lnk", "html", "htm", "hta", "reg"];

export const DEFAULT_GROUP_NOTE = "วิธีส่งไฟล์ลูกค้าเข้า ERP: พิมพ์ชื่อ/รหัสลูกค้า หรือเลขใบสั่งขาย 1 บรรทัด แล้วส่งไฟล์ตามมา · เปลี่ยนลูกค้า = พิมพ์ชื่อใหม่";

export const CUSTOMER_FILES_DEFAULTS: CustomerFilesSettings = {
  enabled: true,
  allowed_exts: DEFAULT_ALLOWED_EXTS,
  drive_exts: DEFAULT_DRIVE_EXTS,
  drive_cutoff_mb: 5,
  max_mb: 200,
  image_rule: "order",
  burst_min: 10,
  reply_on: true,
  notify_bell: true,
  drive_folder_id: "",
  group_note: DEFAULT_GROUP_NOTE,
};

const cleanExts = (v: unknown, fallback: string[]): string[] => {
  if (!Array.isArray(v)) return fallback;
  const out = [...new Set(v.map((x) => String(x ?? "").trim().toLowerCase().replace(/^\./, "")).filter((x) => /^[a-z0-9]{1,8}$/.test(x) && !BLOCKED_EXTS.includes(x)))];
  return out;
};
const num = (v: unknown, d: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export function normalizeCustomerFilesSettings(raw: unknown): CustomerFilesSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = CUSTOMER_FILES_DEFAULTS;
  const rule = o.image_rule === "all" || o.image_rule === "none" || o.image_rule === "order" ? o.image_rule : d.image_rule;
  return {
    enabled: o.enabled === undefined ? d.enabled : o.enabled === true,
    allowed_exts: cleanExts(o.allowed_exts, d.allowed_exts),
    drive_exts: cleanExts(o.drive_exts, d.drive_exts),
    drive_cutoff_mb: num(o.drive_cutoff_mb, d.drive_cutoff_mb, 0, 1000),
    max_mb: num(o.max_mb, d.max_mb, 1, 1000),
    image_rule: rule,
    burst_min: num(o.burst_min, d.burst_min, 1, 120),
    reply_on: o.reply_on === undefined ? d.reply_on : o.reply_on === true,
    notify_bell: o.notify_bell === undefined ? d.notify_bell : o.notify_bell === true,
    drive_folder_id: /^[A-Za-z0-9_-]{10,80}$/.test(String(o.drive_folder_id ?? "")) ? String(o.drive_folder_id) : "",
    group_note: typeof o.group_note === "string" && o.group_note.trim() ? o.group_note.trim().slice(0, 300) : d.group_note,
  };
}

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif", "heic", "tif", "tiff", "bmp"]);
const DESIGN_EXTS = new Set(["ai", "psd", "eps", "svg", "cdr", "dxf", "dst"]);

export const extOf = (name: string | null | undefined): string => {
  const m = String(name ?? "").toLowerCase().match(/\.([a-z0-9]{1,8})$/);
  return m ? m[1] : "";
};

export const EXT_FOR_MIME: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic",
  "application/pdf": "pdf", "application/zip": "zip", "image/svg+xml": "svg", "image/vnd.adobe.photoshop": "psd",
  "application/postscript": "ai",
};
export const MIME_FOR_EXT: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic",
  pdf: "application/pdf", zip: "application/zip", svg: "image/svg+xml", psd: "image/vnd.adobe.photoshop",
  ai: "application/postscript", eps: "application/postscript", tif: "image/tiff", tiff: "image/tiff",
};

/** ชนิดในคลัง (assets.asset_type) */
export function assetTypeOf(ext: string): "image" | "design" | "document" | "other" {
  if (DESIGN_EXTS.has(ext)) return "design";
  if (ext === "pdf") return "document";
  if (IMAGE_EXTS.has(ext)) return "image";
  return "other";
}
export const isPlainImageExt = (ext: string) => IMAGE_EXTS.has(ext);

export type FileDecision =
  | { keep: true; storage: "r2" | "drive"; reason: string }
  | { keep: false; reason: string };

/**
 * ตัดสินว่าเก็บไฟล์นี้ไหม เก็บที่ไหน และเพราะอะไร (เหตุผลลง log customer_file_items.reason)
 * - fromStaff: คนส่งเป็นพนักงาน/แอดมินที่ผูกไลน์แล้ว → ไม่เก็บ (เจ้าของเลือก)
 * - groupHasOrder: กลุ่มผูกใบสั่งขาย หรือลูกค้าของกลุ่มมีใบสั่งขายที่ยังไม่ส่ง
 */
export function decideFile(s: CustomerFilesSettings, f: { ext: string; sizeBytes: number | null; isImageMessage: boolean; fromStaff: boolean; groupHasOrder: boolean; /** กลุ่มรับไฟล์ของทีม: รับเฉพาะพนักงาน · รับรูปทุกรูป */ intake?: boolean }): FileDecision {
  if (!s.enabled) return { keep: false, reason: "ปิดการเก็บไฟล์อยู่ (ค่าตั้ง)" };
  if (f.intake && !f.fromStaff) return { keep: false, reason: "กลุ่มรับไฟล์รับเฉพาะพนักงานที่ผูกไลน์แล้ว — ไม่เก็บ" };
  if (!f.intake && f.fromStaff) return { keep: false, reason: "ส่งโดยทีมเรา — ไม่เก็บ" };
  const ext = f.ext;
  if (!ext) return { keep: false, reason: "ไม่รู้ชนิดไฟล์ (ไม่มีนามสกุล)" };
  if (BLOCKED_EXTS.includes(ext)) return { keep: false, reason: `ชนิด .${ext} เป็นไฟล์ที่รันได้ — ไม่รับเพื่อความปลอดภัย` };
  if (!s.allowed_exts.includes(ext)) return { keep: false, reason: `ชนิด .${ext} ไม่อยู่ในรายการที่รับ` };
  const mb = (f.sizeBytes ?? 0) / (1024 * 1024);
  if (f.sizeBytes != null && mb > s.max_mb) return { keep: false, reason: `ไฟล์ใหญ่ ${mb.toFixed(1)} MB เกินที่ตั้งไว้ ${s.max_mb} MB` };
  const plain = f.isImageMessage || (isPlainImageExt(ext) && !s.drive_exts.includes(ext));
  if (plain && !f.intake) {
    if (s.image_rule === "none") return { keep: false, reason: "รูปธรรมดา — ตั้งไว้ไม่เก็บรูป" };
    if (s.image_rule === "order" && !f.groupHasOrder) return { keep: false, reason: "รูปธรรมดา — กลุ่มนี้ยังไม่ผูกใบสั่งขาย/ลูกค้าไม่มีใบสั่งขายค้าง" };
  }
  const toDrive = s.drive_exts.includes(ext) || (f.sizeBytes != null && mb > s.drive_cutoff_mb);
  if (toDrive) return { keep: true, storage: "drive", reason: s.drive_exts.includes(ext) ? `ไฟล์ออกแบบ .${ext} → Google Drive` : `ไฟล์ใหญ่ ${mb.toFixed(1)} MB → Google Drive` };
  if (f.intake) return { keep: true, storage: "r2", reason: plain ? "รูปจากกลุ่มรับไฟล์" : `ไฟล์ .${ext} จากกลุ่มรับไฟล์` };
  return { keep: true, storage: "r2", reason: plain ? (s.image_rule === "all" ? "รูปจากลูกค้า (ตั้งเก็บทุกรูป)" : "รูปจากลูกค้า กลุ่มผูกใบสั่งขาย") : `ไฟล์ .${ext} จากลูกค้า` };
}

/**
 * ข้อความพนักงานในกลุ่มรับไฟล์ → คำค้นลูกค้า/ใบสั่งขาย (null = แชตทั่วไป ไม่ใช่การระบุลูกค้า)
 *   "ลูกค้า บ.สยาม" / "งานใหม่ สยาม" → explicit (ขึ้นต้นด้วยคำสั่ง: หาไม่เจอ = ไฟล์ต่อไปไป "ไม่ระบุลูกค้า")
 *   "SO-2026-0012" / "สยามยูนิฟอร์ม" (บรรทัดเดียว สั้น) → ลองจับคู่ · ไม่เจอ = ไม่สนใจ (กันแชตคุยกันทั่วไป)
 */
export function parseIntakeText(text: string | null | undefined): { query: string; explicit: boolean } | null {
  const line = String(text ?? "").trim().split(/\r?\n/)[0].trim();
  if (!line || line.length > 80) return null;
  const m = line.match(/^(ลูกค้า|งานใหม่|customer|new\s*job)\s*[:：-]?\s*(.*)$/i);
  const q = (m ? m[2] : line).replace(/^["“”']+|["“”'.,!?]+$/g, "").trim();
  if (q.length < 2) return m ? { query: "", explicit: true } : null;
  return { query: q, explicit: !!m };
}

/** ข้อความที่ขึ้นต้น "งานใหม่" = เริ่มอัลบั้มใหม่ (กติกาเดียวกับงานออกแบบจากไลน์) */
export const isNewJobText = (text: string | null | undefined) => /^\s*(งานใหม่|new\s*job)/i.test(String(text ?? ""));

/** ชื่ออัลบั้ม: "ลูกค้า X 2026-12-06" (ตั้งเองแล้วใช้ชื่อที่ตั้ง) */
export function albumTitle(a: { title?: string | null; partner_name?: string | null; group_name?: string | null; started_at: string }): string {
  if (a.title?.trim()) return a.title.trim();
  const d = thaiDate(a.started_at);
  const who = a.partner_name?.trim() || "ยังไม่ระบุลูกค้า";
  return `${who} ${d}`;
}

/** วันที่ตามเวลาไทย YYYY-MM-DD (UTC+7 คงที่) */
export function thaiDate(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  return new Date(t + 7 * 3600_000).toISOString().slice(0, 10);
}

export const fileSizeText = (b: number | null | undefined): string => {
  const n = Number(b ?? 0);
  if (!n) return "";
  if (n >= 1024 * 1024 * 1024) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 * 1024) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
};

/** ชื่อไฟล์ปลอดภัยสำหรับเก็บ (ตัดตัวอักษรแปลก/path) — ไม่ได้ใช้เปิดไฟล์ */
export function safeFileName(name: string | null | undefined, fallback: string): string {
  const n = String(name ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "").trim().slice(0, 180);
  return n || fallback;
}

export const ITEM_STATUS_LABEL: Record<string, string> = {
  queued: "รอเก็บ", processing: "กำลังเก็บ", stored: "เก็บในคลังแล้ว", drive: "อยู่ใน Google Drive",
  pending_drive: "พักไว้ในคลัง รอขึ้น Drive", skipped: "ไม่เก็บ", failed: "เก็บไม่สำเร็จ",
};

// ── ประเภทรายการจากลูกค้า (สเปกใบเสนอราคา/ใบสั่งขาย §3.1 · ตกลงกับห้องใบเสนอราคา 2026-12-09) ──
//   ค่าที่เก็บ = key เสมอ (ป้ายภาษาไทยเปลี่ยนชื่อได้ภายหลังจากหน้าตั้งค่า โดยไม่กระทบข้อมูล)
export const CUSTOMER_ITEM_TYPES = [
  { key: "new_sample", th: "ตัวอย่างใหม่", en: "New sample" },
  { key: "revise_sample", th: "แก้ตัวอย่าง", en: "Revise sample" },
  { key: "artwork", th: "ส่ง artwork ให้ทำ art", en: "Artwork" },
  { key: "ship_plan", th: "แผนการส่ง", en: "Delivery plan" },
  { key: "prod_deadline", th: "Deadline การผลิต", en: "Production deadline" },
  { key: "follow_up", th: "ตามของ", en: "Follow-up" },
  { key: "other", th: "ตารางไซส์/อื่น ๆ", en: "Size chart / other" },
] as const;
export type CustomerItemType = (typeof CUSTOMER_ITEM_TYPES)[number]["key"];
export const isCustomerItemType = (v: unknown): v is CustomerItemType => CUSTOMER_ITEM_TYPES.some((t) => t.key === v);
export const customerItemTypeLabel = (key: string | null | undefined, lang: "th" | "en" = "th"): string | null => {
  const t = CUSTOMER_ITEM_TYPES.find((x) => x.key === key);
  return t ? t[lang] : null;
};

/** ที่มาของอัลบั้มในคลังไฟล์ลูกค้า (customer_file_submissions.source) · line = บอทกลุ่มแชต (ข้อมูลเดิม source ว่าง = line) */
export const CUSTOMER_FILE_SOURCES = {
  line: "กลุ่มแชต LINE",
  sample_images: "หน้า SAMPLE Images",
  quotation: "ใบเสนอราคา",
  so_order: "ใบสั่งขาย",
  design_sheet: "ใบงาน Design Dashboard",
} as const;
export type CustomerFileSource = keyof typeof CUSTOMER_FILE_SOURCES;
export const isCustomerFileSource = (v: unknown): v is CustomerFileSource => typeof v === "string" && v in CUSTOMER_FILE_SOURCES;
