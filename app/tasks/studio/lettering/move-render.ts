/** 🎬 ตัววาดตัวหนังสือขยับ — จอตัวอย่าง วิดีโอ GIF และภาพนิ่งใช้ตัวเดียวกัน · กติกา lib/studio-lettering-motion.ts */
import { encodeGif } from "@/lib/promo-video/gif";
import { recordCanvas } from "@/lib/promo-video/media";
import { MOVE_SEC, MOVE_SIZES, bandsOf, moveRect, neonAt, popAt, shineAt, writeAt, type MoveKey, type MoveSize } from "@/lib/studio-lettering-motion";

export type MoveSrc = { size: MoveSize; move: MoveKey; art: HTMLCanvasElement | HTMLImageElement; bg: HTMLImageElement | null; back: string; pct: number; y: number };
type Run = { onProgress?: (p: number) => void; signal?: AbortSignal };
const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext("2d"); if (!g) throw new Error("canvas"); g.imageSmoothingQuality = "high"; return [c, g];
};
const wh = (a: HTMLCanvasElement | HTMLImageElement) => ("naturalWidth" in a ? { width: a.naturalWidth, height: a.naturalHeight } : { width: a.width, height: a.height });
/** บรรทัดของรูปตัวหนังสือ (ช่วง 0–1 จากบนลงล่าง) */
export function linesOf(art: MoveSrc["art"]): [number, number][] {
  const s = wh(art), h = 160, w = Math.max(1, Math.round((s.width / s.height) * h)), [, g] = canvas(w, h); g.drawImage(art, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  return bandsOf(Array.from({ length: h }, (_, y) => { let n = 0; for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 60) n++; return n; }));
}

export function buildMove(s: MoveSrc, k = 1): { W: number; H: number; draw: (g: CanvasRenderingContext2D, t: number) => void } {
  const S = MOVE_SIZES[s.size], W = Math.round(S.w * k), H = Math.round(S.h * k), r0 = moveRect(s.size, wh(s.art), { pct: s.pct, y: s.y, photo: !!s.bg }), r = { x: r0.x * k, y: r0.y * k, w: r0.w * k, h: r0.h * k };
  const [back, bg] = canvas(W, H);
  bg.fillStyle = s.back; bg.fillRect(0, 0, W, H);
  if (s.bg) { const q = Math.max(W / s.bg.naturalWidth, H / s.bg.naturalHeight), w = s.bg.naturalWidth * q, h = s.bg.naturalHeight * q; bg.drawImage(s.bg, (W - w) / 2, (H - h) / 2, w, h); }
  else { const g = bg.createRadialGradient(W / 2, H * 0.45, 0, W / 2, H * 0.45, W * 0.9); g.addColorStop(0, "rgba(255,255,255,.14)"); g.addColorStop(1, "rgba(0,0,0,.16)"); bg.fillStyle = g; bg.fillRect(0, 0, W, H); }
  const [art, ag] = canvas(r.w, r.h); ag.drawImage(s.art, 0, 0, art.width, art.height);
  const [tmp, tg] = canvas(art.width, art.height), bands = s.move === "write" ? linesOf(s.art) : [];
  return { W, H, draw(g, t) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.drawImage(back, 0, 0);
    if (s.move === "write") bands.forEach(([a, b], i) => {
      const p = writeAt(t, i, bands.length), y = Math.floor(a * art.height), h = Math.ceil(b * art.height) - y; if (p <= 0 || h < 1) return;
      const soft = art.width * 0.07, e = p * (art.width + soft), gr = tg.createLinearGradient(e - soft, 0, e, 0); gr.addColorStop(0, "#000"); gr.addColorStop(1, "transparent");
      tg.globalCompositeOperation = "source-over"; tg.clearRect(0, 0, tmp.width, tmp.height); tg.drawImage(art, 0, y, art.width, h, 0, y, art.width, h);
      if (p < 1) { tg.globalCompositeOperation = "destination-in"; tg.fillStyle = gr; tg.fillRect(0, 0, tmp.width, tmp.height); }
      g.drawImage(tmp, r.x, r.y);
    });
    else if (s.move === "pop") { const { k: z, a } = popAt(t); if (z > 0) { g.globalAlpha = a; g.drawImage(art, r.x + (r.w * (1 - z)) / 2, r.y + (r.h * (1 - z)) / 2, r.w * z, r.h * z); g.globalAlpha = 1; } }
    else if (s.move === "neon") { g.globalAlpha = neonAt(t); g.drawImage(art, r.x, r.y); g.globalAlpha = 1; }
    else {
      g.drawImage(art, r.x, r.y);
      const u = shineAt(t); if (u === null) return;
      const x = u * art.width, w = art.width * 0.13, gr = tg.createLinearGradient(x - w, 0, x + w, w * 0.5); gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(255,255,255,.92)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      tg.globalCompositeOperation = "source-over"; tg.clearRect(0, 0, tmp.width, tmp.height); tg.drawImage(art, 0, 0); tg.globalCompositeOperation = "source-in"; tg.fillStyle = gr; tg.fillRect(0, 0, tmp.width, tmp.height);
      g.drawImage(tmp, r.x, r.y);
    }
  } };
}

export async function moveVideo(s: MoveSrc, audio: AudioBuffer | null, o: Run): Promise<{ blob: Blob; ext: string; jerky: boolean }> {
  const r = buildMove(s), [c, g] = canvas(r.W, r.H); let n = 0;
  const out = await recordCanvas(c, MOVE_SEC, (t) => { n++; r.draw(g, t); }, { fps: 30, bitrate: 10_000_000, audio: audio ? { buffer: audio, offset: 0, volume: 1, fade: 0.4 } : undefined, ...o });
  return { ...out, jerky: n < MOVE_SEC * 18 };   // แท็บถูกบัง = เบราว์เซอร์หยุดวาด คลิปกระตุก
}
export async function moveGif(s: MoveSrc, o: Run): Promise<Blob> {
  const r = buildMove(s, 0.5), c = document.createElement("canvas"); c.width = r.W; c.height = r.H;
  const g = c.getContext("2d", { willReadFrequently: true }); if (!g) throw new Error("canvas");
  return encodeGif(r.W, r.H, MOVE_SEC, 12.5, (t) => { r.draw(g, t); return g.getImageData(0, 0, r.W, r.H).data; }, o);
}
export async function moveJpg(s: MoveSrc): Promise<Blob> {
  const r = buildMove(s), [c, g] = canvas(r.W, r.H); r.draw(g, MOVE_SEC - 0.1);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("jpg"))), "image/jpeg", 0.93));
}
