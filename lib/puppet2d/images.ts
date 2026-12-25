"use client";
/**
 * สตูดิโอขยับรูปวาด — รูปของชั้น: เปิด PSD / PNG · ตัดชิ้น · อ่านความทึบ (เบราว์เซอร์)
 *   PSD อ่านโครงก่อน แล้วถอดทีละชั้น + ย่อทันที → ไฟล์หลายร้อย MB ไม่กินหน่วยความจำทีเดียว · ไม่อัปไฟล์ขึ้นเว็บ
 */
import { alphaBounds, canvasBlend, fitLong, isPsdFile } from "@/lib/psd-layers";
import { loadAgPsd } from "@/components/psd-splitter/read";
import { splitEyes } from "./anim";
import { flatPieces, isNormalBlend, type Piece, type PieceSet, type RawLayer } from "./psd-pieces";
import { defaultBones, guessBind } from "./rig";
import type { Pt, PuppetDoc, PuppetLayer } from "./types";

export const DOC_LONG = 2048;   // ด้านยาวของแผ่นงานหลังย่อ (พอสำหรับวิดีโอ 1920)
export type Srcs = Map<string, HTMLCanvasElement>;
let seq = 0;
export const newId = (p = "l") => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export function blank(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c;
}
const ctxOf = (c: HTMLCanvasElement) => { const x = c.getContext("2d", { willReadFrequently: true }); if (!x) throw new Error("no canvas"); return x; };
const pause = () => new Promise<void>((r) => setTimeout(r, 0));

type Got = { name: string; group: string | null; opacity: number; canvas: HTMLCanvasElement; left: number; top: number };
/** ตัดขอบใส · ว่างทั้งชั้น = null */
function trim(g: Got): Got | null {
  const { width: w, height: h } = g.canvas;
  const b = alphaBounds(ctxOf(g.canvas).getImageData(0, 0, w, h).data, w, h);
  if (!b) return null;
  if (b.w === w && b.h === h) return g;
  const c = blank(b.w, b.h); ctxOf(c).drawImage(g.canvas, -b.x, -b.y);
  return { ...g, canvas: c, left: g.left + b.x, top: g.top + b.y };
}

type AgRaw = RawLayer & { canvas?: HTMLCanvasElement; mask?: { canvas?: HTMLCanvasElement; left?: number; top?: number; defaultColor?: number; disabled?: boolean } };
export type PsdHead = { name: string; w: number; h: number; pieces: Piece<AgRaw>[] };

/** อ่านแค่โครงไฟล์ (เร็ว) → ให้ผู้ใช้เลือกชุดชั้นก่อนค่อยถอดรูป */
export async function readPsdHead(file: File): Promise<PsdHead> {
  const ag = await loadAgPsd();
  let psd: { width: number; height: number; children?: AgRaw[] };
  try { psd = ag.readPsd(await file.arrayBuffer(), { useRawData: true, useRawThumbnail: true, skipThumbnail: true, skipCompositeImageData: true }) as unknown as typeof psd; }
  catch (e) { throw new Error(`PSD: ${e instanceof Error ? e.message : String(e)}`); }
  return { name: file.name.replace(/\.[^.]+$/, ""), w: psd.width, h: psd.height, pieces: flatPieces(psd.children) };
}

