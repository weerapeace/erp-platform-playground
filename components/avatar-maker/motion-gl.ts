/**
 * ตัวขยับจิบิ 2D: เตรียมภาพ (ครั้งเดียวต่อหน้าตา) + ดัดตาข่ายด้วย WebGL ผืนเดียวใช้ร่วมกันทั้งหน้า + นาฬิกากลาง
 *   โหลดแบบ dynamic จาก motion.tsx เท่านั้น · ทำงานเฉพาะตัวที่เห็นบนจอ · แท็บถูกซ่อน = หยุด
 *   ไม่ใช้ PuppetGL (lib/puppet2d): ตัวนั้นต้องแยกชั้น/วางกระดูกต่อตัวละคร และไม่มียืด/ยุบ/หายใจ · GIF ใช้ตัวเขียนกลางร่วมกัน
 */
import { AVATAR_H as H, AVATAR_W as W, type AvatarConfig, type AvatarExtraPart } from "@/lib/avatar-parts";
import { MOTION_CLIP, MOTION_PAD as PAD, POSE_FACE, deform, motionAt, type Body, type MotionAct, type MotionFace, type MotionFrame } from "@/lib/avatar-motion";
import { drawFx } from "./motion-fx";
import { avatarDrawId, drawAvatar, drawCached } from "./render";

type Part = MotionFace;
export type Rig = { cfg: AvatarConfig; extra: AvatarExtraPart[]; k: number; img: Partial<Record<Part, HTMLCanvasElement>>; ask: Partial<Record<Part, Promise<void>>> };

/* ── เตรียมภาพ: ต่อคิวทีละภาพ เว้นจังหวะให้หน้าจอไม่กระตุก ── */
let queue: Promise<unknown> = Promise.resolve();
const breathe = () => new Promise<void>((r) => (typeof requestIdleCallback === "function" ? requestIdleCallback(() => r(), { timeout: 400 }) : setTimeout(r, 8)));
function need(r: Rig, p: Part): Promise<void> {
  if (r.ask[p]) return r.ask[p];
  // ภาพปกติวาดไว้แล้วโดย AvatarView → ไม่ต้องต่อคิว
  const job = p === "open" ? make(r, p) : (queue = queue.then(async () => { await breathe(); await make(r, p); }).catch(() => {}));
  return (r.ask[p] = (job as Promise<void>).catch(() => { delete r.ask[p]; /* รูปโหลดไม่ได้ = ใช้ภาพที่มี */ }));
}
async function make(r: Rig, p: Part): Promise<void> {
    const c = r.cfg, face = p === "open" ? c : { ...c, ...(p === "shut" ? { eyes: "happy" } : POSE_FACE[p]) };
    // หน้าปกติ = ภาพเดียวกับ AvatarView (ไม่วาดซ้ำ)
    const full = p === "open" ? await drawCached(avatarDrawId(c, r.extra), c, r.extra) : document.createElement("canvas");
    if (p !== "open") await drawAvatar(full, face, r.extra);
    const o = document.createElement("canvas"); o.width = Math.round(W * r.k); o.height = Math.round(H * r.k);
    const x = o.getContext("2d")!; x.imageSmoothingQuality = "high"; x.drawImage(full, 0, 0, o.width, o.height);
    r.img[p] = o;
}
const PARTS: Partial<Record<MotionAct, Part[]>> = { jump: ["joy"], dance: ["joy"], mad: ["mad"], cry: ["cry"], shy: ["shy"], shock: ["shock"] };
export async function prepare(r: Rig, act: MotionAct) { await Promise.all((["open", ...(act === "idle" ? (r.k > 0.35 ? ["shut"] : []) /* ตัวเล็กมองไม่เห็นกะพริบตา — ผังคนเยอะไม่ต้องเตรียมภาพเพิ่ม */ : PARTS[act] ?? [])] as Part[]).map((p) => need(r, p))); }

const rigs = new Map<string, Rig>();
/** width = ความกว้างจริงบนจอ (px) — ตัวเล็กเก็บภาพเล็ก ประหยัดหน่วยความจำ */
export function rigOf(cfg: AvatarConfig, extra: AvatarExtraPart[], width: number): Rig {
  const k = Math.min(1, Math.max(0.2, Math.ceil((width / W) * 10) / 10));
  const ids = new Set(Object.values(cfg)), key = JSON.stringify([{ ...cfg, pose: "", bg: "" }, extra.filter((e) => ids.has(e.id)), k]);
  let r = rigs.get(key);
  if (r) rigs.delete(key); else r = { cfg, extra, k, img: {}, ask: {} };
  rigs.set(key, r); if (rigs.size > 160) rigs.delete(rigs.keys().next().value as string);
  return r;
}

