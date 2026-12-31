/**
 * 🧵 ผ้าจำลองของทุกทรงที่ไม่ใช่ซองฝาปิด (สูตรบริสุทธิ์) — หลักเดียวกับ lib/bag-reverse-cloth: ความยาวเส้นผ้า = ระยะจริงบนแพทเทิร์น
 *   ชิ้นหน้า/หลังเป็นตาข่ายคนละผืน เชื่อมกันด้วยแถบรอบใบ (ข้าง+ก้น และแถบซิป) · Tote แถบเปิดด้านบน · ซองซิปแถบแคบ · กระเป๋าสตางค์ผืนเดียวพับตรงสัน
 *   เป็นภาพประมาณให้เห็นทรง ไม่ใช่ค่าทดสอบความแข็งแรง
 */
import type { Pt } from "@/lib/pattern-shape";
import { LINING_IDS, clamp, halfAt, lineLen, type PieceId, type Plate, type PlateId } from "@/lib/bag-reverse";
import type { ShapeModel } from "@/lib/bag-reverse-shapes";
import { BARREL_ZIP } from "@/lib/bag-reverse-shapes";
import { plateFit, stripFit } from "@/lib/bag-reverse-lining";
import { FABRIC_FEEL, NG, NU, NV, RIM, type ClothView, type Spot } from "@/lib/bag-reverse-cloth";

const oB = NU * NV, oR = 2 * oB, TOP = NU - 2, FULL = RIM + TOP;
const rimAt = (i: number): [number, number] => (i < NV ? [0, NV - 1 - i] : i < NV + NU - 1 ? [i - NV + 1, 0] : i < RIM ? [NU - 1, i - NV - NU + 2] : [NU - 2 - (i - RIM), NV - 1]);
export const sF = (i: number, j: number) => j * NU + i, sB = (i: number, j: number) => oB + j * NU + i;
/** จำนวนช่องรอบแถบ (วงปิดมีคอลัมน์ซ้ำท้าย 1 คอลัมน์ไว้ปิดผิว) */
export const ringCols = (m: ShapeModel) => (m.tote ? RIM : FULL + 1);
/** แนวแถวของตาข่าย: ถี่ที่ขอบล่างและบน (มุมโค้งจะเนียน) */
const row = (t: number) => t - (0.55 * Math.sin(2 * Math.PI * t)) / (2 * Math.PI);
const ROWS = Array.from({ length: NV }, (_, j) => row(j / (NV - 1)));
const rowOf = (f: number) => { let a = 0; while (a < NV - 2 && ROWS[a + 1] < f) a++; return a + clamp((f - ROWS[a]) / (ROWS[a + 1] - ROWS[a]), 0, 1); };

