/**
 * 🪙 ตัววาดสไตล์โลหะ + ลายโลหะ + แสงประกาย (รายชื่อ/สี/ไฟล์ PSD อยู่ที่ lib/studio-lettering-styles.ts)
 *   หลักการ: หน้ากากคำ → ระยะจากขอบ = ความนูน → ทิศของผิว → แสง + ภาพผิวจริงที่บิดตามความนูน → ไล่สีโลหะ
 *   ภาพผิว 4 แบบและลาย 4 ชิ้น อยู่ที่ public/studio/metal (ชุดเดียวกับไฟล์ PSD) ต้อง loadMetal() ก่อนวาด
 */
import { at, both, cx2, dark as warm, light, mix, mk, put, rand, rgb, rr, spark, stack, type Art, type C, type L } from "./lettering-base";

// ─── ภาพผิว ───
type Tex = { d: Uint8ClampedArray; w: number; h: number };
type TexKey = "foil" | "brush" | "leaf" | "plate";
const tex: Partial<Record<TexKey, Tex>> = {};
let orna: HTMLImageElement | null = null, loading: Promise<boolean> | null = null;
const pic = (n: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(n)); i.src = `/studio/metal/${n}.webp`; });
/** โหลดภาพผิวครั้งเดียว · false = โหลดไม่ครบ ห้ามออกไฟล์ */
export function loadMetal(): Promise<boolean> {
  loading ??= (async () => {
    try {
      const keys: TexKey[] = ["foil", "brush", "leaf", "plate"], [o, ...im] = await Promise.all([pic("ornaments"), ...keys.map(pic)]);
      im.forEach((i, n) => { const c = mk(i.width, i.height), g = cx2(c); g.drawImage(i, 0, 0); const s = g.getImageData(0, 0, c.width, c.height).data, d = new Uint8ClampedArray(c.width * c.height); for (let k = 0; k < d.length; k++) d[k] = s[k * 4]; tex[keys[n]] = { d, w: c.width, h: c.height }; });
      orna = o; return true;
    } catch { loading = null; return false; }
  })();
  return loading;
}

// ─── สีโลหะ ───
/** เงา: สีจืด (เงิน) = เงาเทากลาง ไม่อมแดง */
const dark = (h: string, k: number) => { const c = rgb(h); return Math.max(...c) - Math.min(...c) < 24 ? mix(h, "#08090b", k) : warm(h, k); };
const ramps = new Map<string, Uint8ClampedArray>();
/** ความสว่าง 0–255 → สีโลหะ (เงามืด → สีหลัก → ไฮไลต์เกือบขาว) */
function rampOf(m: string): Uint8ClampedArray {
  const had = ramps.get(m); if (had) return had;
  const s: [number, string][] = [[0, dark(m, 0.9)], [0.3, dark(m, 0.52)], [0.56, m], [0.8, light(m, 0.55)], [1, light(m, 0.96)]], o = new Uint8ClampedArray(768);
  for (let i = 0; i < 256; i++) { const v = i / 255, n = Math.max(1, s.findIndex(([p]) => p >= v)), [p0, a] = s[n - 1], [p1, b] = s[n], k = (v - p0) / (p1 - p0), x = rgb(a), y = rgb(b); for (let j = 0; j < 3; j++) o[i * 3 + j] = x[j] + (y[j] - x[j]) * k; }
  ramps.set(m, o); return o;
}
/** ไล่เงาแถบโลหะ */
const sheen = (c: C, u: number, h: number, m: string) => { const g = c.createLinearGradient(-u / 2, -h / 2, u / 2, h / 2); [dark(m, 0.3), light(m, 0.3), dark(m, 0.1), light(m, 0.62), dark(m, 0.22)].forEach((v, i) => g.addColorStop([0, 0.3, 0.5, 0.68, 1][i], v)); return g; };

