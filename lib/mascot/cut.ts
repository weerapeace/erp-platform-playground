/**
 * ✂️ ตัดชิ้นตัวละคร: ภาพเต็มตัว + พื้นที่แขน/ผม + จุดขยับ → ภาพตัว (เติมหลังแขนแล้ว) · ชิ้นแขน · ตาหลับ 3 จังหวะ · แผนที่น้ำหนัก
 * ตรรกะล้วนบนพิกเซล (ไม่ใช้ canvas → มีเทสต์) · หน้าจอเรียกผ่าน app/tasks/mascot-studio/build.ts
 */
import { MASCOT_PAD, jointWeight, type MascotEye, type MascotMap, type MascotPad, type MascotRig } from "./engine";
import { isSkin, rigFromMarks, type Img, type Marks, type Oval } from "./rig";

const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const blank = (w: number, h: number): Img => ({ w, h, d: new Uint8ClampedArray(w * h * 4) });
const copyImg = (i: Img): Img => ({ w: i.w, h: i.h, d: new Uint8ClampedArray(i.d) });

/** ขยาย (r>0) พื้นที่ที่เลือกออกไป r พิกเซล */
export function grow(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  let a = m;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x]) for (let k = -r; k <= r; k++) { const X = x + k * dx, Y = y + k * dy; if (X >= 0 && Y >= 0 && X < w && Y < h) o[Y * w + X] = 1; }
    a = o;
  }
  return a;
}
const boxOf = (m: Uint8Array, w: number, h: number) => {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
};

/**
 * เติมส่วนที่เจาะ (hole=1) จากสีรอบ ๆ — พีระมิด: ย่อเฉลี่ยเฉพาะที่รู้ค่า แล้วขยายกลับมาเติม · ความใสก็เติมด้วย (แขนที่ยื่นพ้นตัว = ข้างหลังใส)
 * แก้ภาพ img ในที่ · เนียนกับพื้นเรียบ · ลายละเอียดใช้ AI เติม (lib/lama-eraser) แทน
 */
export function fillHole(img: Img, hole: Uint8Array) {
  const b = boxOf(hole, img.w, img.h); if (!b) return;
  const P = 24, x0 = Math.max(0, b.x0 - P), y0 = Math.max(0, b.y0 - P), W = Math.min(img.w, b.x1 + P + 1) - x0, H = Math.min(img.h, b.y1 + P + 1) - y0;
  type L = { w: number; h: number; c: Float32Array; cw: Float32Array; a: Float32Array; aw: Float32Array };
  const mk = (w: number, h: number): L => ({ w, h, c: new Float32Array(w * h * 3), cw: new Float32Array(w * h), a: new Float32Array(w * h), aw: new Float32Array(w * h) });
  const l0 = mk(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, g = (y + y0) * img.w + x + x0; if (hole[g]) continue;
    const al = img.d[g * 4 + 3] / 255; l0.aw[i] = 1; l0.a[i] = al; l0.cw[i] = al > 0.9 ? 1 : 0;
    if (l0.cw[i]) for (let z = 0; z < 3; z++) l0.c[i * 3 + z] = img.d[g * 4 + z];
  }
  const pyr = [l0];
  while (pyr[pyr.length - 1].w > 2 || pyr[pyr.length - 1].h > 2) {
    const p = pyr[pyr.length - 1], n = mk(Math.max(1, Math.ceil(p.w / 2)), Math.max(1, Math.ceil(p.h / 2)));
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const i = y * p.w + x, o = (y >> 1) * n.w + (x >> 1);
      n.aw[o] += p.aw[i]; n.a[o] += p.a[i] * p.aw[i]; n.cw[o] += p.cw[i]; for (let z = 0; z < 3; z++) n.c[o * 3 + z] += p.c[i * 3 + z] * p.cw[i];
    }
    for (let o = 0; o < n.w * n.h; o++) { if (n.aw[o]) n.a[o] /= n.aw[o]; if (n.cw[o]) for (let z = 0; z < 3; z++) n.c[o * 3 + z] /= n.cw[o]; n.aw[o] = Math.min(1, n.aw[o]); n.cw[o] = Math.min(1, n.cw[o]); }
    pyr.push(n);
  }
  for (let k = pyr.length - 2; k >= 0; k--) {
    const p = pyr[k], n = pyr[k + 1];
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const i = y * p.w + x; if (p.aw[i] >= 1 && p.cw[i] >= 1) continue;
      const fx = Math.max(0, Math.min(n.w - 1, (x + 0.5) / 2 - 0.5)), fy = Math.max(0, Math.min(n.h - 1, (y + 0.5) / 2 - 0.5)), ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, jx = Math.min(n.w - 1, ix + 1), jy = Math.min(n.h - 1, iy + 1);
      const q = [iy * n.w + ix, iy * n.w + jx, jy * n.w + ix, jy * n.w + jx], wt = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
      let a = 0, aw = 0, cw = 0; const c = [0, 0, 0];
      for (let z = 0; z < 4; z++) { a += n.a[q[z]] * wt[z] * n.aw[q[z]]; aw += wt[z] * n.aw[q[z]]; const m = wt[z] * n.cw[q[z]]; cw += m; for (let r = 0; r < 3; r++) c[r] += n.c[q[z] * 3 + r] * m; }
      if (p.aw[i] < 1 && aw) { p.a[i] = p.a[i] * p.aw[i] + (a / aw) * (1 - p.aw[i]); p.aw[i] = 1; }
      if (p.cw[i] < 1 && cw) { for (let r = 0; r < 3; r++) p.c[i * 3 + r] = p.c[i * 3 + r] * p.cw[i] + (c[r] / cw) * (1 - p.cw[i]); p.cw[i] = 1; }
    }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, g = (y + y0) * img.w + x + x0; if (!hole[g]) continue;
    for (let z = 0; z < 3; z++) img.d[g * 4 + z] = l0.c[i * 3 + z];
    img.d[g * 4 + 3] = 255 * ss(0.38, 0.62, l0.a[i]);
  }
}

