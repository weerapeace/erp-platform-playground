/**
 * ⬆ อัปโหลดรูป/วิดีโอขึ้น R2 (ของกลาง ฝั่งหน้าจอ) — ใช้โดย MediaUploadField · WebsiteVideoField
 *
 * - ไฟล์ ≤ 4 MB → /api/admin/upload (ทางเดิม · ผ่าน ERP · ลงคลังกลางอัตโนมัติ)
 * - ไฟล์ใหญ่ (วิดีโอ ≤ 200 MB · รูป ≤ 20 MB) → ขอลิงก์จาก /api/website/video-upload แล้วเบราว์เซอร์ส่งไฟล์ตรงเข้า R2 (มีแถบ %)
 *   เหตุผล: Vercel รับ request ได้ ~4.5 MB · ⚠️ ทางนี้ต้องตั้ง CORS ของ bucket R2 ก่อน 1 ครั้ง (docs/website-video.md)
 *   ยังไม่ตั้ง = โยน MediaUploadError("blocked") ให้หน้าจอบอกวิธี — ไม่พังเงียบ
 * - ชนิดไฟล์ดูจาก "หัวไฟล์" ก่อนเสมอ (normalizeMediaFile) — บางเครื่องส่ง MP4 มาไม่บอกชนิด · รูป HEIC แปลงเป็น JPG ให้
 * - รูปนิ่ง (JPG/PNG/WebP/BMP/AVIF) ใหญ่เกิน 4 MB → ย่อให้อัตโนมัติ (≤ 3200 px · WebP) แล้วส่งทางเล็ก — ใช้ได้เลยไม่ต้องรอ CORS
 * - 📚 ทุกไฟล์ลงคลังกลาง (assets) เอง: ทางเล็ก = /api/admin/upload · ทางใหญ่ = /api/assets/register หลังส่งเสร็จ
 *   ไฟล์ชื่อ+ขนาดเดียวกันอยู่ในคลังแล้ว = ใช้ไฟล์เดิม ไม่ส่งซ้ำ · uploadMediaAsset() คืนรายการในคลังให้ป๊อปเลือกจากคลังใช้ต่อ
 * ⚠️ ห้าม import ไฟล์นี้จาก API route (ใช้ apiFetch / XMLHttpRequest ของเบราว์เซอร์)
 */
import { apiFetch } from "@/lib/api";
import { SMALL_UPLOAD_BYTES, fileMb, uploadMaxBytes, resolveMediaType, sniffMediaType } from "@/lib/media-upload-limits";
import { SHRINKABLE_IMAGE_TYPES, shrinkImageToFit } from "@/lib/image-resize";
import { heicToJpeg } from "@/lib/image-decode";
import type { AssetRow } from "@/app/api/assets/shared";
import { tr } from "@/lib/lang";

export { SMALL_UPLOAD_BYTES, BIG_VIDEO_MAX_BYTES, BIG_IMAGE_MAX_BYTES, fileMb, uploadMaxBytes } from "@/lib/media-upload-limits";

/**
 * ใส่ชนิดไฟล์ที่ถูกต้อง (ดูจากหัวไฟล์ → ชนิดที่เบราว์เซอร์บอก → นามสกุล)
 * บางเครื่องส่ง MP4 มาแบบไม่บอกชนิด → เคยถูกนึกว่าเป็นรูปและตัดที่ 4 MB · เรียกก่อนตัดสินว่า "รูป/วิดีโอ" เสมอ
 */
export async function normalizeMediaFile(file: File): Promise<File> {
  let head = new Uint8Array(0);
  try {
    head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  } catch {
    /* อ่านหัวไฟล์ไม่ได้ = ใช้ชนิดที่เบราว์เซอร์บอก */
  }
  const type = resolveMediaType(file.type, sniffMediaType(head), file.name);
  // 📱 รูป HEIC (iPhone) เบราว์เซอร์/เว็บเปิดไม่ได้ → แปลงเป็น JPG ในเครื่องก่อน · แปลงไม่ได้ = ส่งไฟล์เดิม (เซิร์ฟเวอร์บอกว่าไม่รองรับ) — lib/image-decode
  if (type === "image/heic") {
    try { return await heicToJpeg(file); } catch { /* ใช้ไฟล์เดิม */ }
  }
  return type && type !== file.type ? new File([file], file.name, { type, lastModified: file.lastModified }) : file;
}

