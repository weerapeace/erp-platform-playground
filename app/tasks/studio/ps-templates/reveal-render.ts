/** 🎬 ตัววาดภาพขยับ "กำลังโหลด → เฉลย" — จอตัวอย่าง วิดีโอ GIF และภาพนิ่งใช้ตัวเดียวกัน · กติกา lib/studio-reveal.ts */
import { encodeGif } from "@/lib/promo-video/gif";
import { recordCanvas } from "@/lib/promo-video/media";
import { REVEAL_SIZES, fitBag, revealDuration, revealFrame, revealStill, slotsFor, textMaxW, type RevealSet, type RevealSize } from "@/lib/studio-reveal";
import { opaqueBox } from "./preview-render";

export type RevealWords = { w1: string; w2: string; big: string; brand: string };
const BG = "#f8f8f8", INK = "#111111", LEVELS = 11;
const HAND = `"Oooh Baby", "Sriracha", cursive`, CAPS = `"Belleza", "Kanit", sans-serif`, SANS = `"Jost", "Kanit", sans-serif`;
const CSS = "https://fonts.googleapis.com/css2?family=Oooh+Baby&family=Belleza&family=Jost&family=Sriracha&family=Kanit:wght@300;400&display=swap";

let sheet: Promise<void> | null = null;
/** โหลดฟอนต์ให้พร้อมก่อนวาด (ไม่มีเน็ต = ใช้ฟอนต์เครื่องไปก่อน) */
export async function loadRevealFonts(w: RevealWords): Promise<void> {
  sheet ??= new Promise<void>((ok) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = CSS; l.onload = () => ok(); l.onerror = () => { sheet = null; ok(); }; document.head.appendChild(l); });
  await sheet;
  const s = `${w.w1}${w.w2}${w.big}${w.brand}` || "A";
  await Promise.all([HAND, CAPS, SANS].flatMap((f) => f.split(", ").slice(0, 2)).map((f) => document.fonts.load(`60px ${f}`, s).catch(() => null)));
}

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  const g = c.getContext("2d"); if (!g) throw new Error("canvas"); g.imageSmoothingQuality = "high"; return [c, g];
};
/** เบลอ 1 ระดับ · Safari รุ่นเก่าไม่มี ctx.filter → ย่อแล้วขยายกลับแทน */
function blurOf(src: HTMLCanvasElement, px: number): HTMLCanvasElement {
  if (px < 0.3) return src;
  const [c, g] = canvas(src.width, src.height);
  if ("filter" in g) { g.filter = `blur(${px}px)`; g.drawImage(src, 0, 0); return c; }
  let cur: HTMLCanvasElement = src;
  for (const f of [0.5, 0.8]) { const k = 1 / Math.max(1, px * f), [s, sg] = canvas(src.width * k, src.height * k); sg.drawImage(cur, 0, 0, s.width, s.height); const [b, bg] = canvas(src.width, src.height); bg.drawImage(s, 0, 0, b.width, b.height); cur = b; }
  return cur;
}

type Bag = { lv: HTMLCanvasElement[]; x: number; y: number; cy: number } | null;
export type Reveal = { W: number; H: number; draw: (g: CanvasRenderingContext2D, t: number) => void };

