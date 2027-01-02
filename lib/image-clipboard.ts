/**
 * ของกลาง — คัดลอกรูปลง clipboard + ดาวน์โหลดรูปเป็น JPG
 *
 * รูปในระบบเสิร์ฟผ่าน proxy /api/r2-image (โดเมนเดียวกัน) → วาดลง canvas แล้ว export ได้
 * โดยไม่ติด CORS (canvas ไม่ "taint"). ถ้าเป็นรูปข้ามโดเมนที่ไม่มี CORS จะ throw → ให้ผู้เรียกจัดการ fallback
 *
 * ใช้:
 *   await copyImageToClipboard(url)          // คัดลอกลงคลิปบอร์ด (Ctrl+V วางได้)
 *   await downloadImageAsJpg(url, "ชื่อไฟล์") // ดาวน์โหลดเป็น .jpg
 */

import { tr } from "@/lib/lang";

/** โหลดรูป → วาดลง canvas → คืน Blob ชนิดที่ต้องการ (jpeg เติมพื้นขาวเพราะไม่มีพื้นโปร่ง) */
function imageToBlob(url: string, type: "image/png" | "image/jpeg", quality = 0.95): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const ctx = c.getContext("2d");
        if (!ctx) { reject(new Error("no ctx")); return; }
        if (type === "image/jpeg") { ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), type, quality);
      } catch (e) { reject(e instanceof Error ? e : new Error("draw failed")); }
    };
    img.onerror = () => reject(new Error("load failed"));
    img.src = url;
  });
}

/** เบราว์เซอร์รองรับคัดลอก "รูป" ลงคลิปบอร์ดไหม (ต้อง https + มี ClipboardItem) */
export function canCopyImage(): boolean {
  return typeof navigator !== "undefined" && !!navigator.clipboard && typeof navigator.clipboard.write === "function" && typeof ClipboardItem !== "undefined";
}

/** คัดลอกรูปลง clipboard (เป็น PNG — คลิปบอร์ดรองรับดีสุด) · ต้องเรียกใน user gesture (onClick) */
export async function copyImageToClipboard(url: string): Promise<void> {
  if (!canCopyImage()) throw new Error(tr("เบราว์เซอร์นี้ไม่รองรับการคัดลอกรูป (ลองดาวน์โหลดแทน)", "This browser cannot copy images (try downloading instead)"));
  // ส่ง Promise<Blob> เข้า ClipboardItem โดยตรง → Safari/Chrome รองรับ (คงสิทธิ์ user gesture ระหว่างโหลดรูป)
  const item = new ClipboardItem({ "image/png": imageToBlob(url, "image/png") });
  await navigator.clipboard.write([item]);
}

/**
 * คัดลอก "ข้อความ + รูป 1 รูป" ในครั้งเดียว (ระบบ prompt กลาง) · ต้องเรียกใน onClick
 *   คืน "both" = ได้ทั้งคู่ (ChatGPT/Gemini บางตัววางได้แค่รูป → ผู้เรียกมีปุ่มคัดลอกข้อความแยกให้)
 *   คืน "text" = เบราว์เซอร์ไม่รองรับรูป/โหลดรูปไม่ได้ → คัดลอกแค่ข้อความ
 */
export async function copyTextWithImage(text: string, imageUrl: string | null): Promise<"both" | "text"> {
  if (imageUrl && canCopyImage()) {
    try {
      await navigator.clipboard.write([new ClipboardItem({
        "text/plain": new Blob([text], { type: "text/plain" }),
        "image/png": imageToBlob(imageUrl, "image/png"),
      })]);
      return "both";
    } catch { /* บางเบราว์เซอร์ไม่รับหลายชนิดในชิ้นเดียว → ข้อความอย่างเดียว */ }
  }
  await navigator.clipboard.writeText(text);
  return "text";
}

/** มือถือ: แชร์ข้อความ + หลายรูปไปแอปอื่น (ChatGPT/Gemini) ด้วยปุ่มแชร์ของเครื่อง · ไม่รองรับ = false */
export async function shareTextWithImages(text: string, imageUrls: string[]): Promise<boolean> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") return false;
  const files: File[] = [];
  for (const [i, u] of imageUrls.slice(0, 6).entries()) {
    try { files.push(new File([await imageToBlob(u, "image/png")], `image-${i + 1}.png`, { type: "image/png" })); } catch { /* ข้ามรูปที่โหลดไม่ได้ */ }
  }
  const data: ShareData = files.length && navigator.canShare?.({ files }) ? { text, files } : { text };
  try { await navigator.share(data); return true; }
  catch (e) { if ((e as Error)?.name === "AbortError") return true; return false; }
}

/** ทำชื่อไฟล์ให้ปลอดภัย + ลงท้าย .jpg */
function jpgName(name: string): string {
  const base = (name || "image").replace(/\.[^.]+$/, "").replace(/[^\w฀-๿.-]+/g, "_").slice(0, 60) || "image";
  return `${base}.jpg`;
}

/** ดาวน์โหลดรูปเป็นไฟล์ JPG */
export async function downloadImageAsJpg(url: string, filename: string): Promise<void> {
  const blob = await imageToBlob(url, "image/jpeg", 0.95);
  downloadBlob(blob, jpgName(filename));
}

/** คัดลอกรูปที่สร้างเอง (PNG Blob เช่น จาก lib/html-to-png) ลง clipboard
 *  ส่ง Promise<Blob> ได้เลย (เรียกใน onClick ทันที ไม่ต้อง await ก่อน) → คงสิทธิ์ user gesture ระหว่างแปลงรูป */
export async function copyBlobToClipboard(blob: Blob | Promise<Blob>): Promise<void> {
  if (!canCopyImage()) throw new Error(tr("เบราว์เซอร์นี้ไม่รองรับการคัดลอกรูป (ลองดาวน์โหลดแทน)", "This browser cannot copy images (try downloading instead)"));
  await navigator.clipboard.write([new ClipboardItem({ "image/png": Promise.resolve(blob) })]);
}

/** ดาวน์โหลด Blob เป็นไฟล์ (ชื่อไฟล์ใส่นามสกุลมาเอง) */
export function downloadBlob(blob: Blob, filename: string): void {
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