export function createShapeCloth(m: ShapeModel, view: ClothView) {
  const one = m.wallet, loop = !m.tote && !one, cols = one ? 0 : loop ? FULL : RIM, count = one ? oB : oR + (NG - 1) * cols;
  const X = new Float32Array(count * 3), X0 = new Float32Array(count * 3), N3 = new Float32Array(count * 3), home = new Float32Array((one ? oB : oR) * 3);
  const sR = (i: number, k: number) => { const c = loop ? ((i % FULL) + FULL) % FULL : i; return k === 0 ? sF(...rimAt(c)) : k === NG ? sB(...rimAt(c)) : oR + (k - 1) * cols + c; };
  /* เส้นผ้า: ชนิด 0 ตามผ้า · 1 เฉลียง · 2 กันพับ */
  const a0: number[] = [], b0: number[] = [], t0: number[] = [], len: ((p: (g: number, i: number, j: number) => Pt) => number)[] = [];
  const web = (g: number, id: (i: number, j: number) => number, nu: number, nv: number, wrap: boolean) => {
    const add = (i: number, j: number, x: number, y: number, t: number) => { a0.push(id(i, j)); b0.push(id(x, y)); t0.push(t); len.push((p) => { const u = p(g, i, j), v = p(g, x, y); return Math.hypot(u[0] - v[0], u[1] - v[1]); }); };
    const nx = (i: number, d: number) => wrap || i + d < nu;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      if (nx(i, 1)) add(i, j, i + 1, j, 0); if (j < nv - 1) add(i, j, i, j + 1, 0); if (nx(i, 1) && j < nv - 1) { add(i, j, i + 1, j + 1, 1); add(i + 1, j, i, j + 1, 1); } if (nx(i, 2)) add(i, j, i + 2, j, 2); if (j < nv - 2) add(i, j, i, j + 2, 2);
    }
  };
  web(0, sF, NU, NV, false); if (!one) { web(1, sB, NU, NV, false); web(2, sR, cols, NG + 1, loop); }
  const LA = Int32Array.from(a0), LB = Int32Array.from(b0), LT = Uint8Array.from(t0), LEN = new Float32Array(a0.length);
  const S = () => m.get(), depth = () => (m.tub ? S().P.W : m.barrel ? 2 * m.disc() : S().P.D);
  /** ทรงกระบอกนอน: มุมจากยอดวง (0 = ซิป · π = ตะเข็บก้น) ที่ความสูง f (0–1) ของตัวหน้า/หลัง */
  const zipA = () => BARREL_ZIP / (2 * m.disc()), roll = (f: number) => Math.PI - clamp(f, 0, 1) * (Math.PI - zipA());
  /** ทรงถัง: คอลัมน์ของแถบที่อยู่ใต้ก้น (มุมซ้าย → มุมขวา) */
  const B0 = NV - 1, B1 = NV + NU - 2, turn = (i: number) => ((clamp((i - B0) / (B1 - B0), 0, 1) * 2 - 1) * Math.PI) / 2;
  let flatF: Pt[] = [], flatB: Pt[] = [], gx: number[] = [], gd: number[] = [], split = 0, low = 1, total = 1;

  const grid = (s: Plate): Pt[] => Array.from({ length: oB }, (_, n): Pt => { const y = ROWS[Math.floor(n / NU)] * s.h; return [halfAt(s, y) * ((2 * (n % NU)) / (NU - 1) - 1), y]; });
  /** ลำดับแบ่งของแถบตรงระยะ s จากมุมบนซ้าย: อยู่ช่วงข้าง+ก้นหรือช่วงแถบซิป */
  const inG = (s: number) => m.tote || (s >= split && s <= split + low);
  function rests() {
    const f = m.plate("F"); flatF = grid(f); flatB = one ? [] : grid(m.plate("B"));
    if (!one) {
      gx = [0]; for (let i = 1; i <= (loop ? FULL : RIM - 1); i++) { const p = flatF[sF(...rimAt(i % FULL))], q = flatF[sF(...rimAt(i - 1))]; gx.push(gx[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1])); }
      total = gx[gx.length - 1]; const real = m.tote ? lineLen(m.lower(f)) : lineLen(m.lower(f)) + (m.ring ? lineLen(m.upper(f)) : 2 * halfAt(f, f.h)), k = total / real;
      low = lineLen(m.lower(f)) * k; split = m.ring ? ((lineLen(m.upper(f)) - 2 * halfAt(f, f.h)) / 2) * k : 0;
      gd = gx.map((s, i) => (m.barrel ? (i <= B0 || (i >= B1 && i < RIM) ? Math.max(0.12, 2 * m.disc() * Math.sin(roll(ROWS[rimAt(i)[1]]))) : i < B1 ? 0.12 : BARREL_ZIP) : m.tub ? Math.max(0.12, i >= B0 && i <= B1 ? 2 * m.disc() * Math.cos(turn(i)) : 0) : m.pouch || m.flat ? (s <= low ? 0.12 : 1.1) : inG(s) ? m.gDep("G", clamp((s - split) / low, 0, 1)) : m.stripW() * 2));
    }
    /* กระบอกนอน: แกนตามแถบ = ความสูงบนวงซ้าย → ตะเข็บก้น → ความสูงบนวงขวา → ซิป */
    const R = m.barrel ? m.disc() : 0, C = (i: number) => R * Math.cos(roll(ROWS[rimAt(i)[1]])), along = (i: number): number => { if (i >= FULL) return along(i - FULL) + 4 * R + gx[B1] - gx[B0] + total - gx[RIM - 1]; return i <= B0 ? R - C(i) : i < B1 ? 2 * R + gx[i] - gx[B0] : i < RIM ? 3 * R + gx[B1] - gx[B0] + C(i) : 4 * R + gx[B1] - gx[B0] + gx[i] - gx[RIM - 1]; };
    const pull = m.gus && !one ? m.gLen("G") / (lineLen(m.lower(f)) || 1) : 1, p = (g: number, i: number, j: number): Pt => (g === 0 ? flatF[j * NU + i] : g === 1 ? flatB[j * NU + i] : m.barrel ? [along(i), gd[i % cols] * (j / NG - 0.5)] : m.tub ? [m.disc() * Math.sin(turn(i)) - (i < B0 ? gx[B0] - gx[i] : 0) + (i > B1 ? gx[i] - gx[B1] : 0), gd[i] * (j / NG - 0.5)] : [(i >= gx.length ? total + gx[i - FULL] : gx[i]) * (inG(gx[i % cols]) ? pull : 1), (gd[i % cols] * j) / NG]);
    for (let n = 0; n < len.length; n++) LEN[n] = len[n](p);
    fits();
    pose();
  }
  /* ซับที่ปรับแยก: ย่นหรือตึงตามขนาดจริงของชิ้นซับ (lib/bag-reverse-lining) */
  let fitF = plateFit(m.plate("F"), m.plate("F"), "flat", 1), fitB = fitF, fitG = stripFit(1, 1, () => 1, () => 1, 1);
  function fits() {
    if (one || !m.on("lin")) return; const kind = m.tub ? "tub" : m.barrel ? "barrel" : "flat", room = m.pouch || m.flat ? 0.5 : depth() * 0.4;
    fitF = plateFit(m.plate("F"), m.plate("LF"), kind, room); fitB = plateFit(m.plate("B"), m.plate("LB"), kind, room); if (m.gus && !m.round) fitG = stripFit(m.gLen("G"), m.gLen("LG"), (t) => m.gDep("G", t), (t) => m.gDep("LG", t), room);
  }
  /** จุดบนซับหน้า/หลังที่ตาข่าย i, j */
  const lin = (back: boolean) => (i: number, j: number): Spot => { const p = node((back ? sB : sF)(i, j)), q = (back ? fitB : fitF)((2 * i) / (NU - 1) - 1, ROWS[j]), o = -0.2 - q.in; return [p[0] + p[3] * o + q.dx, p[1] + p[4] * o + q.up, p[2] + p[5] * o, p[3], p[4], p[5]]; };
  /** ซับข้าง+ก้นจมจากผ้านอกเพิ่มเท่าไหร่ */
  const linG = (t: number, w: number) => fitG(t, w);
  /** ตำแหน่งที่ผ้าพยายามกลับไปหา */
  function pose() {
    const D = depth();
    if (one) {
      const A = ((1 - view.open) * Math.PI) / 2, q = 0.5;
      for (let n = 0; n < oB; n++) { const [x, y] = flatF[n], s = Math.abs(x), a = Math.min(A, s / q), rest = Math.max(0, s - q * A), k = n * 3; home[k] = Math.sign(x) * (q * Math.sin(a) + rest * Math.cos(A)); home[k + 1] = y; home[k + 2] = q * (1 - Math.cos(a)) + rest * Math.sin(A); }
      return;
    }
    const puff = (p: Pt, s: Plate) => { if (!m.pouch && !m.flat) return D / 2; const u = Math.min(1, Math.abs(p[0]) / (halfAt(s, p[1]) || 1)), v = m.flat ? Math.max(0, 1 - (2 * p[1]) / s.h) : Math.abs((2 * p[1]) / s.h - 1); return 0.06 + (D / 2) * Math.sqrt(Math.max(0, (1 - u ** 3) * (1 - v ** 3))); };
    const f = m.plate("F"), b = m.plate("B");
    if (m.barrel) { const R = m.disc(); for (let n = 0; n < oB; n++) { const a = roll(ROWS[Math.floor(n / NU)]), y = R + R * Math.cos(a), z = Math.max(0.06, R * Math.sin(a)); home.set([flatF[n][0], y, z], n * 3); home.set([flatB[n][0], y, -z], (oB + n) * 3); } return; }
    if (m.tub) { for (let n = 0; n < oB; n++) for (const [p, s, z, at] of [[flatF[n], f, 1, n], [flatB[n], b, -1, oB + n]] as const) { const a = (((n % NU) / (NU - 1)) * 2 - 1) * (Math.PI / 2), R = (halfAt(s, Math.max(0.2, p[1])) * 2) / Math.PI; home.set([Math.sin(a) * R, p[1], z * (Math.cos(a) * R + 0.06)], at * 3); } return; }
    for (let n = 0; n < oB; n++) { home.set([flatF[n][0], flatF[n][1], puff(flatF[n], f)], n * 3); home.set([flatB[n][0], flatB[n][1], -puff(flatB[n], b)], (oB + n) * 3); }
  }
  function place() {
    rests(); X.set(home);
    for (let k = 1; k < NG; k++) for (let i = 0; i < cols; i++) { const a = sR(i, 0) * 3, b = sR(i, NG) * 3, t = k / NG; X.set([0, 1, 2].map((d) => X[a + d] * (1 - t) + X[b + d] * t), sR(i, k) * 3); }
    X0.set(X);
  }
  function normals() {
    N3.fill(0);
    const add = (id: (i: number, j: number) => number, nu: number, nv: number, s: number) => {
      for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu; i++) {
        const a = id(i, j) * 3, b = id(i + 1, j) * 3, c = id(i, j + 1) * 3, d = id(i + 1, j + 1) * 3, ux = X[d] - X[a], uy = X[d + 1] - X[a + 1], uz = X[d + 2] - X[a + 2], vx = X[c] - X[b], vy = X[c + 1] - X[b + 1], vz = X[c + 2] - X[b + 2];
        const x = (uy * vz - uz * vy) * s, y = (uz * vx - ux * vz) * s, z = (ux * vy - uy * vx) * s; for (const q of [a, b, c, d]) { N3[q] += x; N3[q + 1] += y; N3[q + 2] += z; }
      }
    };
    add(sF, NU - 1, NV, 1); if (!one) { add(sB, NU - 1, NV, -1); add(sR, loop ? cols : cols - 1, NG + 1, -1); }
    for (let n = 0; n < N3.length; n += 3) { const l = Math.hypot(N3[n], N3[n + 1], N3[n + 2]) || 1; N3[n] /= l; N3[n + 1] /= l; N3[n + 2] /= l; }
  }
  const colAt = (s: number) => { let c = 0; while (c < gx.length - 2 && gx[c + 1] < s) c++; return c + clamp((s - gx[c]) / (gx[c + 1] - gx[c] || 1), 0, 1); };
  /** จุดที่ถูกยึดตอนแขวน: [จุดผ้า, x, y, z] */
  function pins(): [number, number, number, number][] {
    const o: [number, number, number, number][] = [], h = m.plate("F").h, D = depth(), hb = one ? h : m.plate("B").h;
    if (one || view.grav !== 2) return o;
    if (m.sling) for (const s of [split, split + low]) { const c = Math.round(colAt(s)), a = sR(c, 0) * 3; for (const k of [2, 3]) o.push([sR(c, k), home[a], home[a + 1], (m.barrel ? BARREL_ZIP : D) * (0.5 - k / NG)]); }
    else if (m.tote) { const g = m.gap() / 2, half = halfAt(m.plate("F"), h); for (const q of [-1, 1]) { const i = Math.round(((q * g) / half + 1) / 2 * (NU - 1)); const a = sF(i, NV - 1), b = sB(i, NV - 1); if (m.tub) o.push([a, home[a * 3], h, home[a * 3 + 2]], [b, home[b * 3], hb, home[b * 3 + 2]]); else o.push([a, q * g, h, D * 0.28], [b, q * g, hb, -D * 0.28]); } }
    else { const c = (NU - 1) / 2; for (let i = c - 2; i <= c + 2; i++) { const k = sB(i, NV - 1); o.push([k, home[k * 3], hb, m.pouch ? -0.5 : -D / 2]); if (m.pouch) o.push([sF(i, NV - 1), home[k * 3], h, 0.5]); } }
    return o;
  }
  function step() {
    const st = S(), soft = st.soft / 100, bend = FABRIC_FEEL[st.fab].bend, still = view.grav === 0, D = depth(), H = m.plate("F").h, held = one ? oB : oR; if (one) pose();
    const g = still || one ? 0.0004 : 0.0035 + 0.0045 * soft, pr = one ? 0 : (still ? 0.003 : 0.0075) * (0.15 + st.fill / 60), kb = still ? 0.35 : Math.min(0.5, bend * (1.6 - 1.4 * soft) + 0.02), ks = still ? 0.5 : 0.32;
    if (pr) normals();
    for (let n = 0; n < count; n++) {
      const k = n * 3, p = pr * Math.max(0.1, 1.1 - X[k + 1] / H), v = [(X[k] - X0[k]) * 0.92 + N3[k] * p * 0.6, (X[k + 1] - X0[k + 1]) * 0.92 + N3[k + 1] * p * 0.4 - g, (X[k + 2] - X0[k + 2]) * 0.92 + N3[k + 2] * p];
      for (let d = 0; d < 3; d++) { X0[k + d] = X[k + d]; X[k + d] += v[d]; }
    }
    const hold = one ? 0.3 - 0.16 * soft : still ? 0.09 : (0.01 + 0.055 * (1 - soft) * (1 - soft)) * (view.grav === 2 ? 0.45 : 1), wz = m.pouch || m.flat ? 0.6 * clamp(st.fill / 45, 0.25, 1.4) : 0.7;
    for (let k = 0; k < held * 3; k += 3) { X[k] += (home[k] - X[k]) * hold * (one ? 1 : 0.45); X[k + 1] += (home[k + 1] - X[k + 1]) * hold; X[k + 2] += (home[k + 2] - X[k + 2]) * hold * (one ? 1 : wz); }
    const fix = pins(), c = (NU - 1) / 2, E = LEN.length;
    for (let it = 0; it < 12; it++) {
      for (let e = 0; e < E; e++) {
        const n = it % 2 ? E - 1 - e : e, a = LA[n] * 3, b = LB[n] * 3, x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, L = LEN[n], t = LT[n]; if (t === 2 && (l >= L || one)) continue;
        const w = ((l - L) / l) * 0.5 * (t === 0 ? 1 : t === 1 ? ks : kb); X[a] += x * w; X[a + 1] += y * w; X[a + 2] += z * w; X[b] -= x * w; X[b + 1] -= y * w; X[b + 2] -= z * w;
      }
      if (!one) for (let n = 0; n < oB; n++) { const a = n * 3 + 2, b = a + oB * 3, d = 0.12 - (X[a] - X[b]); if (d > 0) { X[a] += d / 2; X[b] -= d / 2; } }
      for (const [n, x, y, z] of fix) { X[n * 3] = x; X[n * 3 + 1] = y; X[n * 3 + 2] += (z - X[n * 3 + 2]) * 0.6; }
      if (view.grav !== 2) {
        for (let k = 0; k < X.length; k += 3) if (X[k + 1] < 0.06) { X[k + 1] = 0.06; X[k] -= (X[k] - X0[k]) * 0.6; X[k + 2] -= (X[k + 2] - X0[k + 2]) * 0.6; }
        if (!one) { const w = still ? 0.03 : 0.014; for (let j = NV - 8; j < NV; j++) for (let q = 0; q < 2; q++) { const k = (q ? sF : sB)(c, j) * 3; X[k] -= X[k] * w * 2; X[k + 2] += (home[k + 2] - X[k + 2]) * w; } if (m.tub) { for (let i = 0; i < NU; i++) for (const q of [sF, sB]) for (const [j, w] of [[0, 0.2], [NV - 1, 0.05]] as const) { const k = q(i, j) * 3; X[k] += (home[k] - X[k]) * w; X[k + 2] += (home[k + 2] - X[k + 2]) * w; } } else if (m.barrel) { for (let i = 0; i < NU; i += NU - 1) for (const q of [sF, sB]) for (let j = 0; j < NV; j++) { const k = q(i, j) * 3; X[k] += (home[k] - X[k]) * 0.05; X[k + 2] += (home[k + 2] - X[k + 2]) * 0.03; } } else if (m.gus) for (let i = 4; i < NU - 4; i++) for (const q of [sF, sB]) { const k = q(i, 0) * 3; X[k + 2] += ((q === sF ? D : -D) / 2 - X[k + 2]) * 0.1; } }
      }
    }
  }
  /* ── ปากที่รูดซิปเปิด: ระยะที่ผ้าถ่างออก (เฉพาะภาพ ไม่เข้าไปในตัวคิดผ้า) ── */
  const Dp = new Float32Array(count), half = () => (m.pouch ? 0.55 : m.stripW()), ease = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, uAt = new Float32Array(61);
  let wideOpen = false;
  /** ปากกว้างกี่ ซม. ตรงระยะ u (0–1) ของซิป */
  function gapAt(u: number): number {
    const L = total - low, e = (view.zip ?? 0) * L, d = u * L, top = Math.min(clamp(depth() * 0.75 + 1.5, 3, 9), L * 0.22); if (!wideOpen || d >= e) return 0;
    return top * ease(0, Math.min(5, L * 0.3), d) * ease(0, Math.min(6.5, L * 0.35), e - d) * Math.min(1, e / 6);
  }
  const lean = (g: number, y: number) => { const H = m.plate("F").h; return Math.max(0, g / 2 - half() * 0.72) * ease(H * 0.1, H, y); };
  function gape() {
    wideOpen = loop && (view.zip ?? 0) > 0.002; Dp.fill(0); if (!wideOpen) return;
    const L = total - low, W = m.plate("F"), w = Math.max(W.wt, W.wb), top = W.h - 0.5, line = Array.from({ length: 61 }, (_, i) => on(sR, FULL + 1, NG + 1, colAt((((split - (i / 60) * L) % total) + total) % total), NG / 2, 0));
    for (let q = 0; q <= 60; q++) { const x = (q / 60 - 0.5) * w; let best = 1e9; line.forEach((p, i) => { const d = Math.abs(p[0] - x) - (p[1] > top - 0.6 ? 0.02 : 0); if (d < best) { best = d; uAt[q] = i / 60; } }); }
    for (let n = 0; n < oR; n++) { const f = clamp((X[n * 3] / w + 0.5) * 60, 0, 59.999), i = Math.floor(f), u = uAt[i] + (uAt[i + 1] - uAt[i]) * (f - i); Dp[n] = lean(gapAt(u), X[n * 3 + 1]) * (n < oB ? 1 : -1); }
    for (let c = 0; c < FULL; c++) if (!inG(gx[c])) { const u = ((((split - gx[c]) % total) + total) % total) / L, a = sR(c, 0), b = sR(c, NG); Dp[a] = lean(gapAt(u), X[a * 3 + 1]); Dp[b] = -lean(gapAt(u), X[b * 3 + 1]); }
    for (let c = 0; c < FULL; c++) for (let k = 1; k < NG; k++) Dp[sR(c, k)] = Dp[sR(c, 0)] + ((Dp[sR(c, NG)] - Dp[sR(c, 0)]) * k) / NG;
  }
  function on(id: (i: number, j: number) => number, nu: number, nv: number, u: number, v: number, off: number, flip = 1): Spot {
    u = clamp(u, 0, nu - 1.001); v = clamp(v, 0, nv - 1.001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = [0, 0, 0, 0, 0, 0], cs = [id(i, j), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1)], ws = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
    for (let c = 0; c < 4; c++) for (let d = 0; d < 3; d++) { o[d] += X[cs[c] * 3 + d] * ws[c]; o[d + 3] += N3[cs[c] * 3 + d] * ws[c] * flip; if (d === 2) o[2] += Dp[cs[c]] * ws[c]; }
    for (let d = 0; d < 3; d++) o[d] += o[d + 3] * off;
    return o;
  }
  /** จุดบนแถบรอบใบ: s = ระยะรอบวงจากมุมบนซ้าย · v = 0 ชิดหน้า – 1 ชิดหลัง */
  const onRing = (s: number, v: number, off: number, side?: 1 | -1): Spot => {
    const r = loop ? ((s % total) + total) % total : clamp(s, 0, total), p = on(sR, loop ? FULL + 1 : RIM, NG + 1, colAt(r), v * NG, off); if (!wideOpen || inG(r)) return p;
    // ช่วงซิป: ผ้าสองข้างแยกจากกัน ขอบในไปอยู่ที่ปาก แล้วโก่งขึ้นเพราะความกว้างผ้าเท่าเดิม
    const u = ((((split - r) % total) + total) % total) / (total - low), g = gapAt(u), sd = side ?? (v < 0.5 ? 1 : v > 0.5 ? -1 : 0); if (!g || !sd) { if (!sd) p[2] = (on(sR, FULL + 1, NG + 1, colAt(r), 0, off)[2] + on(sR, FULL + 1, NG + 1, colAt(r), NG, off)[2]) / 2; return p; }
    const w = half(), t = clamp(sd > 0 ? v * 2 : (1 - v) * 2, 0, 1), a = on(sR, FULL + 1, NG + 1, colAt(r), sd > 0 ? 0 : NG, 0), sp = lean(g, a[1]), h = Math.max(0, w + sp - g / 2), rise = Math.sqrt(Math.max(0, w * w - h * h)) * 0.42 * Math.sin((t * Math.PI) / 2);
    p[2] += sd * (sp * (1 - t) + (g / 2) * t) - (sp - 2 * sp * v); p[0] += p[3] * rise; p[1] += p[4] * rise; p[2] += p[5] * rise; return p;
  };

  /* ── สายและหู (เส้นโค้งตามความยาวจริงโดยประมาณ) ── */
  const arch = (a: Spot, b: Spot, L: number, up: Pt, n: number): Spot[] => {   // โค้งครึ่งวงรีจาก a ไป b ยาว L · up = ทิศที่โป่งไป (y, z)
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), at = (r: number, t: number): number[] => { const w = Math.PI * t, k = (1 - Math.cos(w)) / 2, s = Math.sin(w) * r; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + s * up[0], a[2] + (b[2] - a[2]) * k + s * up[1]]; };
    let lo = 0, hi = Math.max(L, d); for (let q = 0; q < 14; q++) { const r = (lo + hi) / 2; let l = 0, p = at(r, 0); for (let i = 1; i <= 24; i++) { const c = at(r, i / 24); l += Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]); p = c; } if (l < L) lo = r; else hi = r; }
    return Array.from({ length: n }, (_, i) => [...at(lo, i / (n - 1)), 0, up[1], -up[0]]);
  };
  function cords(): { HD: Spot[][]; SP: Spot[][]; strap: Spot[] } {
    const o = { HD: [] as Spot[][], SP: [] as Spot[][], strap: [] as Spot[] }, hang = view.grav === 2;
    if (m.pair && m.on("hand")) { const h = m.handY() + (m.barrel ? 1.7 : 1.9), g = m.gap() / 2, [L] = m.band("HD"); for (const [id, z] of [["F", 1], ["B", -1]] as const) { const tilt = m.barrel ? -0.36 * z : hang ? -0.08 * z : z * 0.34, up: Pt = [Math.cos(tilt), Math.sin(tilt)], a = [0, 1, 2].map((i) => map3(id, -g, h - 3.4 + i * 1.7, 0.2)), b = [2, 1, 0].map((i) => map3(id, g, h - 3.4 + i * 1.7, 0.2)); o.HD.push([...a, ...arch(a[2], b[0], Math.max(2 * g, L - 6.8), up, 42).slice(1, -1), ...b].map((p) => [p[0], p[1], p[2], 0, 0, z])); } }
    if (S().shape === "backpack") {
      const h = m.plate("B").h, s = m.plate("B"), [L] = m.band("SP"), x = m.strapX(), end = s.wb / 2 - s.r * 0.4 - 2.2;
      for (const q of [-1, 1]) { const a = map3("B", q * x, h - 4, 0.25), b = map3("B", q * end, 3, 0.25), d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), bow = arch(a, b, clamp(L, d + 0.5, d * 1.35), [0, -1], 46); o.SP.push(bow.map((p) => [p[0], p[1], p[2], 0, 0, -1])); }
      o.HD.push(arch(map3("B", -3, h - 1.6, 0.2), map3("B", 3, h - 1.6, 0.2), m.band("HD")[0], [0.92, -0.38], 28).map((p) => [p[0], p[1], p[2], 0, 0, -1]));
    } else if (m.sling) {
      const a = onRing(split, 0.5, 1), b = onRing(split + low, 0.5, 1), L = Math.min(S().hz.strapL / 10, 160), flat = S().hw.strap === "fab" || S().hw.strap === "web";
      if (hang) o.strap = arch(a, b, clamp(L * 0.5, b[0] - a[0] + 6, (b[0] - a[0]) * 1.2 + 34), [1, 0], 60).map((p) => [p[0], p[1], p[2], 0, 0, 1]);
      else o.strap = Array.from({ length: 60 }, (_, i) => { const t = i / 59, k = Math.sin(Math.PI * t), e = Math.min(1, t * 6, (1 - t) * 6), y0 = a[1] * (1 - t) + b[1] * t; return [(a[0] * (1 - t) + b[0] * t) * (1 + 0.24 * k) + Math.sin(2 * Math.PI * t) * -1.5, Math.max(0.2, y0 * Math.pow(1 - e, 1.3) + (1 - e) * e * 3), a[2] - depth() * 0.5 * e - k * 7, 0, flat ? e : 1, flat ? e - 1 : 0]; });
      o.SP.push(o.strap);
    }
    return o;
  }
  function map3(id: PieceId, x: number, y: number, off = 0): Spot {
    const ins = LINING_IDS[id] ? -0.2 : 0;
    if (one && (id === "F" || id === "IN")) { const f = m.plate("F"); return on(sF, NU, NV, ((x / Math.max(0.5, halfAt(f, y)) + 1) / 2) * (NU - 1), rowOf(y / f.h), id === "IN" ? 0.16 + off : off, id === "IN" ? 1 : -1); }
    if (id === "F" || id === "LF" || id === "B" || id === "LB") { const s = m.plate(id as PlateId), u = x / Math.max(0.5, halfAt(s, y)), v = y / s.h, q = ins ? (id === "LF" ? fitF : fitB)(clamp(u, -1, 1), clamp(v, 0, 1)) : null, p = on(id === "F" || id === "LF" ? sF : sB, NU, NV, ((u + 1) / 2) * (NU - 1), rowOf(v), off + ins - (q?.in ?? 0)); if (q) { p[0] += q.dx; p[1] += q.up; } return p; }
    if (m.barrel && (id === "G" || id === "LG")) { const R = m.disc(id === "LG"), a = Math.acos(clamp(x / R, -0.999, 0.999)), g = zipA(), v = 0.5 - (y - R) / (2 * R * Math.sin(a)); return onRing(clamp((a - g) / (Math.PI - g), 0, 1) * gx[B0], clamp(v, 0, 1), off + ins); }
    if (m.tub && (id === "G" || id === "LG")) { const R = m.disc(), a = Math.asin(clamp(x / R, -0.999, 0.999)), c = 2 * R * Math.cos(a), [s0, s1] = under(); return onRing(s0 + (a / Math.PI + 0.5) * (s1 - s0), clamp(0.5 - (y - R) / c, 0, 1), off + ins); }
    if (id === "G" || id === "LG") { const t = clamp(x / m.gLen(id) + 0.5, 0, 1), v = 1 - y / m.gDep(id, t); return onRing(split + t * low, v, off + ins - (ins ? linG(t, v) : 0)); }
    if (id === "ZF" || id === "ZB" || id === "LZ") { const w = m.stripW() * 2, L = m.zipLen(); return onRing(split - (x / L + 0.5) * (total - low), id === "ZB" ? 0.5 + y / w : y / w, off + ins, id === "ZB" ? -1 : 1); }
    if (id === "LP") return onRing(split, 0.5 + x / Math.max(3, depth()), off + 0.1 + y * 0.18);
    if (id === "HD" || id === "SP") {
      const p = cords()[id][0]; if (!p?.length) return map3("F", 0, 1, off); const [L, w] = m.band(id), k = clamp((x / L + 0.5) * (p.length - 1), 0, p.length - 1), i = Math.min(p.length - 2, Math.floor(k)), a = p[i], b = p[i + 1], f = k - i, q = a.map((v, d) => v + (b[d] - v) * f), T = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...T) || 1, e = (y - w) / 2;
      const sx = (T[1] * q[5] - T[2] * q[4]) / l, sy = (T[2] * q[3] - T[0] * q[5]) / l, sz = (T[0] * q[4] - T[1] * q[3]) / l; return [q[0] + sx * e + q[3] * off, q[1] + sy * e + q[4] * off, q[2] + sz * e + q[5] * off, q[3], q[4], q[5]];
    }
    const e = edgeLoop(), t = clamp(x / m.bindLen() + 0.5, 0, 1); return e[Math.round(t * (e.length - 1))];   // เทปกุ๊น
  }
  const node = (n: number, s = 1): Spot => [X[n * 3], X[n * 3 + 1], X[n * 3 + 2] + Dp[n], N3[n * 3] * s, N3[n * 3 + 1] * s, N3[n * 3 + 2] * s];
  /** แนวขอบรอบใบ (กุ๊น/สีทาขอบ) · back = ขอบฝั่งหลัง */
  const edgeLoop = (back = false): Spot[] => (one || m.pouch ? Array.from({ length: m.pouch ? RIM : FULL + 1 }, (_, i) => node((back ? sB : sF)(...rimAt(i % FULL)))) : Array.from({ length: loop ? FULL + 1 : RIM }, (_, i) => node(sR(i, back ? NG : 0))));
  /** ระยะบนแถบที่อยู่ใต้ก้น (ทรงถัง) */
  const under = (): [number, number] => [gx[B0], gx[B1]];
  /** ช่วงของแถบที่เป็นข้าง+ก้น [เริ่ม, จบ] เป็นลำดับคอลัมน์ */
  const span = (): [number, number] => [colAt(split), colAt(Math.min(total, split + low))];
  return { X, N3, Dp, gape, half, rests, place, step, normals, map3, lin, linG, sR, onRing, cords, edgeLoop, under, span, arc: () => ({ split, low, total }) };
}
export type ShapeCloth = ReturnType<typeof createShapeCloth>;
