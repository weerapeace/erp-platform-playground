/**
 * avatar-cut — ตัดชิ้นส่วนตัวละครอัตโนมัติจากรูปที่ ChatGPT วาด (ของกลาง components/avatar-maker)
 * ขั้นตอน: วางรูป AI ทับตัวเปล่าให้ตรงกัน (align+warp) → แยกเฉพาะส่วนที่เป็นชิ้นใหม่ตามหมวด → ครอปเป็นกรอบตัวละคร
 * ทุกอย่างเป็น pixel RGBA (ขั้นละ 4 ไบต์) ขนาด 1024×1536 · ไม่มี DOM · เทสต์ได้ใน node
 * ย้ายมาจากสคริปต์ต้นแบบ (extract/hat_ex/outfit_ex/eyes_ex/brows_ex/mouth_ex/face_acc)
 */
import type { AvatarCategory } from "@/lib/avatar-parts";

export const CUT_W = 1024, CUT_H = 1536;
/** กรอบที่ครอปจากภาพ 1024×1536 → ย่อเป็น 362×620 */
export const CUT_CROP = { left: 150, top: 100, width: 724, height: 1240 } as const;
type Px = Uint8ClampedArray | Uint8Array;
export type Align = { s: number; tx: number; ty: number };
const W = CUT_W, H = CUT_H, N = W * H;

function label(d: Px, i: number) {
  const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mn > 240) return 0; if (mx < 130) return 2; if (r - b > 22 && r > 200) return 1; if (mx - mn < 22) return 3; return 4;
}
function labels(src: Px, w: number, h: number) {
  const L = new Uint8Array(w * h), f = W / w;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) L[y * w + x] = label(src, (Math.floor(y * f) * W + Math.floor(x * f)) * 4);
  return L;
}
function score(Lb: Uint8Array, Ls: Uint8Array, w: number, h: number, s: number, tx: number, ty: number, y0: number) {
  let sc = 0; const cx = w / 2, cy = h / 2;
  for (let y = y0; y < h; y++) for (let x = 0; x < w; x++) {
    const lb = Lb[y * w + x]; if (lb === 0) continue;
    const sx = Math.round(s * (x - cx) + cx + tx), sy = Math.round(s * (y - cy) + cy + ty);
    if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
    const ls = Ls[sy * w + sx];
    if (ls === lb) sc++; else if (!(ls === 3 && lb !== 3)) sc--;
  }
  return sc;
}

/** หาว่ารูป AI ย่อ/ขยาย/เลื่อนไปเท่าไรเทียบตัวเปล่า (ค้นหยาบ→ละเอียด 3 ขั้น) · tx/ty เป็นพิกเซลของภาพ 1024 */
export function alignToBase(base: Px, img: Px): Align {
  const stage = (w: number, h: number, y0: number, ss: number[], cand: (s: number) => [number, number][]) => {
    const Lb = labels(base, w, h), Ls = labels(img, w, h);
    let best = { v: -Infinity, s: 1, tx: 0, ty: 0 };
    for (const s of ss) for (const [tx, ty] of cand(s)) { const v = score(Lb, Ls, w, h, s, tx, ty, y0); if (v > best.v) best = { v, s, tx, ty }; }
    return best;
  };
  const range = (a: number, b: number, st: number) => { const o: number[] = []; for (let v = a; v <= b + 1e-9; v += st) o.push(+v.toFixed(4)); return o; };
  const grid = (cx: number, cy: number, r: number) => { const o: [number, number][] = []; for (let dx = -r; dx <= r; dx++) for (let dy = -r; dy <= r; dy++) o.push([cx + dx, cy + dy]); return o; };
  const a = stage(64, 96, 45, range(0.86, 1.14, 0.02), () => grid(0, 0, 7));
  const b = stage(128, 192, 90, range(a.s - 0.02, a.s + 0.02, 0.005), () => grid(a.tx * 2, a.ty * 2, 3));
  const c = stage(256, 384, 180, range(b.s - 0.006, b.s + 0.006, 0.002), () => grid(b.tx * 2, b.ty * 2, 4));
  return { s: c.s, tx: c.tx * 4, ty: c.ty * 4 };
}

