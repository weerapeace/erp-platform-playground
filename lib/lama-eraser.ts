"use client";
/**
 * 🧽 ยางลบ AI LaMa — "วิธีเติม" ของตัวแต่งรูปกลาง (เจ้าของเลือก LaMa 2026-12-16 จากหน้าทดสอบ /lab/eraser-test.html)
 * ทำในเครื่องผู้ใช้ทั้งหมด (Web Worker public/workers/lama-eraser.js · onnxruntime-web wasm) · รูปไม่ถูกส่งออกไปไหน · ไม่มีค่าใช้จ่าย
 * ครั้งแรกโหลดโมเดล 208MB แล้วจำใน Cache · CPU แกนเดียว ~12 วิ (หน้า cross-origin isolated ~4-5 วิ)
 * ขั้นตอน: กรอบรอบส่วนที่ลบ (+ขอบ 1.6 เท่า ผ่าน FillMethod.context) → ย่อ 512 → ขยายหน้ากาก 3px → LaMa → ขยายกลับ → วางเฉพาะที่ลบ + ขอบนุ่ม
 * ลงทะเบียนเองตอน import (registerFillMethod) · ตัวแต่งรูปกลาง import ไฟล์นี้ไว้แล้ว
 */
import { registerFillMethod, type FillProgress } from "@/lib/image-editor";
import { r2ReadableUrl } from "@/lib/r2-image";

/** ไฟล์โมเดล (Apache-2.0 · ต้นทาง huggingface.co/Carve/LaMa-ONNX lama_fp32.onnx) — เก็บใน R2 ของเราเอง (เจ้าของสั่ง 2026-12-16 ไม่พึ่งเว็บคนอื่น)
 *  เสิร์ฟผ่านตัวเสิร์ฟรูป erp-img (ไม่ผ่าน Vercel · อนุญาตข้ามโดเมน) · เปลี่ยนรุ่น = อัปไฟล์ชื่อใหม่แล้วแก้ key/size ที่นี่ที่เดียว */
export const LAMA_MODEL = { key: "models/lama/lama_fp32.onnx", size: 208044816 };
/** ที่อยู่เต็มของไฟล์โมเดล (worker ต้องใช้ที่อยู่เต็ม) */
export function lamaModelUrl(): string {
  const u = r2ReadableUrl(`/api/r2-image?key=${encodeURIComponent(LAMA_MODEL.key)}`);
  return new URL(u, window.location.origin).toString();
}
const S = 512;
const DILATE = 3;

type Msg = { id: number; kind: "progress"; stage: "download" | "prepare" | "run"; pct?: number } | { id: number; kind: "done"; out: Float32Array } | { id: number; kind: "error"; message: string };

let worker: Worker | null = null;
let seq = 0;
function getWorker() {
  if (!worker) worker = new Worker("/workers/lama-eraser.js");
  return worker;
}

/** เครื่องพอไหว (หน่วยความจำ ≥ 4GB ถ้าเบราว์เซอร์บอก · มี Worker + WebAssembly) */
export function lamaAvailable(): boolean {
  if (typeof window === "undefined" || typeof Worker === "undefined" || typeof WebAssembly === "undefined") return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return !(typeof mem === "number" && mem < 4);
}

/** ส่งภาพ 512 + หน้ากาก 512 ให้ LaMa ใน worker → ผล RGB 0..255 (CHW) */
function infer(img: Float32Array, mask: Float32Array, progress?: (p: FillProgress) => void): Promise<Float32Array> {
  const w = getWorker(), id = ++seq;
  return new Promise((resolve, reject) => {
    const onMsg = (ev: MessageEvent<Msg>) => {
      const m = ev.data;
      if (!m || m.id !== id) return;
      if (m.kind === "progress") {
        if (m.stage === "download") progress?.({ th: `กำลังโหลด AI ลบภาพ (ครั้งแรก 208MB) ${m.pct ?? 0}%`, en: `Downloading eraser AI (first time, 208MB) ${m.pct ?? 0}%`, pct: m.pct });
        else if (m.stage === "prepare") progress?.({ th: "กำลังเตรียม AI…", en: "Preparing AI…" });
        else progress?.({ th: "AI กำลังลบ… (ราว 5-15 วิ)", en: "AI is erasing… (about 5-15 s)" });
        return;
      }
      w.removeEventListener("message", onMsg); w.removeEventListener("error", onErr);
      if (m.kind === "done") resolve(m.out); else reject(new Error(m.message));
    };
    const onErr = (e: ErrorEvent) => { w.removeEventListener("message", onMsg); w.removeEventListener("error", onErr); worker?.terminate(); worker = null; reject(new Error(e.message || "worker")); };
    w.addEventListener("message", onMsg); w.addEventListener("error", onErr);
    w.postMessage({ id, url: lamaModelUrl(), size: LAMA_MODEL.size, img, mask }, [img.buffer, mask.buffer]);
  });
}

