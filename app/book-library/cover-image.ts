/**
 * ตัวช่วยรูปฝั่งหน้าจอของคลังหนังสือ — เปิดรูป · ตัด + ย่อเป็น JPEG
 * ใช้ร่วม: โยนรูปให้ AI (photo-import-modal) · เติมปกเอง (cover-fill-modal)
 */
import type { BookBox } from "@/lib/book-photo";

/** ปกที่เก็บ (ด้านยาว) */
export const COVER_SIDE = 700;

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error("เปิดรูปไม่ได้ (ลองไฟล์ JPG/PNG)")); im.src = url; });
}

/** ตัด (box) + ย่อ (ด้านยาว ≤ side) → JPEG dataURL */
export function toJpeg(img: HTMLImageElement, side: number, box?: BookBox | null, quality = 0.85): string {
  const W = img.naturalWidth, H = img.naturalHeight;
  const [bx, by, bw, bh] = box ?? [0, 0, 1, 1];
  const sx = Math.round(bx * W), sy = Math.round(by * H), sw = Math.max(1, Math.round(bw * W)), sh = Math.max(1, Math.round(bh * H));
  const scale = Math.min(1, side / Math.max(sw, sh));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sw * scale)); c.height = Math.max(1, Math.round(sh * scale));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("เบราว์เซอร์นี้ย่อรูปไม่ได้");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

/** ไฟล์รูป → ปก JPEG (ย่อให้ด้านยาว ≤ COVER_SIDE) */
export async function fileToCover(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try { return toJpeg(await loadImage(url), COVER_SIDE); }
  finally { URL.revokeObjectURL(url); }
}
