/**
 * 🧵 ลายผิววัสดุ (ของกลาง) — ใช้ที่: กระเป๋า 3D (bag-3d) · แต่งกระเป๋า (bag-look-3d) · แกะแบบจากใบจริง (bag-reverse) + รูปบนปุ่มเลือกวัสดุ
 *   2 ชนิด: วาดเองในเครื่อง (DEFS ได้ทันที) · ภาพผิวจริง (lib/surface-skins โหลดจาก public/surfaces → ระหว่างโหลดได้ null แล้วแจ้งผ่าน onSurface / useSurfaceVersion)
 *   แต่ละลาย = ความสูง 0..1 ในช่อง 256×256 ที่ต่อกันได้ไม่มีรอย → นูน (bump) + เงาในร่อง (shade คูณสีชิ้น)
 *   cm = ความกว้างจริงของ 1 ช่อง (ซม.) · ขยายจากของจริงเล็กน้อยให้เห็นลายบนจอ
 */
import { useSyncExternalStore } from "react";
import type { SurfaceKey } from "@/lib/fabric-lay";
import { skinFile, skinOf, type SkinKey } from "@/lib/surface-skins";

const N = 256;
type Def = { cm: number; /** ความสูงของลาย (ซม.) */ bump: number; /** ร่องเข้มลงเท่าไร 0..1 */ shade: number; h: (u: number, v: number) => number };