const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };

/** เติมพิกเซล mask=1 ใน data (RGBA w×h) ด้วย LaMa แก้ในที่ */
export async function lamaFill(data: Uint8ClampedArray, w: number, h: number, mask: Uint8Array, progress?: (p: FillProgress) => void): Promise<void> {
  // ภาพกรอบ → 512
  const src = mk(w, h), sg = src.getContext("2d")!;
  sg.putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
  const c5 = mk(S, S), g5 = c5.getContext("2d", { willReadFrequently: true })!;
  g5.imageSmoothingQuality = "high"; g5.drawImage(src, 0, 0, S, S);
  const px = g5.getImageData(0, 0, S, S).data;
  // หน้ากาก → 512 + ขยายขอบ 3px (กันเศษเส้นค้าง)
  const mc = mk(w, h), mg = mc.getContext("2d")!;
  const mi = mg.createImageData(w, h);
  for (let i = 0; i < mask.length; i++) if (mask[i]) mi.data[i * 4 + 3] = 255;
  mg.putImageData(mi, 0, 0);
  const m5 = mk(S, S), mg5 = m5.getContext("2d", { willReadFrequently: true })!;
  mg5.drawImage(mc, 0, 0, S, S);
  const mraw = mg5.getImageData(0, 0, S, S).data, N = S * S;
  const hole = new Uint8Array(N);
  for (let i = 0; i < N; i++) hole[i] = mraw[i * 4 + 3] > 10 ? 1 : 0;
  const img = new Float32Array(3 * N), mf = new Float32Array(N);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    if (!hole[y * S + x]) continue;
    for (let dy = -DILATE; dy <= DILATE; dy++) for (let dx = -DILATE; dx <= DILATE; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < S && yy < S) mf[yy * S + xx] = 1; }
  }
  for (let i = 0; i < N; i++) { img[i] = px[i * 4] / 255; img[N + i] = px[i * 4 + 1] / 255; img[2 * N + i] = px[i * 4 + 2] / 255; }
  const out = await infer(img, mf, progress);
  // ผล 512 → ขนาดกรอบ
  const o5 = mk(S, S), og5 = o5.getContext("2d")!;
  const oi = og5.createImageData(S, S);
  for (let i = 0; i < N; i++) { oi.data[i * 4] = out[i]; oi.data[i * 4 + 1] = out[N + i]; oi.data[i * 4 + 2] = out[2 * N + i]; oi.data[i * 4 + 3] = 255; }
  og5.putImageData(oi, 0, 0);
  const res = mk(w, h), rg = res.getContext("2d", { willReadFrequently: true })!;
  rg.imageSmoothingQuality = "high"; rg.drawImage(o5, 0, 0, w, h);
  // วางเฉพาะที่ลบ + ขอบนุ่ม (หน้ากากเบลอนิด)
  const soft = mk(w, h), sfg = soft.getContext("2d", { willReadFrequently: true })!;
  sfg.filter = `blur(${Math.max(1, Math.round(w / 400))}px)`; sfg.drawImage(mc, 0, 0);
  const a = sfg.getImageData(0, 0, w, h).data, r = rg.getImageData(0, 0, w, h).data;
  for (let i = 0; i < w * h; i++) {
    const t = Math.max(mask[i] ? 1 : 0, a[i * 4 + 3] / 255);
    if (!t) continue;
    const p = i * 4;
    data[p] = data[p] * (1 - t) + r[p] * t; data[p + 1] = data[p + 1] * (1 - t) + r[p + 1] * t; data[p + 2] = data[p + 2] * (1 - t) + r[p + 2] * t;
    if (mask[i]) data[p + 3] = 255;
  }
}

registerFillMethod({
  key: "lama", th: "AI ลบภาพ (LaMa)", en: "AI eraser (LaMa)",
  hintTh: "ฟรี · ทำในเครื่อง · เนียนสุดทั้งพื้นเรียบและพื้นลาย · ครั้งแรกโหลด 208MB · ใช้เวลาราว 5-15 วิ",
  hintEn: "Free · on this device · best on plain and patterned backgrounds · first use downloads 208MB · about 5-15 s",
  available: lamaAvailable,
  context: 1.6,
  run: lamaFill,
});