/** ขยับรูป AI ให้ทับตัวเปล่าพอดี (bilinear) · นอกภาพ = ขาว */
export function warpImage(img: Px, a: Align): Uint8ClampedArray {
  const out = new Uint8ClampedArray(N * 4).fill(255); const cx = W / 2, cy = H / 2;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = a.s * (x - cx) + cx + a.tx, sy = a.s * (y - cy) + cy + a.ty;
    const x0 = Math.floor(sx), y0 = Math.floor(sy);
    if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) continue;
    const fx = sx - x0, fy = sy - y0, o = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) {
      const p = (i: number, j: number) => img[(j * W + i) * 4 + c];
      out[o + c] = Math.round(p(x0, y0) * (1 - fx) * (1 - fy) + p(x0 + 1, y0) * fx * (1 - fy) + p(x0, y0 + 1) * (1 - fx) * fy + p(x0 + 1, y0 + 1) * fx * fy);
    }
  }
  return out;
}

function dilate(m: Uint8Array, r: number) {
  const o = new Uint8Array(N), t = new Uint8Array(N);
  for (let y = 0; y < H; y++) {
    let last = -1e9; for (let x = 0; x < W; x++) { if (m[y * W + x]) last = x; if (x - last <= r) t[y * W + x] = 1; }
    last = 1e9; for (let x = W - 1; x >= 0; x--) { if (m[y * W + x]) last = x; if (last - x <= r) t[y * W + x] = 1; }
  }
  for (let x = 0; x < W; x++) {
    let last = -1e9; for (let y = 0; y < H; y++) { if (t[y * W + x]) last = y; if (y - last <= r) o[y * W + x] = 1; }
    last = 1e9; for (let y = H - 1; y >= 0; y--) { if (t[y * W + x]) last = y; if (last - y <= r) o[y * W + x] = 1; }
  }
  return o;
}
/** เก็บเฉพาะก้อนที่ใหญ่ ≥ min พิกเซล */
function comps(m: Uint8Array, min: number) {
  const seen = new Uint8Array(N), out = new Uint8Array(N), st: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!m[i] || seen[i]) continue;
    const px: number[] = []; st.push(i); seen[i] = 1;
    while (st.length) {
      const p = st.pop()!; px.push(p); const x = p % W;
      if (x < W - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; st.push(p + 1); }
      if (x > 0 && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; st.push(p - 1); }
      if (p + W < N && m[p + W] && !seen[p + W]) { seen[p + W] = 1; st.push(p + W); }
      if (p - W >= 0 && m[p - W] && !seen[p - W]) { seen[p - W] = 1; st.push(p - W); }
    }
    if (px.length >= min) for (const p of px) out[p] = 1;
  }
  return out;
}
/** ถมรูในกล่อง: ไหลจากขอบกล่องเข้าไป ส่วนที่ไหลไม่ถึง = ข้างใน */
function fillInsideBox(k: Uint8Array, X0: number, X1: number, Y0: number, Y1: number) {
  const out = new Uint8Array(N), st: number[] = [];
  for (let x = X0; x < X1; x++) st.push(Y0 * W + x, (Y1 - 1) * W + x);
  for (let y = Y0; y < Y1; y++) st.push(y * W + X0, y * W + X1 - 1);
  while (st.length) {
    const p = st.pop()!; if (out[p] || k[p]) continue;
    const x = p % W, y = (p / W) | 0; if (x < X0 || x >= X1 || y < Y0 || y >= Y1) continue;
    out[p] = 1; st.push(p + 1, p - 1, p + W, p - W);
  }
  const ins = new Uint8Array(N);
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { const i = y * W + x; if (!out[i]) ins[i] = 1; }
  return ins;
}
const skin = (d: Px, i: number) => { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; return r > 215 && g > 165 && r - b > 8 && r - b < 75 && r - g < 60; };
const lum = (d: Px, i: number) => (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
const maxDiff = (a: Px, b: Px, i: number) => Math.max(Math.abs(a[i * 4] - b[i * 4]), Math.abs(a[i * 4 + 1] - b[i * 4 + 1]), Math.abs(a[i * 4 + 2] - b[i * 4 + 2]));

function cutHair(wp: Px, base: Px) {
  const core = new Uint8Array(N), chg = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const r = wp[i * 4], g = wp[i * 4 + 1], b = wp[i * 4 + 2];
    const d = Math.abs(r - base[i * 4]) + Math.abs(g - base[i * 4 + 1]) + Math.abs(b - base[i * 4 + 2]);
    chg[i] = d > 55 ? 1 : 0;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (chg[i] && mx - mn < 24 && mx < 249 && mn > 130) core[i] = 1;
  }
  const core2 = comps(core, 400), reg = dilate(core2, 6), m = new Uint8Array(N);
  for (let i = 0; i < N; i++) m[i] = (chg[i] && reg[i]) || core2[i] ? 1 : 0;
  const fill = dilate(core2, 2); for (let i = 0; i < N; i++) if (fill[i] && chg[i]) m[i] = 1;
  const dm = dilate(m, 4), inv = new Uint8Array(N); for (let i = 0; i < N; i++) inv[i] = dm[i] ? 0 : 1;
  const er = dilate(inv, 4); for (let i = 0; i < N; i++) if (!er[i]) m[i] = 1;
  { // ถมรูเล็กที่ไม่แตะขอบภาพ
    const seen = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (m[i] || seen[i]) continue;
      const st = [i], px: number[] = []; seen[i] = 1; let edge = false;
      while (st.length) {
        const p = st.pop()!; px.push(p); const x = p % W, y = (p / W) | 0;
        if (x === 0 || y === 0 || x === W - 1 || y === H - 1) edge = true;
        for (const q of [p + 1, p - 1, p + W, p - W]) { if (q < 0 || q >= N) continue; if (!m[q] && !seen[q]) { seen[q] = 1; st.push(q); } }
      }
      if (!edge && px.length < 20000) for (const p of px) m[p] = 1;
    }
  }
  for (let i = 0; i < N; i++) {
    if (!m[i]) continue;
    const br = base[i * 4], bg = base[i * 4 + 1], bb = base[i * 4 + 2], bmx = Math.max(br, bg, bb), bmn = Math.min(br, bg, bb), bl = (br + bg + bb) / 3;
    if (bmx - bmn < 22 && bl > 150 && bl < 238) { m[i] = 0; continue; }
    if (i >= W * 720 && bl < 240) { m[i] = 0; continue; }
    const r = wp[i * 4], g2 = wp[i * 4 + 1], b2 = wp[i * 4 + 2];
    if (r > 185 && r - b2 > 30 && g2 > 140 && r - g2 > 12) m[i] = 0;
  }
  const out = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) { out[i * 4] = wp[i * 4]; out[i * 4 + 1] = wp[i * 4 + 1]; out[i * 4 + 2] = wp[i * 4 + 2]; out[i * 4 + 3] = m[i] ? 255 : 0; }
  softenAlpha(out);
  return out;
}

