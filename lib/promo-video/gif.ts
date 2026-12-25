/**
 * สตูดิโอวิดีโอโปรโมท — ส่งออก GIF + รูปปก (ข้อเสนอข้อ 10 · 2026-12-16)
 *   เขียนตัวทำ GIF เอง (ไม่ต้องลงไลบรารี): วาดทีละเฟรมจากตัววาดเดียวกับจอตัวอย่าง (ไม่ต้องรอเวลาจริงแบบอัดวิดีโอ)
 *   สี: นับสีจากเฟรมตัวอย่าง (RGB 5 บิต) → เลือก 256 สีที่ใช้บ่อยสุด → ทุกพิกเซลใช้สีใกล้สุด
 *   GIF ไม่มีเสียง · ขนาดไฟล์โตเร็ว → จำกัดด้านยาว 480px · 12 เฟรม/วิ
 */
import { ASPECT_SIZE, drawVideoFrame, videoDuration, type PromoScene } from "./render";
import type { PromoAspect } from "./types";

const key15 = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

function buildPalette(samples: Uint8ClampedArray[]): Uint8Array {
  const hist = new Uint32Array(32768);
  for (const d of samples) for (let i = 0; i < d.length; i += 4 * 3) hist[key15(d[i], d[i + 1], d[i + 2])]++;
  const keys = Array.from({ length: 32768 }, (_, k) => k).filter((k) => hist[k] > 0).sort((a, b) => hist[b] - hist[a]);
  // กันสีที่ใกล้กันเกินไปกินที่ (ข้ามสีที่ห่างจากที่เลือกแล้วน้อยกว่า 2 ขั้น ถ้ายังมีสีเหลือให้เลือก)
  const chosen: number[] = [];
  const near = (a: number, b: number) => Math.abs((a >> 10) - (b >> 10)) + Math.abs(((a >> 5) & 31) - ((b >> 5) & 31)) + Math.abs((a & 31) - (b & 31)) < 2;
  for (const k of keys) { if (chosen.length >= 256) break; if (keys.length > 600 && chosen.some((c) => near(c, k))) continue; chosen.push(k); }
  for (const k of keys) { if (chosen.length >= 256) break; if (!chosen.includes(k)) chosen.push(k); }
  const pal = new Uint8Array(256 * 3);
  chosen.forEach((k, i) => { pal[i * 3] = ((k >> 10) << 3) | 4; pal[i * 3 + 1] = (((k >> 5) & 31) << 3) | 4; pal[i * 3 + 2] = ((k & 31) << 3) | 4; });
  return pal;
}

function makeMapper(pal: Uint8Array) {
  const cache = new Int16Array(32768).fill(-1);
  return (r: number, g: number, b: number) => {
    const k = key15(r, g, b); const hit = cache[k]; if (hit >= 0) return hit;
    let best = 0, bd = Infinity;
    for (let i = 0; i < 256; i++) { const dr = pal[i * 3] - r, dg = pal[i * 3 + 1] - g, db = pal[i * 3 + 2] - b; const d = dr * dr * 2 + dg * dg * 4 + db * db * 3; if (d < bd) { bd = d; best = i; } }
    cache[k] = best; return best;
  };
}

class Bytes {
  buf = new Uint8Array(1 << 20); n = 0;
  byte(b: number) { if (this.n >= this.buf.length) { const nb = new Uint8Array(this.buf.length * 2); nb.set(this.buf); this.buf = nb; } this.buf[this.n++] = b; }
  word(w: number) { this.byte(w & 255); this.byte((w >> 8) & 255); }
  str(s: string) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); }
  bytes(a: ArrayLike<number>) { for (let i = 0; i < a.length; i++) this.byte(a[i]); }
  out() { return this.buf.slice(0, this.n); }
}

/** LZW ของ GIF (ขนาดโค้ดตั้งต้น 8 บิต) → เขียนเป็นก้อนย่อยละไม่เกิน 255 ไบต์ */
function lzw(out: Bytes, idx: Uint8Array) {
  const MIN = 8, CLEAR = 256, EOI = 257;
  out.byte(MIN);
  let size = MIN + 1, next = EOI + 1, acc = 0, bits = 0;
  const block: number[] = [];
  const emit = (code: number) => {
    acc |= code << bits; bits += size;
    while (bits >= 8) { block.push(acc & 255); acc >>>= 8; bits -= 8; if (block.length === 255) { out.byte(255); out.bytes(block); block.length = 0; } }
  };
  const dict = new Map<number, number>();
  emit(CLEAR);
  let prefix = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const c = idx[i], k = (prefix << 8) | c, hit = dict.get(k);
    if (hit !== undefined) { prefix = hit; continue; }
    emit(prefix);
    if (next < 4096) { dict.set(k, next++); if (next > (1 << size) && size < 12) size++; }
    else { emit(CLEAR); dict.clear(); size = MIN + 1; next = EOI + 1; }
    prefix = c;
  }
  emit(prefix); emit(EOI);
  if (bits > 0) block.push(acc & 255);
  if (block.length) { out.byte(block.length); out.bytes(block); }
  out.byte(0);
}

