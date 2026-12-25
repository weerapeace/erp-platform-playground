"use client";
/**
 * สตูดิโอขยับรูปวาด — เติมภาพส่วนที่ถูกบัง (ทำในเครื่อง ไม่มีค่า AI)
 *   ชั้น 1 ชั้น + เส้นที่วาดล้อม (ไม่มีเส้น = หารูที่ถูกชิ้นข้างหน้าบังให้เอง) → เติมเฉพาะที่ยังโปร่งใส ไม่ทับของเดิม
 *   fast = เกลี่ยสีรอบ ๆ (ทันที) · ai = LaMa ตัวเดียวกับยางลบในตัวแต่งรูปกลาง (ครั้งแรกโหลด 208MB)
 *   สร้างรูปใหม่เสมอ (src ใหม่) → ย้อนกลับได้
 */
import { blank, newId } from "./images";
import type { Pt, PuppetDoc, PuppetLayer, Srcs } from "./types";

export type FillWay = "fast" | "ai";
type Rect = { x: number; y: number; w: number; h: number };
const ctx = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;

/**
 * รูที่ควรเติมเอง (pure): จุดโปร่งใสที่มีชิ้นข้างหน้าบังอยู่ และมีเนื้อของชั้นนี้ขนาบ (ซ้าย-ขวา หรือ บน-ล่าง) = ข้างในตัว ไม่ล้นออกนอกรูปร่าง
 *   own / front = ความทึบ 0-255 ขนาด w×h
 */
export function hiddenMask(own: Uint8Array, front: Uint8Array, w: number, h: number, reach: number): Uint8Array {
  const near = new Uint8Array(w * h);   // 1 ซ้าย · 2 ขวา · 4 บน · 8 ล่าง
  const sweep = (n: number, len: number, at: (i: number, j: number) => number, bit: number) => { for (let i = 0; i < n; i++) { let last = -1e9; for (let j = 0; j < len; j++) { const p = at(i, j); if (own[p] > 200) last = j; else if (j - last <= reach) near[p] |= bit; } } };
  sweep(h, w, (y, x) => y * w + x, 1); sweep(h, w, (y, x) => y * w + (w - 1 - x), 2); sweep(w, h, (x, y) => y * w + x, 4); sweep(w, h, (x, y) => (h - 1 - y) * w + x, 8);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) if (own[i] < 200 && front[i] > 100 && ((near[i] & 3) === 3 || (near[i] & 12) === 12)) out[i] = 1;
  return out;
}

const bounds = (m: Uint8Array, w: number, h: number): Rect | null => { let x0 = w, y0 = h, x1 = -1, y1 = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }; };
/** ไล่สีจากเนื้อที่มีไปทั้งผืน (ย่อแล้วขยายทับข้างใต้ทีละเท่าตัว) → ไม่มีที่โปร่งใสเหลือ */
function bleed(src: HTMLCanvasElement): HTMLCanvasElement {
  const lv = [src]; while (Math.min(lv.at(-1)!.width, lv.at(-1)!.height) > 2) { const a = lv.at(-1)!, b = blank(a.width / 2, a.height / 2), x = ctx(b); x.imageSmoothingQuality = "high"; x.drawImage(a, 0, 0, b.width, b.height); lv.push(b); }
  let under = lv.pop()!;
  const solid = (c: HTMLCanvasElement) => { const x = ctx(c), im = x.getImageData(0, 0, c.width, c.height); let r = 0, g = 0, b = 0, a = 0; for (let i = 0; i < im.data.length; i += 4) { const q = im.data[i + 3]; r += im.data[i] * q; g += im.data[i + 1] * q; b += im.data[i + 2] * q; a += q; } if (a) { x.globalCompositeOperation = "destination-over"; x.fillStyle = `rgb(${r / a},${g / a},${b / a})`; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = "source-over"; } };
  solid(under);
  for (const l of lv.reverse()) { const c = blank(l.width, l.height), x = ctx(c); x.imageSmoothingQuality = "high"; x.drawImage(under, 0, 0, c.width, c.height); x.drawImage(l, 0, 0); under = c; }
  return under;
}