// ─── ผิวนูน ───
/** ระยะจากขอบหมึก (พิกเซล) — Felzenszwalb 2 รอบ เร็วเท่าจำนวนพิกเซล */
function inside(a: Uint8ClampedArray, w: number, h: number): Float32Array {
  const INF = 1e9, o = new Float32Array(w * h), n = Math.max(w, h), f = new Float32Array(n), v = new Int32Array(n), z = new Float32Array(n + 1);
  const pass = (q: number, off: number, step: number) => {
    for (let i = 0; i < q; i++) f[i] = o[off + i * step];
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let i = 1; i < q; i++) { let s = (f[i] + i * i - f[v[k]] - v[k] * v[k]) / (2 * i - 2 * v[k]); while (k > 0 && s <= z[k]) { k--; s = (f[i] + i * i - f[v[k]] - v[k] * v[k]) / (2 * i - 2 * v[k]); } k++; v[k] = i; z[k] = s; z[k + 1] = INF; }
    k = 0; for (let i = 0; i < q; i++) { while (z[k + 1] < i) k++; const e = i - v[k]; o[off + i * step] = e * e + f[v[k]]; }
  };
  for (let i = 0; i < o.length; i++) o[i] = a[i * 4 + 3] > 127 ? 1e7 : 0;
  for (let x = 0; x < w; x++) pass(h, x, w); for (let y = 0; y < h; y++) pass(w, y * w, 1);
  for (let i = 0; i < o.length; i++) o[i] = Math.sqrt(o[i]);
  return o;
}
function soften(a: Float32Array, w: number, h: number, r: number) {
  const b = new Float32Array(a.length), run = (s: Float32Array, d: Float32Array, n: number, lines: number, step: number, next: number) => { for (let j = 0; j < lines; j++) { const o = j * next; let sum = 0; for (let i = -r; i <= r; i++) sum += s[o + Math.max(0, Math.min(n - 1, i)) * step]; for (let i = 0; i < n; i++) { d[o + i * step] = sum / (2 * r + 1); sum += s[o + Math.min(n - 1, i + r + 1) * step] - s[o + Math.max(0, i - r) * step]; } } };
  for (let k = 0; k < 2; k++) { run(a, b, w, h, 1, w); run(b, a, h, w, w, 1); }
}
/** size = ความกว้างขอบนูน (ส่วนของ u) · dome = พองกลม · deep = แรงแสง · shine = ไฮไลต์ · bend = ผิวบิดตามความนูน · base = ความสว่างตั้งต้น · bands = เงาสะท้อนแบบโครเมียม */
type Skin = { tex: TexKey; size: number; dome?: boolean; deep: number; shine: number; bend: number; grain: number; base: number; bands?: number; zoom?: number };
/** วาดคำ/รูปด้วยผิวโลหะลงกลางผืน c · paint วาดหน้ากากสีดำรอบจุด 0,0 */
function metal(c: C, u: number, W: number, H: number, m: string, k: Skin, paint: (g: C) => void, shadow = 1) {
  const o = mk(W, H), g = cx2(o), w = o.width, h = o.height; g.translate(w / 2, h / 2); g.fillStyle = g.strokeStyle = "#000"; paint(g); g.setTransform(1, 0, 0, 1, 0, 0);
  const im = g.getImageData(0, 0, w, h), p = im.data, z = inside(p, w, h), size = Math.max(1.5, k.size * u), T = tex[k.tex], R = rampOf(m), q = (k.zoom ?? 1) * (T ? T.w / (u * 1.15) : 1);
  for (let i = 0; i < z.length; i++) { const t = Math.min(1, z[i] / size); z[i] = size * (k.dome ? Math.sqrt(1 - (1 - t) * (1 - t)) : t * t * (3 - 2 * t)); }
  soften(z, w, h, Math.max(1, Math.round(size * (k.dome ? 0.16 : 0.12))));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, j = i * 4; if (!p[j + 3]) continue;
    const dx = (z[y * w + Math.min(w - 1, x + 1)] - z[y * w + Math.max(0, x - 1)]) * k.deep, dy = (z[Math.min(h - 1, y + 1) * w + x] - z[Math.max(0, y - 1) * w + x]) * k.deep, n = 1 / Math.sqrt(dx * dx + dy * dy + 1), nx = -dx * n, ny = -dy * n;
    let v = k.base;
    if (T) { const tx = Math.abs(Math.round((x + nx * k.bend * u) * q)) % (T.w * 2), ty = Math.abs(Math.round((y + ny * k.bend * u) * q)) % (T.h * 2); v += (T.d[(ty < T.h ? ty : T.h * 2 - 1 - ty) * T.w + (tx < T.w ? tx : T.w * 2 - 1 - tx)] / 255 - 0.56) * k.grain; }
    // แสงจากบนซ้าย · ผิวเรียบ = สว่างเท่าเดิม
    const l = nx * -0.34 + ny * -0.66 + n * 0.67, s = Math.max(0, nx * -0.185 + ny * -0.36 + n * 0.914);
    v += (l - 0.67) * 0.62 + (Math.pow(s, 26) - Math.pow(0.914, 26)) * k.shine; if (k.bands) v += Math.sin((ny * 2.1 + nx * 0.9) * 4.2) * k.bands * (1 - n * 0.6);
    const e = Math.max(0, Math.min(255, Math.round(v * 255))) * 3; p[j] = R[e]; p[j + 1] = R[e + 1]; p[j + 2] = R[e + 2];
  }
  g.putImageData(im, 0, 0);
  c.save(); if (shadow) { c.shadowColor = "rgba(5,6,8,.62)"; c.shadowBlur = u * 0.012 * shadow; c.shadowOffsetX = u * 0.003 * shadow; c.shadowOffsetY = u * 0.007 * shadow; }
  c.drawImage(o, -w / 2, -h / 2); c.restore();
}
/** หน้ากากคำ · fat = เติมเนื้อให้เส้นบาง (พิกเซล) */
const words = (s: ReturnType<typeof stack>, fat = 0) => (g: C) => both(s, (o, y) => { put(g, o, 0, y, "#000"); if (fat) outline(g, o, y, fat, "#000"); });
const outline = (c: C, o: L, y: number, w: number, fill: string | CanvasGradient) => { c.font = o.f; c.lineJoin = c.lineCap = "round"; c.lineWidth = w; c.strokeStyle = fill; c.strokeText(o.t, ...at(o, 0, y)); };

