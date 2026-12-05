/**
 * ย่อรูปตามที่ตัดสินจากกฎขนาดรูปตอนอัป (lib/image-upload-rules) — ใช้ได้ทั้งของกลางใน lib/ และ components/ (เบราว์เซอร์เท่านั้น)
 *   applyResize(file, decision, side) · fitOriginal(file, maxBytes) = เก็บต้นฉบับแต่ทางส่งรับไม่ไหว → ลดให้พอดี
 */
import { downscaleImageWidth, shrinkImageToFit, SHRINKABLE_IMAGE_TYPES } from "@/lib/image-resize";
import type { ResizeDecision } from "@/lib/image-upload-rules";

/** ทางส่งไฟล์ผ่าน ERP (Vercel) รับได้ราว 4.5 MB → ใช้ 4 MB เป็นเพดาน "เก็บต้นฉบับ" ของช่องทั่วไป */
export const ORIGINAL_PROXY_MAX_BYTES = 4 * 1024 * 1024;

/** ย่อตามที่ตัดสิน · side = width (ด้านกว้าง) | long (ด้านยาวสุด) · GIF/SVG/ไม่ใช่รูป = คืนไฟล์เดิม */
export async function applyResize(file: File, d: ResizeDecision, side: "width" | "long" = "width"): Promise<File> {
  if (d.kind === "original" || d.px == null) return file;
  if (side === "width") return downscaleImageWidth(file, d.px, d.quality / 100);
  let w = 0, h = 0;
  try { const bm = await createImageBitmap(file); w = bm.width; h = bm.height; bm.close?.(); } catch { return file; }
  if (!w || !h || Math.max(w, h) <= d.px) return file;
  const targetW = w >= h ? d.px : Math.round(w * (d.px / h));
  return downscaleImageWidth(file, targetW, d.quality / 100);
}

/** เก็บต้นฉบับแต่ช่องนี้ส่งได้ไม่เกิน maxBytes → ลดให้พอดี (shrunk=true ให้หน้าบอกผู้ใช้) */
export async function fitOriginal(file: File, maxBytes = ORIGINAL_PROXY_MAX_BYTES): Promise<{ file: File; shrunk: boolean }> {
  if (file.size <= maxBytes || !SHRINKABLE_IMAGE_TYPES.includes(file.type)) return { file, shrunk: false };
  const r = await shrinkImageToFit(file, maxBytes);
  return r ? { file: r.file, shrunk: true } : { file, shrunk: false };
}
