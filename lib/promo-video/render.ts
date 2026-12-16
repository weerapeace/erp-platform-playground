/**
 * สตูดิโอวิดีโอโปรโมท — ตัววาดเฟรม (ของกลางของโมดูลนี้)
 *   จอตัวอย่าง · พรีวิวในรายการเทมเพลต · ไฟล์ที่ส่งออก ใช้ฟังก์ชันเดียวกันนี้ทั้งหมด → เห็นบนจอแบบไหน ไฟล์ได้แบบนั้น
 *   drawPromoFrame(ctx, w, h, tSec, scene) — วาดภาพ ณ เวลา t วินาที (ไม่มี state · เรียกซ้ำได้ทุกเวลา)
 *   เพิ่มเทมเพลตใหม่ = เพิ่ม engine ใน ENGINES (ชื่อ engine ตรงกับคอลัมน์ engine ใน erp_promo_video_templates)
 */
import type { PromoAspect, PromoOptions, PromoTexts } from "./types";

export type SceneItem = { name: string; code: string; img: HTMLImageElement | null; transparent: boolean | null };
export type PromoScene = { engine: string; items: SceneItem[]; texts: PromoTexts; options: PromoOptions; font: string };

export const ASPECT_SIZE: Record<PromoAspect, [number, number]> = {
  "9:16": [720, 1280], "4:5": [864, 1080], "1:1": [1080, 1080], "16:9": [1280, 720],
};

/** เทมเพลตไหนวางสินค้า "ลอย" บนพื้น (ควรเป็น PNG พื้นใส) */
export const ENGINE_NEEDS_PNG: Record<string, boolean> = { pop: true, unbox: true, slide: false };

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const prog = (t: number, start: number, dur: number) => clamp((t - start) / dur);
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeOutBack = (p: number) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** วางรูปสินค้าในกล่อง (พอดีกล่อง ไม่ตัด) · รูปไม่ใส = วางบนการ์ดขาวมุมมน */
function drawItem(ctx: CanvasRenderingContext2D, it: SceneItem, cx: number, cy: number, size: number, scale: number, alpha: number, card: boolean) {
  if (scale <= 0.001 || alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy); ctx.scale(scale, scale);
  const half = size / 2;
  const useCard = card || it.transparent === false;
  if (useCard) {
    ctx.shadowColor = "rgba(0,0,0,0.18)"; ctx.shadowBlur = size * 0.08; ctx.shadowOffsetY = size * 0.03;
    ctx.fillStyle = "#ffffff"; rr(ctx, -half, -half, size, size, size * 0.09); ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.save(); rr(ctx, -half, -half, size, size, size * 0.09); ctx.clip();
  } else {
    ctx.shadowColor = "rgba(0,0,0,0.22)"; ctx.shadowBlur = size * 0.06; ctx.shadowOffsetY = size * 0.04;
  }
  if (it.img && it.img.naturalWidth) {
    const pad = useCard ? 0 : size * 0.02;
    const box = size - pad * 2;
    const k = Math.min(box / it.img.naturalWidth, box / it.img.naturalHeight);
    const w = it.img.naturalWidth * k, h = it.img.naturalHeight * k;
    ctx.drawImage(it.img, -w / 2, -h / 2, w, h);
  } else {
    ctx.fillStyle = "#E8E6E1"; rr(ctx, -half, -half, size, size, size * 0.09); ctx.fill();
    ctx.fillStyle = "#8A8984"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `600 ${Math.round(size * 0.1)}px sans-serif`; ctx.fillText(it.code || "?", 0, 0);
  }
  if (useCard) ctx.restore();
  ctx.restore();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, weight: number, px: number, maxW: number, font: string) {
  let s = px;
  ctx.font = `${weight} ${s}px ${font}`;
  while (s > 12 && ctx.measureText(text).width > maxW) { s -= 2; ctx.font = `${weight} ${s}px ${font}`; }
  return s;
}

