/**
 * 🔍 ขยายรูปด้วย AI 2× / 4× (ของกลาง) — ทำในเครื่อง ฟรี · รูปไม่ถูกส่งออกไปไหน
 *   AI = Real-ESRGAN general x4v3 (BSD-3-Clause ใช้เชิงพาณิชย์ได้ · 2.5MB) เก็บใน R2 ของเรา (models/realesrgan)
 *   ทำทีละชิ้น (256px + ขอบเผื่อ 12px) → ไม่กินหน่วยความจำ · บอกความคืบหน้า + เวลาที่เหลือ
 *   2× = ขยาย 4× ทีละชิ้นแล้วย่อลงครึ่ง (คมกว่าขยาย 2× ตรง ๆ)
 * ใช้กับ: ตัวแต่งรูปกลาง (ตั้งไฟล์ตอนบันทึก → ขยายด้วย AI) · หน้าแปลงรูปเป็นเส้น (AI เพิ่มความคม · lib/vector-editor/trace-sharpen)
 */
import { onnxAvailable, runOnnx } from "@/lib/onnx-run";

export const UPSCALE_MODEL = { key: "models/realesrgan/realesr-general-x4v3.onnx", size: 2452487 };
export const upscaleAvailable = onnxAvailable;
/** ด้านยาวสุดของรูปที่ได้ (ใหญ่กว่านี้เบราว์เซอร์ทำรูปไม่ได้/ช้าเกิน) */
export const UPSCALE_MAX_SIDE = 8192;
export type UpscaleFactor = 1 | 2 | 4;
export type UpscaleProgress = { done: number; total: number; etaSec?: number; downloading?: number };

/** ขยายได้สูงสุดกี่เท่า โดยรูปที่ได้ไม่เกิน UPSCALE_MAX_SIDE */
export function maxUpscale(w: number, h: number): UpscaleFactor {
  const long = Math.max(w, h);
  return long * 4 <= UPSCALE_MAX_SIDE ? 4 : long * 2 <= UPSCALE_MAX_SIDE ? 2 : 1;
}

/** แบ่งรูปเป็นชิ้น: core = ส่วนที่ใช้ · pad = ส่วนที่ส่งให้ AI (มีขอบเผื่อกันรอยต่อ) */
export function planTiles(w: number, h: number, tile = 256, pad = 12) {
  const out: { x: number; y: number; w: number; h: number; px: number; py: number; pw: number; ph: number }[] = [];
  for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) {
    const cw = Math.min(tile, w - x), ch = Math.min(tile, h - y);
    const px = Math.max(0, x - pad), py = Math.max(0, y - pad);
    out.push({ x, y, w: cw, h: ch, px, py, pw: Math.min(w, x + cw + pad) - px, ph: Math.min(h, y + ch + pad) - py });
  }
  return out;
}

const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

/**
 * ขยายรูปด้วย AI · src = canvas ที่อ่านพิกเซลได้ · คืน canvas ใหม่ขนาด ×scale
 * มีส่วนใส → ขยายสีด้วย AI แล้วใช้ความใสเดิม (ขยายแบบนุ่ม) · ผู้เรียกที่จะเติมสีพื้นอยู่แล้ว ควรเติมก่อนส่งมา (ขอบจะไม่มืด)
 */
export async function aiUpscale(src: HTMLCanvasElement, scale: 2 | 4, onProgress?: (p: UpscaleProgress) => void, signal?: AbortSignal): Promise<HTMLCanvasElement> {
  const W = src.width, H = src.height;
  const sg = src.getContext("2d", { willReadFrequently: true });
  if (!sg) throw new Error("canvas");
  const px = sg.getImageData(0, 0, W, H).data;
  let clear = false;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 255) { clear = true; break; }
  const out = mk(W * scale, H * scale), og = out.getContext("2d");
  if (!og) throw new Error("canvas");
  og.imageSmoothingQuality = "high";
  const tiles = planTiles(W, H), t0 = performance.now();
  for (let k = 0; k < tiles.length; k++) {
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");   // ยกเลิก = หยุดก่อนชิ้นถัดไป
    const tl = tiles[k], n = tl.pw * tl.ph, input = new Float32Array(3 * n);
    for (let y = 0; y < tl.ph; y++) for (let x = 0; x < tl.pw; x++) {
      const s = ((y + tl.py) * W + x + tl.px) * 4, d = y * tl.pw + x;
      input[d] = px[s] / 255; input[n + d] = px[s + 1] / 255; input[2 * n + d] = px[s + 2] / 255;
    }
    const { outputs } = await runOnnx(UPSCALE_MODEL, [{ data: input, dims: [1, 3, tl.ph, tl.pw] }], {
      onProgress: (p) => { if (p.stage === "download" && p.pct != null && p.pct < 100) onProgress?.({ done: 0, total: tiles.length, downloading: p.pct }); },
    });
    const o = outputs[0].data, ow = tl.pw * 4, oh = tl.ph * 4, on = ow * oh;
    // เอาเฉพาะส่วน core (ตัดขอบเผื่อทิ้ง)
    const cx = (tl.x - tl.px) * 4, cy = (tl.y - tl.py) * 4, cw = tl.w * 4, ch = tl.h * 4;
    const im = new ImageData(cw, ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const s = (y + cy) * ow + x + cx, d = (y * cw + x) * 4;
      im.data[d] = o[s] * 255; im.data[d + 1] = o[on + s] * 255; im.data[d + 2] = o[2 * on + s] * 255; im.data[d + 3] = 255;
    }
    if (scale === 4) og.putImageData(im, tl.x * 4, tl.y * 4);
    else {
      const tc = mk(cw, ch);
      tc.getContext("2d")?.putImageData(im, 0, 0);
      og.drawImage(tc, tl.x * 2, tl.y * 2, tl.w * 2, tl.h * 2);
    }
    const per = (performance.now() - t0) / (k + 1);
    onProgress?.({ done: k + 1, total: tiles.length, etaSec: Math.round((per * (tiles.length - k - 1)) / 1000) });
  }
  if (clear) { og.globalCompositeOperation = "destination-in"; og.drawImage(src, 0, 0, out.width, out.height); og.globalCompositeOperation = "source-over"; }
  return out;
}
