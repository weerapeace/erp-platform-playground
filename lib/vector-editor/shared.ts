/**
 * Vector Editor — กติกากลาง (ไฟล์ pure: ใช้ได้ทั้งหน้าเว็บ เซิร์ฟเวอร์ และเทสต์ · ห้ามใส่ "use client")
 *   ชนิด/ขนาด/จำนวนไฟล์ที่รับ · ชื่อโฟลเดอร์ Drive · ถังขยะ 30 วัน · หน้าตาข้อมูลที่ API ส่งกลับ
 * ใช้ที่: app/api/vector-files/* · app/design/vector/* · components/vector-editor/* · docs/vector-editor/HANDOFF.md
 */
import { looksLikeHpgl } from "./import-plt";

/** ชนิดไฟล์ที่รับ (สเปกข้อ 1) — png/jpg = รูปอ้างอิง (ยังไม่ใช่เวกเตอร์) */
export const VECTOR_KINDS = ["svg", "pdf", "ai", "eps", "dxf", "png", "jpg", "psd", "plt"] as const;
export type VectorKind = (typeof VECTOR_KINDS)[number];

/** นามสกุล → ชนิด */
const EXT_KIND: Record<string, VectorKind> = { svg: "svg", pdf: "pdf", ai: "ai", eps: "eps", epsf: "eps", ps: "eps", dxf: "dxf", png: "png", jpg: "jpg", jpeg: "jpg", psd: "psd", plt: "plt", hpgl: "plt", hpg: "plt" };

/** จำกัดขนาด/จำนวน (สเปกข้อ 13) */
export const VECTOR_MAX_BYTES = 200 * 1024 * 1024;   // 200 MB ต่อไฟล์
export const VECTOR_MAX_FILES = 20;                  // ครั้งละไม่เกิน 20 ไฟล์
/** ถังขยะเก็บกี่วันก่อนล้างอัตโนมัติ (สเปก 24.5) */
export const VECTOR_TRASH_DAYS = 30;

/** ชื่อโฟลเดอร์ย่อยใน Drive (ต่อใบสั่งขาย) */
export const VECTOR_DRIVE_ROOT = "Vector Editor";
export const VECTOR_NO_ORDER_FOLDER = "ไม่ผูกออเดอร์";
export const VECTOR_SUBFOLDER = { original: "ต้นฉบับ", version: "เวอร์ชัน", export: "ส่งออก" } as const;
export type VectorVersionKind = keyof typeof VECTOR_SUBFOLDER;

/** คำแนะนำสั้นเมื่อไฟล์ .ai ไม่ได้เซฟแบบ PDF compatible (ข้อความเต็มอยู่ lib/vector-editor/import AI_NOT_PDF_MESSAGE) */
export const AI_NOT_PDF_MESSAGE_SHORT = "ถ้าเปิดไม่ได้ ให้เปิดใน Illustrator แล้ว Save As ติ๊ก \"Create PDF Compatible File\" หรือขอไฟล์ PDF/SVG จากลูกค้า";

/** ข้อความรับไฟล์ (ใช้ทั้งปุ่มและ input accept) */
export const VECTOR_ACCEPT = ".svg,.pdf,.ai,.eps,.ps,.dxf,.plt,.hpgl,.psd,.png,.jpg,.jpeg";
export const VECTOR_ACCEPT_HINT = "SVG · PDF · AI · EPS · DXF · PLT · PSD · PNG · JPG · ไม่เกิน 200 MB ต่อไฟล์ · ครั้งละไม่เกิน 20 ไฟล์";

export function extOf(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec((name || "").trim());
  return m ? m[1].toLowerCase() : "";
}

/** ชนิดไฟล์จากชื่อ · ไม่รู้จัก = null */
export function vectorKindOf(name: string): VectorKind | null {
  return EXT_KIND[extOf(name)] ?? null;
}

export const VECTOR_KIND_LABEL: Record<VectorKind, string> = {
  svg: "SVG", pdf: "PDF", ai: "AI", eps: "EPS", dxf: "DXF", png: "PNG (รูปอ้างอิง)", jpg: "JPG (รูปอ้างอิง)", psd: "PSD (Photoshop)", plt: "PLT (เครื่องตัด)",
};

/** ชนิดไฟล์ที่เปิดดูในตัวแก้ไขได้ตรง ๆ (ภาพ) — ที่เหลือใช้ภาพตัวอย่างจาก Drive จนกว่าเซสชัน 1 จะทำตัวแปลง */
export const VECTOR_INLINE_KINDS: VectorKind[] = ["svg", "png", "jpg"];
/** เปิดผ่านแอปได้ไม่เกินเท่านี้ (เซิร์ฟเวอร์ Vercel ตอบกลับได้ ~4.5MB) — ใหญ่กว่านี้ใช้ภาพตัวอย่าง */
export const VECTOR_INLINE_MAX_BYTES = 4 * 1024 * 1024;

