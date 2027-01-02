/**
 * ย่อรูปตามที่ตัดสินจากกฎขนาดรูปตอนอัป (lib/image-upload-rules) — ใช้ได้ทั้งของกลางใน lib/ และ components/ (เบราว์เซอร์เท่านั้น)
 *   applyResize(file, decision, side) · fitOriginal(file, maxBytes) = เก็บต้นฉบับแต่ทางส่งรับไม่ไหว → ลดให้พอดี
 *   decision.format = "webp" → แปลงเป็น WebP พื้นใสเสมอ (แม้ขนาดไม่เกิน) · canvasToUpload = ชิ้นที่ตัดบน canvas (ตัวออกแบบการ์ด)
 */
import { downscaleImageWidth, encodeWebpWithin, shrinkImageToFit, SHRINKABLE_IMAGE_TYPES } from "@/lib/image-resize";
import { capNoteText, qualitySteps, type ResizeDecision } from "@/lib/image-upload-rules";
import { tr } from "@/lib/lang";

/** ทางส่งไฟล์ผ่าน ERP (Vercel) รับได้ราว 4.5 MB → ใช้ 4 MB เป็นเพดาน "เก็บต้นฉบับ" ของช่องทั่วไป */
export const ORIGINAL_PROXY_MAX_BYTES = 4 * 1024 * 1024;

