/**
 * สตูดิโอวิดีโอโปรโมท — ตัววาดท่าหมวดอื่นนอกจากท่าเข้า (ของกลางของโมดูลนี้ · เรียกจาก render.ts เท่านั้น)
 *   ท่าออก / ท่าวน = ขยับ "กลุ่มสินค้าทั้งกลุ่ม" (ใช้ได้กับทุกเทมเพลตโดยไม่ต้องแก้ตัววาดของเทมเพลต)
 *   หัวข้อ / ราคา = วาดแทนท่าปกติใน drawTexts · กล้อง = ขยับทั้งเฟรม · พื้นหลัง = วาดหลังสินค้า · ของตกแต่ง = วาดบนสุด
 *   เปลี่ยนฉาก = drawTransition (เรียกจาก drawVideoFrame) · ทุกอย่างคำนวณจากเวลา t อย่างเดียว → จอกับไฟล์ที่ส่งออกตรงกันทุกเฟรม
 *   ทะเบียนชื่อท่า: motion-catalog.ts
 */
import { dirVec, type ResolvedMotion } from "./motions";

export type ResolvedFx = {
  out: ResolvedMotion | null; loop: ResolvedMotion | null; title: ResolvedMotion | null; price: ResolvedMotion | null;
  transition: ResolvedMotion | null; camera: ResolvedMotion | null; bg: ResolvedMotion | null; deco: ResolvedMotion[]; badge?: string;
};
export type Area = { x: number; y: number; w: number; h: number };

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const prog = (t: number, s: number, d: number) => clamp((t - s) / Math.max(0.001, d));
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const easeIn = (p: number) => p * p * p;
const back = (p: number, c = 1.7) => 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
const rnd = (i: number, s: number) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
/** ตัดคำ/ตัวอักษรภาษาไทยให้ถูก (สระ/วรรณยุกต์ไม่หลุดจากพยัญชนะ) */
function segs(text: string, by: "grapheme" | "word"): string[] {
  try {
    const S = (Intl as unknown as { Segmenter?: new (l: string, o: { granularity: string }) => { segment: (s: string) => Iterable<{ segment: string }> } }).Segmenter;
    if (S) return Array.from(new S("th", { granularity: by }).segment(text), (x) => x.segment);
  } catch { /* เบราว์เซอร์เก่า */ }
  return by === "word" ? text.split(/(\s+)/).filter(Boolean) : Array.from(text);
}

/* ───────── กล้อง ───────── */
/** ขยับทั้งเฟรม (เรียกหลัง ctx.save) · impacts = เวลาที่ของเข้า (ใช้กับกล้องสั่น) */
export function applyCamera(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, len: number, cam: ResolvedMotion | null, bpm: number | null | undefined, impacts: number[]) {
  if (!cam) return;
  const k = cam.overshoot, sp = cam.speed;
  let s = 1, x = 0, y = 0, r = 0;
  if (cam.base === "cam_ken") s = 1 + 0.12 * k * clamp(t / Math.max(1, len));
  else if (cam.base === "cam_pan") { s = 1 + 0.08 * Math.max(0.5, k); x = Math.sin(t * 0.55 * sp) * w * 0.035 * k; }
  else if (cam.base === "cam_shake") {
    s = 1.03;
    const hit = impacts.filter((i) => t >= i && t < i + 0.3).map((i) => 1 - (t - i) / 0.3)[0] ?? 0;
    x = Math.sin(t * 90) * 9 * hit * k * (w / 720); y = Math.cos(t * 77) * 7 * hit * k * (w / 720); r = Math.sin(t * 60) * 0.008 * hit * k;
  } else if (cam.base === "cam_beat") {
    const iv = 60 / Math.max(60, bpm || 120) / Math.max(0.5, Math.min(2, sp));
    s = 1 + 0.055 * k * Math.exp(-(t % iv) * 12);
  }
  ctx.translate(w / 2 + x, h / 2 + y); if (r) ctx.rotate(r); ctx.scale(s, s); ctx.translate(-w / 2, -h / 2);
}