export const MIME_OF: Record<VectorKind, string> = {
  svg: "image/svg+xml", pdf: "application/pdf", ai: "application/postscript", eps: "application/postscript",
  dxf: "image/vnd.dxf", png: "image/png", jpg: "image/jpeg", psd: "image/vnd.adobe.photoshop", plt: "application/vnd.hp-hpgl",
};

/** ตรวจไฟล์ 1 ไฟล์ก่อนอัป → ข้อความปัญหาภาษาคน · null = ผ่าน */
export function vectorFileProblem(name: string, size: number): string | null {
  if (!vectorKindOf(name)) return `"${name}" ไม่ใช่ชนิดที่รับ — รับ ${VECTOR_ACCEPT_HINT.split(" · ไม่เกิน")[0]}`;
  if (!(size > 0)) return `"${name}" เป็นไฟล์ว่าง`;
  if (size > VECTOR_MAX_BYTES) return `"${name}" ใหญ่เกิน 200 MB — ลดขนาดหรือแยกไฟล์ก่อน`;
  return null;
}

/** ชื่อโฟลเดอร์ของใบสั่งขายใน Drive: "SO2569-12-004 บ.สยามเลเธอร์" */
export function vectorOrderFolderName(orderNo: string | null | undefined, customerName: string | null | undefined): string {
  const s = `${orderNo ?? ""} ${customerName ?? ""}`.replace(/[\\/:*?"<>|\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
  return s || VECTOR_NO_ORDER_FOLDER;
}

/** อยู่ในถังขยะมากี่วันแล้ว → เหลืออีกกี่วันก่อนล้าง (ไม่ต่ำกว่า 0) */
export function trashDaysLeft(deletedAt: string | null | undefined, now = Date.now()): number {
  if (!deletedAt) return VECTOR_TRASH_DAYS;
  const t = Date.parse(deletedAt);
  if (!Number.isFinite(t)) return VECTOR_TRASH_DAYS;
  const passed = Math.floor((now - t) / 86_400_000);
  return Math.max(0, VECTOR_TRASH_DAYS - passed);
}

/** แท็ก: ตัดช่องว่าง · ไม่ซ้ำ · ไม่เกิน 20 แท็ก แท็กละ 40 ตัว */
export function cleanTags(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\n]/) : [];
  const out: string[] = [];
  for (const x of arr) {
    const s = String(x ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (s && !out.some((o) => o.toLowerCase() === s.toLowerCase())) out.push(s);
    if (out.length >= 20) break;
  }
  return out;
}

/** ไฟล์ซ้ำไหม — ลายนิ้วมือ (sha256) ตรงกัน หรือ ชื่อ+ขนาดตรงกัน */
export function isDuplicateOf(a: { name: string; size: number; sha256?: string | null }, b: { name: string; size: number | null; sha256?: string | null }): boolean {
  if (a.sha256 && b.sha256) return a.sha256 === b.sha256;
  return a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && a.size === (b.size ?? -1);
}

export type VectorVersionRow = {
  id: string; file_id: string; kind: VectorVersionKind; version_no: number;
  drive_file_id: string; drive_url: string | null; file_name: string; mime: string | null;
  size_bytes: number | null; sha256: string | null; locked: boolean; note: string | null;
  created_by_name: string | null; created_at: string;
};

export type VectorFileRow = {
  id: string; name: string; file_kind: VectorKind; tags: string[]; note: string | null;
  brand_id: string | null; brand_name: string | null;
  so_order_id: string | null; order_no: string | null;
  customer_id: string | null; customer_name: string | null;
  design_sheet_id: string | null; design_sheet_code: string | null; design_sheet_name: string | null;
  sku_id: string | null; sku_code: string | null;
  drive_folder_url: string | null; version_count: number; size_bytes: number | null;
  /** ฟอนต์ที่หายในไฟล์ → ผู้ใช้เลือกแทนด้วยอะไร (เปิดครั้งหน้าไม่ถามซ้ำ) */
  font_map: VectorFontMap;
  /** ลายนิ้วมือของต้นฉบับ (ตรวจไฟล์ซ้ำ) */
  original_sha256: string | null;
  /** เปิดมาจากไฟล์ที่อื่นในระบบ (เซสชัน 1b · lib/open-with): กุญแจต้นทาง + "มาจากไหน" ภาษาคน + ลิงก์กลับหน้าต้นทาง · อัปเองในคลัง = null */
  source_key: string | null; source_label: string | null; source_href: string | null;
  /** นับเวอร์ชันแยกชนิด (ต้นฉบับ / เวอร์ชันแก้ / ไฟล์ส่งออก) — ใช้บอกสถานะในกล่องใบสั่งขาย · ไม่มี = ไม่รู้ */
  kind_counts?: { original: number; version: number; export: number };
  /** จากตัวนำเข้า ตอนเปิดล่าสุด (lib/vector-editor/import-meta) · null = ยังไม่เคยเปิดตรวจ */
  has_cut_line: boolean | null; missing_fonts: string[] | null; live_text_count: number | null;
  /** สถานะงานต่อไฟล์ (lib/vector-editor/job-status) · null = ยังไม่ตั้ง */
  job_status: string | null; job_status_at: string | null; job_status_by_name: string | null;
  created_by_name: string | null; updated_by_name: string | null; created_at: string; updated_at: string;
  deleted_at: string | null; deleted_by_name: string | null;
};

/** ฟอนต์ที่หาย → แทนด้วยฟอนต์ (font = "upload:<id>" หรือชื่อ Google font) หรือเก็บเป็นเส้น */
export type VectorFontChoice = { action: "substitute"; font: string } | { action: "outline" };
export type VectorFontMap = Record<string, VectorFontChoice>;

/** ตรวจ/ทำความสะอาด font_map (รับจากผู้ใช้หรือฐานข้อมูล) — ไม่เกิน 200 ฟอนต์ ชื่อไม่เกิน 120 ตัว */
export function cleanFontMap(v: unknown): VectorFontMap {
  const out: VectorFontMap = {};
  if (!v || typeof v !== "object" || Array.isArray(v)) return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>).slice(0, 200)) {
    const name = String(k).trim().slice(0, 120);
    if (!name || !raw || typeof raw !== "object") continue;
    const c = raw as { action?: unknown; font?: unknown };
    if (c.action === "outline") out[name] = { action: "outline" };
    else if (c.action === "substitute" && typeof c.font === "string" && c.font.trim()) out[name] = { action: "substitute", font: c.font.trim().slice(0, 160) };
  }
  return out;
}

