"use client";
/**
 * สตูดิโอวิดีโอโปรโมท — โหลดรูปสินค้า · ตรวจว่าเป็น PNG พื้นใสจริงไหม · อัดผืนภาพเป็นไฟล์วิดีโอ
 *   รูป /api/r2-image ถูกส่งต่อไปตัวเสิร์ฟรูปคนละโดเมน → ต้องโหลดแบบ crossOrigin ไม่งั้นอัดวิดีโอ/อ่านสีไม่ได้ (docs/image-worker.md)
 */
import { r2ImageUrl } from "@/lib/r2-image";

export type LoadedImage = { img: HTMLImageElement | null; transparent: boolean | null };
const cache = new Map<string, Promise<LoadedImage>>();

/** ตรวจพื้นใส: ย่อรูปลง 64×64 แล้วนับพิกเซลที่โปร่ง (>3% = พื้นใส) · อ่านไม่ได้ = null (ไม่รู้) */
export function detectTransparency(img: HTMLImageElement): boolean | null {
  try {
    const c = document.createElement("canvas"); c.width = 64; c.height = 64;
    const x = c.getContext("2d", { willReadFrequently: true });
    if (!x) return null;
    x.drawImage(img, 0, 0, 64, 64);
    const d = x.getImageData(0, 0, 64, 64).data;
    let clear = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 240) clear++;
    return clear / (64 * 64) > 0.03;
  } catch { return null; }
}

export function loadPromoImage(key: string | null | undefined, w = 900): Promise<LoadedImage> {
  if (!key) return Promise.resolve({ img: null, transparent: null });
  const k = `${key}|${w}`;
  const hit = cache.get(k); if (hit) return hit;
  const p = new Promise<LoadedImage>((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve({ img, transparent: detectTransparency(img) });
    img.onerror = () => { cache.delete(k); resolve({ img: null, transparent: null }); };
    img.src = r2ImageUrl(key, w) ?? "";
  });
  cache.set(k, p);
  return p;
}

const MIME_CANDIDATES = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
export function pickVideoMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}
export const canRecordVideo = () => typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;

/**
 * อัดวิดีโอจากผืนภาพ: เรียก draw(t) ทุกเฟรมตามเวลาจริงจนครบ duration วินาที
 *   onProgress 0..1 · signal = ยกเลิก · คืน Blob + ชนิดไฟล์ (mp4 ถ้าเบราว์เซอร์อัดได้ ไม่งั้น webm)
 */
export async function recordCanvas(
  canvas: HTMLCanvasElement, durationSec: number, draw: (t: number) => void,
  opts: { fps?: number; bitrate?: number; onProgress?: (p: number) => void; signal?: AbortSignal } = {},
): Promise<{ blob: Blob; mime: string; ext: "mp4" | "webm" }> {
  const fps = opts.fps ?? 30;
  const mime = pickVideoMime();
  const stream = (canvas as HTMLCanvasElement & { captureStream: (fps?: number) => MediaStream }).captureStream(fps);
  const rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: opts.bitrate ?? 6_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const done = new Promise<void>((res) => { rec.onstop = () => res(); });
  draw(0);
  rec.start(250);
  const t0 = performance.now();
  await new Promise<void>((resolve, reject) => {
    const tick = () => {
      if (opts.signal?.aborted) { reject(new DOMException("aborted", "AbortError")); return; }
      const t = (performance.now() - t0) / 1000;
      draw(Math.min(t, durationSec));
      opts.onProgress?.(Math.min(1, t / durationSec));
      if (t >= durationSec) resolve(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }).finally(() => { if (rec.state !== "inactive") rec.stop(); stream.getTracks().forEach((tr) => tr.stop()); });
  await done;
  const type = rec.mimeType || mime || "video/webm";
  return { blob: new Blob(chunks, { type }), mime: type, ext: type.includes("mp4") ? "mp4" : "webm" };
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