/**
 * ตาหลับ 3 จังหวะ (หรี่ · เกือบหลับ · หลับ) — วาดเอง: ระบายผิวจากแก้มทับดวงตา แล้วลากเส้นขนตาโค้งสีเข้มสุดของตานั้น
 * ผมที่ห้อยลงมาบังตา (ต่อเนื่องจากขอบบน) ไม่ถูกลบ · มีภาพหลับตา = ใช้ภาพนั้นในจังหวะสุดท้าย
 */
export function eyeFrames(pic: Img, closed: Img | null, e: Oval): { x: number; y: number; w: number; h: number; frames: Img[] } {
  const P = 10, x = Math.max(0, Math.floor(e[0] - e[2]) - P), y = Math.max(0, Math.floor(e[1] - e[3]) - P);
  const w = Math.max(2, Math.min(pic.w, Math.ceil(e[0] + e[2]) + P) - x), h = Math.max(2, Math.min(pic.h, Math.ceil(e[1] + e[3]) + P) - y), N = w * h;
  const crop = (s: Img) => { const o = blank(w, h); for (let v = 0; v < h; v++) o.d.set(s.d.subarray(((v + y) * s.w + x) * 4, ((v + y) * s.w + x + w) * 4), v * w * 4); return o; };
  const src = crop(pic), d = src.d, q = new Float32Array(N), cx = e[0] - x, cy = e[1] - y;
  for (let i = 0; i < N; i++) q[i] = Math.hypot(((i % w) + 0.5 - cx) / e[2], (((i / w) | 0) + 0.5 - cy) / e[3]);
  const lum = (i: number) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.6 + d[i * 4 + 2] * 0.1;
  // ผิว = สีผิวใต้ตา (นอกวงตา) แผ่ขึ้นมาทั้งช่อง
  const skin = copyImg(src), need = new Uint8Array(N); let known = 0;
  for (let i = 0; i < N; i++) { const ok = q[i] > 1.02 && ((i / w) | 0) > cy - e[3] * 0.2 && d[i * 4 + 3] > 200 && isSkin(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) && lum(i) > 170; need[i] = ok ? 0 : 1; if (ok) known++; }
  if (known < 12) for (let i = 0; i < N; i++) need[i] = q[i] <= 1 ? 1 : 0; // ไม่เจอผิว (ตัวการ์ตูนสีอื่น) = สีรอบตา
  fillHole(skin, need);
  // ผมที่ห้อยจากขอบบน: ไหลจากขอบบนของวงลงมาตามสีที่ใกล้กัน (หยุดที่ขนตา/ตาขาว)
  const keep = new Uint8Array(N), st: number[] = [];
  for (let u = 0; u < w; u++) for (let v = 0; v < cy; v++) { const i = v * w + u; if (q[i] <= 1.12 && q[i] > 0.98 && !(isSkin(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]) && need[i] === 0)) { const c = Math.hypot(d[i * 4] - skin.d[i * 4], d[i * 4 + 1] - skin.d[i * 4 + 1], d[i * 4 + 2] - skin.d[i * 4 + 2]); if (c > 26) { keep[i] = 1; st.push(i); } } }
  while (st.length) {
    const i = st.pop()!;
    for (const n of [i - 1, i + 1, i + w]) {
      if (n < 0 || n >= N || keep[n] || Math.abs((n % w) - (i % w)) > 1 || (n / w) | 0 && ((n / w) | 0) > cy + e[3] * 0.1) continue;
      const df = Math.hypot(d[n * 4] - d[i * 4], d[n * 4 + 1] - d[i * 4 + 1], d[n * 4 + 2] - d[i * 4 + 2]);
      if (df < 22 && lum(n) > 120 && Math.hypot(d[n * 4] - skin.d[n * 4], d[n * 4 + 1] - skin.d[n * 4 + 1], d[n * 4 + 2] - skin.d[n * 4 + 2]) > 22) { keep[n] = 1; st.push(n); }
    }
  }
  // เส้นขนตา = สีเข้มสุด 6% ในวงตา
  const dark = Array.from({ length: N }, (_, i) => i).filter((i) => q[i] < 0.95 && d[i * 4 + 3] > 200).sort((a, b) => lum(a) - lum(b)).slice(0, Math.max(4, Math.round(N * 0.04)));
  const ink = [0, 1, 2].map((z) => dark.reduce((a, i) => a + d[i * 4 + z], 0) / Math.max(1, dark.length));
  const frame = (cc: number) => {
    const o = copyImg(src), th = Math.max(1.6, e[3] * 0.105), hw = e[2] * 0.86;
    for (let i = 0; i < N; i++) {
      const u = (i % w) + 0.5, v = ((i / w) | 0) + 0.5, t = (u - cx) / hw, a = Math.min(1, Math.abs(t));
      // เส้นเปลือกตา: เปิด = โค้งขึ้น → หลับ = โค้งลง
      const lid = cy + e[3] * (-0.62 + 1.0 * cc) + e[3] * (cc * 0.2 - (1 - cc) * 0.3) * (1 - a * a) * 1 + (1 - cc) * e[3] * 0.3 * a * a;
      const cover = cc >= 1 ? 1 : 1 - ss(-0.5, 1, v - lid), tk = th * (1 - 0.75 * a * a * a), ln = a < 1 ? 1 - ss(tk - 0.8, tk + 0.8, Math.abs(v - lid)) : 0;
      for (let z = 0; z < 3; z++) { let c = d[i * 4 + z] * (1 - cover) + skin.d[i * 4 + z] * cover; c = c * (1 - ln) + ink[z] * ln; o.d[i * 4 + z] = c; }
    }
    return o;
  };
  const kq = grow(keep, w, h, 1), list = closed ? [frame(0.45), crop(closed), crop(closed)] : [frame(0.45), frame(0.78), frame(1)];
  for (const f of list) for (let i = 0; i < N; i++) {
    const u = i % w, v = (i / w) | 0, m = closed && f !== list[0] ? Math.min(1, Math.min(u, v, w - 1 - u, h - 1 - v) / 4) : (1 - ss(0.96, 1.1, q[i])) * (keep[i] ? 0 : kq[i] ? 0.5 : 1);
    f.d[i * 4 + 3] = f.d[i * 4 + 3] * m;
  }
  return { x, y, w, h, frames: list };
}

