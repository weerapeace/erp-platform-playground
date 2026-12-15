/**
 * แผ่นรวมรูปมีเลข R01… (วางแผนแบบ Mass · เจ้าของเลือก 2026-12-15 "แผ่นรวมรูปมีเลข")
 * รวมหลายรูปเป็นภาพเดียว (ตาราง ≤4 คอลัมน์ · ป้ายเลขมุมซ้ายบน) → แนบไปกับ prompt ให้ AI ข้างนอกดูรูปจริง
 * แล้วตอบเลขรูปในคอลัมน์ "รูปที่ใช้" → ระบบแจกรูปเข้าแต่ละโพสต์เอง (parsePhotoRefs)
 * เบราว์เซอร์เท่านั้น · โหลดรูปผ่าน fetchR2Blob (กัน canvas อ่านกลับไม่ได้ — memory canvas_readback_crossorigin)
 */
import { fetchR2Blob, r2ImageUrl } from "@/lib/r2-image";
import { photoRef } from "@/lib/marketing/mass-plan";

export const PHOTO_SHEET_MAX = 40;

export async function buildPhotoSheet(photos: { key: string }[], cell = 300): Promise<Blob> {
  const list = photos.slice(0, PHOTO_SHEET_MAX);
  const cols = Math.min(4, Math.max(1, list.length));
  const rows = Math.ceil(list.length / cols);
  const gap = 8;
  const canvas = document.createElement("canvas");
  canvas.width = cols * cell + (cols + 1) * gap;
  canvas.height = rows * cell + (rows + 1) * gap;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const bitmaps = await Promise.all(list.map(async (p) => {
    try { return await createImageBitmap(await fetchR2Blob(r2ImageUrl(p.key, cell * 2) ?? "")); } catch { return null; }
  }));
  bitmaps.forEach((bm, i) => {
    const x = gap + (i % cols) * (cell + gap), y = gap + Math.floor(i / cols) * (cell + gap);
    ctx.fillStyle = "#f1f5f9"; ctx.fillRect(x, y, cell, cell);
    if (bm) {
      const s = Math.min(cell / bm.width, cell / bm.height);
      const w = bm.width * s, h = bm.height * s;
      ctx.drawImage(bm, x + (cell - w) / 2, y + (cell - h) / 2, w, h);
    }
    const label = photoRef(i + 1);
    ctx.font = "bold 28px sans-serif";
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(124,58,237,0.92)"; ctx.fillRect(x, y, tw + 20, 40);
    ctx.fillStyle = "#ffffff"; ctx.fillText(label, x + 10, y + 30);
  });
  return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/jpeg", 0.88));
}
