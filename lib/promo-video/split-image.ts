/**
 * แยกชิ้นอัตโนมัติจากรูป (แท็บ "สร้าง" ของสตูดิโอวิดีโอ · เจ้าของเลือก 2026-12-16)
 *   แผ่นสติกเกอร์จาก Gemini/ChatGPT · รูปจากคลังไฟล์ · รูปที่ลากมา → หาชิ้นที่ไม่ติดกัน → PNG พื้นใสทีละชิ้น
 * ใช้ตัวหาชิ้นกลางของ "ตัวแยกชิ้นจากไฟล์ออกแบบ" (lib/vector-split) — ไม่เขียนตัวหาชิ้นใหม่
 *   พื้นใสอยู่แล้ว = ใช้เลย · พื้นขาว = ลบพื้นขาวแบบอุดรูรั่ว (clearBackgroundSealed) · พื้นอื่น (รูปถ่าย) = ต้องตัดพื้นก่อน (lib/remove-bg)
 * ไม่แตะ DOM (เทสต์ได้) · ตัวตัดภาพลงผ้าใบอยู่หน้าจอ app/marketing/promo-video/create-tab.tsx
 */
import { clearBackgroundSealed, clearOtherPieces, detectPieceMap, inkMask, type Box, type PieceMap } from "@/lib/vector-split";

export type SplitBg = "alpha" | "white" | "other";
export type SplitPlan = { bg: SplitBg; pieces: (Box & { ids: number[] })[]; map: PieceMap | null };
export const SPLIT_MAX_PIECES = 24;

/** พื้นของรูปเป็นแบบไหน — ดูจากขอบรูป (พิกเซลขอบ ≥ 85% ใส = alpha · ขาว/ใส = white) */
export function backgroundOf(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): SplitBg {
  let n = 0, clear = 0, white = 0;
  const look = (x: number, y: number) => {
    const p = (y * w + x) * 4; n++;
    if (rgba[p + 3] < 16) { clear++; white++; return; }
    if (rgba[p] >= 236 && rgba[p + 1] >= 236 && rgba[p + 2] >= 236) white++;
  };
  const step = Math.max(1, Math.floor(Math.max(w, h) / 400));
  for (let x = 0; x < w; x += step) { look(x, 0); look(x, h - 1); }
  for (let y = 0; y < h; y += step) { look(0, y); look(w - 1, y); }
  if (!n) return "other";
  if (clear / n >= 0.85) return "alpha";
  if (white / n >= 0.85) return "white";
  return "other";
}

/**
 * หาชิ้นในรูป (แก้ rgba ในที่: ลบพื้นขาวออกถ้าพื้นเป็นขาว)
 * bg "other" = ยังไม่หาชิ้น (หน้าจอตัดพื้นด้วย AI ก่อน แล้วเรียกใหม่) · ชิ้นจิ๋ว (< 1.5% ของชิ้นใหญ่สุด) ทิ้ง · เรียงอ่านซ้าย→ขวา บน→ล่าง
 */
export function planSplit(rgba: Uint8ClampedArray, w: number, h: number): SplitPlan {
  const bg = backgroundOf(rgba, w, h);
  if (bg === "other") return { bg, pieces: [], map: null };
  if (bg === "white") clearBackgroundSealed(rgba, w, h, 2);
  const mask = inkMask(rgba, w, h, "none");
  const { pieces, map } = detectPieceMap(mask, w, h, { minFrac: 0.015 });
  const sorted = [...pieces].sort((a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2 ? a.x - b.x : a.y - b.y));
  return { bg, pieces: sorted.slice(0, SPLIT_MAX_PIECES), map };
}

/** ตัดชิ้นเดียวออกจากภาพรวม (rgba ของกรอบ + ขอบเผื่อ pad) · ลบพิกเซลของชิ้นอื่นที่ล้ำเข้ามา */
export function cropPiece(rgba: Uint8ClampedArray, w: number, h: number, piece: Box & { ids: number[] }, map: PieceMap, pad = 4): { data: Uint8ClampedArray<ArrayBuffer>; w: number; h: number } {
  const x0 = Math.max(0, Math.floor(piece.x) - pad), y0 = Math.max(0, Math.floor(piece.y) - pad);
  const x1 = Math.min(w, Math.ceil(piece.x + piece.w) + pad), y1 = Math.min(h, Math.ceil(piece.y + piece.h) + pad);
  const cw = Math.max(1, x1 - x0), ch = Math.max(1, y1 - y0);
  const out = new Uint8ClampedArray(cw * ch * 4);
  for (let y = 0; y < ch; y++) out.set(rgba.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x0 + cw) * 4), y * cw * 4);
  // พิกัดภาพตัด (px,py) ↔ ภาพรวม (x0+px, y0+py)
  clearOtherPieces(out, cw, ch, { box: { x: x0, y: y0, w: cw, h: ch }, pad: 0, scale: 1, pvScale: 1, map, ids: piece.ids });
  return { data: out, w: cw, h: ch };
}