/** เตรียมทุกชิ้นที่มาตราส่วน k (1 = กว้าง 1080) แล้วคืนตัววาดที่เรียกได้ทุกเฟรม · imgs[i] = null → กรอบประเลขช่อง */
export function buildReveal(size: RevealSize, k: number, imgs: (HTMLImageElement | null)[], words: RevealWords, set: RevealSet): Reveal {
  const S = REVEAL_SIZES[size], W = Math.round(S.w * k), H = Math.round(S.h * k), slots = slotsFor(size, set.n), pad = Math.ceil(set.blur * 3 * k);
  const bags: Bag[] = slots.map(([x, y, m], i) => {
    const im = imgs[i]; if (!im) return null;
    const o = opaqueBox(im), r = fitBag(o.w, o.h, m), [c, g] = canvas(r.w * k + pad * 2, r.h * k + pad * 2);
    g.drawImage(im, o.x, o.y, o.w, o.h, pad, pad, r.w * k, r.h * k);
    // ทรงสูงส่วนบนเป็นหูหิ้ว → วงโหลดเลื่อนลงมากลางตัวกระเป๋า
    return { lv: Array.from({ length: LEVELS + 1 }, (_, j) => blurOf(c, (set.blur * k * j) / LEVELS)), x: x * k - c.width / 2, y: y * k - c.height / 2, cy: y * k + (r.h > r.w ? r.h * k * 0.2 : 0) };
  });
  // คำ: วาดเก็บไว้ครั้งเดียว · ยาวเกินที่ว่าง = ย่อ
  const maxW = textMaxW(set.n) * k;
  const word = (s: string, font: string, px: number, o: { rot?: number; thick?: number; track?: number; max?: number } = {}) => {
    const tx = s.trim(); if (!tx) return null;
    const m = canvas(1, 1)[1] as CanvasRenderingContext2D & { letterSpacing?: string };
    const at = (q: number) => { m.font = `400 ${q}px ${font}`; m.letterSpacing = `${(o.track ?? 0) * q}px`; return m.measureText(tx); };
    let q = px * k; const max = o.max ?? maxW, w0 = at(q).width; if (w0 > max) q *= max / w0;
    const w = at(q).width, p = q * 0.9, [c, g] = canvas(w + p * 2, q * 3.2);
    g.translate(c.width / 2, c.height / 2); g.rotate(((o.rot ?? 0) * Math.PI) / 180);
    g.font = m.font; (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(o.track ?? 0) * q}px`; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillStyle = g.strokeStyle = INK;
    if (o.thick) { g.lineWidth = q * o.thick; g.lineJoin = "round"; g.strokeText(tx, 0, q * 0.3); }
    g.fillText(tx, 0, q * 0.3);
    return { c, base: q * 0.3 };
  };
  const w1 = word(words.w1, HAND, 124, { rot: -7, thick: 0.02 }), w2 = word(words.w2, HAND, 124, { rot: -7, thick: 0.02 }), big = word(words.big, CAPS, 126), brand = word(words.brand, SANS, 26, { track: 0.1, max: 900 * k });
  // บรรทัดที่ไม่มีคำ = ขยับที่เหลือให้อยู่กลาง
  const up = (!w1 && !w2 ? -52 : !w1 || !w2 ? -38 : 0) + (big ? 0 : 52), b2 = S.cy - 30 + up, b1 = w2 ? b2 - 96 : b2, b3 = S.cy + 94 + up;
  const [tmp, tg] = canvas(W, Math.ceil(420 * k));
  const put = (g: CanvasRenderingContext2D, o: ReturnType<typeof word>, x: number, y: number, a: number) => { if (o && a > 0) { g.globalAlpha = a; g.drawImage(o.c, x * k - o.c.width / 2, y * k - o.c.height / 2 - o.base); g.globalAlpha = 1; } };
  /** เขียนไล่จากซ้ายไปขวา ขอบนุ่ม */
  const write = (g: CanvasRenderingContext2D, o: ReturnType<typeof word>, x: number, y: number, p: number, a: number) => {
    if (!o || p <= 0 || a <= 0) return;
    if (p >= 1) { put(g, o, x, y, a); return; }
    const w = Math.min(tmp.width, o.c.width), h = Math.min(tmp.height, o.c.height), soft = 50 * k, e = p * (w + soft);
    tg.globalCompositeOperation = "source-over"; tg.clearRect(0, 0, tmp.width, tmp.height); tg.drawImage(o.c, 0, 0);
    const gr = tg.createLinearGradient(e - soft, 0, e, 0); gr.addColorStop(0, "#000"); gr.addColorStop(1, "transparent");
    tg.globalCompositeOperation = "destination-in"; tg.fillStyle = gr; tg.fillRect(0, 0, tmp.width, tmp.height);
    g.globalAlpha = a; g.drawImage(tmp, 0, 0, w, h, x * k - o.c.width / 2, y * k - o.c.height / 2 - o.base, w, h); g.globalAlpha = 1;
  };
  const spinner = (g: CanvasRenderingContext2D, x: number, y: number, a: number, step: number) => {
    g.save(); g.translate(x, y); g.lineCap = "round"; g.lineWidth = 3.8 * k; g.strokeStyle = "#fff"; g.shadowColor = "rgba(30,30,30,.6)"; g.shadowBlur = 7 * k;
    for (let j = 0; j < 12; j++) { const r = (j * Math.PI) / 6; g.globalAlpha = a * (0.42 + (0.58 * ((((j - step) % 12) + 12) % 12)) / 11); g.beginPath(); g.moveTo(Math.sin(r) * 17 * k, -Math.cos(r) * 17 * k); g.lineTo(Math.sin(r) * 32 * k, -Math.cos(r) * 32 * k); g.stroke(); }
    g.restore();
  };
  const box = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

  return { W, H, draw(g, t) {
    const f = revealFrame(t, set.n, set.hold);
    g.globalAlpha = 1; g.fillStyle = BG; g.fillRect(0, 0, W, H);
    bags.forEach((b, i) => {
      const [x, y, m] = slots[i];
      if (!b) {
        const q = m * 0.72 * k;
        g.save(); g.strokeStyle = "#a78bfa"; g.fillStyle = "#7c3aed"; g.lineWidth = 3 * k; g.setLineDash([14 * k, 10 * k]); box(g, x * k - q / 2, y * k - q / 2, q, q, 24 * k); g.stroke();
        g.font = `400 ${64 * k}px ${SANS}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(i + 1), x * k, y * k); g.restore();
        return;
      }
      g.drawImage(b.lv[Math.round(f.bags[i].blur * LEVELS)], b.x, b.y);
    });
    bags.forEach((b, i) => { if (b && f.bags[i].spin > 0) spinner(g, slots[i][0] * k, b.cy, f.bags[i].spin, Math.floor(t * 10) - i * 3); });
    if (f.barAlpha > 0) {
      const w = 244 * k, h = 42 * k, x = (W - w) / 2, y = S.cy * k - h / 2;
      g.globalAlpha = f.barAlpha; g.fillStyle = "#fff"; g.strokeStyle = INK; g.lineWidth = 3 * k; box(g, x, y, w, h, 13 * k); g.fill(); g.stroke();
      g.fillStyle = INK; box(g, x + 6 * k, y + 6 * k, Math.max(12 * k, (w - 12 * k) * f.bar), h - 12 * k, 7 * k); g.fill(); g.globalAlpha = 1;
    }
    write(g, w1, 540 + (w2 ? 16 : 0), b1, f.w1, f.text); write(g, w2, 540, b2, f.w2, f.text);
    put(g, big, 540, b3 + 14 * (1 - f.big), f.big * f.text);
    put(g, brand, 540, S.brandY, 1);
  } };
}