/** ตัวเขียนไฟล์ GIF กลาง: grab(t) = พิกเซล RGBA ขนาด W×H ณ เวลา t (วินาที) · ใช้ร่วมกับสตูดิโอขยับรูปวาด (lib/puppet2d/export.ts) */
export async function encodeGif(W: number, H: number, dur: number, fps: number, grab: (t: number) => Uint8ClampedArray, opts: { onProgress?: (p: number) => void; signal?: AbortSignal } = {}): Promise<Blob> {
  const n = Math.max(1, Math.round(dur * fps));
  const yieldUi = () => new Promise<void>((r) => setTimeout(r, 0));

  const samples: Uint8ClampedArray[] = [];
  for (let k = 0; k < 8; k++) samples.push(new Uint8ClampedArray(grab((dur * (k + 0.5)) / 8)));
  const pal = buildPalette(samples), map = makeMapper(pal);

  const out = new Bytes();
  out.str("GIF89a"); out.word(W); out.word(H); out.byte(0xf7); out.byte(0); out.byte(0); out.bytes(pal);
  out.byte(0x21); out.byte(0xff); out.byte(11); out.str("NETSCAPE2.0"); out.byte(3); out.byte(1); out.word(0); out.byte(0);   // วนเล่นไม่จบ
  const delay = Math.round(100 / fps), idx = new Uint8Array(W * H);
  for (let f = 0; f < n; f++) {
    if (opts.signal?.aborted) throw new DOMException("aborted", "AbortError");
    const d = grab(f / fps);
    for (let i = 0, p = 0; i < idx.length; i++, p += 4) idx[i] = map(d[p], d[p + 1], d[p + 2]);
    out.byte(0x21); out.byte(0xf9); out.byte(4); out.byte(0); out.word(delay); out.byte(0); out.byte(0);
    out.byte(0x2c); out.word(0); out.word(0); out.word(W); out.word(H); out.byte(0);
    lzw(out, idx);
    opts.onProgress?.((f + 1) / n);
    if (f % 3 === 2) await yieldUi();
  }
  out.byte(0x3b);
  return new Blob([out.out()], { type: "image/gif" });
}

/** ทำ GIF ทั้งคลิป · onProgress 0..1 · signal = ยกเลิก */
export async function renderPromoGif(scenes: PromoScene[], aspect: PromoAspect, opts: { maxSide?: number; fps?: number; onProgress?: (p: number) => void; signal?: AbortSignal } = {}): Promise<Blob> {
  const [W0, H0] = ASPECT_SIZE[aspect];
  const sc = Math.min(1, (opts.maxSide ?? 480) / Math.max(W0, H0));
  const W = Math.round(W0 * sc), H = Math.round(H0 * sc);
  // วาดที่ขนาดเต็ม (ตัววาดคิดตำแหน่งตามขนาดจริง) แล้วย่อลงผืนเล็ก
  const big = document.createElement("canvas"); big.width = W0; big.height = H0;
  const bctx = big.getContext("2d"); if (!bctx) throw new Error("no canvas");
  const small = document.createElement("canvas"); small.width = W; small.height = H;
  const sctx = small.getContext("2d", { willReadFrequently: true }); if (!sctx) throw new Error("no canvas");
  const grab = (t: number) => { drawVideoFrame(bctx, W0, H0, t, scenes); sctx.drawImage(big, 0, 0, W, H); return sctx.getImageData(0, 0, W, H).data; };
  return encodeGif(W, H, videoDuration(scenes), opts.fps ?? 12, grab, opts);
}

/** รูปปก JPG = เฟรมที่เวลา t (ค่าตั้งต้น: ฉากแรกหลังสินค้าเข้าครบ) */
export async function renderPromoCover(scenes: PromoScene[], aspect: PromoAspect, t: number): Promise<Blob> {
  const [W, H] = ASPECT_SIZE[aspect];
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d"); if (!ctx) throw new Error("no canvas");
  drawVideoFrame(ctx, W, H, Math.max(0, Math.min(t, videoDuration(scenes) - 0.05)), scenes);
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), "image/jpeg", 0.92));
}