const PUFF: Skin = { tex: "foil", size: 0.032, dome: true, deep: 0.72, shine: 1.15, bend: 0.1, grain: 0.75, base: 0.6, bands: 0.12 };
const FINE: Skin = { tex: "plate", size: 0.0085, deep: 1.05, shine: 0.8, bend: 0, grain: 0.3, base: 0.74 };
const LIQUID: Skin = { tex: "foil", size: 0.012, dome: true, deep: 0.85, shine: 1.2, bend: 0.03, grain: 0.35, base: 0.55, bands: 0.3 };
const LEAF: Skin = { tex: "leaf", size: 0.007, deep: 0.5, shine: 0.4, bend: 0, grain: 1.1, base: 0.5, zoom: 0.9 };
const BRUSH: Skin = { tex: "brush", size: 0.011, deep: 0.62, shine: 0.6, bend: 0, grain: 1, base: 0.6 };
const SLAB: Skin = { ...BRUSH, size: 0.006 };
const SLANT: Skin = { tex: "foil", size: 0.015, dome: true, deep: 0.8, shine: 1, bend: 0.05, grain: 0.8, base: 0.58, bands: 0.18 };

const heavy = (u: number, a: string, b: string, w = 0.96) => stack(a, b, "heavy", "heavy", u * w, u * 0.25, u * 0.34, u * 0.035);
const fine = (u: number, a: string, b: string, w: number, gap = 0.01) => stack(a, b, "fine", "fine", u * w, u * 0.24, u * 0.28, u * gap, u * w * 0.78);
/** ขอบป้ายรอบคำ ถมรูตรงกลางให้เต็มเสมอ (คำห่างกันจะได้ไม่เป็นโพรง) */
function blob(c: C, W: number, H: number, s: ReturnType<typeof stack>, w: number, fill: string | CanvasGradient) {
  const o = mk(W, H), g = cx2(o), n = o.width, h = o.height; g.translate(n / 2, h / 2); both(s, (l, y) => outline(g, l, y, w, "#000")); g.setTransform(1, 0, 0, 1, 0, 0);
  const im = g.getImageData(0, 0, n, h), p = im.data, out = new Uint8Array(n * h), q = new Int32Array(n * h); let t = 0;
  const go = (i: number) => { if (!out[i] && p[i * 4 + 3] < 128) { out[i] = 1; q[t++] = i; } };
  for (let x = 0; x < n; x++) { go(x); go((h - 1) * n + x); } for (let y = 0; y < h; y++) { go(y * n); go(y * n + n - 1); }
  for (let k = 0; k < t; k++) { const i = q[k], x = i % n; if (x) go(i - 1); if (x < n - 1) go(i + 1); if (i >= n) go(i - n); if (i < n * (h - 1)) go(i + n); }
  // รู = จุดใสที่น้ำจากขอบไปไม่ถึง · ขอบรูที่ใสครึ่งเดียวถมด้วย
  for (let i = 0; i < out.length; i++) { const a = p[i * 4 + 3]; if (a < 255 && !out[i] && !(out[i - 1] || out[i + 1] || out[i - n] || out[i + n])) p[i * 4 + 3] = 255; }
  g.putImageData(im, 0, 0); g.globalCompositeOperation = "source-in"; g.translate(n / 2, h / 2); g.fillStyle = fill; g.fillRect(-n / 2, -h / 2, n, h);
  c.drawImage(o, -n / 2, -h / 2);
}
/** แผ่นโลหะขัดรองคำ + ตัวหนังสือกดลึก/เจาะทะลุ */
const slab = (c: C, u: number, a: string, b: string, m: string, through: boolean) => {
  const s = heavy(u, a, b, 0.84), w = Math.max(s.B.w, s.A?.w ?? 0) + u * 0.13, h = s.T + u * 0.12, o = mk(w, h), g = cx2(o), fill = (d: C, col: string, x = 0, y = 0) => both(s, (l, ly) => put(d, l, x, y + ly, col));
  metal(c, u, w * 1.04, h * 1.06, m, SLAB, (d) => { rr(d, -w / 2, -h / 2, w, h, u * 0.03); d.fill(); });
  if (through) { c.globalCompositeOperation = "destination-out"; fill(c, "rgba(0,0,0,.72)"); c.globalCompositeOperation = "source-over"; }
  // เงาด้านในของรอยกด: เงาของ "แผ่นที่เจาะคำออก" ตกลงในรู
  g.translate(w / 2, h / 2); g.fillStyle = "#000"; g.fillRect(-w / 2, -h / 2, w, h); g.globalCompositeOperation = "destination-out"; fill(g, "#000");
  const k = mk(w, h), d = cx2(k); d.translate(w / 2, h / 2); d.shadowColor = `rgba(0,0,0,${through ? 0.95 : 0.8})`; d.shadowBlur = u * (through ? 0.022 : 0.012); d.shadowOffsetX = u * 0.005; d.shadowOffsetY = u * (through ? 0.013 : 0.008); d.drawImage(o, -w / 2, -h / 2); d.shadowColor = "transparent"; d.globalCompositeOperation = "destination-out"; d.drawImage(o, -w / 2, -h / 2);
  // ขอบล่างรับแสง วาดก่อนแล้วทับด้วยพื้นรอย
  c.save(); c.globalCompositeOperation = "source-atop"; fill(c, light(m, 0.85), u * 0.0022, u * 0.0036); c.restore();
  if (through) { c.globalCompositeOperation = "destination-out"; fill(c, "rgba(0,0,0,.8)"); c.globalCompositeOperation = "source-over"; fill(c, "rgba(14,12,14,.66)"); }
  else metal(c, u, w, h, dark(m, 0.46), { ...BRUSH, deep: 0, shine: 0 }, (x) => fill(x, "#000"), 0);
  c.drawImage(k, -w / 2, -h / 2);
};