/* ───────── ส่งออก ───────── */
type Src = { size: RevealSize; imgs: HTMLImageElement[]; words: RevealWords; set: RevealSet };
type Run = { onProgress?: (p: number) => void; signal?: AbortSignal };
export async function revealVideo(s: Src, audio: AudioBuffer | null, o: Run): Promise<{ blob: Blob; ext: string; jerky: boolean }> {
  await loadRevealFonts(s.words);
  const r = buildReveal(s.size, 1, s.imgs, s.words, s.set), [c, g] = canvas(r.W, r.H);
  // เบราว์เซอร์หยุดวาดเมื่อแท็บ/หน้าต่างถูกบัง → คลิปกระตุก · นับเฟรมที่วาดได้จริง (ปกติ 30–60 ต่อวินาที)
  const dur = revealDuration(s.set.hold); let n = 0;
  const out = await recordCanvas(c, dur, (t) => { n++; r.draw(g, t); }, { fps: 30, bitrate: 10_000_000, audio: audio ? { buffer: audio, offset: 0, volume: 1, fade: 0.4 } : undefined, ...o });
  return { ...out, jerky: n < dur * 18 };
}
export async function revealGif(s: Src, o: Run): Promise<Blob> {
  await loadRevealFonts(s.words);
  const r = buildReveal(s.size, 0.5, s.imgs, s.words, s.set), c = document.createElement("canvas"); c.width = r.W; c.height = r.H;
  const g = c.getContext("2d", { willReadFrequently: true }); if (!g) throw new Error("canvas");
  // GIF มี 256 สี ภาพเบลอจะเป็นวงสี → ใส่เม็ดคงที่ (Bayer) กันวงและไม่กะพริบ · พื้นเปล่าไม่แตะ
  const M = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  return encodeGif(r.W, r.H, revealDuration(s.set.hold), 12.5, (t) => {
    r.draw(g, t); const d = g.getImageData(0, 0, r.W, r.H).data;
    for (let y = 0, i = 0; y < r.H; y++) for (let x = 0; x < r.W; x++, i += 4) { if (d[i] > 246 && d[i + 1] > 246 && d[i + 2] > 246) continue; const n = (M[(y & 3) * 4 + (x & 3)] / 15 - 0.5) * 8; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    return d;
  }, o);
}
export async function revealJpg(s: Src): Promise<Blob> {
  await loadRevealFonts(s.words);
  const r = buildReveal(s.size, 1, s.imgs, s.words, s.set), [c, g] = canvas(r.W, r.H); r.draw(g, revealStill(s.set.hold));
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("jpg"))), "image/jpeg", 0.93));
}