function cutOutfit(wp: Px, keepSkin = false) {
  const isBg = (p: number) => wp[p * 4] > 226 && wp[p * 4 + 1] > 226 && wp[p * 4 + 2] > 226;
  const bg = new Uint8Array(N), st: number[] = [];
  for (let x = 0; x < W; x++) st.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y++) st.push(y * W, y * W + W - 1);
  while (st.length) {
    const p = st.pop()!; if (bg[p] || !isBg(p)) continue; bg[p] = 1; const x = p % W;
    if (x > 0) st.push(p - 1); if (x < W - 1) st.push(p + 1); if (p >= W) st.push(p - W); if (p < W * (H - 1)) st.push(p + W);
  }
  const m = new Uint8Array(N);
  for (let i = W * 712; i < N; i++) {
    if (bg[i]) continue;
    const r = wp[i * 4], g = wp[i * 4 + 1], b = wp[i * 4 + 2];
    if (keepSkin || !(r > 200 && r - b > 18 && g > 170 && r - g > 8)) m[i] = 1;   // ชุดแทนทั้งตัว = เก็บผิว (แขน/ขาในท่าใหม่) ไว้ด้วย
  }
  const m2 = comps(m, 300), out = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) { out[i * 4] = wp[i * 4]; out[i * 4 + 1] = wp[i * 4 + 1]; out[i * 4 + 2] = wp[i * 4 + 2]; out[i * 4 + 3] = m2[i] ? 255 : 0; }
  return out;
}

