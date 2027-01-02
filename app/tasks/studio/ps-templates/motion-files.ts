/** 📦 ตัววาดภาพขยับ → ไฟล์วิดีโอ / GIF / ภาพนิ่ง — ใช้ร่วมกันทุกแบบในแท็บภาพขยับ (reveal-render.ts · scene-render.ts) */
import { encodeGif } from "@/lib/promo-video/gif";
import { recordCanvas } from "@/lib/promo-video/media";

/** ผืนภาพที่เตรียมเสร็จแล้ว: เรียก draw ที่วินาทีไหนก็ได้ */
export type Scene = { W: number; H: number; draw: (g: CanvasRenderingContext2D, t: number) => void };
export type FileRun = { onProgress?: (p: number) => void; signal?: AbortSignal };
export async function sceneVideo(r: Scene, dur: number, audio: AudioBuffer | null, o: FileRun): Promise<{ blob: Blob; ext: string; jerky: boolean }> {
  const c = document.createElement("canvas"); c.width = r.W; c.height = r.H; const g = c.getContext("2d"); if (!g) throw new Error("canvas");
  // เบราว์เซอร์หยุดวาดเมื่อแท็บ/หน้าต่างถูกบัง → คลิปกระตุก · นับเฟรมที่วาดได้จริง (ปกติ 30–60 ต่อวินาที)
  let n = 0;
  const out = await recordCanvas(c, dur, (t) => { n++; r.draw(g, t); }, { fps: 30, bitrate: 10_000_000, audio: audio ? { buffer: audio, offset: 0, volume: 1, fade: 0.4 } : undefined, ...o });
  return { ...out, jerky: n < dur * 18 };
}
export async function sceneGif(r: Scene, dur: number, o: FileRun): Promise<Blob> {
  const c = document.createElement("canvas"); c.width = r.W; c.height = r.H;
  const g = c.getContext("2d", { willReadFrequently: true }); if (!g) throw new Error("canvas");
  // GIF มี 256 สี ภาพไล่สีจะเป็นวง → ใส่เม็ดคงที่ (Bayer) กันวงและไม่กะพริบ · พื้นเปล่าไม่แตะ
  const M = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  return encodeGif(r.W, r.H, dur, 12.5, (t) => {
    r.draw(g, t); const d = g.getImageData(0, 0, r.W, r.H).data;
    for (let y = 0, i = 0; y < r.H; y++) for (let x = 0; x < r.W; x++, i += 4) { if (d[i] > 246 && d[i + 1] > 246 && d[i + 2] > 246) continue; const n = (M[(y & 3) * 4 + (x & 3)] / 15 - 0.5) * 8; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    return d;
  }, o);
}
export function sceneJpg(r: Scene, at: number): Promise<Blob> {
  const c = document.createElement("canvas"); c.width = r.W; c.height = r.H; const g = c.getContext("2d"); if (!g) throw new Error("canvas"); r.draw(g, at);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("jpg"))), "image/jpeg", 0.93));
}
