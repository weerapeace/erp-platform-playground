"use client";
/**
 * สตูดิโอขยับรูปวาด — ส่งออก: วิดีโอ · GIF · รูปนิ่ง PNG · แผ่นภาพขยับพื้นใส (เข้าสตูดิโอวิดีโอโปรโมท)
 *   วาดด้วย PuppetGL ตัวเดียวกับบนจอ · อัด/เขียนไฟล์ด้วยของกลาง recordCanvas + encodeGif
 */
import { encodeGif } from "@/lib/promo-video/gif";
import { recordCanvas } from "@/lib/promo-video/media";
import { tr } from "@/lib/lang";
import { headTop, sayAt } from "./anim";
import { PuppetGL, type View } from "./gl";
import { blank, type Srcs } from "./images";
import { fitBlob } from "./store";
import { alphaBounds } from "@/lib/psd-layers";
import { POSES, presetTracks } from "./poses";
import { REST } from "./rig";
import { FACES, type PuppetDoc } from "./types";

export type OutSize = "9:16" | "4:5" | "1:1" | "16:9" | "fit";
export const OUT_SIZES: OutSize[] = ["9:16", "4:5", "1:1", "16:9", "fit"];
const PX: Record<Exclude<OutSize, "fit">, [number, number]> = { "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080], "16:9": [1920, 1080] };
export type OutOpts = { size: OutSize; bg: string | null; loops: number; onProgress?: (p: number) => void; signal?: AbortSignal };
type Box = { x: number; y: number; w: number; h: number };

/** เวลาที่ใช้วัดกรอบ: ถี่พอจะไม่พลาดจังหวะยกแขน/กระโดด */
export const motionTimes = (dur: number) => { const n = Math.max(24, Math.min(180, Math.ceil(dur * 8))); return Array.from({ length: n }, (_, i) => (dur * i) / n); };
/** กรอบที่ตัวละครไปถึงจริง ณ เวลาที่ให้ (วาดเล็ก ๆ แล้ววัด) · ไม่มีภาพ = null */
export function frameBox(doc: PuppetDoc, srcs: Srcs, times: number[]): Box | null {
  const pad = 0.6, W = doc.w * (1 + pad * 2), H = doc.h * (1 + pad * 2), k = 320 / Math.max(W, H);
  const c = blank(W * k, H * k), gl = new PuppetGL(c), flat = blank(c.width, c.height), x = flat.getContext("2d", { willReadFrequently: true })!;
  try {
    const v = { x: -doc.w * pad, y: -doc.h * pad, scale: k };
    for (const t of times) { gl.draw(doc, srcs, t, v); x.drawImage(c, 0, 0); }
    const b = alphaBounds(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    if (!b) return null;
    return { x: (b.x - 1) / k - doc.w * pad, y: (b.y - 1) / k - doc.h * pad, w: (b.w + 2) / k, h: (b.h + 2) / k };
  } finally { gl.dispose(); }
}
/** ตลอดรอบ → ยกแขนแล้วไม่ตกขอบ */
export const motionBox = (doc: PuppetDoc, srcs: Srcs): Box => frameBox(doc, srcs, motionTimes(doc.dur)) ?? { x: 0, y: 0, w: doc.w, h: doc.h };
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
function plan(doc: PuppetDoc, srcs: Srcs, size: OutSize, maxSide?: number): { W: number; H: number; view: View } {
  const b = motionBox(doc, srcs), m = 0.05;
  if (doc.says?.length) { const up = b.h * 0.17; b.y -= up; b.h += up; }   // ที่ว่างให้กล่องคำพูด
  let [W, H] = size === "fit" ? (() => { const k = Math.min(1920 / b.h, 1920 / b.w, 1.5); return [b.w * k * (1 + m * 2), b.h * k * (1 + m * 2)]; })() : PX[size];
  if (maxSide) { const k = Math.min(1, maxSide / Math.max(W, H)); W *= k; H *= k; }
  W = even(W); H = even(H);
  const scale = Math.min((W * (1 - m * 2)) / b.w, (H * (1 - m * 2)) / b.h);
  const vy = size === "fit" ? b.y + b.h / 2 - H / 2 / scale : b.y + b.h - (H * (1 - m)) / scale;   // ยืนชิดขอบล่าง
  return { W, H, view: { x: b.x + b.w / 2 - W / 2 / scale, y: vy, scale } };
}
const words = (s: string) => { try { return [...new Intl.Segmenter("th", { granularity: "word" }).segment(s)].map((q) => q.segment); } catch { return s.split(/(?<= )/); } };
/** กล่องคำพูดเหนือหัว */
function bubble(x: CanvasRenderingContext2D, doc: PuppetDoc, t: number, p: { W: number; H: number; view: View }) {
  const s = sayAt(doc.says, t, doc.dur); if (!s) return;
  const at = headTop(doc, t), fs = Math.round(Math.min(p.W, p.H) * 0.042), lh = fs * 1.45, max = p.W * 0.76, lines = [""];
  x.save(); x.font = `600 ${fs}px "Noto Sans Thai","Sarabun",system-ui,sans-serif`; x.textAlign = "center"; x.textBaseline = "middle";
  for (const w of words(tr(s.th || s.en, s.en || s.th))) { const l = lines.at(-1)!; if (l && x.measureText(l + w).width > max) lines.push(w.trimStart()); else lines[lines.length - 1] = l + w; }
  const w = Math.max(...lines.map((l) => x.measureText(l).width)) + fs * 1.6, h = lines.length * lh + fs * 0.9, hx = (at.x - p.view.x) * p.view.scale, hy = (at.y - p.view.y) * p.view.scale;
  const cx = Math.max(w / 2 + 6, Math.min(p.W - w / 2 - 6, hx)), top = Math.max(6, hy - h - fs), tail = Math.max(cx - w / 2 + fs, Math.min(cx + w / 2 - fs, hx));
  x.shadowColor = "rgba(0,0,0,.18)"; x.shadowBlur = fs * 0.4; x.fillStyle = "#fff"; x.beginPath(); x.roundRect(cx - w / 2, top, w, h, fs * 0.8); x.moveTo(tail - fs * 0.45, top + h - 1); x.lineTo(tail, top + h + fs * 0.6); x.lineTo(tail + fs * 0.45, top + h - 1); x.closePath(); x.fill();
  x.shadowColor = "transparent"; x.fillStyle = "#1f2937"; lines.forEach((l, i) => x.fillText(l, cx, top + fs * 0.45 + lh * (i + 0.5))); x.restore();
}
/** ผืนวาด: พื้นหลัง + ตัวละคร · t = วินาทีของไฟล์ (คิดความเร็วแล้ว) */
function painter(doc: PuppetDoc, srcs: Srcs, p: ReturnType<typeof plan>, bg: string | null) {
  const c = blank(p.W, p.H), gl = new PuppetGL(c), out = blank(p.W, p.H), x = out.getContext("2d", { willReadFrequently: false })!;
  const draw = (t: number) => { gl.draw(doc, srcs, (t * doc.speed) % doc.dur, p.view); x.clearRect(0, 0, p.W, p.H); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, p.W, p.H); } x.drawImage(c, 0, 0); bubble(x, doc, (t * doc.speed) % doc.dur, p); };
  return { out, draw, end: () => gl.dispose() };
}
export const outLength = (doc: Pick<PuppetDoc, "dur" | "speed">, loops: number) => (doc.dur / doc.speed) * loops;