function cutHat(wp: Px, base: Px) {
  const X0 = 250, X1 = 780, Y0 = 200, Y1 = 590, m = new Uint8Array(N);
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
    const i = y * W + x; if (maxDiff(wp, base, i) < 26) continue;
    const r = wp[i * 4], g = wp[i * 4 + 1], b = wp[i * 4 + 2];
    if (r > 215 && g > 165 && r - b > 8 && r - b < 75 && r - g < 60 && !(Math.abs(r - g) < 12 && Math.abs(g - b) < 12)) continue;
    if (Math.min(r, g, b) > 246) continue;
    m[i] = 1;
  }
  const ins = fillInsideBox(comps(m, 1500), X0, X1, Y0, Y1), o = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) {
    if (!ins[i]) continue;
    const r = wp[i * 4], g = wp[i * 4 + 1], b = wp[i * 4 + 2];
    if ((r + g + b) / 3 < 95) { o[i * 4] = r; o[i * 4 + 1] = g; o[i * 4 + 2] = b; }
    else { const v = Math.round(0.3 * r + 0.59 * g + 0.11 * b); o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v; }   // เทา = เปลี่ยนสีได้
    o[i * 4 + 3] = 255;
  }
  return o;
}

function cutEyes(wp: Px, blank: Px) {
  const out = new Uint8ClampedArray(N * 4);
  for (let y = 550; y < 672; y++) for (let x = 330; x < 700; x++) {
    const i = y * W + x; if (skin(wp, i)) continue;
    const r = wp[i * 4], g = wp[i * 4 + 1], b = wp[i * 4 + 2];
    if (r > 225 && r >= g && g >= b - 3 && r - b >= 6) continue;
    const d = Math.abs(r - blank[i * 4]) + Math.abs(g - blank[i * 4 + 1]) + Math.abs(b - blank[i * 4 + 2]);
    if (d < 40) continue;
    out[i * 4] = r; out[i * 4 + 1] = g; out[i * 4 + 2] = b; out[i * 4 + 3] = 255;
  }
  return out;
}

function cutBrows(wp: Px, blank: Px) {
  let lb = 255;
  for (let y = 470; y < 570; y++) for (let x = 385; x < 640; x++) lb = Math.min(lb, lum(wp, y * W + x));
  const out = new Uint8ClampedArray(N * 4);
  for (let y = 470; y < 570; y++) for (let x = 352; x < 672; x++) {
    const i = y * W + x, r = wp[i * 4], b = wp[i * 4 + 2], ls = lum(blank, i);
    if (ls - lb <= 0) continue;
    const v = (ls - lum(wp, i)) / (ls - lb);
    if (v > 0.12 && !(r - b > 25 && r > 200)) { out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 128; out[i * 4 + 3] = Math.min(255, Math.round(v * 255)); }
  }
  return out;
}

/** แยกชั้นจากพื้นหลังด้วยการถอดสีพื้นออก (unmix) */
function unmixBox(wp: Px, ref: Px, X0: number, X1: number, Y0: number, Y1: number, minD: number, off: number, span: number, keep?: Uint8Array) {
  const out = new Uint8ClampedArray(N * 4);
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
    const i = y * W + x; if (keep && !keep[i]) continue;
    const d = maxDiff(wp, ref, i); if (d < minD && !(keep && keep[i] === 2)) continue;
    const a = keep && keep[i] === 2 ? 1 : Math.min(1, Math.max(0, (d - off) / span)); if (a <= 0) continue;
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round((wp[i * 4 + c] - (1 - a) * ref[i * 4 + c]) / a);
    out[i * 4 + 3] = Math.round(a * 255);
  }
  return out;
}

function cutFacc(wp: Px, base: Px, solid: boolean) {
  const X0 = 290, X1 = 740, Y0 = 568, Y1 = 725, m = new Uint8Array(N);
  for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
    const i = y * W + x; if (maxDiff(wp, base, i) < 30) continue;
    if (!solid && !skin(base, i) && !skin(wp, i) && y < 668) continue;   // แว่นเส้น: ไม่เอาขนตาเดิมที่ทับกัน
    m[i] = 1;
  }
  let k = comps(m, solid ? 400 : 150);
  if (solid) k = fillInsideBox(k, X0, X1, Y0, Y1);
  const kd = dilate(k, 1), keep = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (kd[i]) keep[i] = solid && k[i] ? 2 : 1;
  return unmixBox(wp, base, X0, X1, Y0, Y1, 0, 8, 60, keep);
}