export type VectorFileDetail = VectorFileRow & { versions: VectorVersionRow[] };

/** ขนาดไฟล์ภาษาคน */
export function fmtBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * ดูหัวไฟล์ (ไม่เกิน ~1KB แรก) ว่าข้างในเป็นชนิดอะไรจริง — กันไฟล์เปลี่ยนนามสกุลมั่ว
 *   "ai-pdf" = AI ที่เซฟแบบ PDF compatible (เปิดได้) · "ps" = PostScript/EPS/AI รุ่นเก่า
 */
export type SniffKind = "pdf" | "ps" | "svg" | "png" | "jpg" | "dxf" | "psd" | "plt" | null;
export function sniffVectorKind(head: Uint8Array): SniffKind {
  const b = head;
  if (b.length >= 4 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.length >= 4 && b[0] === 0x38 && b[1] === 0x42 && b[2] === 0x50 && b[3] === 0x53) return "psd";   // "8BPS" = Photoshop
  if (b.length >= 4 && b[0] === 0xc5 && b[1] === 0xd0 && b[2] === 0xd3 && b[3] === 0xc6) return "ps";   // EPS แบบมีภาพตัวอย่าง (DOS EPS)
  let text = "";
  for (let i = 0; i < Math.min(b.length, 1024); i++) text += String.fromCharCode(b[i]);
  const t = text.replace(/^\uFEFF|^\xEF\xBB\xBF/, "").trimStart();
  if (t.startsWith("%PDF")) return "pdf";
  if (t.startsWith("%!PS")) return "ps";
  if (/<svg[\s>]/i.test(text)) return "svg";
  if (t.startsWith("AutoCAD Binary DXF") || /^0\s*\r?\n\s*SECTION/.test(t)) return "dxf";
  if (/^<\?xml/i.test(t)) return "svg";   // หัว XML แต่แท็ก svg อยู่ไกลกว่า 1KB
  if (looksLikeHpgl(text)) return "plt";   // PLT/HPGL (IN; SP1; PU…)
  return null;
}

/** นามสกุลกับเนื้อไฟล์ตรงกันไหม → ข้อความเตือน/ปัญหาภาษาคน (null = ปกติ) */
export function sniffProblem(name: string, sniffed: SniffKind): { level: "error" | "warn"; message: string } | null {
  const kind = vectorKindOf(name);
  if (!kind) return null;
  const ok: Record<VectorKind, SniffKind[]> = { svg: ["svg"], pdf: ["pdf"], ai: ["pdf", "ps"], eps: ["ps"], dxf: ["dxf"], png: ["png"], jpg: ["jpg"], psd: ["psd"], plt: ["plt"] };
  if (sniffed && ok[kind].includes(sniffed)) {
    if (kind === "ai" && sniffed === "ps") return { level: "warn", message: `"${name}" เป็นไฟล์ AI รุ่นเก่าที่ไม่ได้เซฟแบบ PDF compatible — เก็บไว้ได้ แต่ตัวแก้ไขอาจเปิดไม่ได้ ถ้าเปิดไม่ได้ให้ขอ PDF/SVG จากลูกค้า` };
    return null;
  }
  if (sniffed === null) return { level: "warn", message: `"${name}" อ่านหัวไฟล์ไม่ออก — อาจเสียหรือเป็นชนิดอื่น` };
  return { level: "error", message: `"${name}" นามสกุลเป็น .${extOf(name)} แต่ข้างในเป็นไฟล์ ${sniffed.toUpperCase()} — แก้นามสกุลให้ตรงก่อนอัป` };
}