export async function exportVideo(doc: PuppetDoc, srcs: Srcs, o: OutOpts) {
  const { voiceTrack } = await import("./voice"), sound = await voiceTrack(doc, o.loops), p = painter(doc, srcs, plan(doc, srcs, o.size), o.bg ?? "#ffffff");
  try { return await recordCanvas(p.out, outLength(doc, o.loops), p.draw, { fps: 30, bitrate: 8_000_000, onProgress: o.onProgress, signal: o.signal, audio: sound ? { buffer: sound, offset: 0, volume: 1, fade: 0.05 } : null }); } finally { p.end(); }
}
export async function exportGif(doc: PuppetDoc, srcs: Srcs, o: OutOpts) {
  const pl = plan(doc, srcs, o.size, 480), p = painter(doc, srcs, pl, o.bg ?? "#ffffff");
  const s = blank(pl.W, pl.H), x = s.getContext("2d", { willReadFrequently: true })!;
  try { return await encodeGif(pl.W, pl.H, outLength(doc, 1), 15, (t) => { p.draw(t); x.drawImage(p.out, 0, 0); return x.getImageData(0, 0, pl.W, pl.H).data; }, o); } finally { p.end(); }
}
const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), type, q));
/** รูปนิ่ง ณ เวลา t ของไทม์ไลน์ · bg = null → พื้นใส */
export async function exportStill(doc: PuppetDoc, srcs: Srcs, t: number, size: OutSize, bg: string | null): Promise<Blob> {
  const p = painter(doc, srcs, plan(doc, srcs, size), bg);
  try { p.draw(t / doc.speed); return await blobOf(p.out, "image/png"); } finally { p.end(); }
}
/** รูปย่อการ์ดงาน */
export function thumbOf(doc: PuppetDoc, srcs: Srcs): string {
  const c = blank(240, 240), gl = new PuppetGL(c);
  try {
    const s = 232 / Math.max(doc.w, doc.h); gl.draw(doc, srcs, 0, { x: doc.w / 2 - 120 / s, y: doc.h / 2 - 120 / s, scale: s });
    return c.toDataURL("image/webp", 0.8);
  } finally { gl.dispose(); }
}