/** อัลฟาขอบนุ่มขึ้นเล็กน้อย (กล่อง 3×3) */
function softenAlpha(o: Uint8ClampedArray) {
  const a = new Uint8Array(N); for (let i = 0; i < N; i++) a[i] = o[i * 4 + 3];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    const s = a[i] * 4 + (a[i - 1] + a[i + 1] + a[i - W] + a[i + W]) * 2 + a[i - W - 1] + a[i - W + 1] + a[i + W - 1] + a[i + W + 1];
    o[i * 4 + 3] = Math.round(s / 16);
  }
}

/** ของในมือ (แบบ A วาดบนตัว): เอาเฉพาะส่วนที่ต่างจากตัวเปล่าชัด ๆ ก้อนใหญ่ · ถมรูข้างใน */
function cutHeld(wp: Px, base: Px) {
  const m = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (maxDiff(wp, base, i) < 48) continue;
    const r = wp[i * 4], g = wp[i * 4 + 1], b = wp[i * 4 + 2];
    if (Math.min(r, g, b) > 240) continue;
    if (skin(wp, i)) continue;   // มือที่วาดใหม่ ไม่เอา
    m[i] = 1;
  }
  const k = dilate(comps(m, 600), 1), out = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) { out[i * 4] = wp[i * 4]; out[i * 4 + 1] = wp[i * 4 + 1]; out[i * 4 + 2] = wp[i * 4 + 2]; out[i * 4 + 3] = k[i] ? 255 : 0; }
  softenAlpha(out);
  return out;
}

export type CutOptions = { solid?: boolean; /** ชุดแทนทั้งตัว: เก็บผิวในรูปชุดไว้ */ fullBody?: boolean };
/**
 * ตัดชิ้นส่วนจากรูป AI ที่ warp แล้ว
 * base = ตัวเปล่าเดิม (มีตา/คิ้ว/ปากเดิม) · blank = ตัวเปล่าหน้าว่าง (ใช้กับ ตา/คิ้ว/ปาก)
 * คืนชั้น RGBA 1024×1536 (โปร่งใสนอกชิ้น)
 */
export function cutPart(cat: AvatarCategory, warped: Px, base: Px, blank: Px, opt: CutOptions = {}): Uint8ClampedArray {
  switch (cat) {
    case "hair": return cutHair(warped, base);
    case "outfit": return cutOutfit(warped, !!opt.fullBody);
    case "held": return cutHeld(warped, base);
    case "hat": return cutHat(warped, base);
    case "eyes": return cutEyes(warped, blank);
    case "brows": return cutBrows(warped, blank);
    case "mouth": return unmixBox(warped, blank, 440, 590, 610, 705, 14, 10, 70);
    case "facc": return cutFacc(warped, base, !!opt.solid);
  }
}

/** ครอปกรอบตัวละคร 724×1240 (ย่อเป็น 362×620 ต่อด้วย canvas) */
export function cropToAvatar(layer: Px): Uint8ClampedArray {
  const { left, top, width, height } = CUT_CROP, out = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) out.set(layer.subarray(((top + y) * W + left) * 4, ((top + y) * W + left + width) * 4), y * width * 4);
  return out;
}

// ── เก็บขอบหลังตัด (ตัวเก็บขอบ) ──────────────────────────────────────────────────────────
/**
 * ล้างคราบที่ขอบ: ไล่จากช่องโปร่งเข้าไปในเนื้อชิ้นไม่เกิน depth จุด ลบเฉพาะจุดที่ "ขาวซีด" · "สีเหมือนตัวเปล่าที่อยู่ใต้" (ผิวที่ติดมา) · "จางมาก"
 * เส้นขอบเข้ม/สีผมจริงจะหยุดการไล่เอง · mask = ทำเฉพาะในกรอบที่เลือก · dry = นับอย่างเดียวไม่แก้ · คืนจำนวนจุดที่ลบ
 */
