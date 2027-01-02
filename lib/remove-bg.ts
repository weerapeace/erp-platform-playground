/**
 * ✂️ ตัดพื้นรูปด้วย AI ในเบราว์เซอร์ (ของกลาง) — ฟรี ไม่ต้องมีรหัส API · รูปไม่ถูกส่งออกไปที่อื่น
 *   ตัว AI = MODNet (Apache-2.0 · ตัดคน/นางแบบ ถือกระเป๋าได้) ผ่าน Transformers.js
 *   โหลดจาก CDN ตอนกดครั้งแรก (~25MB · เบราว์เซอร์จำไว้ ครั้งต่อไปเร็ว) — ไม่ได้ติดตั้งเป็นแพ็กเกจ → ไม่ถ่วงขนาดเว็บ/เวลา build
 *   มีการ์ดจอ (WebGPU) = เร็ว · ไม่มี = ใช้ CPU (ช้ากว่าแต่ได้ผลเท่ากัน)
 *   ทดสอบ 2026-10-21 กับรูปลุคจริง: ตัวคนหาย 0.3% (กระโปรงตาข่ายโปร่ง) · พื้นหลังค้าง 0.02%
 * ใช้กับ: ช่องรูปที่ตั้ง removeBg (ตอนนี้ = รูปลุคของ Section รันเวย์ลุค) ผ่าน ImageUploadField
 * ไม่เหมาะ: รูปสินค้าล้วนไม่มีคน (AI ตัวนี้ฝึกกับรูปคน) → ใช้ removePlainBackground (ท้ายไฟล์ · ตัดพื้นเรียบ ไม่ใช้ AI) แทน
 */

import { runOnnx, onnxAvailable, type OnnxProgress } from "@/lib/onnx-run";
import { tr } from "@/lib/lang";

const TJS_URL = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.1";
const MODEL = "Xenova/modnet";

type CutImage = { width: number; height: number; toCanvas(): HTMLCanvasElement | OffscreenCanvas };
type Segmenter = (input: string) => Promise<CutImage[]>;

let segmenter: Promise<Segmenter> | null = null;

async function loadSegmenter(): Promise<Segmenter> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const T: any = await import(/* webpackIgnore: true */ (TJS_URL as string));
  try {
    return await T.pipeline("background-removal", MODEL, { device: "webgpu", dtype: "fp32" });
  } catch {
    return await T.pipeline("background-removal", MODEL, { device: "wasm", dtype: "fp32" });
  }
}

export type RemoveBgStage = "model" | "cutting" | "saving";