/** ย่อตามที่ตัดสิน · side = width (ด้านกว้าง) | long (ด้านยาวสุด) · GIF/SVG/ไม่ใช่รูป = คืนไฟล์เดิม */
export async function applyResize(file: File, d: ResizeDecision, side: "width" | "long" = "width"): Promise<File> {
  if (d.kind === "original" || d.px == null) return file;
  if (d.onlyOverKb && file.size <= d.onlyOverKb * 1024) return file;   // กฎ "ย่อเฉพาะไฟล์ที่ใหญ่กว่า X" — ไฟล์เล็กอัปตามเดิม
  if (d.format === "webp") return encodeWebpWithin(file, d.px, side, d.quality / 100);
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

export type SizeCap = { kb: number; quality: number; px: number | null; over: boolean };

/**
 * ไฟล์ไม่เกิน maxKb (ตั้งที่ /master/storage-rules?tab=image) — เกิน → ลดคุณภาพทีละขั้น (qualitySteps) จนถึง minQuality
 *   ยังเกิน → ย่อขนาด px ลงทีละ 15% (ไม่ต่ำกว่า 400px) · PNG ลดคุณภาพไม่ได้ = ข้ามไปย่อ px · GIF/SVG = คืนไฟล์เดิม
 *   capped = null แปลว่าไม่ได้แตะ · over = ลดสุดแล้วยังเกิน (ส่งตัวที่เล็กที่สุดไป)
 */
export async function capFileSize(file: File, o: { maxKb: number | null; startQuality: number; minQuality: number }): Promise<{ file: File; capped: SizeCap | null }> {
  const limit = (o.maxKb ?? 0) * 1024;
  const type = file.type || "";
  if (!limit || file.size <= limit || !type.startsWith("image/") || type === "image/gif" || type === "image/svg+xml") return { file, capped: null };
  let bm: ImageBitmap;
  try { bm = await createImageBitmap(file); } catch { return { file, capped: null }; }
  const outType = type === "image/png" ? "image/png" : type === "image/webp" ? "image/webp" : "image/jpeg";
  const encode = async (w: number, h: number, q: number): Promise<Blob | null> => {
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const ctx = c.getContext("2d"); if (!ctx) return null;
    if (outType === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(bm, 0, 0, w, h);
    return new Promise((res) => c.toBlob((b) => res(b), outType, q / 100));
  };
  const W = bm.width, H = bm.height;
  let best: { blob: Blob; q: number; px: number | null } | null = null;
  const consider = (blob: Blob | null, q: number, px: number | null) => { if (blob && (!best || blob.size < best.blob.size)) best = { blob, q, px }; return !!blob && blob.size <= limit; };
  try {
    let done = false;
    if (outType !== "image/png") {
      for (const q of qualitySteps(o.startQuality, o.minQuality)) { if (consider(await encode(W, H, q), q, null)) { done = true; break; } }
    }
    const q = outType === "image/png" ? 100 : Math.min(o.minQuality, o.startQuality);
    for (let scale = 0.85, i = 0; !done && i < 12; scale *= 0.85, i++) {
      const w = Math.round(W * scale), h = Math.round(H * scale);
      if (Math.max(w, h) < 400) break;
      if (consider(await encode(w, h, q), q, Math.max(w, h))) done = true;
    }
  } finally { bm.close?.(); }
  const b = best as { blob: Blob; q: number; px: number | null } | null;
  if (!b || b.blob.size >= file.size) return { file, capped: { kb: Math.round(file.size / 1024), quality: o.startQuality, px: null, over: true } };
  return {
    file: new File([b.blob], file.name, { type: outType, lastModified: file.lastModified }),
    capped: { kb: Math.round(b.blob.size / 1024), quality: b.q, px: b.px, over: b.blob.size > limit },
  };
}

/**
 * ชิ้นรูปบน canvas → ไฟล์พร้อมอัปตามที่ตัดสิน (ตัวออกแบบการ์ด: ชิ้นที่ตัดจากแผ่น · พื้นการ์ด)
 *   original = PNG ขนาดเดิม · ย่อ = ด้านยาวไม่เกิน px + WebP พื้นใส (format webp) หรือ PNG · คุมขนาดไฟล์ตาม maxKb
 *   ชื่อไฟล์เปลี่ยนนามสกุลตามชนิดจริง
 */
export async function canvasToUpload(canvas: HTMLCanvasElement, name: string, d: ResizeDecision): Promise<File> {
  const base = name.replace(/\.[^.]+$/, "") || "image";
  const encode = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((res) => c.toBlob((b) => res(b), type, q));
  if (d.kind === "original") {
    const b = await encode(canvas, "image/png");
    if (!b) throw new Error("png");
    return new File([b], `${base}.png`, { type: "image/png" });
  }
  let c = canvas;
  const long = Math.max(canvas.width, canvas.height);
  if (d.px && long > d.px) {
    const k = d.px / long;
    c = document.createElement("canvas"); c.width = Math.max(1, Math.round(canvas.width * k)); c.height = Math.max(1, Math.round(canvas.height * k));
    const ctx = c.getContext("2d"); if (!ctx) throw new Error("canvas");
    ctx.imageSmoothingQuality = "high"; ctx.drawImage(canvas, 0, 0, c.width, c.height);
  }
  let blob: Blob | null = null;
  if (d.format === "webp") { blob = await encode(c, "image/webp", d.quality / 100); if (blob && blob.type !== "image/webp") blob = null; }   // เบราว์เซอร์ทำ WebP ไม่ได้ = PNG (คงพื้นใส)
  if (!blob) blob = await encode(c, "image/png");
  if (!blob) throw new Error("png");
  const ext = blob.type === "image/webp" ? "webp" : "png";
  const file = new File([blob], `${base}.${ext}`, { type: blob.type });
  if (!d.maxKb) return file;
  return (await capFileSize(file, { maxKb: d.maxKb, startQuality: d.quality, minQuality: d.minQuality })).file;
}

/** ย่อตามที่ตัดสิน + คุมขนาดไฟล์ไม่เกินที่ตั้ง · note = ข้อความแจ้งมุมจอ (มีเมื่อระบบลดไฟล์ให้) */
export async function resizeAndCap(file: File, d: ResizeDecision, side: "width" | "long" = "width"): Promise<{ file: File; note: string | null }> {
  if (d.kind === "original") return { file, note: null };
  const resized = await applyResize(file, d, side);
  if (!d.maxKb) return { file: resized, note: null };
  const r = await capFileSize(resized, { maxKb: d.maxKb, startQuality: d.quality, minQuality: d.minQuality });
  return { file: r.file, note: r.capped ? capNoteText(file.name, r.capped, d.maxKb) : null };
}

/** ผลการย่อ 1 ไฟล์ (ไว้บอกผู้ใช้หลังอัป เช่น "ย่อจาก 4,000 → 1,800px · 6.2 MB → 410 KB") · อ่านขนาด px ไม่ได้ = null */
export type ResizeResult = { name: string; fromPx: number | null; toPx: number | null; fromBytes: number; toBytes: number };

async function longSide(f: File): Promise<number | null> {
  try { const bm = await createImageBitmap(f); const v = Math.max(bm.width, bm.height); bm.close?.(); return v || null; } catch { return null; }
}

/** เทียบไฟล์ก่อน/หลังย่อ (ไฟล์เดียวกัน = ไม่ได้ย่อ) */
export async function resizeResult(orig: File, out: File): Promise<ResizeResult> {
  const fromPx = await longSide(orig);
  const toPx = out === orig ? fromPx : await longSide(out);
  return { name: orig.name, fromPx, toPx, fromBytes: orig.size, toBytes: out.size };
}

const mb = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** ข้อความผลการย่อ · count > 1 = บอกจำนวนไฟล์ด้วย */
export function resizeResultText(r: ResizeResult, lang: "th" | "en" = "th", count = 1): string {
  const more = count > 1 ? (lang === "th" ? tr(` (+อีก ${count - 1} ไฟล์)`, ` (+${count - 1} more files)`) : ` (+${count - 1} more)`) : "";
  const same = r.fromBytes === r.toBytes && r.fromPx === r.toPx;
  if (same) return (lang === "th" ? tr(`${r.name} เก็บขนาดเดิม ${r.fromPx ? `${r.fromPx.toLocaleString()}px · ` : ""}${mb(r.fromBytes)}`, `${r.name} kept at original size ${r.fromPx ? `${r.fromPx.toLocaleString()}px · ` : ""}${mb(r.fromBytes)}`) : `${r.name} kept as is ${r.fromPx ? `${r.fromPx.toLocaleString()}px · ` : ""}${mb(r.fromBytes)}`) + more;
  const px = r.fromPx && r.toPx && r.fromPx !== r.toPx ? `${r.fromPx.toLocaleString()} → ${r.toPx.toLocaleString()}px · ` : "";
  return (lang === "th" ? tr(`${r.name} ย่อจาก ${px}${mb(r.fromBytes)} → ${mb(r.toBytes)}`, `${r.name} reduced from ${px}${mb(r.fromBytes)} → ${mb(r.toBytes)}`) : `${r.name} reduced ${px}${mb(r.fromBytes)} → ${mb(r.toBytes)}`) + more;
}