/** ถอดรูปของชุดที่เลือก ทีละชั้น + ย่อ + รวม clipping mask / โหมดผสมสีลงชั้นข้างใต้ (ชิ้นที่ขยับจะพาเงาไปด้วย) */
export async function psdToLayers(head: PsdHead, set: PieceSet, onProgress?: (p: number) => void): Promise<{ w: number; h: number; got: Got[] }> {
  const ag = (await loadAgPsd()) as unknown as { decodeLayerPixels: (l: AgRaw) => void };
  const fit = fitLong(head.w, head.h, DOC_LONG), k = fit.k;
  const list = head.pieces.filter((p) => p.set === set);
  const got: (Got & { blend: string })[] = [];
  let base: (Got & { blend: string }) | null = null;   // ฐานของชั้นที่ clip
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (p.w * p.h > 268_000_000) throw new Error(`${p.name}: ${p.w}×${p.h}`);   // ใหญ่เกิน canvas ของเบราว์เซอร์
    const l: AgRaw = { ...p.layer };   // สำเนา: ตัวอ่านลบ rawData ทิ้งหลังถอด → เปลี่ยนชุดแล้วถอดใหม่ได้
    if (l.mask) l.mask = { ...l.mask };
    ag.decodeLayerPixels(l);
    onProgress?.((i + 1) / list.length);
    if (l.canvas) {
      const x0 = Math.floor(p.left * k), y0 = Math.floor(p.top * k), x1 = Math.ceil((p.left + p.w) * k), y1 = Math.ceil((p.top + p.h) * k);
      const c = blank(x1 - x0, y1 - y0), x = ctxOf(c);
      x.imageSmoothingQuality = "high";
      x.drawImage(l.canvas, p.left * k - x0, p.top * k - y0, p.w * k, p.h * k);
      l.canvas.width = 1;   // คืนหน่วยความจำของรูปเต็มทันที
      const m = l.mask;
      if (m?.canvas && !m.disabled) {
        const mc = blank(c.width, c.height), mx = ctxOf(mc), d = m.defaultColor ?? 255;
        mx.fillStyle = `rgb(${d},${d},${d})`; mx.fillRect(0, 0, mc.width, mc.height);
        mx.drawImage(m.canvas, (m.left ?? 0) * k - x0, (m.top ?? 0) * k - y0, m.canvas.width * k, m.canvas.height * k);
        const id = mx.getImageData(0, 0, mc.width, mc.height);
        for (let q = 0; q < id.data.length; q += 4) id.data[q + 3] = id.data[q];
        mx.putImageData(id, 0, 0); m.canvas.width = 1;
        x.globalCompositeOperation = "destination-in"; x.drawImage(mc, 0, 0);
      }
      const g = { name: p.name, group: p.group, opacity: p.opacity, canvas: c, left: x0, top: y0, blend: p.blend };
      if (p.clip && base) stamp(base, g, "source-atop");
      else {
        if (!p.clip) base = null;
        const t = trim(g);
        if (t) {
          const tb = { ...t, blend: p.blend };
          if (isNormalBlend(p.blend)) { got.push(tb); base = tb; }
          else for (const under of got) bake(under, tb);
        }
      }
    }
    await pause();
  }
  return { w: fit.w, h: fit.h, got };
}
function stamp(on: Got, g: Got, op: GlobalCompositeOperation) {
  const x = ctxOf(on.canvas); x.save(); x.globalAlpha = g.opacity; x.globalCompositeOperation = op;
  x.drawImage(g.canvas, g.left - on.left, g.top - on.top); x.restore();
}
/** เงา/แสงแบบ multiply, overlay ฯลฯ → ผสมลงชั้นข้างใต้ โดยไม่ล้นขอบชั้นนั้น */
function bake(on: Got, g: Got & { blend: string }) {
  if (g.left >= on.left + on.canvas.width || g.top >= on.top + on.canvas.height || g.left + g.canvas.width <= on.left || g.top + g.canvas.height <= on.top) return;
  const keep = blank(on.canvas.width, on.canvas.height); ctxOf(keep).drawImage(on.canvas, 0, 0);
  stamp(on, g, canvasBlend(g.blend));
  const x = ctxOf(on.canvas); x.save(); x.globalCompositeOperation = "destination-in"; x.drawImage(keep, 0, 0); x.restore();
}

/** PNG/WebP หลายไฟล์ = ไฟล์ละชั้น (ไฟล์แรก = ล่างสุด · วางซ้อนมุมซ้ายบน แบบส่งออกจากโปรแกรมวาด) */
export async function imagesToLayers(files: File[]): Promise<{ w: number; h: number; got: Got[] }> {
  const bmps = await Promise.all(files.map(async (f) => ({ f, b: await createImageBitmap(f) })));
  const W = Math.max(...bmps.map((x) => x.b.width)), H = Math.max(...bmps.map((x) => x.b.height)), fit = fitLong(W, H, DOC_LONG);
  const got = bmps.map(({ f, b }) => {
    const c = blank(b.width * fit.k, b.height * fit.k), x = ctxOf(c); x.imageSmoothingQuality = "high"; x.drawImage(b, 0, 0, c.width, c.height); b.close();
    return trim({ name: f.name.replace(/\.[^.]+$/, ""), group: null, opacity: 1, canvas: c, left: 0, top: 0 });
  }).filter((g): g is Got => !!g);
  return { w: fit.w, h: fit.h, got };
}
export const isDrawing = (f: File) => isPsdFile(f) || /^image\/(png|webp|jpeg)$/.test(f.type);