const TAU = Math.PI * 2;
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** สุ่มคงที่ (ลายเหมือนเดิมทุกครั้ง) */
const rnd = (x: number, y: number, s: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
/** ลายเม็ด: ระยะจากขอบเซลล์ (Worley F2−F1) · g = จำนวนเซลล์ต่อช่อง ต่อกันได้ */
const pebble = (g: number) => (u: number, v: number) => {
  const x = u * g, y = v * g, ix = Math.floor(x), iy = Math.floor(y);
  let a = 9, b = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = mod(ix + i, g), cy = mod(iy + j, g);
    const d = Math.hypot(ix + i + 0.15 + 0.7 * rnd(cx, cy, 1) - x, iy + j + 0.15 + 0.7 * rnd(cx, cy, 2) - y);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return Math.sqrt(Math.min(1, (b - a) / 0.45));
};
/** คลื่นนุ่มสุ่ม (ผิวเรียบแต่ไม่แบนสนิท) */
const soft = (g: number) => (u: number, v: number) => {
  const x = u * g, y = v * g, ix = Math.floor(x), iy = Math.floor(y), s = (t: number) => t * t * (3 - 2 * t), fx = s(x - ix), fy = s(y - iy);
  const q = (i: number, j: number) => rnd(mod(ix + i, g), mod(iy + j, g), 3);
  return (q(0, 0) * (1 - fx) + q(1, 0) * fx) * (1 - fy) + (q(0, 1) * (1 - fx) + q(1, 1) * fx) * fy;
};
/** ทอขัด: เส้นยืน/พุ่งสลับบนล่าง · n = เส้นต่อช่อง (เลขคู่) */
const weave = (n: number) => (u: number, v: number) => {
  const x = u * n, y = v * n, over = (Math.floor(x) + Math.floor(y)) % 2 === 0;
  const a = Math.sin(Math.PI * (x % 1)), b = Math.sin(Math.PI * (y % 1));
  return over ? a * (0.55 + 0.45 * b) : b * (0.55 + 0.45 * a);
};
const line = (p: number, w: number) => { const d = Math.abs(mod(p, 1) - 0.5) * 2; return Math.max(0, 1 - (1 - d) / w); };   // สันที่ขอบช่อง

/** ลายเพิ่มของกล่องซิปรอบ (ภาพพรีเมียม components/bag-look-3d · 2026-12-23) — ไม่ขึ้นในตัวเลือกของแอปวางผ้า */
export type SurfaceExtra = "croc" | "quilt" | "suede";
export type AnySurface = SurfaceKey | SurfaceExtra;

const DEFS: Record<Exclude<AnySurface, SkinKey>, Def | null> = {
  croc: { cm: 9, bump: 0.09, shade: 0.5, h: (() => { const p = pebble(7); return (u: number, v: number) => Math.pow(p(u, v), 0.7); })() },
  quilt: { cm: 7, bump: 0.28, shade: 0.4, h: (u, v) => Math.pow(Math.abs(Math.sin(Math.PI * (u + v) * 2) * Math.sin(Math.PI * (u - v) * 2)), 0.45) },
  suede: { cm: 4, bump: 0.03, shade: 0.3, h: (u, v) => rnd(Math.floor(u * 128), Math.floor(v * 128), 5) * 0.45 + soft(24)(u, v) * 0.55 },
  "leather-grain": { cm: 5, bump: 0.05, shade: 0.34, h: pebble(14) },
  "leather-smooth": { cm: 4, bump: 0.008, shade: 0.06, h: soft(32) },
  "canvas-coarse": { cm: 4, bump: 0.05, shade: 0.42, h: weave(16) },
  "canvas-fine": { cm: 4, bump: 0.025, shade: 0.3, h: weave(32) },
  "nylon-twill": { cm: 3, bump: 0.025, shade: 0.28, h: (u, v) => 0.5 + 0.5 * Math.sin(TAU * (12 * u + 12 * v)) },
  "nylon-ripstop": { cm: 3, bump: 0.03, shade: 0.24, h: (u, v) => Math.max(0.35 * weave(48)(u, v), line(u * 4, 0.16), line(v * 4, 0.16)) },
  "pu-smooth": null,
  "pu-cross": { cm: 3, bump: 0.035, shade: 0.3, h: (u, v) => Math.pow(Math.max(Math.abs(Math.sin(Math.PI * (9 * u + 9 * v))), Math.abs(Math.sin(Math.PI * (9 * u - 9 * v)))), 3) },
};

export type Surface = { bump: HTMLCanvasElement; shade: HTMLCanvasElement; cm: number; /** 1 ช่องสูงจริง (ซม.) */ cmH: number; height: number };

/* ── ภาพผิวจริง: โหลดครั้งเดียวต่อหน้า แล้วแจ้งคนที่ใช้อยู่ ── */
let version = 0;
const subs = new Set<() => void>(), files = new Map<string, HTMLImageElement | null>();
const tell = () => { version++; for (const f of [...subs]) f(); };
/** แจ้งเมื่อภาพผิวโหลดเสร็จ (วาดใหม่) · คืนตัวเลิกฟัง */
export const onSurface = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** ใช้ในหน้าจอ: วาดใหม่เองเมื่อภาพผิวพร้อม */
export const useSurfaceVersion = () => useSyncExternalStore(onSurface, () => version, () => 0);
function picture(src: string): HTMLImageElement | null {
  const hit = files.get(src); if (hit !== undefined) return hit;
  files.set(src, null); const im = new Image();
  im.onload = () => { files.set(src, im); tell(); }; im.onerror = () => { window.setTimeout(() => { if (!files.get(src)) files.delete(src); }, 8000); }; im.src = src;
  return null;
}
const blank = (n: number) => { const c = document.createElement("canvas"); c.width = c.height = n; return c; };
function skinSurface(key: SkinKey): Surface | null {
  const d = skinOf(key)!, im = picture(skinFile(key)); if (!im) return null;
  const n = im.naturalWidth, bump = blank(n), shade = blank(n), g = bump.getContext("2d")!, h = shade.getContext("2d")!; g.drawImage(im, 0, 0, n, n);
  const p = g.getImageData(0, 0, n, n); for (let i = 0; i < p.data.length; i += 4) p.data[i] = p.data[i + 1] = p.data[i + 2] = 255 * (1 - d.shade) + p.data[i] * d.shade * 1.15;
  h.putImageData(p, 0, 0); return { bump, shade, cm: d.cm, cmH: d.cmH, height: d.bump };
}
const cache = new Map<AnySurface, Surface | null>();
/** ลายผิวพร้อมใช้ · null = ผิวเรียบสนิท (PU เรียบเงา) หรือภาพผิวจริงที่ยังโหลดไม่เสร็จ */
export function surfaceOf(key: AnySurface): Surface | null {
  const hit = cache.get(key); if (hit !== undefined) return hit;
  if (skinOf(key)) { const s = skinSurface(key as SkinKey); if (s) cache.set(key, s); return s; }
  const d = DEFS[key as keyof typeof DEFS] ?? null;
  let out: Surface | null = null;
  if (d) {
    const mk = () => { const c = document.createElement("canvas"); c.width = N; c.height = N; return c; };
    const bump = mk(), shade = mk(), bx = bump.getContext("2d")!, sx = shade.getContext("2d")!;
    const bi = bx.createImageData(N, N), si = sx.createImageData(N, N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k += 4) {
      const h = Math.min(1, Math.max(0, d.h((x + 0.5) / N, (y + 0.5) / N)));
      const b = Math.round(h * 255), s = Math.round(255 * (1 - d.shade * (1 - h)));
      bi.data[k] = bi.data[k + 1] = bi.data[k + 2] = b; si.data[k] = si.data[k + 1] = si.data[k + 2] = s;
      bi.data[k + 3] = si.data[k + 3] = 255;
    }
    bx.putImageData(bi, 0, 0); sx.putImageData(si, 0, 0);
    out = { bump, shade, cm: d.cm, cmH: d.cm, height: d.bump };
  }
  cache.set(key, out);
  return out;
}

/** ตัวคูณ uv ของผิวชิ้นนี้ → 1 หน่วย = 1 ช่องลาย (ขนาดจริงเท่ากันทุกชิ้น) · uv ของโมเดล = 0..1 ต่อชิ้น จึงวัดจากระยะจริงบนผิว */
export function surfaceScale(pos: ArrayLike<number>, uv: ArrayLike<number>, idx: ArrayLike<number>, cm: number, cmH = cm): [number, number] {
  let su = 0, sv = 0, wt = 0;
  const step = Math.max(1, Math.floor(idx.length / 3 / 800)) * 3;   // สุ่มพอ ไม่ต้องทุกสามเหลี่ยม
  for (let t = 0; t + 2 < idx.length; t += step) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const e = (q: number, k: number) => pos[q * 3 + k] - pos[a * 3 + k];
    const u1 = uv[b * 2] - uv[a * 2], v1 = uv[b * 2 + 1] - uv[a * 2 + 1], u2 = uv[c * 2] - uv[a * 2], v2 = uv[c * 2 + 1] - uv[a * 2 + 1];
    const det = u1 * v2 - u2 * v1; if (Math.abs(det) < 1e-10) continue;
    const w = Math.abs(det);
    const du = Math.hypot(...[0, 1, 2].map((k) => (v2 * e(b, k) - v1 * e(c, k)) / det)), dv = Math.hypot(...[0, 1, 2].map((k) => (u1 * e(c, k) - u2 * e(b, k)) / det));
    if (!Number.isFinite(du) || !Number.isFinite(dv)) continue;
    su += du * w; sv += dv * w; wt += w;
  }
  return wt ? [su / wt / cm, sv / wt / cmH] : [1, 1];
}