export function cleanFringe(px: Uint8ClampedArray, w: number, h: number, opt: { base?: Uint8ClampedArray | null; mask?: Uint8Array | null; depth?: number; dry?: boolean } = {}): number {
  const depth = opt.depth ?? 6, base = opt.base ?? null, mask = opt.mask ?? null;
  const fringe = (p: number) => {
    if (mask && !mask[p]) return false;
    const i = p * 4, a = px[i + 3];
    if (a < 8) return false;
    if (a < 70) return true;
    const r = px[i], g = px[i + 1], b = px[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mn >= 228 && mx - mn <= 30) return true;
    if (base && base[i + 3] > 200 && Math.abs(r - base[i]) + Math.abs(g - base[i + 1]) + Math.abs(b - base[i + 2]) < 45) return true;
    return false;
  };
  const dist = new Uint8Array(w * h), q: number[] = [];
  const clear = (p: number) => px[p * 4 + 3] < 8;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; if (clear(p) || !fringe(p)) continue;
    if ((x > 0 && clear(p - 1)) || (x < w - 1 && clear(p + 1)) || (y > 0 && clear(p - w)) || (y < h - 1 && clear(p + w))) { dist[p] = 1; q.push(p); }
  }
  for (let k = 0; k < q.length; k++) {
    const p = q[k], d = dist[p]; if (d >= depth) continue;
    const x = p % w;
    for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
      if (n < 0 || n >= w * h || dist[n] || clear(n) || !fringe(n)) continue;
      dist[n] = d + 1; q.push(n);
    }
  }
  if (!opt.dry) for (const p of q) px[p * 4 + 3] = 0;
  return q.length;
}
/** คราบที่ขอบคิดเป็นกี่ % ของเนื้อชิ้น (ใช้เทียบผลตัด A/B) */
export function fringePercent(px: Uint8ClampedArray, w: number, h: number, base?: Uint8ClampedArray | null): number {
  let solid = 0; for (let i = 3; i < px.length; i += 4) if (px[i] >= 8) solid++;
  return solid ? (cleanFringe(px, w, h, { base, dry: true }) / solid) * 100 : 0;
}
/** ลบพื้นสีเรียบ (รูปชิ้นเดี่ยวที่ไม่มีพื้นโปร่ง): เทสีพื้นจากขอบรูปเข้ามา · ขอบรอยต่อทำให้จางลงนิด ๆ กันขอบหยัก */
export function removeSolidBg(px: Uint8ClampedArray, w: number, h: number, tol = 48): void {
  const pick = (x0: number, y0: number) => { const s = [0, 0, 0]; let n = 0; for (let y = y0; y < y0 + 6; y++) for (let x = x0; x < x0 + 6; x++) { const i = (y * w + x) * 4; s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; n++; } return s.map((v) => v / n); };
  const corners = [pick(0, 0), pick(w - 6, 0), pick(0, h - 6), pick(w - 6, h - 6)];
  const bg = [0, 1, 2].map((c) => corners.map((k) => k[c]).sort((a, b) => a - b)[1]);   // ค่ากลาง (กันมุมที่มีของวาดทับ)
  const dif = (p: number) => { const i = p * 4; return Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]); };
  const seen = new Uint8Array(w * h), q: number[] = [];
  const seed = (p: number) => { if (!seen[p] && dif(p) < tol) { seen[p] = 1; q.push(p); } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  for (let k = 0; k < q.length; k++) {
    const p = q[k], x = p % w;
    if (x > 0) seed(p - 1); if (x < w - 1) seed(p + 1); if (p >= w) seed(p - w); if (p + w < w * h) seed(p + w);
  }
  for (const p of q) px[p * 4 + 3] = 0;
  // ขอบรอยต่อ: จุดที่ติดพื้นและสีใกล้พื้น → จางตามความใกล้
  for (let p = 0; p < w * h; p++) {
    if (seen[p]) continue; const x = p % w;
    const nearBg = (x > 0 && seen[p - 1]) || (x < w - 1 && seen[p + 1]) || (p >= w && seen[p - w]) || (p + w < w * h && seen[p + w]);
    if (!nearBg) continue; const d = dif(p);
    if (d < tol * 2) px[p * 4 + 3] = Math.round(px[p * 4 + 3] * Math.min(1, (d - tol) / tol + 0.35));
  }
}