/** ชั้นที่ถอดแล้ว → งานใหม่พร้อมกระดูกตั้งต้น · ชั้นพื้นทึบเต็มแผ่นถูกซ่อนไว้ให้ */
export function buildDoc(r: { w: number; h: number; got: Got[] }): { doc: PuppetDoc; srcs: Srcs } {
  const srcs: Srcs = new Map();
  const isBg = (g: Got) => {
    if (r.got.length < 2 || g.canvas.width < r.w * 0.97 || g.canvas.height < r.h * 0.97) return false;
    const x = ctxOf(g.canvas), a = (px: number, py: number) => x.getImageData(px, py, 1, 1).data[3] > 250;
    return a(1, 1) && a(g.canvas.width - 2, 1) && a(1, g.canvas.height - 2) && a(g.canvas.width - 2, g.canvas.height - 2);
  };
  const flags = r.got.map(isBg), fg = r.got.filter((_, i) => !flags[i]);
  const x0 = Math.min(...fg.map((g) => g.left)), y0 = Math.min(...fg.map((g) => g.top));
  const box = { x: x0, y: y0, w: Math.max(...fg.map((g) => g.left + g.canvas.width)) - x0, h: Math.max(...fg.map((g) => g.top + g.canvas.height)) - y0 };
  const bones = defaultBones(box);
  const layers: PuppetLayer[] = r.got.map((g, i) => {
    const src = newId("s"); srcs.set(src, g.canvas);
    const at = { left: g.left, top: g.top, w: g.canvas.width, h: g.canvas.height };
    const bind = flags[i] ? { bones: [], role: "none" as const } : guessBind({ name: g.name, ...at }, bones);
    return { id: newId("l"), name: g.name, src, ...at, opacity: g.opacity, hidden: flags[i] || undefined, ...bind };
  });
  const doc: PuppetDoc = { v: 1, w: r.w, h: r.h, layers, bones, dur: 2, speed: 1, tracks: {}, faces: [], autoSway: true, autoBlink: true, eyes: [] };
  return { doc: { ...doc, eyes: findEyes(doc.layers, srcs) }, srcs };
}

/** หาตำแหน่งตาแต่ละข้างจากชั้นที่ตั้งเป็นตา */
export function findEyes(layers: readonly PuppetLayer[], srcs: Srcs): PuppetDoc["eyes"] {
  const ls = layers.filter((l) => l.role === "eye" && !l.face && !l.hidden && srcs.has(l.src)); if (!ls.length) return [];
  const x0 = Math.min(...ls.map((l) => l.left)), x1 = Math.max(...ls.map((l) => l.left + l.w)), y0 = Math.min(...ls.map((l) => l.top)), y1 = Math.max(...ls.map((l) => l.top + l.h));
  const c = blank(x1 - x0, y1 - y0), x = ctxOf(c); ls.forEach((l) => x.drawImage(srcs.get(l.src)!, l.left - x0, l.top - y0));
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const cols = Array.from({ length: c.width }, (_, i) => { for (let j = 0; j < c.height; j++) if (d[(j * c.width + i) * 4 + 3] > 60) return true; return false; });
  return splitEyes(cols).map(([a, b]) => {
    let t = c.height, m = -1;
    for (let j = 0; j < c.height; j++) for (let i = a; i <= b; i++) if (d[(j * c.width + i) * 4 + 3] > 60) { t = Math.min(t, j); m = j; break; }
    return { x: x0 + (a + b) / 2, y: y0 + (t + m) / 2, w: b - a + 1, h: m - t + 1 };
  });
}

/** ตัวอ่านความทึบของชั้น (จำผลต่อรูป) — ใช้กับ checkPuppet */
export function alphaReader(layers: readonly PuppetLayer[], srcs: Srcs) {
  const data = new Map<string, ImageData>(), by = new Map(layers.map((l) => [l.id, l]));
  return (id: string, x: number, y: number) => {
    const l = by.get(id), c = l && srcs.get(l.src); if (!l || !c) return 0;
    const px = Math.floor(x - l.left), py = Math.floor(y - l.top); if (px < 0 || py < 0 || px >= c.width || py >= c.height) return 0;
    let im = data.get(l.src); if (!im) { im = ctxOf(c).getImageData(0, 0, c.width, c.height); data.set(l.src, im); }
    return (im.data[(py * c.width + px) * 4 + 3] / 255) * l.opacity;
  };
}