/* ── ดัดรูปบนตาข่าย ── */
const NX = 18, NY = 31, GW = W + PAD * 2, GH = H + PAD * 2;
export const MOTION_W = GW, MOTION_H = GH;
type Gpu = { cv: HTMLCanvasElement; gl: WebGLRenderingContext; tex: WeakMap<HTMLCanvasElement, WebGLTexture>; n: number; v: Float32Array };
let G: Gpu | null = null, noGpu = false;
function gpu(): Gpu | null {
  if (G || noGpu) return G;
  const cv = document.createElement("canvas"); cv.width = GW; cv.height = GH;
  const gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true });
  if (!gl) { noGpu = true; return null; }
  cv.addEventListener("webglcontextlost", () => { G = null; });   // เฟรมต่อไปสร้างผืนใหม่เอง
  const p = gl.createProgram()!;
  for (const [t, s] of [[gl.VERTEX_SHADER, `attribute vec2 p;attribute vec2 u;varying vec2 v;void main(){v=u;gl_Position=vec4((p.x+${PAD}.)/${GW}.*2.-1.,1.-(p.y+${PAD}.)/${GH}.*2.,0.,1.);}`],
    [gl.FRAGMENT_SHADER, "precision mediump float;varying vec2 v;uniform sampler2D t;void main(){gl_FragColor=texture2D(t,v);}"]] as const) { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { noGpu = true; return null; }
  gl.useProgram(p);
  const idx: number[] = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  for (const [n, o] of [["p", 0], ["u", 8]] as const) { const l = gl.getAttribLocation(p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 16, o); }
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
  return (G = { cv, gl, tex: new WeakMap(), n: idx.length, v: new Float32Array((NX + 1) * (NY + 1) * 4) });
}
/** วาดรูป 1 ใบที่ดัดแล้วลง x เต็มผืน */
function warp(x: CanvasRenderingContext2D, src: HTMLCanvasElement, b: Body, w: number, h: number) {
  const g = gpu(); if (!g) { x.drawImage(src, (PAD / GW) * w, (PAD / GH) * h, (W / GW) * w, (H / GH) * h); return; }
  const { gl, cv, v } = g, gw = Math.min(GW, w), gh = Math.min(GH, h); let k = 0;
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { const u = i / NX, q = j / NY, [a, c] = deform(u * W, q * H, b); v[k++] = a; v[k++] = c; v[k++] = u; v[k++] = q; }
  gl.viewport(0, GH - gh, gw, gh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  let t = g.tex.get(src);
  if (t) gl.bindTexture(gl.TEXTURE_2D, t);
  else {
    t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    for (const [a, c] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, a, c);
    g.tex.set(src, t);
  }
  gl.bufferData(gl.ARRAY_BUFFER, v, gl.DYNAMIC_DRAW); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0);
  x.drawImage(cv, 0, 0, gw, gh, 0, 0, w, h);
}
/** วาด 1 เฟรม · คืน false = ภาพยังไม่พร้อม */
export function paint(out: HTMLCanvasElement, r: Rig, m: MotionFrame, bg?: string): boolean {
  const base = r.img.open; if (!base) return false;
  const x = out.getContext("2d")!, w = out.width, h = out.height, k = w / GW;
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  x.imageSmoothingQuality = "high";
  warp(x, r.img[m.face] ?? base, m.body, w, h);
  if (m.fx) { x.setTransform(k, 0, 0, k, 0, 0); drawFx(x, m, r.cfg.facc === "mask" || r.cfg.facc.startsWith("u-")); x.setTransform(1, 0, 0, 1, 0, 0); }
  return true;
}

/* ── นาฬิกากลาง: requestAnimationFrame ตัวเดียวทั้งหน้า ── */
export type Actor = { out: HTMLCanvasElement; rig: Rig; act: MotionAct; seed: number; from: number; once: { act: MotionAct; from: number } | null; seen: boolean; /** เล่นวนไม่พัก */ loop?: boolean; onReady?: () => void };
const actors = new Set<Actor>();
let raf = 0, last = 0, cost = 0;
function tick(now: number) {
  raf = 0;
  const live = [...actors].filter((a) => a.seen); if (!live.length || document.hidden) return;
  raf = requestAnimationFrame(tick);
  // หลายสิบตัว = 30 ภาพ/วิ พอ · เครื่องช้า = ลดภาพ/วิ ให้งานวาดกินเวลาไม่เกินราว 1 ใน 4
  if (now - last < Math.min(200, Math.max(live.length > 24 ? 31 : 0, cost * 4 - 4))) return;
  const t0 = performance.now();
  last = now;
  const t = now / 1000;
  for (const a of live) {
    let act = a.act, at = t - a.from;
    if (a.once && t - a.once.from < MOTION_CLIP[a.once.act].dur) { act = a.once.act; at = t - a.once.from; }
    else { if (a.once) { a.once = null; a.from = t + 1; at = -1; } const c = MOTION_CLIP[act], len = c.dur + (a.loop ? 0.4 : c.rest); if (at >= 0) at %= len; }
    if (paint(a.out, a.rig, motionAt(act, t, at, a.seed)) && a.onReady) { a.onReady(); a.onReady = undefined; }
  }
  cost = cost * 0.9 + (performance.now() - t0) * 0.1;
}
export const wake = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(tick); };
let bound = false;
export function join(a: Actor): () => void {
  if (!bound) { bound = true; document.addEventListener("visibilitychange", wake); }
  actors.add(a); wake(); return () => { actors.delete(a); };
}
export function playOnce(a: Actor, act: MotionAct) { if (a.once) return; void prepare(a.rig, act).then(() => { a.once = { act, from: performance.now() / 1000 }; wake(); }); }

/** GIF 1 รอบท่า พื้นสีของตัวละคร */
export async function avatarGif(cfg: AvatarConfig, extra: AvatarExtraPart[], act: MotionAct, onProgress?: (p: number) => void): Promise<Blob> {
  const { encodeGif } = await import("@/lib/promo-video/gif");
  const r = rigOf(cfg, extra, W); await prepare(r, "idle"); await prepare(r, act);
  if (!r.img.open) throw new Error("no image");
  const w = 310, h = Math.round((w * GH) / GW), c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d", { willReadFrequently: true });
  const dur = MOTION_CLIP[act].dur;
  return encodeGif(w, h, dur, 15, (t) => { paint(c, r, motionAt(act, t, t, 0, dur), cfg.bg); return c.getContext("2d")!.getImageData(0, 0, w, h).data; }, { onProgress });
}