/** ภาพบนการ์ดเลือก: ตัวละครจริงในแต่ละท่า + หน้าแต่ละแบบ (ใช้ WebGL ผืนเดียวแล้วคืน) */
export function cardShots(doc: PuppetDoc, srcs: Srcs): { poses: Record<string, string>; faces: Record<string, string> } {
  const c = blank(132, 168), gl = new PuppetGL(c), base: PuppetDoc = { ...doc, tracks: {}, faces: [], says: [], voice: null, autoBlink: false }, poses: Record<string, string> = {}, faces: Record<string, string> = {};
  try {
    const ls = doc.layers.filter((l) => !l.hidden && l.bones.length), use = ls.length ? ls : doc.layers, x0 = Math.min(...use.map((l) => l.left)), y0 = Math.min(...use.map((l) => l.top)), x1 = Math.max(...use.map((l) => l.left + l.w)), y1 = Math.max(...use.map((l) => l.top + l.h));
    const s = Math.min(132 / ((x1 - x0) * 1.35), 168 / ((y1 - y0) * 1.16)), v = { x: (x0 + x1) / 2 - 66 / s, y: y1 + (y1 - y0) * 0.03 - 168 / s, scale: s };
    for (const p of POSES) { const r = presetTracks(p.key, doc.bones); gl.draw({ ...base, tracks: r.tracks, dur: r.dur }, srcs, p.peak, v); poses[p.key] = c.toDataURL("image/webp", 0.8); }
    const h = doc.bones.find((b) => b.id === "head"), e = doc.eyes, span = e.length ? Math.max(...e.map((q) => q.x + q.w / 2)) - Math.min(...e.map((q) => q.x - q.w / 2)) : 0;
    c.width = 120; c.height = 96;
    const w = span ? span * (e.length > 1 ? 1.5 : 3) : h ? Math.hypot(h.tx - h.x, h.ty - h.y) * 0.8 : x1 - x0, cx = e.length ? e.reduce((a, q) => a + q.x, 0) / e.length : h ? (h.x + h.tx) / 2 : (x0 + x1) / 2, cy = e.length ? e.reduce((a, q) => a + q.y, 0) / e.length + w * 0.12 : h ? (h.y * 1.4 + h.ty * 0.6) / 2 : y0;
    for (const f of FACES) { gl.draw({ ...base, faces: [{ t: 0, face: f.key }] }, srcs, 0, { x: cx - w / 2, y: cy - w * 0.4, scale: 120 / w }, REST); faces[f.key] = c.toDataURL("image/webp", 0.85); }
    return { poses, faces };
  } finally { gl.dispose(); }
}
export type Sheet = { file: File; cols: number; n: number; fps: number; aspect: number };
/** ผังแผ่นภาพขยับ: 15 เฟรม/วิ ไม่เกิน 60 เฟรม · แผ่นไม่เกิน 4096px ต่อด้าน (pure) */
export function sheetPlan(sec: number, aspect: number): { n: number; fps: number; cols: number; cw: number; ch: number } {
  const n = Math.max(2, Math.min(60, Math.round(sec * 15))), fps = n / sec;
  let best = { cols: 1, ch: 0 };
  for (let cols = 1; cols <= n; cols++) { const rows = Math.ceil(n / cols), ch = Math.min(900, 4096 / rows, 4096 / cols / aspect); if (ch > best.ch + 0.01) best = { cols, ch }; }
  return { n, fps, cols: best.cols, cw: Math.max(2, Math.floor(best.ch * aspect)), ch: Math.max(2, Math.floor(best.ch)) };
}
export async function exportSheet(doc: PuppetDoc, srcs: Srcs, onProgress?: (p: number) => void): Promise<Sheet> {
  const b = motionBox(doc, srcs), sec = outLength(doc, 1), s = sheetPlan(sec, b.w / b.h);
  const c = blank(s.cw, s.ch), gl = new PuppetGL(c), sheet = blank(s.cw * s.cols, s.ch * Math.ceil(s.n / s.cols)), x = sheet.getContext("2d")!;
  try {
    for (let i = 0; i < s.n; i++) {
      gl.draw(doc, srcs, (doc.dur * i) / s.n, { x: b.x, y: b.y, scale: s.ch / b.h });
      x.drawImage(c, (i % s.cols) * s.cw, Math.floor(i / s.cols) * s.ch); onProgress?.((i + 1) / s.n);
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0));
    }
    const blob = await fitBlob(sheet, [0.92, 0.85, 0.7, 0.5]);   // เว็บรับได้ครั้งละ ~4.5 MB
    return { file: new File([blob], `puppet-sheet.${blob.type === "image/webp" ? "webp" : "png"}`, { type: blob.type }), cols: s.cols, n: s.n, fps: s.fps, aspect: s.cw / s.ch };
  } finally { gl.dispose(); }
}