/* ───────── พื้นหลัง ───────── */
export function drawBgFx(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, bg: ResolvedMotion | null, accent: string) {
  if (!bg) return;
  const u = Math.min(w, h) / 720, k = Math.max(0.3, bg.overshoot), sp = bg.speed;
  ctx.save();
  if (bg.base === "bg_bokeh") {
    for (let i = 0; i < 16; i++) {
      const r = (24 + rnd(i, 1) * 60) * u * k;
      const y = (1.1 - ((rnd(i, 2) + t * (0.02 + rnd(i, 3) * 0.04) * sp) % 1.2)) * h;
      const x = (rnd(i, 4) + Math.sin(t * 0.4 + i) * 0.02) * w;
      ctx.globalAlpha = 0.12 + rnd(i, 5) * 0.14; ctx.fillStyle = i % 3 ? "#ffffff" : accent;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  } else if (bg.base === "bg_pattern") {
    const g = 40 * u, off = (t * 22 * u * sp) % g;
    ctx.globalAlpha = 0.16 * Math.min(1.6, k); ctx.fillStyle = accent;
    for (let y = -g; y < h + g; y += g) for (let x = -g; x < w + g; x += g) { ctx.beginPath(); ctx.arc(x + off, y + off, 3.2 * u, 0, Math.PI * 2); ctx.fill(); }
  } else if (bg.base === "bg_hue") {
    ctx.globalAlpha = (0.5 + 0.5 * Math.sin(t * 0.9 * sp)) * 0.3 * Math.min(1.6, k); ctx.fillStyle = accent; ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

/* ───────── กลุ่มสินค้า: ท่าออก + ท่าวน ───────── */
/** ขยับทั้งกลุ่มสินค้า (เรียกหลัง ctx.save ก่อนวาดสินค้า) · loopFrom = เวลาที่สินค้าเข้าครบ · outStart/outLen = ช่วงท่าออก (render.ts fxTimes) */
export function applyGroupFx(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, area: Area, loopFrom: number, outStart: number, outLen: number, out: ResolvedMotion | null, loop: ResolvedMotion | null) {
  const cx = area.x + area.w / 2, cy = area.y + area.h / 2;
  let s = 1, sx = 1, x = 0, y = 0, r = 0, a = 1;
  if (loop && t > loopFrom) {
    const lt = t - loopFrom, k = loop.overshoot, sp = loop.speed;
    if (loop.base === "loop_pulse") { const ph = (lt * 1.1 * sp) % 1; s *= 1 + 0.07 * k * (Math.exp(-Math.pow((ph - 0.1) * 14, 2)) + 0.7 * Math.exp(-Math.pow((ph - 0.3) * 14, 2))); }
    else if (loop.base === "loop_wiggle") { const ph = (lt * sp) % 2; if (ph < 0.6) r += Math.sin(ph * Math.PI * 6) * (1 - ph / 0.6) * 0.09 * k; }
    else if (loop.base === "loop_turn") sx = Math.cos(lt * 1.3 * sp) || 0.01;
    else if (loop.base === "loop_sway") r += Math.sin(lt * 1.7 * sp) * 0.05 * k;
  }
  if (out) {
    const p = prog(t, outStart, outLen), e = easeIn(p);
    const dv = dirVec(out.dir);
    if (out.base === "out_fade") a = 1 - p;
    else if (out.base === "out_zoom") { s *= 1 + e * 1.8 * out.overshoot; a = 1 - p; }
    else if (out.base === "out_fly") { x -= dv[0] * e * w * 1.2 || e * w * 1.2; y -= dv[1] * e * h * 0.9; r += e * 0.7; }
    else if (out.base === "out_shrink") s *= 1 - e;
    else if (out.base === "out_fall") { y += e * h * 0.9; r += e * 0.45; }
    else if (out.base === "out_glitch") { if (p > 0) { x += Math.sin(t * 97) * 14 * (w / 720); a = p > 0.7 ? 0 : Math.sin(t * 61) > 0 ? 1 : 0.3; } }
    else if (out.base === "out_wipe" && p > 0) {
      ctx.beginPath();
      if (dv[0]) { const cw = area.w * 1.4 * (1 - e); ctx.rect(dv[0] > 0 ? area.x - area.w * 0.2 : area.x + area.w * 1.2 - cw, area.y - area.h * 0.4, cw, area.h * 1.8); }
      else { const ch = area.h * 1.8 * (1 - e); ctx.rect(area.x - area.w * 0.2, dv[1] > 0 ? area.y - area.h * 0.4 : area.y + area.h * 1.4 - ch, area.w * 1.4, ch); }
      ctx.clip();
    }
  }
  ctx.globalAlpha *= clamp(a);
  ctx.translate(cx + x, cy + y); if (r) ctx.rotate(r); ctx.scale(s * sx, s); ctx.translate(-cx, -cy);
}
/** แสงวิ้งผ่าน (วาดหลังสินค้า ในพื้นที่กลุ่มสินค้า) */
export function drawShine(ctx: CanvasRenderingContext2D, t: number, area: Area, loopFrom: number, loop: ResolvedMotion | null) {
  if (!loop || loop.base !== "loop_shine" || t < loopFrom) return;
  const ph = ((t - loopFrom) * 0.6 * loop.speed) % 1;
  if (ph > 0.45) return;
  const x = area.x - area.w * 0.3 + (ph / 0.45) * area.w * 1.6;
  ctx.save();
  ctx.beginPath(); ctx.rect(area.x, area.y, area.w, area.h); ctx.clip();
  ctx.globalAlpha *= 0.28 * Math.min(1.5, loop.overshoot); ctx.fillStyle = "#ffffff";
  ctx.translate(x, area.y); ctx.transform(1, 0, -0.35, 1, 0, 0);
  ctx.fillRect(0, 0, area.w * 0.12, area.h); ctx.globalAlpha *= 0.6; ctx.fillRect(area.w * 0.15, 0, area.w * 0.04, area.h);
  ctx.restore();
}

/* ───────── หัวข้อ ───────── */
/** วาดหัวข้อตามท่า · คืน false = ไม่มีท่า (ให้ render วาดแบบเดิม) */
export function drawTitleFx(ctx: CanvasRenderingContext2D, fx: ResolvedMotion | null, text: string, tx: number, ty: number, size: number, font: string, t: number, start: number, w: number, accent: string, color: string): boolean {
  if (!fx) return false;
  const u = Math.min(w, ctx.canvas.height || w) / 720, sp = fx.speed, k = fx.overshoot;
  ctx.font = `800 ${size}px ${font}`;
  const full = ctx.measureText(text).width, x0 = tx - full / 2;
  ctx.save(); ctx.fillStyle = color; ctx.textAlign = "left";
  if (fx.base === "tx_type") {
    const g = segs(text, "grapheme"), n = Math.floor(prog(t, start, (0.055 * g.length) / sp) * g.length + 0.0001);
    const shown = g.slice(0, n).join(""); ctx.fillText(shown, x0, ty);
    if (n < g.length && t >= start && Math.floor(t * 3) % 2 === 0) { const cw = ctx.measureText(shown).width; ctx.fillStyle = accent; ctx.fillRect(x0 + cw + 3 * u, ty - size * 0.75, 4 * u, size * 0.85); }
  } else if (fx.base === "tx_word" || fx.base === "tx_letter") {
    const g = segs(text, fx.base === "tx_word" ? "word" : "grapheme");
    const step = (fx.base === "tx_word" ? 0.13 : 0.05) / sp;
    let x = x0;
    g.forEach((part, i) => {
      const pw = ctx.measureText(part).width, p = prog(t, start + i * step, 0.35 / sp);
      if (p > 0) {
        ctx.save(); ctx.globalAlpha *= clamp(p * 3);
        if (fx.base === "tx_word") { const sc = back(p, 1.7 * k); ctx.translate(x + pw / 2, ty - size * 0.35); ctx.scale(sc, sc); ctx.fillText(part, -pw / 2, size * 0.35); }
        else { const e = easeOut(p); ctx.fillText(part, x, ty - (1 - e) * 70 * u + Math.sin(p * Math.PI) * -8 * u * k); }
        ctx.restore();
      }
      x += pw;
    });
  } else if (fx.base === "tx_marquee") {
    const lt = Math.max(0, t - start), off = (lt * 260 * u * sp) % (w + full);
    ctx.fillText(text, w - off, ty);
  } else {
    const p = easeOut(prog(t, start, 0.5));
    let dx = 0;
    if (fx.base === "tx_shake" && t > start + 0.6) { const ph = (t - start - 0.6) % 1.6; if (ph < 0.4) dx = Math.sin(ph * 70) * 7 * u * k * (1 - ph / 0.4); }
    ctx.globalAlpha *= p; ctx.fillText(text, x0 + dx, ty + (1 - p) * -30 * u);
    if (fx.base === "tx_under") {
      const q = easeOut(prog(t, start + 0.35, 0.5 / sp));
      ctx.globalAlpha = 1; ctx.fillStyle = accent; rr(ctx, x0, ty + size * 0.14, full * q, Math.max(4, 7 * u), 3 * u); ctx.fill();
    }
  }
  ctx.restore();
  return true;
}

/* ───────── ราคา ───────── */
/** ราคาที่แสดง ณ เวลา t (ท่านับเลขวิ่ง) · คงรูปแบบเดิม เช่น ฿1,290 */
export function priceTextAt(fx: ResolvedMotion | null, price: string, t: number, start: number): string {
  if (!fx || fx.base !== "pr_count") return price;
  const m = price.match(/\d[\d,]*(\.\d+)?/); if (!m) return price;
  const target = Number(m[0].replace(/,/g, "")); if (!isFinite(target)) return price;
  const v = Math.round(target * easeOut(prog(t, start, 0.9 / fx.speed)));
  return price.replace(m[0], m[0].includes(",") ? v.toLocaleString("en-US") : String(v));
}
/** ขนาด/หมุนของป้ายราคา ณ เวลา t · คืน null = ใช้ท่าเด้งเดิม */
export function priceBadgePose(fx: ResolvedMotion | null, t: number, start: number): { scale: number; rot: number; alpha: number } | null {
  if (!fx) return null;
  if (fx.base === "pr_stamp") { const p = prog(t, start, 0.28 / fx.speed); return p <= 0 ? { scale: 0, rot: 0, alpha: 0 } : { scale: 1 + (1 - easeOut(p)) * 1.6 * fx.overshoot, rot: -0.14, alpha: clamp(p * 2) }; }
  if (fx.base === "pr_strike") { const p = prog(t, start + 0.45 / fx.speed, 0.5); return { scale: p > 0 ? back(p) : 0, rot: 0, alpha: 1 }; }
  return null;
}
/** ความคืบหน้าเส้นขีดฆ่าราคาเดิม (ท่าขีดฆ่า) · null = เส้นปกติ */
export const strikeProgress = (fx: ResolvedMotion | null, t: number, start: number) => (fx?.base === "pr_strike" ? easeOut(prog(t, start + 0.05, 0.35 / fx.speed)) : null);

/* ───────── ของตกแต่ง ───────── */
export type DecoCtx = { area: Area; firstItem: number; priceAt: number | null; pricePt: { x: number; y: number } | null; accent: string; font: string; badge?: string };
export function drawDeco(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, list: ResolvedMotion[], d: DecoCtx) {
  if (!list.length) return;
  const u = Math.min(w, h) / 720, A = d.area;
  for (const fx of list) {
    const k = fx.overshoot, sp = fx.speed;
    ctx.save();
    if (fx.base === "dc_arrow") {
      const p = easeOut(prog(t, d.firstItem + 0.3, 0.4)); if (p > 0) {
        const bob = Math.sin(t * 5 * sp) * 10 * u * k, x = A.x + A.w * 0.12 + bob * 0.7, y = A.y + A.h * 0.95 + bob * 0.7;
        ctx.globalAlpha *= p; ctx.translate(x, y); ctx.rotate(-Math.PI / 4); ctx.strokeStyle = d.accent; ctx.fillStyle = d.accent; ctx.lineWidth = 12 * u; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-70 * u, 0); ctx.lineTo(10 * u, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(40 * u, 0); ctx.lineTo(0, -28 * u); ctx.lineTo(0, 28 * u); ctx.closePath(); ctx.fill();
      }
    } else if (fx.base === "dc_circle" && d.pricePt && d.priceAt != null) {
      const p = easeOut(prog(t, d.priceAt + 0.45, 0.55 / sp)); if (p > 0) {
        ctx.strokeStyle = d.accent; ctx.lineWidth = 7 * u; ctx.lineCap = "round";
        ctx.beginPath(); ctx.ellipse(d.pricePt.x, d.pricePt.y - 8 * u, w * 0.3, 92 * u, -0.05, -Math.PI * 0.6, -Math.PI * 0.6 + Math.PI * 2.1 * p); ctx.stroke();
      }
    } else if (fx.base === "dc_badge") {
      const p = prog(t, d.firstItem + 0.4, 0.4 / sp); if (p > 0) {
        const sc = back(p, 2 * k) * (1 + Math.sin(t * 4) * 0.03), r = 62 * u;
        ctx.translate(A.x + A.w * 0.88, A.y + A.h * 0.1); ctx.rotate(-0.22); ctx.scale(sc, sc);
        ctx.fillStyle = d.accent; ctx.beginPath();
        for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, rr2 = i % 2 ? r * 0.86 : r; ctx[i ? "lineTo" : "moveTo"](Math.cos(a) * rr2, Math.sin(a) * rr2); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `800 ${Math.round(30 * u)}px ${d.font}`;
        ctx.fillText(d.badge || "SALE", 0, 2 * u);
      }
    } else if (fx.base === "dc_sparkle") {
      for (let i = 0; i < 7; i++) {
        const ph = (t * 1.3 * sp + rnd(i, 1)) % 1, s = Math.sin(ph * Math.PI) * (14 + rnd(i, 2) * 16) * u * k;
        if (s <= 0.5) continue;
        const a = rnd(i, 3) * Math.PI * 2, x = A.x + A.w / 2 + Math.cos(a) * A.w * (0.42 + rnd(i, 4) * 0.12), y = A.y + A.h / 2 + Math.sin(a) * A.h * (0.42 + rnd(i, 5) * 0.12);
        ctx.fillStyle = i % 2 ? "#FFD54A" : "#ffffff"; ctx.beginPath();
        ctx.moveTo(x, y - s); ctx.quadraticCurveTo(x, y, x + s, y); ctx.quadraticCurveTo(x, y, x, y + s); ctx.quadraticCurveTo(x, y, x - s, y); ctx.quadraticCurveTo(x, y, x, y - s); ctx.fill();
      }
    } else if (fx.base === "dc_confetti") {
      const at = d.priceAt ?? d.firstItem + 0.6, lt = (t - at - 0.15) * sp;
      if (lt > 0 && lt < 2) {
        const ox = d.pricePt?.x ?? w / 2, oy = d.pricePt?.y ?? h * 0.5, cols = [d.accent, "#FFD54A", "#4CC38A", "#5B8DEF", "#ffffff"];
        for (let i = 0; i < 46; i++) {
          const a = rnd(i, 1) * Math.PI * 2, v = (300 + rnd(i, 2) * 520) * u * Math.max(0.5, k);
          const x = ox + Math.cos(a) * v * lt, y = oy + Math.sin(a) * v * lt * 0.8 + 900 * u * lt * lt;
          ctx.globalAlpha = clamp(1.6 - lt); ctx.fillStyle = cols[i % cols.length];
          ctx.save(); ctx.translate(x, y); ctx.rotate(lt * 8 + i); ctx.fillRect(-7 * u, -4 * u, 14 * u, 8 * u); ctx.restore();
        }
      }
    } else if (fx.base === "dc_ribbon") {
      const p = easeOut(prog(t, 0.3, 0.5 / sp)); if (p > 0) {
        const L = 150 * u;
        ctx.translate(-L * (1 - p), -L * (1 - p)); ctx.translate(L * 0.72, L * 0.72); ctx.rotate(-Math.PI / 4);
        ctx.fillStyle = d.accent; ctx.fillRect(-L * 1.4, -34 * u, L * 2.8, 68 * u);
        ctx.fillStyle = "#ffffff"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.font = `800 ${Math.round(30 * u)}px ${d.font}`;
        ctx.fillText(d.badge || "SALE", 0, 2 * u);
      }
    } else if (fx.base === "dc_border") {
      const m = 20 * u; ctx.strokeStyle = d.accent; ctx.lineWidth = 6 * u * Math.max(0.5, k);
      ctx.setLineDash([26 * u, 18 * u]); ctx.lineDashOffset = -t * 110 * u * sp;
      rr(ctx, m, m, w - m * 2, h - m * 2, 22 * u); ctx.stroke();
    }
    ctx.restore();
  }
}

/* ───────── เปลี่ยนฉาก ───────── */
export const transitionLength = (tr: ResolvedMotion | null) => (tr ? (tr.base === "tr_cut" ? 0 : 0.5 / tr.speed) : 0);
/** วาดช่วงเปลี่ยนฉาก p = 0..1 · drawPrev/drawCur วาดเฟรมเต็มจอของฉากก่อน/ฉากนี้ */
export function drawTransition(ctx: CanvasRenderingContext2D, w: number, h: number, p: number, tr: ResolvedMotion, accent: string, drawPrev: () => void, drawCur: () => void) {
  const dv = dirVec(tr.dir), sx = dv[0] || (dv[1] ? 0 : 1), sy = dv[1];
  const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const layer = (fn: () => void, setup: () => void) => { ctx.save(); setup(); fn(); ctx.restore(); };
  switch (tr.base) {
    case "tr_black": case "tr_flash": {
      (p < 0.5 ? drawPrev : drawCur)();
      ctx.save(); ctx.globalAlpha = tr.base === "tr_flash" ? Math.pow(1 - p, 2) : 1 - Math.abs(p * 2 - 1); ctx.fillStyle = tr.base === "tr_flash" ? "#ffffff" : "#000000"; ctx.fillRect(0, 0, w, h); ctx.restore();
      return;
    }
    case "tr_push": case "tr_whip": {
      const blur = tr.base === "tr_whip" ? Math.sin(p * Math.PI) * 16 : 0;
      const ox = -sx * w * e, oy = -sy * h * e;
      layer(drawPrev, () => { ctx.translate(ox, oy); if (blur) ctx.filter = `blur(${blur.toFixed(1)}px)`; });
      layer(drawCur, () => { ctx.translate(ox + sx * w, oy + sy * h); if (blur) ctx.filter = `blur(${blur.toFixed(1)}px)`; });
      return;
    }
    case "tr_iris": {
      drawPrev();
      layer(drawCur, () => { ctx.beginPath(); ctx.arc(w / 2, h / 2, Math.hypot(w, h) * 0.5 * e, 0, Math.PI * 2); ctx.clip(); });
      return;
    }
    case "tr_curtain": {
      (p < 0.5 ? drawPrev : drawCur)();
      const c = 1 - Math.abs(p * 2 - 1), cw = (w / 2) * easeOut(c);
      ctx.save(); ctx.fillStyle = accent; ctx.fillRect(0, 0, cw, h); ctx.fillRect(w - cw, 0, cw, h); ctx.restore();
      return;
    }
    case "tr_zoom": {
      layer(drawCur, () => { const s = 0.7 + 0.3 * e; ctx.translate(w / 2, h / 2); ctx.scale(s, s); ctx.translate(-w / 2, -h / 2); });
      layer(drawPrev, () => { const s = 1 + 1.6 * e; ctx.globalAlpha = 1 - e; ctx.translate(w / 2, h / 2); ctx.scale(s, s); ctx.translate(-w / 2, -h / 2); });
      return;
    }
    case "tr_flip": {
      ctx.save(); ctx.fillStyle = "#111111"; ctx.fillRect(0, 0, w, h); ctx.restore();
      const first = p < 0.5, k = Math.max(0.01, Math.abs(Math.cos(p * Math.PI)));
      layer(first ? drawPrev : drawCur, () => { ctx.translate(w / 2, 0); ctx.scale(k, 1); ctx.translate(-w / 2, 0); });
      return;
    }
    default: drawCur();
  }
}
