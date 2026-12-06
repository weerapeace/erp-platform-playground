/**
 * ย่อไซส์รูปที่อยู่ในคลังแล้ว (ของกลาง · ฝั่งเบราว์เซอร์เท่านั้น) — เจ้าของสั่ง 2026-12-06
 *   แบบตั้งต้น เว็บ 1600 / ใหญ่ 2400 / เล็ก 1000 (ด้านยาวสุด) + กำหนดเอง (px · คุณภาพ · ขนาดไฟล์เป้าหมาย)
 *   รูปแบบไฟล์: อัตโนมัติ (PNG ไม่มีพื้นใส → JPEG · พื้นใสคง PNG) · คงเดิม · JPEG · WebP
 *   วาดใหม่ลง canvas = ข้อมูลแฝงในรูป (EXIF/ข้อมูล AI) หายไปเอง
 *   ขนาดไฟล์เป้าหมาย = ใช้ capFileSize ของกฎกลาง (lib/upload-resize-apply) ลดคุณภาพทีละขั้นแล้วค่อยลด px
 * ใช้โดย components/asset-library/resize-modal.tsx · ส่งไฟล์กลับผ่าน /api/assets/[id]/replace (reason=resize) หรือ POST /api/assets (สำเนา)
 */
import { capFileSize } from "@/lib/upload-resize-apply";
import { DEFAULT_MIN_QUALITY } from "@/lib/image-upload-rules";

export type ResizePresetKey = "web" | "large" | "small" | "custom";
export type ResizeFormat = "auto" | "keep" | "jpeg" | "webp";
export type ResizeTarget = "replace" | "copy";

export const RESIZE_PRESETS: { key: Exclude<ResizePresetKey, "custom">; label: string; en: string; px: number; quality: number; hint: string; hintEn: string }[] = [
  { key: "web", label: "เว็บ", en: "Web", px: 1600, quality: 82, hint: "ด้านยาว 1600px · ราว 300–500 KB", hintEn: "Long side 1600px · ~300–500 KB" },
  { key: "large", label: "ใหญ่", en: "Large", px: 2400, quality: 85, hint: "ด้านยาว 2400px · ตามกฎ SAMPLE Images", hintEn: "Long side 2400px · SAMPLE Images rule" },
  { key: "small", label: "เล็ก", en: "Small", px: 1000, quality: 80, hint: "ด้านยาว 1000px", hintEn: "Long side 1000px" },
];

export type ResizeSettings = { preset: ResizePresetKey; px: number; quality: number; maxKb: number | null; format: ResizeFormat; target: ResizeTarget };
export const DEFAULT_RESIZE_SETTINGS: ResizeSettings = { preset: "web", px: 1600, quality: 82, maxKb: null, format: "auto", target: "replace" };

/** ค่าที่ใช้จริงจากการตั้ง (แบบตั้งต้น = ค่าของแบบนั้น · กำหนดเอง = ตามที่กรอก) */
export function effectiveResize(s: ResizeSettings): { px: number; quality: number; maxKb: number | null } {
  const p = RESIZE_PRESETS.find((x) => x.key === s.preset);
  if (p) return { px: p.px, quality: p.quality, maxKb: null };
  return { px: Math.min(8000, Math.max(200, Math.round(s.px) || 1600)), quality: Math.min(100, Math.max(30, Math.round(s.quality) || 82)), maxKb: s.maxKb && s.maxKb > 0 ? Math.round(s.maxKb) : null };
}

/** ตรวจค่าที่จำไว้ (useUserPref) — ผิดรูป = null */
export function parseResizeSettings(raw: unknown): ResizeSettings | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<ResizeSettings>;
  const preset = (["web", "large", "small", "custom"] as const).includes(o.preset as ResizePresetKey) ? (o.preset as ResizePresetKey) : "web";
  const format = (["auto", "keep", "jpeg", "webp"] as const).includes(o.format as ResizeFormat) ? (o.format as ResizeFormat) : "auto";
  const target = o.target === "copy" ? "copy" : "replace";
  return { preset, px: Number(o.px) || 1600, quality: Number(o.quality) || 82, maxKb: o.maxKb ? Number(o.maxKb) || null : null, format, target };
}

const RESIZABLE = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/bmp", "image/avif"];
const EXT_TYPE: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", png: "image/png", webp: "image/webp", bmp: "image/bmp", avif: "image/avif" };

/** ย่อได้ไหม — เฉพาะรูป (ไม่รวม GIF ขยับ · SVG · วิดีโอ · .ai/.psd · เอกสาร) */
export function resizableType(a: { asset_type?: string | null; content_type?: string | null; ext?: string | null; file_name?: string | null }): string | null {
  if (a.asset_type && a.asset_type !== "image") return null;
  const ct = (a.content_type ?? "").toLowerCase();
  if (RESIZABLE.includes(ct)) return ct === "image/jpg" ? "image/jpeg" : ct;
  const ext = (a.ext || (a.file_name ?? "").split(".").pop() || "").toLowerCase();
  return EXT_TYPE[ext] ?? null;
}

