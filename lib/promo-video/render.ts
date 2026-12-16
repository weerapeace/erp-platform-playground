/**
 * สตูดิโอวิดีโอโปรโมท — ตัววาดเฟรม (ของกลางของโมดูลนี้)
 *   จอตัวอย่าง · พรีวิวในรายการเทมเพลต · ไฟล์ที่ส่งออก ใช้ฟังก์ชันเดียวกันนี้ทั้งหมด → เห็นบนจอแบบไหน ไฟล์ได้แบบนั้น
 *   drawPromoFrame(ctx, w, h, t, scene) = วาด 1 ฉาก ณ เวลา t วินาที · drawVideoFrame = วาดทั้งวิดีโอ (หลายฉากต่อกัน)
 *   จังหวะ (เวลาเริ่มของแต่ละชิ้น) = sceneTiming(ค่าตั้งต้นของเทมเพลต + ค่าที่ผู้ใช้เลื่อนในแถบเวลาละเอียด)
 *   ตำแหน่ง (หัวข้อ/ราคา/ปุ่ม/กลุ่มสินค้า) = resolveLayout(ค่าตั้งต้นตามสัดส่วนจอ + ที่ผู้ใช้ลากบนจอ)
 *   เพิ่มเทมเพลตใหม่ = เพิ่ม engine ใน ENGINES (ชื่อ engine ตรงกับคอลัมน์ engine ใน erp_promo_video_templates)
 */
import type { PromoAspect, PromoLayout, PromoOptions, PromoTexts, PromoTiming, PromoPoint } from "./types";
import { drawFestivalBack, drawFestivalFront, festivalOf, motionPose, type ResolvedMotion } from "./motions";

export type SceneItem = { name: string; code: string; img: HTMLImageElement | null; transparent: boolean | null };
/** ฉาก 1 ฉากที่พร้อมวาด · timing = ค่าที่ผู้ใช้เลื่อน (ไม่ใส่ = ตามเทมเพลต) · duration = ความยาวที่ผู้ใช้ตั้ง */
export type PromoScene = {
  engine: string; items: SceneItem[]; texts: PromoTexts; options: PromoOptions; font: string;
  timing?: PromoTiming; duration?: number | null;
  /** ท่าโผล่ของสินค้า (ใช้กับเทมเพลตป๊อป) · ไม่ใส่ = ป๊อปเด้งตามเดิม */
  motion?: ResolvedMotion | null;
};
export type BoxKey = "title" | "subtitle" | "price" | "cta" | "items";
export type ElementBox = { key: BoxKey; x: number; y: number; w: number; h: number };

export const ASPECT_SIZE: Record<PromoAspect, [number, number]> = {
  "9:16": [720, 1280], "4:5": [864, 1080], "1:1": [1080, 1080], "16:9": [1280, 720],
};

/** เทมเพลตไหนวางสินค้า "ลอย" บนพื้น (ควรเป็น PNG พื้นใส) */
export const ENGINE_NEEDS_PNG: Record<string, boolean> = { pop: true, unbox: true, slide: false };

/** ระยะเวลาท่าเข้าของแต่ละชิ้น (วินาที) — แถบในแถบเวลาละเอียดยาวเท่านี้ */
export const ANIM_LEN = { title: 0.5, subtitle: 0.5, price: 0.5, cta: 0.45, item: { pop: 0.45, unbox: 0.6, slide: 1.6 } as Record<string, number> };
export const itemAnimLen = (engine: string) => ANIM_LEN.item[engine] ?? 0.5;
/** ช่วงเปลี่ยนฉาก (จางซ้อน) */
export const SCENE_FADE = 0.25;

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const prog = (t: number, start: number, dur: number) => clamp((t - start) / dur);
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeOutBack = (p: number) => { const c = 1.70158; return 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2); };
const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
const r2 = (x: number) => Math.round(x * 100) / 100;

/* ───────── จังหวะ ───────── */
export type FullTiming = { title: number; subtitle: number; items: number[]; price: number; cta: number; end: number };

function defaultTiming(engine: string, n: number): FullTiming {
  const m = Math.max(1, n);
  if (engine === "unbox") { const price = 1.0 + m * 0.6 + 0.3; return { title: 0.05, subtitle: 0.25, items: Array.from({ length: n }, (_, i) => 1.0 + i * 0.6), price, cta: price + 0.45, end: price + 2.6 }; }
  if (engine === "slide") { const price = m * 1.6 + 0.2; return { title: 0.05, subtitle: 0.25, items: Array.from({ length: n }, (_, i) => i * 1.6), price, cta: price + 0.45, end: price + 2.6 }; }
  const price = 0.5 + m * 0.5 + 0.2;
  return { title: 0.05, subtitle: 0.25, items: Array.from({ length: n }, (_, i) => 0.5 + i * 0.5), price, cta: price + 0.45, end: price + 2.6 };
}