/** แผนที่น้ำหนักบนตาข่าย 20px: h = ผม · b = เสื้อผ้า/ตัว */
export function weightMap(pic: Img, hair: Uint8Array | null, chin: number): MascotMap {
  const { w: W, h: H } = pic, nx = Math.ceil(W / 20), ny = Math.ceil(H / 20), hb = new Uint8Array((nx + 1) * (ny + 1)), bb = new Uint8Array(hb.length);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const X = (W * i) / nx, Y = (H * j) / ny; let n = 1e-6, a = 0, e = 0;
    for (let y = -26; y <= 26; y += 4) for (let x = -26; x <= 26; x += 4) {
      const u = Math.round(X + x), v = Math.round(Y + y); if (u < 0 || v < 0 || u >= W || v >= H || pic.d[(v * W + u) * 4 + 3] < 100) continue;
      const w = Math.exp(-(x * x + y * y) / 260); n += w; if (hair?.[v * W + u]) a += w; else if (v > chin) e += w;
    }
    const o = j * (nx + 1) + i, empty = n < 1e-3; hb[o] = empty ? (hair ? 255 : 0) : (255 * a) / n; bb[o] = (255 * e) / n;
  }
  const b64 = (u: Uint8Array) => { let s = ""; for (const c of u) s += String.fromCharCode(c); return btoa(s); };
  return { nx, ny, h: b64(hb), b: b64(bb) };
}