export const METAL: Record<string, Art> = {
  foil(c, u, a, b, m) { const s = heavy(u, a, b); both(s, (o, y) => outline(c, o, y, u * 0.005, dark(m, 0.85))); metal(c, u, u * 1.06, s.T + u * 0.1, m, PUFF, words(s), 1.5); },
  plate(c, u, a, b, m) {
    const s = fine(u, a, b, 0.76, 0.035), w = u * 0.98, h = Math.max(u * 0.4, s.T + u * 0.19), x = w / 2 - u * 0.032, y = h / 2 - u * 0.032;
    metal(c, u, w * 1.03, h * 1.04, m, { tex: "plate", size: 0.008, deep: 0.55, shine: 0.5, bend: 0, grain: 0.95, base: 0.58 }, (g) => { rr(g, -w / 2, -h / 2, w, h, u * 0.032); g.fill(); }, 1.4);
    const dots = (g: C) => { for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.beginPath(); g.arc(i * x, j * y, u * 0.009, 0, 7); g.fill(); } };
    metal(c, u, w, h, m, FINE, (g) => { words(s, u * 0.0045)(g); dots(g); }, 1.3);
  },
  diecut(c, u, a, b, m) {
    const s = fine(u, a, b, 0.86, 0.015), h = s.T + u * 0.2, face = sheen(c, u, h, m);
    c.save(); c.shadowColor = "rgba(0,0,0,.6)"; c.shadowBlur = u * 0.02; c.shadowOffsetY = u * 0.008; blob(c, u * 1.1, h, s, u * 0.118, dark(m, 0.5)); c.restore();
    for (const [w, f] of [[0.116, light(m, 0.8)], [0.108, face], [0.088, dark(m, 0.42)], [0.083, light(m, 0.55)], [0.079, face]] as const) blob(c, u * 1.1, h, s, u * w, f);
    metal(c, u, u * 1.05, h, m, { ...FINE, base: 0.8 }, words(s, u * 0.0045), 1.2);
  },
  liquid(c, u, a, b, m) { const s = fine(u, a, b, 0.96, 0.03); halo(c, u, s, light(m, 0.1), 0.05, 0.6); metal(c, u, u * 1.08, s.T + u * 0.16, m, LIQUID, words(s, u * 0.006), 0.8); },
  leaf(c, u, a, b, m) { const s = stack(a, b, "play", "play", u * 0.94, u * 0.26, u * 0.32, u * 0.02, u * 0.86); halo(c, u, s, light(m, 0.4), 0.035, 0.85); metal(c, u, u * 1.06, s.T + u * 0.12, m, LEAF, words(s), 0.5); },
  emboss(c, u, a, b, m) { const s = heavy(u, a, b); metal(c, u, u * 1.06, s.T + u * 0.1, m, BRUSH, words(s), 1.2); },
  deboss(c, u, a, b, m) { slab(c, u, a, b, m, false); },
  cutout(c, u, a, b, m) { slab(c, u, a, b, m, true); },
  slant(c, u, a, b, m) { const s = stack(a, b, "slant", "slant", u * 0.96, u * 0.25, u * 0.3, u * 0.04); metal(c, u, u * 1.06, s.T + u * 0.12, m, SLANT, words(s), 1.1); },
};
/** แสงเรืองรอบคำ */
function halo(c: C, u: number, s: ReturnType<typeof stack>, color: string, r: number, a: number) { c.save(); c.globalAlpha = a; c.shadowColor = color; for (const k of [1, 0.4]) { c.shadowBlur = u * r * k; words(s)(c); } c.restore(); }

