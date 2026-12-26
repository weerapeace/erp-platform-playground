/**
 * AI เพิ่มความคมก่อนแปลงเป็นเส้น (หน้าแปลงรูปเป็นเส้น · เจ้าของเลือกแบบ A + ข้อ 1, 2, 5 · 2026-12-26)
 *   ตัว AI = ของกลาง lib/ai-upscale (Real-ESRGAN · ในเครื่อง · ฟรี) — ไฟล์นี้แค่แปลงชนิดรูป + เลือกว่ารูปไหนควรใช้กี่เท่า
 *   ตัวแปลงย่อรูปเหลือไม่เกิน TRACE_MAX_SIDE อยู่แล้ว → เปิดให้เลือกเฉพาะเท่าที่ช่วยจริง
 */
import type { RawImage } from "./trace";
import { TRACE_MAX_SIDE } from "./trace-color";
import type { UpscaleProgress } from "@/lib/ai-upscale";

export type SharpenFactor = 2 | 4;

/** เท่าที่เลือกได้: 2× เมื่อด้านยาว ≤ 1500 · 4× เมื่อ ≤ 750 (ใหญ่กว่านี้โดนย่อกลับ เสียเวลาเปล่า) */
export function sharpenChoices(w: number, h: number): SharpenFactor[] {
  const long = Math.max(w, h);
  const out: SharpenFactor[] = [];
  if (long * 2 <= TRACE_MAX_SIDE * 1.5) out.push(2);
  if (long * 4 <= TRACE_MAX_SIDE * 1.5) out.push(4);
  return out;
}

/** รูปเล็ก = แนะนำให้เปิด (≤ 600 → 4× · ≤ 1000 → 2×) · null = คมพอแล้ว */
export function sharpenSuggest(w: number, h: number): SharpenFactor | null {
  const long = Math.max(w, h);
  return long <= 600 ? 4 : long <= 1000 ? 2 : null;
}

export async function sharpenRaw(img: RawImage, factor: SharpenFactor, onProgress?: (p: UpscaleProgress) => void, signal?: AbortSignal): Promise<RawImage> {
  const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("canvas");
  g.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0);
  const { aiUpscale } = await import("@/lib/ai-upscale");
  const out = await aiUpscale(cv, factor, onProgress, signal);
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  const d = out.getContext("2d")!.getImageData(0, 0, out.width, out.height);
  return { data: d.data, width: out.width, height: out.height };
}