/** ชิ้นส่วนใหญ่โปร่งแสง (ปัดแก้ม แสง เงา) → ตัดแล้วเติมใต้จะซ้อนเข้มเป็นวง */
function isGlaze(c: HTMLCanvasElement) {
  const d = ctxOf(c).getImageData(0, 0, c.width, c.height).data; let soft = 0, solid = 0;
  for (let i = 3; i < d.length; i += 16) { if (d[i] > 215) solid++; else if (d[i] > 6) soft++; }
  return soft > solid;
}
/** เติมรูที่เจาะด้วยสีรอบ ๆ ไล่เข้าหากัน (ผิวใต้ตา/ปาก) · รอบรูโปร่งใส = ปล่อยโปร่งใส (เช่น ชั้นตาดำล้วน) */
function fillHole(rest: HTMLCanvasElement, pts: Pt[]) {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), m = 6, x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, w = Math.max(...xs) + m - x0, h = Math.max(...ys) + m - y0;
  const k = Math.min(1, 80 / Math.max(w, h)), W = Math.max(3, Math.round(w * k)), H = Math.max(3, Math.round(h * k)), s = blank(W, H), x = ctxOf(s);
  const line = (c: CanvasRenderingContext2D, ox: number, oy: number, q: number) => { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo((p.x - ox) * q, (p.y - oy) * q) : c.moveTo((p.x - ox) * q, (p.y - oy) * q))); c.closePath(); };
  line(x, x0, y0, k); x.fill(); x.lineWidth = 2; x.stroke();
  const mask = x.getImageData(0, 0, W, H).data, hole: number[] = []; for (let i = 0; i < W * H; i++) if (mask[i * 4 + 3] > 8) hole.push(i);
  x.clearRect(0, 0, W, H); x.imageSmoothingQuality = "high"; x.drawImage(rest, -x0 * k, -y0 * k, rest.width * k, rest.height * k);
  const im = x.getImageData(0, 0, W, H), v = new Float32Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { const a = im.data[i * 4 + 3] / 255; for (let c = 0; c < 3; c++) v[i * 4 + c] = im.data[i * 4 + c] * a; v[i * 4 + 3] = a; }
  const inHole = new Set(hole), edge = [...new Set(hole.flatMap((i) => [i - 1, i + 1, i - W, i + W]))].filter((j) => j >= 0 && j < W * H && !inHole.has(j));
  if (!edge.length) return;
  // ขอบที่เข้มกว่ากลาง ๆ (ขนตา เส้นผม) ไม่เอามาผสม → สีที่เติมเป็นผิวจริง
  const lum = (j: number) => v[j * 4 + 3] < 0.9 ? 0 : v[j * 4] * 0.3 + v[j * 4 + 1] * 0.59 + v[j * 4 + 2] * 0.11, mid = edge.map(lum).sort((a, b) => a - b)[edge.length >> 1], good = edge.filter((j) => lum(j) >= mid);
  const n = good.length, sum = [0, 1, 2, 3].map((c) => good.reduce((a, j) => a + v[j * 4 + c], 0));
  if (mid > 0) for (const j of edge) if (lum(j) > 0 && lum(j) < mid * 0.93) for (let c = 0; c < 4; c++) v[j * 4 + c] = sum[c] / n;
  for (const i of hole) for (let c = 0; c < 4; c++) v[i * 4 + c] = sum[c] / n;   // เริ่มจากสีเฉลี่ยรอบรู แล้วเกลี่ยเข้าหาขอบ
  for (let r = 0; r < 300; r++) for (const i of hole) {
    const X = i % W, Y = (i / W) | 0, L = X ? i - 1 : i, R = X < W - 1 ? i + 1 : i, U = Y ? i - W : i, D = Y < H - 1 ? i + W : i;
    for (let c = 0; c < 4; c++) v[i * 4 + c] = (v[L * 4 + c] + v[R * 4 + c] + v[U * 4 + c] + v[D * 4 + c]) / 4;
  }
  for (const i of hole) { const a = v[i * 4 + 3]; for (let c = 0; c < 3; c++) im.data[i * 4 + c] = a > 0.004 ? v[i * 4 + c] / a : 0; im.data[i * 4 + 3] = a * 255; }
  x.putImageData(im, 0, 0);
  const y = ctxOf(rest); y.save(); y.imageSmoothingQuality = "high"; line(y, 0, 0, 1); y.clip(); y.globalCompositeOperation = "destination-over"; y.drawImage(s, x0, y0, w, h); y.restore();
}