/** ข้อความเมื่อไฟล์เกินเพดาน */
export function tooBigMessage(file: { type: string; size: number }): string {
  const isVideo = file.type.startsWith("video/");
  if (file.type === "image/gif") return tr(`GIF ใหญ่เกิน 4 MB (${fileMb(file.size)}) — แนะนำใช้วิดีโอ MP4 แทน (ไฟล์เล็กกว่ามาก ภาพคมกว่า)`, `The GIF is over 4 MB (${fileMb(file.size)}) — use an MP4 video instead (much smaller and sharper)`);
  if (!isVideo && !file.type.startsWith("image/")) return tr(`ไฟล์ชนิดนี้ (${file.type || "ไม่รู้จัก"} · ${fileMb(file.size)}) อัปเป็นรูป/วิดีโอไม่ได้ — ใช้ MP4 / WebM หรือรูป JPG / PNG / WebP`, `This file type (${file.type || "unknown"} · ${fileMb(file.size)}) cannot be uploaded as an image/video — use MP4 / WebM or JPG / PNG / WebP`);
  if (!isVideo && !SHRINKABLE_IMAGE_TYPES.includes(file.type)) return tr(`รูปชนิด ${file.type.replace("image/", "").toUpperCase()} ใหญ่เกิน 4 MB (${fileMb(file.size)}) — บันทึกเป็น JPG / PNG ก่อน (ระบบย่อให้อัตโนมัติ)`, `The ${file.type.replace("image/", "").toUpperCase()} image is over 4 MB (${fileMb(file.size)}) — save it as JPG / PNG first (it will be reduced for you)`);
  return tr(`ไฟล์ใหญ่เกิน ${fileMb(uploadMaxBytes(file.type))} (${fileMb(file.size)}) — ${isVideo ? "ตัดคลิปให้สั้นลง/ลดความละเอียด หรือใช้ลิงก์ YouTube/Vimeo" : "ย่อรูปก่อนอัปโหลด"}`, `The file is over ${fileMb(uploadMaxBytes(file.type))} (${fileMb(file.size)}) — ${isVideo ? "trim the clip, lower the resolution, or use a YouTube/Vimeo link" : "make the image smaller before uploading"}`);
}

/** ข้อความเมื่อไฟล์ใหญ่ส่งตรงเข้า R2 ไม่ได้ (ยังไม่เปิด CORS ของ bucket) */
export function blockedMessage(file: { size: number }): string {
  return tr(`ไฟล์ใหญ่ (${fileMb(file.size)}) ยังอัปไม่ได้ — ต้องเปิดสิทธิ์อัปโหลดไฟล์ใหญ่ใน Cloudflare ก่อน 1 ครั้ง (ขั้นตอนในคู่มือ "วิดีโอเว็บ") · ระหว่างนี้ใช้ไฟล์ ≤ 4 MB`, `This file is too big (${fileMb(file.size)}) to upload yet — large uploads must be turned on in Cloudflare once (steps in the "Web video" guide) · use files ≤ 4 MB for now`);
}

export class MediaUploadError extends Error {
  /** blocked = ส่งตรงเข้า R2 ไม่ผ่าน (CORS/เน็ตหลุด) · aborted = ผู้ใช้กดยกเลิก */
  constructor(public code: "blocked" | "aborted" | "failed", message: string) {
    super(message);
  }
}

export interface UploadHandle {
  /** ยกเลิกการอัปโหลด (เฉพาะไฟล์ใหญ่ที่มีแถบ %) */
  abort: () => void;
}

/**
 * อัปโหลด 1 ไฟล์ → คืน r2 key
 * - ชนิดไฟล์ดูจากหัวไฟล์ (normalizeMediaFile) · รูปนิ่งใหญ่เกิน 4 MB = ย่ออัตโนมัติ (ด้านยาว ≤ 3200 px · WebP) → ส่งทางเล็ก ไม่ต้องรอ CORS
 * onProgress(pct) = เฉพาะไฟล์ใหญ่ (0–100) · onStart(handle) = ได้ปุ่มยกเลิก · onNotice = ข้อความแจ้ง (เช่น ย่อรูปให้แล้ว)
 */
type UploadOpts = {
  folder: string;
  onProgress?: (pct: number) => void;
  onStart?: (h: UploadHandle) => void;
  onNotice?: (msg: string) => void;
  /** เก็บรูปตัวเต็ม: ไม่ย่อรูปที่ใหญ่เกิน 4 MB (ส่งตรงเข้า R2 ≤ 20 MB) — 📂 จัดรูปหลายโฟลเดอร์ โหมด "ไม่ลดขนาด" */
  keepOriginal?: boolean;
};

export async function uploadMediaFile(input: File, opts: UploadOpts): Promise<string> {
  return (await uploadCore(input, opts)).key;
}

/**
 * 📚 อัปโหลด 1 ไฟล์แล้วคืน "รายการในคลังกลาง" ด้วย (ป๊อปเลือกจากคลัง / หน้าคลัง) — ติดแท็ก/ใส่อัลบั้มให้ได้
 * asset = null เมื่อลงคลังไม่สำเร็จ (ไฟล์ยังอัปแล้ว ใช้ key ได้)
 */
export async function uploadMediaAsset(
  input: File,
  opts: UploadOpts & { library?: { tags?: string[]; collectionId?: string } },
): Promise<{ key: string; asset: AssetRow | null; duplicate: boolean }> {
  const r = await uploadCore(input, opts);
  if (!r.assetId) return { key: r.key, asset: null, duplicate: r.duplicate };
  try {
    for (const tag of opts.library?.tags ?? []) if (tag.trim()) await apiFetch("/api/assets/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "tag", asset_ids: [r.assetId], tag: tag.trim() }) });
    if (opts.library?.collectionId) await apiFetch("/api/assets/bulk", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "move", asset_ids: [r.assetId], collection_id: opts.library.collectionId }) });
    const j = await (await apiFetch(`/api/assets?id=${encodeURIComponent(r.assetId)}&source=all&status=active`)).json();
    return { key: r.key, asset: ((j.data ?? [])[0] as AssetRow | undefined) ?? null, duplicate: r.duplicate };
  } catch {
    return { key: r.key, asset: null, duplicate: r.duplicate };
  }
}

