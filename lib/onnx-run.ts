/**
 * 🧠 รันโมเดล AI ภาพในเบราว์เซอร์ (ของกลาง) — ส่งงานไป Web Worker public/workers/onnx-run.js
 * ฟรี · ทำในเครื่อง · รูปไม่ถูกส่งออกไปไหน · โมเดลเก็บใน R2 ของเรา (โหลดครั้งแรก แล้วเบราว์เซอร์จำไว้)
 * ใช้กับ: ลบพื้นหลัง BiRefNet (lib/remove-bg · productMask) · ขยายรูป AI (ตัวแต่งรูปกลาง)
 * ยางลบ LaMa ใช้ worker ของตัวเอง (lib/lama-eraser · ต้อง wasm เสมอ)
 */
import { r2ReadableUrl } from "@/lib/r2-image";

export type OnnxModel = { key: string; size: number };
export type OnnxTensor = { data: Float32Array; dims: number[] };
export type OnnxProgress = { stage: "download" | "prepare" | "run"; pct?: number };

/** ลิงก์อ่านโมเดลจาก R2 (ผ่านตัวเสิร์ฟรูป · อนุญาตข้ามโดเมน) */
export function onnxModelUrl(m: OnnxModel): string {
  return new URL(r2ReadableUrl(`/api/r2-image?key=${encodeURIComponent(m.key)}`), location.origin).toString();
}

let worker: Worker | null = null, seq = 0;
const getWorker = () => (worker ??= new Worker("/workers/onnx-run.js"));

/** เครื่องพอไหว (หน่วยความจำ ≥ 4GB ถ้าเบราว์เซอร์บอก · มี Worker + WebAssembly) */
export function onnxAvailable(): boolean {
  if (typeof window === "undefined" || typeof Worker === "undefined" || typeof WebAssembly === "undefined") return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return !mem || mem >= 4;
}

/** รันโมเดล · inputs เรียงตามช่องรับของโมเดล · ข้อมูลใน inputs ถูกย้ายไป worker (ใช้ต่อไม่ได้) */
export function runOnnx(model: OnnxModel, inputs: OnnxTensor[], opts: { eps?: ("webgpu" | "wasm")[]; onProgress?: (p: OnnxProgress) => void } = {}): Promise<{ ep: string; outputs: OnnxTensor[] }> {
  const w = getWorker(), id = ++seq;
  return new Promise((resolve, reject) => {
    const on = (ev: MessageEvent) => {
      const m = ev.data;
      if (!m || m.id !== id) return;
      if (m.kind === "progress") { opts.onProgress?.({ stage: m.stage, pct: m.pct }); return; }
      w.removeEventListener("message", on);
      if (m.kind === "done") resolve({ ep: m.ep, outputs: m.outputs });
      else reject(new Error(m.message || "AI error"));
    };
    w.addEventListener("message", on);
    w.postMessage({ id, url: onnxModelUrl(model), size: model.size, eps: opts.eps, inputs }, inputs.map((t) => t.data.buffer));
  });
}