export async function fillLayer(doc: PuppetDoc, srcs: Srcs, id: string, poly: Pt[] | null, way: FillWay, onProgress?: (p: { th: string; en: string; pct?: number }) => void): Promise<{ doc: PuppetDoc; area: number } | null> {
  const i = doc.layers.findIndex((l) => l.id === id), l = doc.layers[i], c = l && srcs.get(l.src); if (!c || l.locked) return null;
  // ผืนเท่าแผ่นงาน (ส่วนที่เติมอาจอยู่นอกกรอบชั้นเดิม)
  const W = doc.w, H = doc.h, own = blank(W, H), ox = ctx(own); ox.drawImage(c, l.left, l.top);
  const alpha = (cv: HTMLCanvasElement) => { const d = ctx(cv).getImageData(0, 0, W, H).data, a = new Uint8Array(W * H); for (let q = 0; q < a.length; q++) a[q] = d[q * 4 + 3]; return a; };
  const oa = alpha(own); let mask: Uint8Array;
  if (poly) {
    const m = blank(W, H), x = ctx(m); x.beginPath(); poly.forEach((p, k) => (k ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.closePath(); x.fill();
    mask = alpha(m); for (let q = 0; q < mask.length; q++) mask[q] = mask[q] > 127 && oa[q] < 250 ? 1 : 0;
  } else {
    const f = blank(W, H), x = ctx(f); for (const o of doc.layers.slice(i + 1)) if (!o.hidden && !o.face) { const s = srcs.get(o.src); if (s) x.drawImage(s, o.left, o.top); }
    mask = hiddenMask(oa, alpha(f), W, H, Math.round(Math.max(W, H) * 0.14));
  }
  const b = bounds(mask, W, H); if (!b) return null;
  let area = 0; for (const v of mask) area += v; if (area < 12) return null;
  // กรอบทำงาน: รอบรู + ขอบให้เห็นลายข้าง ๆ
  const pad = Math.round(Math.max(24, Math.max(b.w, b.h) * 0.35)), R: Rect = { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), w: 0, h: 0 };
  R.w = Math.min(W, b.x + b.w + pad) - R.x; R.h = Math.min(H, b.y + b.h + pad) - R.y;
  const part = blank(R.w, R.h); ctx(part).drawImage(own, -R.x, -R.y);
  const cut = new Uint8Array(R.w * R.h); for (let y = 0; y < R.h; y++) for (let x = 0; x < R.w; x++) cut[y * R.w + x] = mask[(y + R.y) * W + x + R.x];
  const full = bleed(part), fx = ctx(full);
  if (way === "ai") {
    const { lamaFill } = await import("@/lib/lama-eraser"), im = fx.getImageData(0, 0, R.w, R.h);
    await lamaFill(im.data, R.w, R.h, cut, onProgress); fx.putImageData(im, 0, 0);
  }
  // เอาเฉพาะในรู (ขอบเหลื่อม 1px กันเส้นรอยต่อ) แล้วสอดใต้ภาพเดิม
  const mc = blank(R.w, R.h), mx = ctx(mc), mi = mx.createImageData(R.w, R.h); for (let q = 0; q < cut.length; q++) if (cut[q]) mi.data[q * 4 + 3] = 255; mx.putImageData(mi, 0, 0);
  const wide = blank(R.w, R.h), wx = ctx(wide); for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) wx.drawImage(mc, dx, dy);
  if (poly) { wx.globalCompositeOperation = "destination-in"; wx.translate(-R.x, -R.y); wx.beginPath(); poly.forEach((p, k) => (k ? wx.lineTo(p.x, p.y) : wx.moveTo(p.x, p.y))); wx.closePath(); wx.fill(); wx.setTransform(1, 0, 0, 1, 0, 0); }
  wx.globalCompositeOperation = "source-in"; wx.drawImage(full, 0, 0);
  ox.globalCompositeOperation = "destination-over"; ox.drawImage(wide, R.x, R.y);
  const x0 = Math.min(l.left, b.x - 1), y0 = Math.min(l.top, b.y - 1), x1 = Math.max(l.left + l.w, b.x + b.w + 1), y1 = Math.max(l.top + l.h, b.y + b.h + 1);
  const out = blank(x1 - x0, y1 - y0), zx = ctx(out); zx.drawImage(own, -x0, -y0);
  if (l.left < 0 || l.top < 0 || l.left + l.w > W || l.top + l.h > H) { zx.globalCompositeOperation = "destination-over"; zx.drawImage(c, l.left - x0, l.top - y0); }   // ส่วนที่ล้นแผ่นงานไม่หาย
  const src = newId("s"); srcs.set(src, out); const next: PuppetLayer = { ...l, src, left: x0, top: y0, w: out.width, h: out.height };
  return { doc: { ...doc, layers: doc.layers.map((q) => (q.id === id ? next : q)) }, area };
}