// ── ไม้กายสิทธิ์ (เลือกพื้นที่อัตโนมัติ) ──────────────────────────────────────────────────
/** ค่าเริ่มของ "ความไวขอบ": จุดที่ความสว่าง ≤ ค่านี้ถือเป็นเส้นขอบ */
export const WAND_EDGE_DEFAULT = 90;
/** จุดที่เป็น "กำแพง": เส้นขอบเข้ม (ความสว่าง ≤ threshold) หรือโปร่ง → 1 */
export function outlineMask(px: Px, w: number, h: number, threshold = WAND_EDGE_DEFAULT): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    if (px[i + 3] < 40) { m[p] = 1; continue; }
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    if (lum <= threshold) m[p] = 1;
  }
  return m;
}
/** ขยายกำแพงออก r จุด (สี่เหลี่ยม) — ปิดรอยรั่วเส้นขาดเล็ก ๆ · คืนสำเนาใหม่ */
export function dilateMask(mask: Uint8Array, w: number, h: number, r = 1): Uint8Array {
  if (r <= 0) return mask.slice();
  // แยกแกน: แนวนอนแล้วแนวตั้ง
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0; for (let dx = -r; dx <= r && !v; dx++) { const xx = x + dx; if (xx >= 0 && xx < w && mask[y * w + xx]) v = 1; }
    tmp[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0; for (let dy = -r; dy <= r && !v; dy++) { const yy = y + dy; if (yy >= 0 && yy < h && tmp[yy * w + x]) v = 1; }
    out[y * w + x] = v;
  }
  return out;
}
export type WandOptions = { threshold?: number; closeGaps?: number };
/**
 * เทจากจุดที่คลิก ไปจนชนเส้นขอบเข้ม/ช่องโปร่ง → 1 = อยู่ในพื้นที่ · คลิกโดนกำแพงเอง = ว่างเปล่า
 * closeGaps = ขยายกำแพง 1–2 จุดก่อนเท (กันรั่ว) แล้วเติมคืนขอบที่ถูกกินไปให้ชนเส้นจริง
 */
export function floodRegion(px: Px, w: number, h: number, x: number, y: number, opt: WandOptions = {}): Uint8Array {
  const out = new Uint8Array(w * h);
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return out;
  const base = outlineMask(px, w, h, opt.threshold ?? WAND_EDGE_DEFAULT);
  const r = Math.max(0, Math.min(3, Math.round(opt.closeGaps ?? 0)));
  const wall = r ? dilateMask(base, w, h, r) : base;
  const start = y * w + x;
  if (base[start]) return out;
  let seed = start;
  if (wall[seed]) {   // คลิกใกล้เส้นมากจนโดนส่วนที่ขยาย → หาจุดว่างใกล้สุดในรัศมี r
    seed = -1;
    for (let d = 1; d <= r && seed < 0; d++) for (let dy = -d; dy <= d && seed < 0; dy++) for (let dx = -d; dx <= d; dx++) {
      const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
      if (!wall[yy * w + xx]) { seed = yy * w + xx; break; }
    }
    if (seed < 0) { out[start] = 1; return out; }
  }
  const q = [seed]; out[seed] = 1;
  for (let k = 0; k < q.length; k++) {
    const p = q[k], px0 = p % w;
    const ns = [px0 > 0 ? p - 1 : -1, px0 < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p + w < w * h ? p + w : -1];
    for (const n of ns) if (n >= 0 && !out[n] && !wall[n]) { out[n] = 1; q.push(n); }
  }
  if (r) {   // คืนแถบที่ถูกกำแพงขยายกินไป (แต่ไม่ใช่เส้นจริง) ให้พื้นที่ชนเส้นพอดี
    let front = q;
    for (let step = 0; step < r; step++) {
      const next: number[] = [];
      for (const p of front) {
        const px0 = p % w, py0 = (p - px0) / w;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {   // 8 ทิศ ให้มุมเต็ม
          const xx = px0 + dx, yy = py0 + dy; if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const n = yy * w + xx; if (!out[n] && !base[n]) { out[n] = 1; next.push(n); }
        }
      }
      front = next;
    }
  }
  return out;
}
/** รวมผลไม้กายสิทธิ์เข้ากับกรอบเดิม: add = เพิ่ม · sub = ลบออก · set = แทนที่ */
export function combineMask(prev: Uint8Array | null, next: Uint8Array, how: "set" | "add" | "sub"): Uint8Array {
  if (how === "set" || !prev) return how === "sub" ? new Uint8Array(next.length) : next.slice();
  const out = prev.slice();
  for (let i = 0; i < out.length; i++) if (next[i]) out[i] = how === "add" ? 1 : 0;
  return out;
}