/**
 * ✂️ ตัดชิ้นด้วยเส้นล้อม: ส่วนในเส้นของชั้นที่เลือก → ชั้นใหม่ (อยู่เหนือชั้นเดิม 1 ขั้น) ผูกกระดูก bones
 *   keep = จุดข้อต่อที่ให้ "เหลือเนื้อไว้ข้างใต้" และตามแนวตัด (กันเห็นรูตอนยกแขน) · role ตา/ปาก = เติมสีผิวข้างใต้แทน · ไม่แก้รูปเดิม (สร้างรูปใหม่) → ย้อนกลับได้
 */
export function cutPieces(doc: PuppetDoc, srcs: Srcs, ids: ReadonlySet<string>, poly: Pt[], bones: string[], name: string, keep: { x: number; y: number; r: number } | null, role: PuppetLayer["role"] = "none"): { doc: PuppetDoc; newIds: string[] } {
  const layers: PuppetLayer[] = [], newIds: string[] = [];
  const path = (x: CanvasRenderingContext2D, l: PuppetLayer) => { x.beginPath(); poly.forEach((p, i) => (i ? x.lineTo(p.x - l.left, p.y - l.top) : x.moveTo(p.x - l.left, p.y - l.top))); x.closePath(); };
  for (const l of doc.layers) {
    const c = ids.has(l.id) && !l.locked ? srcs.get(l.src) : undefined;
    if (!c) { layers.push(l); continue; }
    const cut = blank(l.w, l.h), x = ctxOf(cut);
    path(x, l); x.fillStyle = "#000"; x.fill(); x.lineWidth = 3; x.lineJoin = "round"; x.stroke();   // ชิ้นใหม่กว้างกว่ารอยเจาะ 1.5px → ไม่เห็นเส้นรอยตัด
    x.globalCompositeOperation = "source-in"; x.drawImage(c, 0, 0);
    const got = trim({ name: l.name, group: null, opacity: 1, canvas: cut, left: l.left, top: l.top });
    if (!got || (role !== "none" && isGlaze(got.canvas))) { layers.push(l); continue; }   // แก้มแดง/แสงเงาโปร่งแสง = อยู่กับหน้าตามเดิม
    const rest = blank(l.w, l.h), y = ctxOf(rest);
    y.drawImage(c, 0, 0); y.globalCompositeOperation = "destination-out"; path(y, l); y.fill();
    if (role !== "none") fillHole(rest, poly.map((p) => ({ x: p.x - l.left, y: p.y - l.top })));   // ตา/ปาก: ใต้ชิ้น = ผิว ไม่ใช่รู
    if (keep) {   // เหลือเนื้อเดิมตามแนวตัด เฉพาะตรงที่ภาพต่อเนื่องออกไปนอกเส้น (ปลายนิ้วไม่ทิ้งเงา) → ชิ้นขยับแล้วไม่เห็นรอยแยก
      const d = Math.max(4, doc.h * 0.025), m = blank(l.w, l.h), z = ctxOf(m);
      path(z, l); z.save(); z.clip();
      for (const q of [0.5, 1]) for (let a = 0; a < 16; a++) z.drawImage(rest, Math.cos((a * Math.PI) / 8) * d * q, Math.sin((a * Math.PI) / 8) * d * q);
      z.restore(); z.globalCompositeOperation = "source-in"; z.drawImage(c, 0, 0);
      y.globalCompositeOperation = "destination-over"; y.drawImage(m, 0, 0);
    }
    if (keep) { y.globalCompositeOperation = "destination-over"; y.beginPath(); y.arc(keep.x - l.left, keep.y - l.top, keep.r, 0, Math.PI * 2); y.clip(); y.drawImage(c, 0, 0); }
    const left = trim({ name: l.name, group: null, opacity: 1, canvas: rest, left: l.left, top: l.top });
    if (left) { const s = newId("s"); srcs.set(s, left.canvas); layers.push({ ...l, src: s, left: left.left, top: left.top, w: left.canvas.width, h: left.canvas.height }); }
    const s2 = newId("s"), id = newId("l"); srcs.set(s2, got.canvas); newIds.push(id);
    layers.push({ ...l, id, name: `${name} · ${l.name}`, src: s2, left: got.left, top: got.top, w: got.canvas.width, h: got.canvas.height, bones, role, face: null });
  }
  return { doc: { ...doc, layers }, newIds };
}