/** เดาก่อนโหลดไฟล์ว่า "เล็กอยู่แล้ว" ไหม (รู้กว้าง×สูงจากคลัง) — ดูตัวอย่างจริงจะเช็กซ้ำอีกที */
export function looksAlreadySmall(a: { width?: number | null; height?: number | null; size_bytes?: number | null }, eff: { px: number; maxKb: number | null }): boolean {
  const long = Math.max(a.width ?? 0, a.height ?? 0);
  if (!long || long > eff.px) return false;
  if (eff.maxKb && (a.size_bytes ?? 0) > eff.maxKb * 1024) return false;
  return (a.size_bytes ?? 0) <= 600 * 1024;
}

const OUT_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function hasTransparency(bm: ImageBitmap): Promise<boolean> {
  const s = 96;
  const w = Math.max(1, Math.round(bm.width > bm.height ? s : s * bm.width / bm.height));
  const h = Math.max(1, Math.round(bm.width > bm.height ? s * bm.height / bm.width : s));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true }); if (!ctx) return false;
  ctx.drawImage(bm, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

export type ResizeResult =
  | { kind: "skip"; reason: "small" | "not_smaller" | "not_image"; note?: string }
  | { kind: "ok"; file: File; width: number; height: number; note?: string };

/**
 * ย่อ 1 ไฟล์ · srcType = ชนิดไฟล์เดิม · name = ชื่อไฟล์เดิม (เปลี่ยนนามสกุลตามชนิดใหม่)
 * ผลไม่เล็กลงอย่างน้อย 5% = ข้าม (ไม่เขียนทับให้เสียเวอร์ชันเปล่า ๆ)
 */
export async function resizeLibraryImage(blob: Blob, name: string, srcType: string, s: ResizeSettings): Promise<ResizeResult> {
  const eff = effectiveResize(s);
  let bm: ImageBitmap;
  try { bm = await createImageBitmap(blob); } catch { return { kind: "skip", reason: "not_image" }; }
  try {
    const W = bm.width, H = bm.height;
    const alphaCapable = srcType === "image/png" || srcType === "image/webp";
    const alpha = alphaCapable ? await hasTransparency(bm) : false;
    let outType: string; let note: string | undefined;
    if (s.format === "webp") outType = "image/webp";
    else if (s.format === "jpeg") { outType = alpha ? "image/png" : "image/jpeg"; if (alpha) note = "พื้นใส — คงเป็น PNG"; }
    else if (s.format === "keep") outType = srcType === "image/png" || srcType === "image/webp" ? srcType : "image/jpeg";
    else outType = srcType === "image/webp" ? "image/webp" : alpha ? "image/png" : "image/jpeg";   // auto
    const long = Math.max(W, H);
    const scale = long > eff.px ? eff.px / long : 1;
    const w = Math.max(1, Math.round(W * scale)), h = Math.max(1, Math.round(H * scale));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d"); if (!ctx) return { kind: "skip", reason: "not_image" };
    if (outType === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bm, 0, 0, w, h);
    const out = await new Promise<Blob | null>((res) => c.toBlob(res, outType, eff.quality / 100));
    if (!out) return { kind: "skip", reason: "not_image" };
    const base = name.replace(/\.[a-z0-9]{1,5}$/i, "") || "image";
    let file = new File([out], `${base}.${OUT_EXT[outType] ?? "jpg"}`, { type: outType });
    let fw = w, fh = h;
    if (eff.maxKb) {
      const r = await capFileSize(file, { maxKb: eff.maxKb, startQuality: eff.quality, minQuality: Math.min(DEFAULT_MIN_QUALITY, eff.quality) });
      if (r.capped?.px && r.file !== file) { const k = r.capped.px / Math.max(fw, fh); fw = Math.round(fw * k); fh = Math.round(fh * k); }
      if (r.capped?.over) note = `ลดสุดแล้วยังเกิน ${eff.maxKb} KB`;
      file = r.file;
    }
    if (file.size >= blob.size * 0.95) return { kind: "skip", reason: scale === 1 ? "small" : "not_smaller", note };
    return { kind: "ok", file, width: fw, height: fh, note };
  } finally { bm.close?.(); }
}

/** แสดงขนาดไฟล์ 420 KB / 2.8 MB */
export function fmtBytes(n: number | null | undefined): string {
  const b = Math.max(0, n ?? 0);
  if (b >= 1024 * 1024 * 1024) return `${(b / 1024 / 1024 / 1024).toFixed(1)} GB`;
  if (b >= 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.round(b / 1024)} KB`;
}

/** รหัสรอบย่อไซส์ (ย้อนทั้งชุด) */
export function newResizeBatchId(): string {
  return `rz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