/** จังหวะจริงของฉาก = ค่าตั้งต้น + ที่ผู้ใช้เลื่อน · ความยาวฉากไม่สั้นกว่าชิ้นสุดท้ายเข้าครบ + 0.6 วิ */
export function sceneTiming(engine: string, n: number, over?: PromoTiming, duration?: number | null): FullTiming {
  const d = defaultTiming(engine, n);
  const o = over ?? {};
  const pick = (v: unknown, def: number) => (typeof v === "number" && isFinite(v) && v >= 0 ? v : def);
  const items = d.items.map((v, i) => pick(o.items?.[i], v));
  const t: FullTiming = { title: pick(o.title, d.title), subtitle: pick(o.subtitle, d.subtitle), items, price: pick(o.price, d.price), cta: pick(o.cta, d.cta), end: d.end };
  const lastIn = Math.max(t.title + ANIM_LEN.title, t.subtitle + ANIM_LEN.subtitle, t.price + ANIM_LEN.price, t.cta + ANIM_LEN.cta, ...items.map((s) => s + itemAnimLen(engine)));
  const minEnd = r2(lastIn + 0.6);
  const want = typeof duration === "number" && duration > 0 ? duration : Math.max(d.end, minEnd);
  t.end = Math.max(minEnd, r2(want));
  return t;
}
export const minSceneDuration = (engine: string, n: number, over?: PromoTiming) => sceneTiming(engine, n, over, 0.01).end;
export function promoDuration(engine: string, n: number, over?: PromoTiming, duration?: number | null): number { return sceneTiming(engine, n, over, duration).end; }
export const sceneLength = (sc: PromoScene) => promoDuration(sc.engine, sc.items.length, sc.timing, sc.duration);

/* ───────── ตำแหน่ง ───────── */
export type FullLayout = { title: PromoPoint; price: PromoPoint; cta: PromoPoint; items: PromoPoint & { s: number } };

export function defaultLayout(w: number, h: number): FullLayout {
  const tall = h / w > 1.4;   // 9:16 — เลี่ยงขอบล่างที่ปุ่ม/แคปชันของ TikTok/Reels บัง
  return tall
    ? { title: { x: 0.5, y: 0.15 }, items: { x: 0.46, y: 0.41, s: 1 }, price: { x: 0.5, y: 0.66 }, cta: { x: 0.5, y: 0.74 } }
    : { title: { x: 0.5, y: 0.12 }, items: { x: 0.5, y: 0.47, s: 1 }, price: { x: 0.5, y: 0.8 }, cta: { x: 0.5, y: 0.9 } };
}
export function resolveLayout(w: number, h: number, l?: PromoLayout): FullLayout {
  const d = defaultLayout(w, h);
  const pt = (v: PromoPoint | undefined, def: PromoPoint) => (v && isFinite(v.x) && isFinite(v.y) ? { x: clamp(v.x, 0.02, 0.98), y: clamp(v.y, 0.02, 0.98) } : def);
  return {
    title: pt(l?.title, d.title), price: pt(l?.price, d.price), cta: pt(l?.cta, d.cta),
    items: { ...pt(l?.items, d.items), s: clamp(typeof l?.items?.s === "number" ? l.items.s : 1, 0.5, 1.6) },
  };
}