/** ขอบใส (alpha) ที่เหลือรอบตัวคน → ตัดทิ้ง · เหลือขอบบน/ข้างนิดหน่อย ขอบล่างชิด (เท้าแตะขอบ = ยืนพื้นเท่ากันทุกรูป) */
function trimTransparent(src: HTMLCanvasElement): HTMLCanvasElement {
  const { width: w, height: h } = src;
  const data = src.getContext("2d")!.getImageData(0, 0, w, h).data;
  let top = h, left = w, right = -1, bottom = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (data[(y * w + x) * 4 + 3] > 16) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
  if (right < 0) return src; // ตัดแล้วไม่เหลืออะไร — คืนรูปเดิม (ให้คนเห็นเองว่าตัดไม่ได้)
  const pad = Math.round(Math.max(right - left, bottom - top) * 0.02);
  const x0 = Math.max(0, left - pad), y0 = Math.max(0, top - pad), x1 = Math.min(w, right + 1 + pad), y1 = Math.min(h, bottom + 1);
  const out = document.createElement("canvas");
  out.width = x1 - x0;
  out.height = y1 - y0;
  out.getContext("2d")!.drawImage(src, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/**
 * ตัดพื้นรูปที่ src (URL รูปในเว็บเดียวกัน เช่น /api/r2-image?key=…) → ไฟล์รูปพื้นใส
 * เก็บเป็น WebP (เล็กกว่า PNG หลายเท่า · มีพื้นใส) · เบราว์เซอร์ที่ทำ WebP ไม่ได้ = PNG
 */
export async function removeBackground(src: string, opts: { trim?: boolean; onStage?: (s: RemoveBgStage) => void } = {}): Promise<File> {
  opts.onStage?.("model");
  segmenter ??= loadSegmenter().catch((e) => {
    segmenter = null; // โหลดไม่สำเร็จ (เน็ตหลุด) → กดใหม่แล้วลองโหลดใหม่
    throw e;
  });
  const seg = await segmenter;
  opts.onStage?.("cutting");
  const [cut] = await seg(src);
  if (!cut) throw new Error(tr("ตัดพื้นไม่สำเร็จ", "Could not remove the background"));
  const raw = cut.toCanvas();
  let canvas = document.createElement("canvas");
  canvas.width = raw.width;
  canvas.height = raw.height;
  canvas.getContext("2d")!.drawImage(raw, 0, 0);
  if (opts.trim) canvas = trimTransparent(canvas);
  opts.onStage?.("saving");
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/webp", 0.92));
  const out = blob ?? (await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png")));
  if (!out) throw new Error(tr("บันทึกรูปไม่สำเร็จ", "Could not save the image"));
  const ext = out.type === "image/webp" ? "webp" : "png";
  return new File([out], `cutout-${Date.now()}.${ext}`, { type: out.type });
}

/**
 * ✂️ ตัดพื้นเรียบของรูปสินค้า (ไม่ใช้ AI · เร็ว · ไม่ต้องโหลดอะไร) — เหมาะกับรูปสินค้าถ่ายพื้นขาว/พื้นสีเดียว
 *   หาสีพื้นจากขอบรูป → ไล่ลบจากขอบเข้าไปเฉพาะพิกเซลที่สีใกล้พื้น (ตัวสินค้าสีเดียวกับพื้นแต่อยู่ด้านในจะไม่ถูกลบ) → ขอบนุ่ม → ตัดขอบใส
 *   พื้นไม่เรียบ (ลบได้ < 4% หรือ > 96%) = โยน Error ให้ผู้ใช้ลองแบบ AI (removeBackground) แทน
 * ใช้ที่: สตูดิโอวิดีโอโปรโมท (ปุ่ม "ตัดพื้น" ในของในงานนี้) · src ต้องอ่านพิกเซลได้ (รูปโหลดแบบ crossOrigin)
 */
export async function removePlainBackground(src: HTMLImageElement | HTMLCanvasElement, opts: { maxSide?: number } = {}): Promise<File> {
  const sw = src instanceof HTMLImageElement ? src.naturalWidth : src.width;
  const sh = src instanceof HTMLImageElement ? src.naturalHeight : src.height;
  if (!sw || !sh) throw new Error(tr("รูปยังโหลดไม่เสร็จ", "The image has not finished loading"));
  const k = Math.min(1, (opts.maxSide ?? 1400) / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error(tr("เบราว์เซอร์นี้ตัดพื้นไม่ได้", "This browser cannot remove backgrounds"));
  ctx.drawImage(src, 0, 0, w, h);
  const im = ctx.getImageData(0, 0, w, h); const d = im.data;
  // สีพื้น = ค่ากลางของพิกเซลรอบขอบ · ความต่างของขอบบอกว่าพื้นเรียบแค่ไหน
  const edge: number[][] = [];
  const pushPx = (x: number, y: number) => { const i = (y * w + x) * 4; edge.push([d[i], d[i + 1], d[i + 2]]); };
  for (let x = 0; x < w; x += 2) { pushPx(x, 0); pushPx(x, h - 1); }
  for (let y = 0; y < h; y += 2) { pushPx(0, y); pushPx(w - 1, y); }
  const med = [0, 1, 2].map((ch) => { const a = edge.map((p) => p[ch]).sort((p, q) => p - q); return a[a.length >> 1]; });
  const dist = (i: number) => Math.hypot(d[i] - med[0], d[i + 1] - med[1], d[i + 2] - med[2]);
  const spread = edge.reduce((s, p) => s + Math.hypot(p[0] - med[0], p[1] - med[1], p[2] - med[2]), 0) / edge.length;
  const tol = Math.max(16, Math.min(60, spread * 2.5 + 12));
  // ไล่จากขอบ (เฉพาะที่ติดกันและสีใกล้พื้น)
  const bg = new Uint8Array(w * h); const q = new Int32Array(w * h); let qh = 0, qt = 0;
  const seed = (x: number, y: number) => { const p = y * w + x; if (!bg[p] && dist(p * 4) < tol) { bg[p] = 1; q[qt++] = p; } };
  for (let x = 0; x < w; x++) { seed(x, 0); seed(x, h - 1); }
  for (let y = 0; y < h; y++) { seed(0, y); seed(w - 1, y); }
  while (qh < qt) {
    const p = q[qh++]; const x = p % w, y = (p / w) | 0;
    if (x > 0) seed(x - 1, y); if (x < w - 1) seed(x + 1, y); if (y > 0) seed(x, y - 1); if (y < h - 1) seed(x, y + 1);
  }
  const ratio = qt / (w * h);
  if (ratio < 0.04 || ratio > 0.96) throw new Error(tr("พื้นหลังรูปนี้ไม่เรียบพอ — ลองแบบ AI แทน", "This background is not plain enough — try the AI version instead"));
  // ขอบนุ่ม: พิกเซลสินค้าที่ติดพื้น ใส่ความโปร่งตามความใกล้สีพื้น
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    if (bg[p]) { d[i + 3] = 0; continue; }
    const x = p % w, y = (p / w) | 0;
    const nearBg = (x > 0 && bg[p - 1]) || (x < w - 1 && bg[p + 1]) || (y > 0 && bg[p - w]) || (y < h - 1 && bg[p + w]);
    if (nearBg) { const a = Math.max(0, Math.min(1, (dist(i) - tol * 0.6) / (tol * 0.8))); d[i + 3] = Math.round(d[i + 3] * Math.max(0.25, a)); }
  }
  ctx.putImageData(im, 0, 0);
  const out = trimTransparent(c);
  const blob = await new Promise<Blob | null>((res) => out.toBlob(res, "image/webp", 0.92)) ?? await new Promise<Blob | null>((res) => out.toBlob(res, "image/png"));
  if (!blob) throw new Error(tr("บันทึกรูปไม่สำเร็จ", "Could not save the image"));
  return new File([blob], `cutout-${Date.now()}.${blob.type === "image/webp" ? "webp" : "png"}`, { type: blob.type });
}

// ─────────────────────────────────────────────────────────────────────────────
// ✂️ ลบพื้นหลังรูปสินค้าด้วย AI (IS-Net general use · Apache-2.0 ใช้เชิงพาณิชย์ได้) — ตัวแต่งรูปกลางใช้
//   ดีกับรูปสินค้า/ของทั่วไป (ไม่ใช่แค่รูปคนแบบ MODNet ด้านบน) · ทำในเครื่อง ฟรี · รูปไม่ถูกส่งออกไปไหน
//   โมเดล 179MB เก็บใน R2 ของเรา (models/isnet · ตัดช่องผลที่ไม่ใช้ออก ผลเหมือนต้นฉบับ) โหลดครั้งแรกแล้วเบราว์เซอร์จำ
//   การ์ดจอ (WebGPU) เร็ว · ไม่มี = CPU ช้ากว่าแต่ได้ผลเท่ากัน
//   ทำไมไม่ใช่ BiRefNet (2026-12-16): ที่ 1024px เกินหน่วยความจำของตัวรัน AI ในเบราว์เซอร์ (4GB) ทั้ง CPU และการ์ดจอ
// ─────────────────────────────────────────────────────────────────────────────
export const PRODUCT_MASK_MODEL = { key: "models/isnet/isnet-mask.onnx", size: 178647604 };
export const productMaskAvailable = onnxAvailable;
const PM = 1024;

/**
 * AI หาตัวสินค้าในรูป → ค่าความทึบ 0..255 ต่อพิกเซล (255 = ตัวสินค้า · 0 = พื้นหลัง) ขนาด w×h เท่ารูป
 * src = รูปที่อ่านพิกเซลได้ (canvas / รูปที่โหลดแบบ crossOrigin)
 */
export async function productMask(src: CanvasImageSource, w: number, h: number, onProgress?: (p: OnnxProgress) => void, opts: { eps?: ("webgpu" | "wasm")[] } = {}): Promise<Uint8ClampedArray> {
  const c = document.createElement("canvas"); c.width = PM; c.height = PM;
  const g = c.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("canvas");
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, PM, PM);
  // IS-Net: (ค่าสี/255 − 0.5) ตามแบบที่โมเดลฝึกมา
  const px = g.getImageData(0, 0, PM, PM).data, n = PM * PM, input = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let ch = 0; ch < 3; ch++) input[ch * n + i] = px[i * 4 + ch] / 255 - 0.5;
  const { outputs } = await runOnnx(PRODUCT_MASK_MODEL, [{ data: input, dims: [1, 3, PM, PM] }], { onProgress, eps: opts.eps });
  const o = outputs[0].data;
  // ผลเป็น 0..1 แต่ไม่เต็มช่วง → ยืดให้เต็ม (แบบเดียวกับต้นฉบับ)
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (o[i] < lo) lo = o[i]; if (o[i] > hi) hi = o[i]; }
  const span = hi - lo > 1e-6 ? hi - lo : 1;
  const im = g.createImageData(PM, PM);
  for (let i = 0; i < n; i++) im.data[i * 4 + 3] = Math.round(((o[i] - lo) / span) * 255);
  g.clearRect(0, 0, PM, PM); g.putImageData(im, 0, 0);
  const out = document.createElement("canvas"); out.width = w; out.height = h;
  const og = out.getContext("2d", { willReadFrequently: true });
  if (!og) throw new Error("canvas");
  og.imageSmoothingQuality = "high";
  og.drawImage(c, 0, 0, w, h);
  const d = og.getImageData(0, 0, w, h).data, m = new Uint8ClampedArray(w * h);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3];
  return m;
}