/** หัวข้อบน + ราคา + ปุ่มชวนซื้อ — ใช้ร่วมทุกเทมเพลต */
function drawTexts(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, sc: PromoScene, priceAt: number) {
  const u = Math.min(w, h) / 720;
  const accent = sc.options.accent || "#F26B1D";
  const { title, subtitle, price, old_price, cta } = sc.texts;
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  if (title) {
    const p = easeOut(prog(t, 0.05, 0.5));
    ctx.save(); ctx.globalAlpha = p; ctx.translate(0, (1 - p) * -30 * u);
    fitText(ctx, title, 800, 64 * u, w * 0.86, sc.font);
    ctx.fillStyle = "#1C1C1B"; ctx.fillText(title, w / 2, h * 0.11);
    ctx.restore();
  }
  if (subtitle) {
    const p = easeOut(prog(t, 0.25, 0.5));
    ctx.save(); ctx.globalAlpha = p;
    fitText(ctx, subtitle, 500, 30 * u, w * 0.8, sc.font);
    ctx.fillStyle = "#55534E"; ctx.fillText(subtitle, w / 2, h * 0.11 + 46 * u);
    ctx.restore();
  }
  if (price) {
    const p = prog(t, priceAt, 0.5);
    if (p > 0) {
      const s = easeOutBack(p);
      ctx.save(); ctx.translate(w / 2, h * 0.8); ctx.scale(s, s);
      const ps = fitText(ctx, price, 800, 70 * u, w * 0.7, sc.font);
      const tw = ctx.measureText(price).width;
      const bw = tw + 64 * u, bh = ps + 36 * u;
      ctx.fillStyle = accent; rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.textBaseline = "middle"; ctx.fillText(price, 0, 2 * u);
      if (old_price) {
        ctx.font = `600 ${Math.round(28 * u)}px ${sc.font}`; ctx.fillStyle = "#55534E";
        const ow = ctx.measureText(old_price).width; const oy = -bh / 2 - 22 * u;
        ctx.fillText(old_price, 0, oy);
        ctx.strokeStyle = "#55534E"; ctx.lineWidth = 3 * u; ctx.beginPath(); ctx.moveTo(-ow / 2 - 4 * u, oy); ctx.lineTo(ow / 2 + 4 * u, oy); ctx.stroke();
      }
      ctx.restore();
    }
  }
  if (cta) {
    const p = easeOut(prog(t, priceAt + 0.45, 0.45));
    if (p > 0) {
      ctx.save(); ctx.globalAlpha = p; ctx.translate(0, (1 - p) * 24 * u);
      fitText(ctx, cta, 700, 30 * u, w * 0.8, sc.font);
      const tw = ctx.measureText(cta).width; const bw = tw + 48 * u, bh = 60 * u;
      ctx.fillStyle = "#1C1C1B"; rr(ctx, w / 2 - bw / 2, h * 0.9 - bh / 2, bw, bh, 14 * u); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.textBaseline = "middle"; ctx.fillText(cta, w / 2, h * 0.9 + 2 * u);
      ctx.restore();
    }
  }
}

/** ตำแหน่งสินค้าแบบตาราง (ป๊อป/แกะกล่อง) ในพื้นที่กลางจอ */
function gridSlots(n: number, w: number, h: number) {
  const top = h * 0.2, bottom = h * 0.7;
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(n / cols));
  const cellW = (w * 0.9) / cols, cellH = (bottom - top) / rows;
  const size = Math.min(cellW, cellH) * 0.86;
  const out: { x: number; y: number; size: number }[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    const inRow = Math.min(cols, n - r * cols);
    const x0 = w / 2 - (inRow * cellW) / 2;
    out.push({ x: x0 + cellW * (c + 0.5), y: top + cellH * (r + 0.5), size });
  }
  return out;
}

type Engine = { duration: (n: number) => number; priceAt: (n: number) => number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, sc: PromoScene) => void };