// ─── ลายโลหะ ───
const TILE = 460, piece: Record<string, number> = { flower: 0, star: 1, dots: 2, vine: 3 };
const stamp = (g: C, k: string, x: number, y: number, z: number, r = 0, fx = 1, fy = 1) => { if (!orna) return; g.save(); g.translate(x, y); g.rotate(r); g.scale(fx, fy); g.drawImage(orna, piece[k] * TILE, 0, TILE, TILE, -z / 2, -z / 2, z, z); g.restore(); };
/** ลายรอบกรอบคำ w×h · unit = ขนาดอ้างอิง */
function pattern(g: C, key: string, w: number, h: number, unit: number) {
  const x = w / 2, y = h / 2;
  if (key === "m-flower") { stamp(g, "flower", x * 1.0, y + unit * 0.13, unit * 0.62, 0.3); stamp(g, "flower", -x * 1.0, -y - unit * 0.1, unit * 0.5, -0.4); }
  else if (key === "m-star") for (const [k, a, b, z, r] of [["star", 1, 0.95, 0.34, 0.15], ["star", -1, -1, 0.3, -0.2], ["dots", 1, -1, 0.3, 0.2], ["dots", -1, 1, 0.28, -0.1], ["star", -0.55, 1.25, 0.15, 0.3], ["star", 0.5, -1.3, 0.16, -0.3]] as const) stamp(g, k, a * (x + unit * 0.06), b * (y + unit * 0.05), unit * z, r);
  else if (key === "m-vine") { const z = unit * 0.72, q = z * 0.4 - unit * 0.14; stamp(g, "vine", -x + q, -y + q, z); stamp(g, "vine", x - q, y - q, z, 0, -1, -1); }
  else { const X = x * 1.16 + unit * 0.1, Y = y * 1.3 + unit * 0.13; for (let i = 0; i < 24; i++) { const t = (i * Math.PI) / 12, big = i === 6 || i === 18; spark(g, Math.cos(t) * X, Math.sin(t) * Y, unit * (big ? 0.11 : 0.05)); } }
}
export function withMetalDecor(art: HTMLCanvasElement, key: string, m: string): HTMLCanvasElement {
  const unit = Math.min(art.width, art.height * 2.2) * 0.62, o = mk(art.width * 1.2 + unit * 1.1, art.height * 1.35 + unit * 1.1), c = cx2(o); c.translate(o.width / 2, o.height / 2);
  metal(c, art.width, o.width, o.height, m, { ...LIQUID, size: 0.005, tex: "foil", bands: 0.15, grain: 0.3, base: 0.62 }, (g) => pattern(g, key, art.width, art.height, unit), 0.9);
  c.drawImage(art, -art.width / 2, -art.height / 2); return o;
}
/** ปุ่มเลือกลาย (รูปเล็ก) */
export async function drawMetalIcon(out: HTMLCanvasElement, key: string) {
  if (!(await loadMetal())) return;
  const c = cx2(out), z = out.width; c.translate(z / 2, z / 2);
  metal(c, z * 1.4, z, z, "#8d9197", { ...LIQUID, size: 0.02, bands: 0, grain: 0.2, base: 0.5 }, (g) => { if (key === "m-ring") for (let i = 0; i < 10; i++) { const t = (i * Math.PI) / 5; spark(g, Math.cos(t) * z * 0.36, Math.sin(t) * z * 0.36, z * (i % 5 ? 0.085 : 0.12)); } else stamp(g, key.slice(2), 0, 0, z * 0.95); }, 0.5);
}

