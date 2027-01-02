// ============================================================
// ดึงสีหลักจากรูป (ฝั่งเบราว์เซอร์) — ย่อเหลือ ≤160px แล้วนับสี ไม่ส่งรูปออกไปไหน
// ใช้ที่: ป๊อปโทนสี Creative Studio · ฟอร์มเทรนด์ (ปุ่ม "ดูดสีจากรูป")
// ย้ายมาจาก app/tasks/studio/tone-modal.tsx (2026-12-06) ให้ใช้ร่วมกัน
// ============================================================
import { extractColors } from "@/lib/creative-studio-palette";
import { r2ImageUrl } from "@/lib/r2-image";
import { tr } from "@/lib/lang";

/** สีหลักของรูป (r2 key) — k = จำนวนสีที่อยากได้ (ค่าเริ่มต้น 6) */
export async function colorsFromImage(key: string, k = 6): Promise<string[]> {
  const url = r2ImageUrl(key, 200);
  if (!url) return [];
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((ok, bad) => { img.onload = () => ok(); img.onerror = () => bad(new Error(tr("โหลดรูปไม่ได้", "Could not load the image"))); img.src = url; });
  const s = Math.min(1, 160 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
  const ctx = c.getContext("2d"); if (!ctx) return [];
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return extractColors(ctx.getImageData(0, 0, c.width, c.height).data, { k });
}