async function uploadCore(input: File, opts: UploadOpts): Promise<{ key: string; assetId: string | null; duplicate: boolean }> {
  let file = await normalizeMediaFile(input);
  if (file.size > SMALL_UPLOAD_BYTES && SHRINKABLE_IMAGE_TYPES.includes(file.type) && !opts.keepOriginal) {
    const s = await shrinkImageToFit(file, SMALL_UPLOAD_BYTES);
    if (s) {
      opts.onNotice?.(tr(`ย่อรูปให้อัตโนมัติ ${fileMb(file.size)} → ${fileMb(s.file.size)} (${s.width}×${s.height} px) — ยังคมพอสำหรับเว็บ`, `Image reduced ${fileMb(file.size)} → ${fileMb(s.file.size)} (${s.width}×${s.height} px) — still sharp enough for the web`));
      file = s.file;
    }
  }
  if (file.size > uploadMaxBytes(file.type)) throw new MediaUploadError("failed", tooBigMessage(file));

  if (file.size <= SMALL_UPLOAD_BYTES) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("folder", opts.folder);
    const r = await apiFetch("/api/admin/upload", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({ error: r.status === 413 ? tr("ไฟล์ใหญ่เกินที่ระบบรับได้", "The file is larger than the system accepts") : tr("อัปโหลดไม่สำเร็จ", "Could not upload") }));
    if (!j.r2_key) throw new MediaUploadError("failed", j.error ?? tr("อัปโหลดไม่สำเร็จ", "Could not upload"));
    return { key: j.r2_key as string, assetId: (j.asset_id as string | null) ?? null, duplicate: j.duplicate === true };
  }

  // ไฟล์ใหญ่: ขอลิงก์ (สิทธิ์ files.upload · หมดอายุ 15 นาที) แล้วส่งตรงเข้า R2 ไม่ผ่าน ERP
  const r = await apiFetch("/api/website/video-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, type: file.type, size: file.size, folder: opts.folder }),
  });
  const j = await r.json().catch(() => ({}));
  // 📚 ไฟล์นี้อยู่ในคลังแล้ว (ชื่อ + ขนาดเท่ากัน) → ใช้ไฟล์เดิม ไม่ต้องส่งซ้ำ
  if (r.ok && j.existing && j.key) {
    opts.onNotice?.(tr(`มีไฟล์ "${file.name}" ในคลังแล้ว — ใช้ไฟล์เดิม ไม่ต้องอัปซ้ำ`, `"${file.name}" is already in the library — using it, no need to upload again`));
    return { key: j.key as string, assetId: (j.assetId as string | null) ?? null, duplicate: true };
  }
  if (!r.ok || !j.url) throw new MediaUploadError("failed", j.error ?? tr("ขอสิทธิ์อัปโหลดไม่สำเร็จ", "Could not get upload permission"));
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", j.url as string);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.upload.onprogress = (e) => e.lengthComputable && opts.onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new MediaUploadError("failed", tr(`ที่เก็บไฟล์ตอบ ${xhr.status}`, `The file store answered ${xhr.status}`))));
    // status 0 = เบราว์เซอร์ถูกกันไม่ให้ส่ง (ยังไม่ได้เปิด CORS ของ bucket) หรือเน็ตหลุด
    xhr.onerror = () => reject(new MediaUploadError("blocked", blockedMessage(file)));
    xhr.onabort = () => reject(new MediaUploadError("aborted", tr("ยกเลิกการอัปโหลดแล้ว", "Upload cancelled")));
    opts.onStart?.({ abort: () => xhr.abort() });
    xhr.send(file);
  });
  // 📚 ลงคลังกลาง (ERP ไม่เห็นเนื้อไฟล์ทางนี้ → แจ้งให้ลงทะเบียน) · ลงไม่สำเร็จ = ไฟล์ยังใช้ได้ แค่ไม่อยู่ในคลัง
  let assetId: string | null = null;
  let duplicate = false;
  // ⏱ จำกัด 60 วิ — เคยค้างฝั่ง server 300 วิ (หน้าจอค้าง 100%) · หมดเวลา = ไฟล์ยังใช้ได้ แค่ยังไม่ขึ้นในคลัง
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60_000);
  try {
    const reg = await apiFetch("/api/assets/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: j.key, name: file.name, type: file.type }), signal: ctl.signal });
    const rj = await reg.json().catch(() => ({}));
    assetId = (rj.data?.id as string | undefined) ?? null;
    duplicate = rj.duplicate === true;
  } catch {
    /* ลงคลังไม่ได้ ไม่กระทบการอัปโหลด */
  } finally {
    clearTimeout(timer);
  }
  return { key: j.key as string, assetId, duplicate };
}