// ─── แสงประกาย ───
/** จุดวิบวับเกาะขอบตัวหนังสือ 3 จุด · art = ตัวหนังสือล้วน (หาขอบ) · base = ภาพที่ใส่ลายแล้ว (จุดกลางเดียวกัน) */
export function withGlow(base: HTMLCanvasElement, art: HTMLCanvasElement): HTMLCanvasElement {
  const w = art.width, h = art.height, d = cx2(art).getImageData(0, 0, w, h).data, r = Math.min(w, h * 2) * 0.24, o = mk(Math.max(base.width, w + r), Math.max(base.height, h + r)), c = cx2(o), R = rand(5);
  c.translate(o.width / 2, o.height / 2); c.drawImage(base, -base.width / 2, -base.height / 2);
  const top = (fx: number, up: boolean) => { for (let s = 0; s < w * 0.2; s++) { const x = Math.round(fx * w) + (s % 2 ? s : -s); if (x < 0 || x >= w) continue; for (let i = 0; i < h; i++) { const y = up ? i : h - 1 - i; if (d[(y * w + x) * 4 + 3] > 200) return [x - w / 2, y - h / 2]; } } return [0, 0]; };
  for (const [[x, y], z] of [[top(0.16, true), 1], [top(0.9, true), 0.72], [top(0.68, false), 0.55]] as const) {
    c.save(); c.translate(x, y); c.rotate((R() - 0.5) * 0.12);
    const q = r * z, g = c.createRadialGradient(0, 0, 0, 0, 0, q * 0.26); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.16, "rgba(255,252,240,.95)"); g.addColorStop(0.4, "rgba(255,240,212,.32)"); g.addColorStop(1, "rgba(255,236,204,0)"); c.fillStyle = g; c.beginPath(); c.arc(0, 0, q * 0.26, 0, 7); c.fill();
    for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); const t = c.createLinearGradient(0, 0, q * (i % 2 ? 1 : 0.8), 0); t.addColorStop(0, "rgba(255,253,246,1)"); t.addColorStop(0.35, "rgba(255,248,232,.7)"); t.addColorStop(1, "rgba(255,248,232,0)"); c.fillStyle = t; c.beginPath(); c.moveTo(0, -q * 0.016); c.lineTo(q, 0); c.lineTo(0, q * 0.016); c.fill(); }
    c.restore();
  }
  return o;
}