const STEP = 0.5;
const ENGINES: Record<string, Engine> = {
  pop: {
    priceAt: (n) => 0.5 + Math.max(1, n) * STEP + 0.2,
    duration: (n) => 0.5 + Math.max(1, n) * STEP + 0.2 + 2.6,
    draw(ctx, w, h, t, sc) {
      const slots = gridSlots(sc.items.length, w, h);
      sc.items.forEach((it, i) => {
        const p = prog(t, 0.5 + i * STEP, 0.45);
        const bob = p >= 1 ? Math.sin((t - i * 0.3) * 2.2) * 0.015 : 0;
        drawItem(ctx, it, slots[i].x, slots[i].y, slots[i].size, p > 0 ? easeOutBack(p) + bob : 0, clamp(p * 3), !!sc.options.card);
      });
    },
  },
  unbox: {
    priceAt: (n) => 1.0 + Math.max(1, n) * 0.6 + 0.3,
    duration: (n) => 1.0 + Math.max(1, n) * 0.6 + 0.3 + 2.6,
    draw(ctx, w, h, t, sc) {
      const u = Math.min(w, h) / 720;
      const accent = sc.options.accent || "#F26B1D";
      const bw = w * 0.5, bh = h * 0.13, bx = w / 2 - bw / 2, by = h * 0.62;
      const lid = easeInOut(prog(t, 0.3, 0.6)) * 0.62;
      const fade = 1 - prog(t, 1.0 + sc.items.length * 0.6, 0.5);
      const slots = gridSlots(sc.items.length, w, h * 0.92);
      sc.items.forEach((it, i) => {
        const p = easeOut(prog(t, 1.0 + i * 0.6, 0.6));
        if (p <= 0) return;
        const sx = w / 2, sy = by + bh * 0.3;
        const x = sx + (slots[i].x - sx) * p, y = sy + (slots[i].y - sy) * p;
        drawItem(ctx, it, x, y, slots[i].size, 0.3 + 0.7 * p, clamp(p * 2), !!sc.options.card);
      });
      if (fade > 0) {
        ctx.save(); ctx.globalAlpha = fade;
        ctx.fillStyle = "#C98A55"; rr(ctx, bx, by, bw, bh, 10 * u); ctx.fill();
        ctx.fillStyle = accent; ctx.fillRect(w / 2 - 14 * u, by, 28 * u, bh);
        // ฝากล่อง: พับขึ้นรอบบานพับซ้าย (เปิดสุด ~110°) แล้วจางไปพร้อมกล่อง
        const lh = bh * 0.32;
        ctx.save(); ctx.translate(bx, by); ctx.rotate(-lid * 1.9);
        ctx.fillStyle = "#B57843"; rr(ctx, 0, -lh, bw, lh, 8 * u); ctx.fill();
        ctx.fillStyle = accent; ctx.fillRect(bw / 2 - 14 * u, -lh, 28 * u, lh);
        ctx.restore(); ctx.restore();
      }
    },
  },
  slide: {
    priceAt: (n) => Math.max(1, n) * 1.6 + 0.2,
    duration: (n) => Math.max(1, n) * 1.6 + 0.2 + 2.6,
    draw(ctx, w, h, t, sc) {
      const n = sc.items.length;
      const size = Math.min(w * 0.78, h * 0.5);
      const cy = h * 0.46;
      sc.items.forEach((it, i) => {
        const s = i * 1.6;
        const pin = easeOut(prog(t, s, 0.4));
        const pout = i === n - 1 ? 0 : easeInOut(prog(t, s + 1.25, 0.35));
        if (pin <= 0 || pout >= 1) return;
        const x = w / 2 + (1 - pin) * w * 0.9 - pout * w * 0.9;
        drawItem(ctx, it, x, cy, size, 1, 1, sc.options.card !== false);
        if (pout < 0.5) {
          ctx.save(); ctx.globalAlpha = pin * (1 - pout * 2);
          ctx.textAlign = "center"; ctx.fillStyle = "#1C1C1B";
          fitText(ctx, it.name, 600, 30 * (Math.min(w, h) / 720), w * 0.8, sc.font);
          ctx.fillText(it.name, x, cy + size / 2 + 46 * (Math.min(w, h) / 720));
          ctx.restore();
        }
      });
      // จบ: แถวรูปย่อทุกชิ้นใต้หัวข้อ
      const endP = easeOut(prog(t, n * 1.6 - 0.2, 0.5));
      if (endP > 0 && n > 1) {
        const ts = Math.min((w * 0.86) / n, h * 0.1);
        sc.items.forEach((it, i) => drawItem(ctx, it, w / 2 - (n * ts) / 2 + ts * (i + 0.5), h * 0.68, ts * 0.86, endP, endP, true));
      }
    },
  },
};

export const promoEngines = () => Object.keys(ENGINES);
export function promoDuration(engine: string, n: number): number { return (ENGINES[engine] ?? ENGINES.pop).duration(n); }

/** วาดภาพ ณ เวลา t วินาที */
export function drawPromoFrame(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, sc: PromoScene) {
  const e = ENGINES[sc.engine] ?? ENGINES.pop;
  ctx.save();
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = sc.options.bg || "#F6E7DC"; ctx.fillRect(0, 0, w, h);
  // วงกลมตกแต่งพื้นหลัง (เคลื่อนช้า ๆ)
  ctx.globalAlpha = 0.35; ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(w * 0.85 + Math.sin(t * 0.6) * 12, h * 0.18, Math.min(w, h) * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(w * 0.12, h * 0.78 + Math.cos(t * 0.5) * 12, Math.min(w, h) * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  e.draw(ctx, w, h, t, sc);
  drawTexts(ctx, w, h, t, sc, e.priceAt(sc.items.length));
  ctx.restore();
}