export type BuiltParts = {
  W: number; H: number; base: Img; eyesImg: Img; eyes: MascotEye[]; atlas: [number, number];
  hand: { x: number; y: number; w: number; h: number } | null; handImg: Img | null;
  map: MascotMap; rig: MascotRig; pad: MascotPad;
};

/** รวมทุกขั้น · body = ตัวที่ไม่มีแขน (จาก PSD / AI เติม) ไม่ส่ง = เติมเอง */
export function buildParts(pic: Img, o: { body?: Img | null; arm?: Uint8Array | null; hair?: Uint8Array | null; closed?: Img | null; marks: Marks }): BuiltParts {
  const { w: W, h: H } = pic, m = o.marks, armBox = o.arm ? boxOf(o.arm, W, H) : null, rig = rigFromMarks(m, W, H, !!armBox);
  let base = copyImg(pic), hand: BuiltParts["hand"] = null, handImg: Img | null = null;
  const pad: MascotPad = { ...MASCOT_PAD };
  if (armBox && o.arm && rig.arm) {
    const arm = o.arm, js = rig.arm.joints, x = Math.max(0, armBox.x0 - 3), y = Math.max(0, armBox.y0 - 3), w = Math.min(W, armBox.x1 + 4) - x, h = Math.min(H, armBox.y1 + 4) - y;
    hand = { x, y, w, h }; handImg = blank(w, h);
    const hole = new Uint8Array(W * H);
    for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
      const g = (v + y) * W + u + x; let a = 0;
      for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const X = u + x + q, Y = v + y + p; if (X >= 0 && Y >= 0 && X < W && Y < H) a += arm[Y * W + X] * (p && q ? 1 : p || q ? 2 : 4); }
      const k = ss(0.3, 0.8, a / 16), i = (v * w + u) * 4;
      for (let z = 0; z < 3; z++) handImg.d[i + z] = pic.d[g * 4 + z];
      handImg.d[i + 3] = pic.d[g * 4 + 3] * k;
      if (arm[g] && js.some((j) => jointWeight(j, u + x, v + y) > 0.03)) hole[g] = 1;
    }
    // ส่วนที่ไม่หมุน (เหนือไหล่) ไม่ต้องเจาะ = รอยต่อไม่เห็น
    if (o.body) base = copyImg(o.body);
    else fillHole(base, grow(hole, W, H, 2));
    // แขนยกแล้วไปได้ไกลแค่ไหน → เผื่อที่รอบตัว
    let l = 0, r = 0, t = 0;
    for (let v = 0; v < h; v += 6) for (let u = 0; u < w; u += 6) {
      if (!arm[(v + y) * W + u + x]) continue;
      for (const s of [-1.3, 0, 1.3]) for (const e of [0.4, 0.75, 1]) {
        let X = u + x, Y = v + y; const ws = js.map((j) => jointWeight(j, X, Y));
        for (let q = js.length - 1; q >= 0; q--) { const j = js[q], an = (rig.arm.dir * e * (j.lift + j.swing * s) * ws[q] * Math.PI) / 180, c = Math.cos(an), n = Math.sin(an), dx = X - j.p[0], dy = Y - j.p[1]; X = j.p[0] + dx * c - dy * n; Y = j.p[1] + dx * n + dy * c; }
        l = Math.max(l, -X); r = Math.max(r, X - W); t = Math.max(t, -Y);
      }
    }
    pad.x = Math.min(900, Math.round(Math.max(pad.x, Math.max(l, r) + 70))); pad.top = Math.min(900, Math.round(Math.max(pad.top, t + 170)));
  }
  const eyes: MascotEye[] = [], parts = [m.eyeL, m.eyeR].map((e) => eyeFrames(base, o.closed ?? null, e)), aw = Math.max(...parts.map((p) => p.w)) * 3, ah = parts.reduce((a, p) => a + p.h, 0), eyesImg = blank(aw, ah);
  let yy = 0;
  for (const p of parts) {
    p.frames.forEach((f, i) => { for (let v = 0; v < p.h; v++) eyesImg.d.set(f.d.subarray(v * p.w * 4, (v + 1) * p.w * 4), ((v + yy) * aw + i * p.w) * 4); });
    eyes.push({ x: p.x, y: p.y, w: p.w, h: p.h, ay: yy }); yy += p.h;
  }
  return { W, H, base, eyesImg, eyes, atlas: [aw, ah], hand, handImg, map: weightMap(base, o.hair ?? null, m.chin), rig, pad };
}