const thumbs = new Map<string, string>();
/** รูปตัวอย่างลายผิว (ใช้เป็นพื้นหลังปุ่ม) ทาสีที่กำลังใช้ */
export function surfaceThumb(key: AnySurface, color: string, gloss: number): string {
  const id = `${key}|${color}`; const hit = thumbs.get(id); if (hit) return hit;
  const skin = skinOf(key), file = skin && skinFile(skin.key, true), pic = file ? picture(file) : null; if (file && !pic) return file;   // ยังโหลดอยู่ = โชว์ภาพเทาไปก่อน
  if (typeof document === "undefined") return ""; const c = document.createElement("canvas"); c.width = 160; c.height = 100;
  const x = c.getContext("2d")!; x.fillStyle = color; x.fillRect(0, 0, 160, 100);
  const s = pic ? { bump: pic, shade: pic } : surfaceOf(key);
  if (s) {
    // ดำสนิทมองไม่เห็นร่อง → เติมแสงบนสันเบา ๆ ก่อนลงเงา
    x.globalCompositeOperation = "screen"; x.globalAlpha = 0.16; x.drawImage(s.bump, 0, 0);
    x.globalCompositeOperation = "multiply"; x.globalAlpha = 1; x.drawImage(s.shade, 0, 0);
  }
  x.globalCompositeOperation = "source-over"; x.globalAlpha = 1;
  const g = x.createLinearGradient(0, 0, 160, 100), a = 0.08 + (gloss / 100) * 0.5;
  g.addColorStop(0.15, "rgba(255,255,255,0)"); g.addColorStop(0.35, `rgba(255,255,255,${a.toFixed(2)})`); g.addColorStop(0.55, "rgba(255,255,255,0)");
  x.fillStyle = g; x.fillRect(0, 0, 160, 100);
  const out = c.toDataURL("image/png");
  if (thumbs.size > 200) thumbs.clear();
  thumbs.set(id, out);
  return out;
}