/* ───────── วาดชิ้นส่วน ───────── */
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/** วางรูปสินค้าในกล่อง (พอดีกล่อง ไม่ตัด) · รูปไม่ใส = วางบนการ์ดขาวมุมมน */
function drawItem(ctx: CanvasRenderingContext2D, it: SceneItem, cx: number, cy: number, size: number, scale: number, alpha: number, card: boolean, rot = 0) {
  if (scale <= 0.001 || alpha <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(cx, cy); if (rot) ctx.rotate(rot); ctx.scale(scale, scale);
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

/** หัวข้อ + ข้อความรอง + ราคา + ปุ่มชวนซื้อ — ใช้ร่วมทุกเทมเพลต · boxes = กรอบของแต่ละชิ้น (ไว้ลากบนจอ) */
function drawTexts(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, sc: PromoScene, tm: FullTiming, L: FullLayout, boxes?: ElementBox[]) {
  const u = Math.min(w, h) / 720;
  const accent = sc.options.accent || "#F26B1D";
  const { title, subtitle, price, old_price, cta } = sc.texts;
  ctx.textAlign = "center"; ctx.textBaseline = "alphabetic";
  const tx = L.title.x * w, ty = L.title.y * h;
  if (title) {
    const p = easeOut(prog(t, tm.title, ANIM_LEN.title));
    const s = fitText(ctx, title, 800, 64 * u, w * 0.86, sc.font);
    const tw = ctx.measureText(title).width;
    boxes?.push({ key: "title", x: tx - tw / 2, y: ty - s * 0.85, w: tw, h: s * 1.05 });
    if (p > 0) {
      ctx.save(); ctx.globalAlpha *= p; ctx.translate(0, (1 - p) * -30 * u);
      ctx.fillStyle = "#1C1C1B"; ctx.fillText(title, tx, ty);
      ctx.restore();
    }
  }
  if (subtitle) {
    const p = easeOut(prog(t, tm.subtitle, ANIM_LEN.subtitle));
    const s = fitText(ctx, subtitle, 500, 30 * u, w * 0.8, sc.font);
    const sw = ctx.measureText(subtitle).width; const sy = ty + 46 * u;
    boxes?.push({ key: "subtitle", x: tx - sw / 2, y: sy - s * 0.85, w: sw, h: s * 1.05 });
    if (p > 0) {
      ctx.save(); ctx.globalAlpha *= p;
      ctx.fillStyle = "#55534E"; ctx.fillText(subtitle, tx, sy);
      ctx.restore();
    }
  }
  if (price) {
    const px = L.price.x * w, py = L.price.y * h;
    const ps = fitText(ctx, price, 800, 70 * u, w * 0.7, sc.font);
    const tw = ctx.measureText(price).width;
    const bw = tw + 64 * u, bh = ps + 36 * u;
    const oldH = old_price ? 40 * u : 0;
    boxes?.push({ key: "price", x: px - bw / 2, y: py - bh / 2 - oldH, w: bw, h: bh + oldH });
    const p = prog(t, tm.price, ANIM_LEN.price);
    if (p > 0) {
      const s = easeOutBack(p);
      ctx.save(); ctx.translate(px, py); ctx.scale(s, s);
      ctx.font = `800 ${ps}px ${sc.font}`;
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
    const cx = L.cta.x * w, cy = L.cta.y * h;
    fitText(ctx, cta, 700, 30 * u, w * 0.8, sc.font);
    const tw = ctx.measureText(cta).width; const bw = tw + 48 * u, bh = 60 * u;
    boxes?.push({ key: "cta", x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh });
    const p = easeOut(prog(t, tm.cta, ANIM_LEN.cta));
    if (p > 0) {
      ctx.save(); ctx.globalAlpha *= p; ctx.translate(0, (1 - p) * 24 * u);
      ctx.fillStyle = "#1C1C1B"; rr(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 14 * u); ctx.fill();
      ctx.fillStyle = "#ffffff"; ctx.textBaseline = "middle"; ctx.fillText(cta, cx, cy + 2 * u);
      ctx.restore();
    }
  }
}

/** พื้นที่กลุ่มสินค้า (ขยับ/ย่อขยายได้) */
function itemsArea(w: number, h: number, L: FullLayout) {
  const tall = h / w > 1.4;
  const aw = w * (tall ? 0.78 : 0.9) * L.items.s, ah = h * (tall ? 0.38 : 0.5) * L.items.s;   // 9:16 แคบกว่า เลี่ยงแถบปุ่มขวาของแอป
  return { x: L.items.x * w - aw / 2, y: L.items.y * h - ah / 2, w: aw, h: ah };
}

/** ตำแหน่งสินค้าแบบตาราง (ป๊อป/แกะกล่อง) ในพื้นที่กลุ่มสินค้า */
function gridSlots(n: number, a: { x: number; y: number; w: number; h: number }) {
  const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(n / cols));
  const cellW = a.w / cols, cellH = a.h / rows;
  const size = Math.min(cellW, cellH) * 0.86;
  const out: { x: number; y: number; size: number }[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols), c = i % cols;
    const inRow = Math.min(cols, n - r * cols);
    const x0 = a.x + a.w / 2 - (inRow * cellW) / 2;
    out.push({ x: x0 + cellW * (c + 0.5), y: a.y + cellH * (r + 0.5), size });
  }
  return out;
}

type Area = { x: number; y: number; w: number; h: number };
type Engine = (ctx: CanvasRenderingContext2D, w: number, h: number, t: number, sc: PromoScene, tm: FullTiming, area: Area) => void;

const ENGINES: Record<string, Engine> = {
  pop(ctx, w, h, t, sc, tm, area) {
    const slots = gridSlots(sc.items.length, area);
    const m = sc.motion;
    sc.items.forEach((it, i) => {
      const p = prog(t, tm.items[i], ANIM_LEN.item.pop / (m?.speed ?? 1));
      const bob = p >= 1 ? Math.sin((t - i * 0.3) * 2.2) * 0.015 : 0;
      if (m && m.base !== "pop") {
        if (p <= 0) return;
        const q = motionPose(m, p), sz = slots[i].size;
        drawItem(ctx, it, slots[i].x + q.dx * sz, slots[i].y + q.dy * sz, sz, q.scale + bob, q.alpha, !!sc.options.card, q.rot);
        return;
      }
      const sp = m ? motionPose(m, p).scale : (p > 0 ? easeOutBack(p) : 0);
      drawItem(ctx, it, slots[i].x, slots[i].y, slots[i].size, p > 0 ? sp + bob : 0, clamp(p * 3), !!sc.options.card);
    });
  },
  unbox(ctx, w, h, t, sc, tm, area) {
    const u = Math.min(w, h) / 720;
    const accent = sc.options.accent || "#F26B1D";
    const bw = Math.min(w * 0.5, area.w * 0.6), bh = h * 0.13, bx = area.x + area.w / 2 - bw / 2, by = area.y + area.h - bh * 0.6;
    const first = tm.items.length ? Math.min(...tm.items) : 1;
    const lid = easeInOut(prog(t, Math.max(0, first - 0.7), 0.6)) * 0.62;
    const fade = 1 - prog(t, tm.price - 0.3, 0.5);
    const slots = gridSlots(sc.items.length, { ...area, h: area.h * 0.85 });
    sc.items.forEach((it, i) => {
      const p = easeOut(prog(t, tm.items[i], ANIM_LEN.item.unbox));
      if (p <= 0) return;
      const sx = bx + bw / 2, sy = by + bh * 0.3;
      const x = sx + (slots[i].x - sx) * p, y = sy + (slots[i].y - sy) * p;
      drawItem(ctx, it, x, y, slots[i].size, 0.3 + 0.7 * p, clamp(p * 2), !!sc.options.card);
    });
    if (fade > 0) {
      ctx.save(); ctx.globalAlpha *= fade;
      ctx.fillStyle = "#C98A55"; rr(ctx, bx, by, bw, bh, 10 * u); ctx.fill();
      ctx.fillStyle = accent; ctx.fillRect(bx + bw / 2 - 14 * u, by, 28 * u, bh);
      // ฝากล่อง: พับขึ้นรอบบานพับซ้าย แล้วจางไปพร้อมกล่อง
      const lh = bh * 0.32;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(-lid * 1.9);
      ctx.fillStyle = "#B57843"; rr(ctx, 0, -lh, bw, lh, 8 * u); ctx.fill();
      ctx.fillStyle = accent; ctx.fillRect(bw / 2 - 14 * u, -lh, 28 * u, lh);
      ctx.restore(); ctx.restore();
    }
  },
  slide(ctx, w, h, t, sc, tm, area) {
    const n = sc.items.length;
    const u = Math.min(w, h) / 720;
    const size = Math.min(area.w * 0.86, area.h * 0.9);
    const cx = area.x + area.w / 2, cy = area.y + area.h / 2 - 20 * u;
    sc.items.forEach((it, i) => {
      const s = tm.items[i];
      const next = i < n - 1 ? tm.items[i + 1] : Infinity;
      const pin = easeOut(prog(t, s, 0.4));
      const pout = isFinite(next) ? easeInOut(prog(t, next - 0.35, 0.35)) : 0;
      if (pin <= 0 || pout >= 1) return;
      const x = cx + (1 - pin) * w * 0.9 - pout * w * 0.9;
      drawItem(ctx, it, x, cy, size, 1, 1, sc.options.card !== false);
      if (pout < 0.5) {
        ctx.save(); ctx.globalAlpha *= pin * (1 - pout * 2);
        ctx.textAlign = "center"; ctx.fillStyle = "#1C1C1B";
        fitText(ctx, it.name, 600, 30 * u, w * 0.8, sc.font);
        ctx.fillText(it.name, x, cy + size / 2 + 40 * u);
        ctx.restore();
      }
    });
    // จบ: แถวรูปย่อทุกชิ้น
    const endP = easeOut(prog(t, tm.price - 0.4, 0.5));
    if (endP > 0 && n > 1) {
      const ts = Math.min((w * 0.86) / n, h * 0.1);
      sc.items.forEach((it, i) => drawItem(ctx, it, w / 2 - (n * ts) / 2 + ts * (i + 0.5), area.y + area.h + ts * 0.2, ts * 0.86, endP, endP, true));
    }
  },
};

export const promoEngines = () => Object.keys(ENGINES);

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, bg: string) {
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha *= 0.35; ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.arc(w * 0.85 + Math.sin(t * 0.6) * 12, h * 0.18, Math.min(w, h) * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(w * 0.12, h * 0.78 + Math.cos(t * 0.5) * 12, Math.min(w, h) * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** วาด 1 ฉาก ณ เวลา t วินาที (ในฉาก) · boxes = เก็บกรอบชิ้นส่วนไว้ลากบนจอ */
export function drawPromoFrame(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, sc: PromoScene, boxes?: ElementBox[]) {
  const e = ENGINES[sc.engine] ?? ENGINES.pop;
  const tm = sceneTiming(sc.engine, sc.items.length, sc.timing, sc.duration);
  const L = resolveLayout(w, h, sc.options.layout);
  const area = itemsArea(w, h, L);
  ctx.save();
  drawBackground(ctx, w, h, t, sc.options.bg || "#F6E7DC");
  const fest = festivalOf(sc.options.festival);
  if (fest) drawFestivalBack(ctx, w, h, t, fest, sc.font);
  e(ctx, w, h, t, sc, tm, area);
  if (sc.items.length) boxes?.push({ key: "items", ...area });
  drawTexts(ctx, w, h, t, sc, tm, L, boxes);
  if (fest) drawFestivalFront(ctx, w, h, t, fest);
  ctx.restore();
}

/* ───────── ทั้งวิดีโอ (หลายฉาก) ───────── */
export type SceneSpan = { index: number; start: number; end: number };
export function videoSpans(scenes: PromoScene[]): SceneSpan[] {
  let at = 0;
  return scenes.map((sc, index) => { const d = sceneLength(sc); const s = { index, start: r2(at), end: r2(at + d) }; at += d; return s; });
}
export const videoDuration = (scenes: PromoScene[]) => r2(scenes.reduce((a, sc) => a + sceneLength(sc), 0));

/** วาดทั้งวิดีโอ ณ เวลา t · ต้นฉากถัดไปจางซ้อนจากท้ายฉากก่อน (SCENE_FADE วิ) · คืนเลขฉากที่กำลังเล่น */
export function drawVideoFrame(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, scenes: PromoScene[], boxes?: ElementBox[]): number {
  if (!scenes.length) { ctx.fillStyle = "#F6E7DC"; ctx.fillRect(0, 0, w, h); return -1; }
  const spans = videoSpans(scenes);
  let i = spans.findIndex((s) => t < s.end);
  if (i < 0) i = spans.length - 1;
  const local = t - spans[i].start;
  drawPromoFrame(ctx, w, h, local, scenes[i], boxes);
  if (i > 0 && local < SCENE_FADE) {
    ctx.save(); ctx.globalAlpha = 1 - local / SCENE_FADE;
    const prev = scenes[i - 1];
    drawPromoFrame(ctx, w, h, sceneLength(prev), prev);
    ctx.restore();
  }
  return i;
}

/* ───────── พื้นที่ปลอดภัย (ส่วนที่ปุ่ม/แคปชันของแอปบัง) ───────── */
export type SafePlatform = "tiktok" | "reels";
/** สัดส่วนของจอ 9:16 ที่โดนบัง: บน · ล่าง · แถบขวา (ปุ่มกดใจ/แชร์ ตั้งแต่ rightFrom ลงไปถึงขอบล่าง) */
export const SAFE_ZONES: Record<SafePlatform, { top: number; bottom: number; right: number; rightFrom: number }> = {
  tiktok: { top: 0.08, bottom: 0.2, right: 0.15, rightFrom: 0.38 },
  reels: { top: 0.1, bottom: 0.22, right: 0.13, rightFrom: 0.45 },
};
/** กล่องชิ้นส่วน (px) ที่ทับส่วนที่โดนบัง */
export function unsafeBoxes(boxes: ElementBox[], w: number, h: number, pf: SafePlatform): ElementBox[] {
  const z = SAFE_ZONES[pf];
  return boxes.filter((b) => {
    const top = b.y < z.top * h, bottom = b.y + b.h > (1 - z.bottom) * h;
    const right = b.x + b.w > (1 - z.right) * w && b.y + b.h > z.rightFrom * h;
    return top || bottom || right;
  });
}