/** ค่าเริ่มของ "ความคลาดเคลื่อนสี" (ไม้กายสิทธิ์แบบสีใกล้เคียง) */
export const WAND_TOL_DEFAULT = 32;
export type SimilarOptions = { /** ความต่างสีสูงสุดต่อช่อง R/G/B (0–255) */ tol?: number; /** true = เฉพาะที่ติดกัน · false = ทุกจุดสีใกล้เคียงทั้งชิ้น */ contiguous?: boolean; /** ความโปร่งต่างจากจุดที่คลิกได้ไม่เกิน */ alphaTol?: number; /** เส้นเข้ม (ความสว่าง ≤ ค่านี้) กั้นเสมอ ถ้าจุดที่คลิกไม่ใช่เส้นเข้ม */ outline?: number };
/**
 * ไม้กายสิทธิ์แบบ "สีใกล้เคียง" (แบบ Photoshop): เลือกจุดที่สีต่างจากจุดที่คลิกไม่เกิน tol (ต่อช่อง) และความโปร่งใกล้กัน
 * ใช้กับลายเส้นสีอ่อน/ผ้าโปร่ง ที่ไม่มีเส้นขอบเข้มกั้น · contiguous = false → ทุกจุดสีใกล้เคียงทั้งชิ้น
 */
export function floodSimilar(px: Px, w: number, h: number, x: number, y: number, opt: SimilarOptions = {}): Uint8Array {
  const out = new Uint8Array(w * h);
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= w || y >= h) return out;
  const s = (y * w + x) * 4, sr = px[s], sg = px[s + 1], sb = px[s + 2], sa = px[s + 3];
  if (sa < 24) return out;
  const tol = Math.max(0, opt.tol ?? WAND_TOL_DEFAULT), at = opt.alphaTol ?? 64, ol = opt.outline ?? 60;
  const seedDark = 0.299 * sr + 0.587 * sg + 0.114 * sb <= ol;
  const ok = (p: number) => {
    const i = p * 4, a = px[i + 3];
    if (a < 24 || Math.abs(a - sa) > at) return false;
    const r = px[i], g = px[i + 1], b = px[i + 2];
    if (Math.abs(r - sr) > tol || Math.abs(g - sg) > tol || Math.abs(b - sb) > tol) return false;
    return seedDark || 0.299 * r + 0.587 * g + 0.114 * b > ol;
  };
  if (opt.contiguous === false) { for (let p = 0; p < w * h; p++) if (ok(p)) out[p] = 1; return out; }
  const q = [y * w + x]; out[q[0]] = 1;
  for (let k = 0; k < q.length; k++) {
    const p = q[k], px0 = p % w;
    if (px0 > 0 && !out[p - 1] && ok(p - 1)) { out[p - 1] = 1; q.push(p - 1); }
    if (px0 < w - 1 && !out[p + 1] && ok(p + 1)) { out[p + 1] = 1; q.push(p + 1); }
    if (p >= w && !out[p - w] && ok(p - w)) { out[p - w] = 1; q.push(p - w); }
    if (p + w < w * h && !out[p + w] && ok(p + w)) { out[p + w] = 1; q.push(p + w); }
  }
  return out;
}
/** กรอบที่เลือกคิดเป็นกี่ % ของเนื้อชิ้น (จุดที่ไม่โปร่ง) */
export function maskPercent(mask: Uint8Array, px: Px): number {
  let solid = 0, sel = 0;
  for (let p = 0; p < mask.length; p++) { if (px[p * 4 + 3] < 24) continue; solid++; if (mask[p]) sel++; }
  return solid ? (sel / solid) * 100 : 0;
}
