"use client";
/**
 * สตูดิโอขยับรูปวาด — ส่งออก: วิดีโอ · GIF · รูปนิ่ง PNG · แผ่นภาพขยับพื้นใส (เข้าสตูดิโอวิดีโอโปรโมท)
 *   วาดด้วย PuppetGL ตัวเดียวกับบนจอ · อัด/เขียนไฟล์ด้วยของกลาง recordCanvas + encodeGif
 */
import { encodeGif } from "@/lib/promo-video/gif";
import { recordCanvas } from "@/lib/promo-video/media";
import { PuppetGL, type View } from "./gl";
import { blank, type Srcs } from "./images";
import { alphaBounds } from "@/lib/psd-layers";
import type { PuppetDoc } from "./types";

export type OutSize = "9:16" | "4:5" | "1:1" | "16:9" | "fit";
export const OUT_SIZES: OutSize[] = ["9:16", "4:5", "1:1", "16:9", "fit"];
const PX: Record<Exclude<OutSize, "fit">, [number, number]> = { "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080], "16:9": [1920, 1080] };
export type OutOpts = { size: OutSize; bg: string | null; loops: number; onProgress?: (p: number) => void; signal?: AbortSignal };
type Box = { x: number; y: number; w: number; h: number };

/** กรอบที่ตัวละครไปถึงจริงตลอดรอบ (วาดเล็ก ๆ หลายเวลาแล้ววัด) → ยกแขนแล้วไม่ตกขอบ */
export function motionBox(doc: PuppetDoc, srcs: Srcs): Box {
  const pad = 0.6, W = doc.w * (1 + pad * 2), H = doc.h * (1 + pad * 2), k = 320 / Math.max(W, H);
  const c = blank(W * k, H * k), gl = new PuppetGL(c), flat = blank(c.width, c.height), x = flat.getContext("2d", { willReadFrequently: true })!;
  try {
    const n = 24, v = { x: -doc.w * pad, y: -doc.h * pad, scale: k };
    for (let i = 0; i < n; i++) { gl.draw(doc, srcs, (doc.dur * i) / n, v); x.drawImage(c, 0, 0); }
    const b = alphaBounds(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    if (!b) return { x: 0, y: 0, w: doc.w, h: doc.h };
    return { x: (b.x - 1) / k - doc.w * pad, y: (b.y - 1) / k - doc.h * pad, w: (b.w + 2) / k, h: (b.h + 2) / k };
  } finally { gl.dispose(); }
}
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
function plan(doc: PuppetDoc, srcs: Srcs, size: OutSize, maxSide?: number): { W: number; H: number; view: View } {
  const b = motionBox(doc, srcs), m = 0.05;
  let [W, H] = size === "fit" ? (() => { const k = Math.min(1920 / b.h, 1920 / b.w, 1.5); return [b.w * k * (1 + m * 2), b.h * k * (1 + m * 2)]; })() : PX[size];
  if (maxSide) { const k = Math.min(1, maxSide / Math.max(W, H)); W *= k; H *= k; }
  W = even(W); H = even(H);
  const scale = Math.min((W * (1 - m * 2)) / b.w, (H * (1 - m * 2)) / b.h);
  const vy = size === "fit" ? b.y + b.h / 2 - H / 2 / scale : b.y + b.h - (H * (1 - m)) / scale;   // ยืนชิดขอบล่าง
  return { W, H, view: { x: b.x + b.w / 2 - W / 2 / scale, y: vy, scale } };
}
/** ผืนวาด: พื้นหลัง + ตัวละคร · t = วินาทีของไฟล์ (คิดความเร็วแล้ว) */
function painter(doc: PuppetDoc, srcs: Srcs, p: ReturnType<typeof plan>, bg: string | null) {
  const c = blank(p.W, p.H), gl = new PuppetGL(c), out = blank(p.W, p.H), x = out.getContext("2d", { willReadFrequently: false })!;
  const draw = (t: number) => { gl.draw(doc, srcs, (t * doc.speed) % doc.dur, p.view); x.clearRect(0, 0, p.W, p.H); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, p.W, p.H); } x.drawImage(c, 0, 0); };
  return { out, draw, end: () => gl.dispose() };
}
export const outLength = (doc: Pick<PuppetDoc, "dur" | "speed">, loops: number) => (doc.dur / doc.speed) * loops;

export async function exportVideo(doc: PuppetDoc, srcs: Srcs, o: OutOpts) {
  const p = painter(doc, srcs, plan(doc, srcs, o.size), o.bg ?? "#ffffff");
  try { return await recordCanvas(p.out, outLength(doc, o.loops), p.draw, { fps: 30, bitrate: 8_000_000, onProgress: o.onProgress, signal: o.signal }); } finally { p.end(); }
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
    let blob = await blobOf(sheet, "image/webp", 0.92);
    if (blob.size > 9_500_000) blob = await blobOf(sheet, "image/webp", 0.7);
    return { file: new File([blob], `puppet-sheet.${blob.type === "image/webp" ? "webp" : "png"}`, { type: blob.type }), cols: s.cols, n: s.n, fps: s.fps, aspect: s.cw / s.ch };
  } finally { gl.dispose(); }
}
