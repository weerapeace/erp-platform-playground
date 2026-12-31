/**
 * 🧵 ผ้าจำลองของงานแกะแพทเทิร์น (สูตรบริสุทธิ์ ไม่มีหน้าจอ) — คู่กับ lib/bag-reverse
 *   จุดผ้าเชื่อมกันตามระยะจริงบนแพทเทิร์น → ดัดแพทเทิร์นเมื่อไร ทรงกระเป๋าเปลี่ยนตามเอง
 *   ไม่ใช้ lib/pattern-sim / bag-drape เพราะตัวนั้นทิ้งตัวจากชิ้นใดก็ได้แบบหยาบ ส่วนตัวนี้ต้องลากดัดได้สด ๆ พร้อมฝาที่เปิดปิดและของข้างใน
 *   createCloth(model) → place() วางใหม่ · rests() อ่านขนาดแพทเทิร์นใหม่ · step() เดิน 1 จังหวะ · map3() จุดบนแพทเทิร์น → จุดบนกระเป๋า
 *   โหมดแรงโน้มถ่วง view.grav: 0 คงทรง · 1 วางบนโต๊ะ · 2 แขวน — เป็นภาพประมาณให้เห็นทรง ไม่ใช่ค่าทดสอบความแข็งแรง
 */
import type { Pt } from "@/lib/pattern-shape";
import { plateFit, stripFit } from "@/lib/bag-reverse-lining";
import { BACK_TAB, LINING_IDS, MAIN, clamp, halfAt, type FlapModel, type Fabric, type PieceId, type Plate } from "@/lib/bag-reverse";

export type ClothView = { open: number; grav: 0 | 1 | 2; ex: number; /** รูดซิปหลักเปิดไปแค่ไหน 0–1 */ zip?: number };
/** [x, y, z, nx, ny, nz] */
export type Spot = number[];
type Id2 = (i: number, j: number) => number;
export const FABRIC_FEEL: Record<Fabric, { bend: number; rough: number; weave: number }> = { nylon: { bend: 0.03, rough: 0.5, weave: 0.2 }, canvas: { bend: 0.12, rough: 0.9, weave: 0.8 }, pu: { bend: 0.3, rough: 0.38, weave: 0.12 } };

export const NU = 31, NV = 37, JC = 33, NG = 5, NL = 30, RIM = 2 * NV + NU - 2;
const oB = NU * NV, oG = 2 * oB, oL = oG + (NG - 1) * RIM;
export const CLOTH_POINTS = oL + (NL - 1) * NU;
export const iF: Id2 = (i, j) => j * NU + i;
export const iB: Id2 = (i, j) => oB + j * NU + i;
const rim = (m: number): [number, number] => (m < NV ? [0, NV - 1 - m] : m < NV + NU - 1 ? [m - NV + 1, 0] : [NU - 1, m - NV - NU + 2]);
export const iG: Id2 = (m, k) => (k === 0 ? iF(...rim(m)) : k === NG ? iB(...rim(m)) : oG + (k - 1) * RIM + m);
export const iL: Id2 = (i, j) => (j === 0 ? iB(i, NV - 1) : oL + (j - 1) * NU + i);

/** เดินทุกเส้นของตาข่าย nu × nv: ชนิด 0 = เส้นผ้า · 1 = เฉลียง · 2 = กันพับ */
function eachLink(nu: number, nv: number, f: (ai: number, aj: number, bi: number, bj: number, type: 0 | 1 | 2) => void) {
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (i < nu - 1) f(i, j, i + 1, j, 0);
    if (j < nv - 1) f(i, j, i, j + 1, 0);
    if (i < nu - 1 && j < nv - 1) { f(i, j, i + 1, j + 1, 1); f(i + 1, j, i, j + 1, 1); }
    if (i < nu - 2) f(i, j, i + 2, j, 2);
    if (j < nv - 2) f(i, j, i, j + 2, 2);
  }
}

export function createCloth(m: FlapModel, view: ClothView) {
  const X = new Float32Array(CLOTH_POINTS * 3), X0 = new Float32Array(CLOTH_POINTS * 3), N3 = new Float32Array(CLOTH_POINTS * 3);
  const a0: number[] = [], b0: number[] = [], t0: number[] = [], span = [0];
  const web = (id: Id2, nu: number, nv: number) => { eachLink(nu, nv, (ai, aj, bi, bj, t) => { a0.push(id(ai, aj)); b0.push(id(bi, bj)); t0.push(t); }); span.push(a0.length); };
  web(iF, NU, NV); web(iB, NU, NV); web(iG, RIM, NG + 1); web(iL, NU, NL);
  const LA = Int32Array.from(a0), LB = Int32Array.from(b0), LT = Uint8Array.from(t0), LEN = new Float32Array(a0.length);
  const S = () => m.get(), front = () => m.plate("F"), back = () => m.plate("B"), depth = () => (m.on("gus") ? S().P.D : 0.12);
  const rowY = (j: number, h: number) => (j <= JC ? (h - BACK_TAB) * Math.pow(j / JC, 1.15) : h - BACK_TAB + (BACK_TAB * (j - JC)) / (NV - 1 - JC));
  let flatF: Pt[] = [], flatB: Pt[] = [], flatL: Pt[] = [], gx: number[] = [];

  /* ซับที่ปรับแยก: ย่นหรือตึงตามขนาดจริงของชิ้นซับ (lib/bag-reverse-lining) */
  let fitF = plateFit(front(), front(), "flat", 1), fitB = fitF, fitG = stripFit(1, 1, () => 1, () => 1, 1);
  /** จุดบนซับหน้า/หลังที่ตาข่าย i, j · ซับข้าง */
  const lin = (bk: boolean) => (i: number, j: number): Spot => { const p = node((bk ? iB : iF)(i, j)), h = (bk ? back() : front()).h, q = (bk ? fitB : fitF)((2 * i) / (NU - 1) - 1, rowY(j, h) / h), o = -0.2 - q.in; return [p[0] + p[3] * o + q.dx, p[1] + p[4] * o + q.up, p[2] + p[5] * o, p[3], p[4], p[5]]; };
  const linG = (i: number, k: number): Spot => { const p = node(iG(i, k)), o = -0.2 - fitG(gx[i] / gx[RIM - 1], k / NG); return [p[0] + p[3] * o, p[1] + p[4] * o, p[2] + p[5] * o, p[3], p[4], p[5]]; };

  /** ความยาวเส้นผ้าทุกเส้น = ระยะจริงบนแพทเทิร์น */
  function rests() {
    const grid = (s: Plate, nv: number, yy: (j: number) => number) => Array.from({ length: NU * nv }, (_, n): Pt => { const y = yy(Math.floor(n / NU)); return [halfAt(s, y) * ((2 * (n % NU)) / (NU - 1) - 1), y]; });
    const f = front(), b = back(), l = m.plate("FO"), L = l.h - BACK_TAB;
    flatF = grid(f, NV, (j) => rowY(j, f.h)); flatB = grid(b, NV, (j) => rowY(j, b.h)); flatL = grid(l, NL, (j) => L * (1 - j / (NL - 1)));
    gx = [0];
    for (let i = 1; i < RIM; i++) { const p = flatF[iF(...rim(i))], q = flatF[iF(...rim(i - 1))]; gx.push(gx[i - 1] + Math.hypot(p[0] - q[0], p[1] - q[1])); }
    const k = m.gLen("G") / gx[RIM - 1]; gx = gx.map((v) => v * k);
    const G = m.on("gus"), gd = gx.map((v) => (G ? m.gDep("G", v / gx[RIM - 1]) : 0.12));
    if (m.on("lin")) { const room = depth() * 0.4; fitF = plateFit(f, m.plate("LF"), "flat", room); fitB = plateFit(b, m.plate("LB"), "flat", room); if (G) fitG = stripFit(m.gLen("G"), m.gLen("LG"), (t) => m.gDep("G", t), (t) => m.gDep("LG", t), room); }
    let n = 0;
    const run = (p: (i: number, j: number) => Pt, nu: number, nv: number) => eachLink(nu, nv, (ai, aj, bi, bj) => { const u = p(ai, aj), v = p(bi, bj); LEN[n++] = Math.hypot(u[0] - v[0], u[1] - v[1]); });
    run((i, j) => flatF[j * NU + i], NU, NV); run((i, j) => flatB[j * NU + i], NU, NV); run((i, j) => [gx[i], (gd[i] * j) / NG], RIM, NG + 1); run((i, j) => flatL[j * NU + i], NU, NL);
  }
  /** แนวฝาจากขอบหลังพาดมาข้างหน้า · o = เปิดกี่ส่วน (0 ปิด – 1 เปิดสุด) */
  function flapPath(o: number): Pt[] {
    const D = depth(), L = m.plate("FO").h - BACK_TAB, out: Pt[] = [], n = (NL - 1) * 4;
    let z = -D / 2, y = back().h;
    for (let i = 0; i <= n; i++) {
      const s = (L * i) / n, k = clamp(s - D - 0.3, 0, 1), c = -90 * k * k * (3 - 2 * k), a = ((c + (112 - c) * o) * Math.PI) / 180;
      if (i % 4 === 0) out.push([y, z]);
      z += (Math.cos(a) * L) / n; y += (Math.sin(a) * L) / n;
    }
    return out;
  }
  function place() {
    rests();
    const D = depth(), set = (n: number, x: number, y: number, z: number) => { X[n * 3] = x; X[n * 3 + 1] = y; X[n * 3 + 2] = z; };
    for (let n = 0; n < oB; n++) { set(n, flatF[n][0], flatF[n][1], D / 2); set(oB + n, flatB[n][0], flatB[n][1], -D / 2); }
    for (let k = 1; k < NG; k++) for (let i = 0; i < RIM; i++) { const a = iF(...rim(i)) * 3, b = iB(...rim(i)) * 3, t = k / NG; set(iG(i, k), X[a] * (1 - t) + X[b] * t, X[a + 1] * (1 - t) + X[b + 1] * t, X[a + 2] * (1 - t) + X[b + 2] * t); }
    const p = flapPath(view.open);
    for (let j = 1; j < NL; j++) for (let i = 0; i < NU; i++) set(iL(i, j), flatL[j * NU + i][0], p[j][0] + 0.2, p[j][1] + 0.3);
    X0.set(X);
  }
  function normals() {
    N3.fill(0);
    const add = (id: Id2, nu: number, nv: number, s: number) => {
      for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
        const a = id(i, j) * 3, b = id(i + 1, j) * 3, c = id(i, j + 1) * 3, d = id(i + 1, j + 1) * 3;
        const ux = X[d] - X[a], uy = X[d + 1] - X[a + 1], uz = X[d + 2] - X[a + 2], vx = X[c] - X[b], vy = X[c + 1] - X[b + 1], vz = X[c + 2] - X[b + 2];
        const x = (uy * vz - uz * vy) * s, y = (uz * vx - ux * vz) * s, z = (ux * vy - uy * vx) * s;
        N3[a] += x; N3[a + 1] += y; N3[a + 2] += z; N3[b] += x; N3[b + 1] += y; N3[b + 2] += z; N3[c] += x; N3[c + 1] += y; N3[c + 2] += z; N3[d] += x; N3[d + 1] += y; N3[d + 2] += z;
      }
    };
    add(iF, NU, NV, 1); add(iB, NU, NV, -1); if (m.on("gus")) add(iG, RIM, NG + 1, -1); if (m.on("flap")) add(iL, NU, NL, -1);
    for (let n = 0; n < N3.length; n += 3) { const l = Math.hypot(N3[n], N3[n + 1], N3[n + 2]) || 1; N3[n] /= l; N3[n + 1] /= l; N3[n + 2] /= l; }
  }
  /** ผิวชิ้นหน้าที่ตำแหน่ง x, y อยู่ลึกเท่าไร (null = เลยปากขึ้นไป) */
  function frontZ(x: number, y: number, s: Plate): number | null {
    const H = S().P.H, i = clamp(Math.round(((x / halfAt(s, H * 0.8) + 1) / 2) * (NU - 1)), 0, NU - 1), a = X[iF(i, 0) * 3 + 1], b = X[iF(i, NV - 1) * 3 + 1];
    if (y > b) return null;
    const j = clamp((y - a) / (b - a), 0, 1), r = clamp(Math.round(Math.pow((j * H) / (H - BACK_TAB), 1 / 1.15) * JC), 0, NV - 1);
    let best = -99;
    for (let q = Math.max(0, r - 1); q <= Math.min(NV - 1, r + 1); q++) best = Math.max(best, X[iF(i, q) * 3 + 2]);
    return best;
  }
  /** ฝาวางทับปากและชิ้นหน้า ไม่ทะลุเข้าไป */
  function restFlap(k: number, i: number, s: Plate) {
    const f = iF(i, NV - 1) * 3, b = iB(i, NV - 1) * 3, z = X[k + 2], zf = X[f + 2], zb = X[b + 2];
    if (z <= zf + 0.05 && z >= zb - 0.2) { const y = X[b + 1] + (X[f + 1] - X[b + 1]) * clamp((z - zb) / (zf - zb || 1), 0, 1) + 0.12; if (X[k + 1] < y && X[k + 1] > y - 0.4) { X[k + 1] = y; return; } }
    const t = frontZ(X[k], X[k + 1], s);
    if (t !== null && z < t + 0.2) X[k + 2] += Math.min(0.5, t + 0.2 - z);
  }
  function step() {
    const st = S(), soft = st.soft / 100, bend = FABRIC_FEEL[st.fab].bend, still = view.grav === 0, D = depth(), fl = m.on("flap"), s = front(), hb = back().h, mid = (NU - 1) / 2;
    const g = still ? 0.0004 : 0.0035 + 0.0045 * soft, pr = (still ? 0.004 : 0.0085) * (0.15 + st.fill / 60), kb = still ? 0.35 : Math.min(0.5, bend * (1.6 - 1.4 * soft) + 0.01), ks = still ? 0.5 : 0.32;
    normals();
    for (let n = 0; n < CLOTH_POINTS; n++) {
      if (n >= oL && !fl) break;
      const k = n * 3; let px = 0, py = 0, pz = 0;
      if (n < oL) { const p = pr * Math.max(0.1, 1.15 - X[k + 1] / s.h); px = N3[k] * p; py = N3[k + 1] * p * 0.4; pz = N3[k + 2] * p; }
      const vx = (X[k] - X0[k]) * 0.94 + px, vy = (X[k + 1] - X0[k + 1]) * 0.94 + py - g, vz = (X[k + 2] - X0[k + 2]) * 0.94 + pz;
      X0[k] = X[k]; X0[k + 1] = X[k + 1]; X0[k + 2] = X[k + 2]; X[k] += vx; X[k + 1] += vy; X[k + 2] += vz;
    }
    // ผ้าและซับยังพอพยุงทรงไว้ ยิ่งนิ่มยิ่งพยุงน้อย
    const hold = still ? 0.08 : (0.009 + 0.05 * (1 - soft) * (1 - soft)) * (view.grav === 2 ? 0.35 : 1);
    for (let n = 0; n < oB; n++) for (let q = 0; q < 2; q++) { const p = q ? flatB[n] : flatF[n], k = (q ? oB + n : n) * 3; X[k] += (p[0] - X[k]) * hold * 0.35; X[k + 1] += (p[1] - X[k + 1]) * hold; X[k + 2] += ((q ? -D : D) / 2 - X[k + 2]) * hold * 0.6; }
    if (fl && view.open <= 0.02) {
      const pa = flapPath(0), w = 0.03 + 0.05 * (1 - soft);
      for (let j = 1; j < NL; j++) for (let i = 0; i < NU; i++) { const k = iL(i, j) * 3, t = frontZ(X[k], pa[j][0], s), z = pa[j][1] > D / 2 && t !== null ? Math.max(t + 0.25, pa[j][1]) : pa[j][1]; X[k] += (flatL[j * NU + i][0] - X[k]) * w; X[k + 1] += (pa[j][0] - X[k + 1]) * w; X[k + 2] += (z - X[k + 2]) * w; }
    }
    const fp = fl && view.open > 0.02 ? flapPath(view.open) : null;
    for (let it = 0; it < 14; it++) {
      const flip = it % 2 === 1;
      for (let q = 0; q < 4; q++) {
        if (q === 3 && !fl) continue;
        const s0 = span[q], e0 = span[q + 1], bk = q === 2 ? Math.max(kb, 0.12) : kb;
        for (let e = s0; e < e0; e++) {
          const n = flip ? s0 + e0 - 1 - e : e, a = LA[n] * 3, b = LB[n] * 3, x = X[b] - X[a], y = X[b + 1] - X[a + 1], z = X[b + 2] - X[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-6, L = LEN[n], t = LT[n];
          if (t === 2 && l >= L) continue;
          const w = ((l - L) / l) * 0.5 * (t === 0 ? 1 : t === 1 ? ks : bk);
          X[a] += x * w; X[a + 1] += y * w; X[a + 2] += z * w; X[b] -= x * w; X[b + 1] -= y * w; X[b + 2] -= z * w;
        }
      }
      for (let n = 0; n < oB; n++) { const a = n * 3 + 2, b = (oB + n) * 3 + 2, d = 0.12 - (X[a] - X[b]); if (d > 0) { X[a] += d / 2; X[b] -= d / 2; } }
      if (view.grav === 2) for (let i = mid - 2; i <= mid + 2; i++) { const k = iB(i, NV - 1) * 3; X[k] = flatB[(NV - 1) * NU + i][0]; X[k + 1] = hb; X[k + 2] = -D / 2; }
      else {
        for (let k = 0; k < X.length; k += 3) if (X[k + 1] < 0.06) { X[k + 1] = 0.06; X[k] -= (X[k] - X0[k]) * 0.6; X[k + 2] -= (X[k + 2] - X0[k + 2]) * 0.6; }
        const w = still ? 0.03 : 0.012;
        for (let j = JC - 6; j < NV; j++) for (let q = 0; q < 2; q++) { const k = (q ? iF : iB)(mid, j) * 3; X[k] -= X[k] * w * 2; X[k + 2] += ((q ? D : -D) / 2 - X[k + 2]) * w; }
        for (let i = 8; i < NU - 8; i++) { let k = iB(i, 0) * 3; X[k + 2] += (-D / 2 - X[k + 2]) * 0.1; k = iF(i, 0) * 3; X[k + 2] += (D / 2 - X[k + 2]) * 0.1; }
      }
      if (fl) {
        for (let j = 1; j < NL; j++) for (let i = 0; i < NU; i++) {
          const k = iL(i, j) * 3;
          if (fp) { const w = 0.12 * view.open; X[k] += (flatL[j * NU + i][0] - X[k]) * w; X[k + 1] += (fp[j][0] - X[k + 1]) * w; X[k + 2] += (fp[j][1] - X[k + 2]) * w; }
          if (view.open < 0.5) restFlap(k, i, s);
        }
        if (view.open < 0.3 && st.hw.clo !== "none") for (let i = mid - 4; i <= mid + 4; i++) { const k = iL(i, NL - 9) * 3, t = frontZ(X[k], X[k + 1], s); if (t !== null) X[k + 2] += (t + 0.22 - X[k + 2]) * 0.25; }
      }
    }
  }
  function onGrid(id: Id2, nu: number, nv: number, u: number, v: number, off: number): Spot {
    u = clamp(u, 0, nu - 1.001); v = clamp(v, 0, nv - 1.001);
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = [0, 0, 0, 0, 0, 0], cs = [id(i, j), id(i + 1, j), id(i, j + 1), id(i + 1, j + 1)], ws = [(1 - a) * (1 - b), a * (1 - b), (1 - a) * b, a * b];
    for (let c = 0; c < 4; c++) for (let d = 0; d < 3; d++) { o[d] += X[cs[c] * 3 + d] * ws[c]; o[d + 3] += N3[cs[c] * 3 + d] * ws[c]; }
    for (let d = 0; d < 3; d++) o[d] += o[d + 3] * off;
    return o;
  }
  const rowOf = (y: number, h: number) => (y < h - BACK_TAB ? Math.pow(Math.max(0, y) / (h - BACK_TAB), 1 / 1.15) * JC : JC + ((y - h + BACK_TAB) / BACK_TAB) * (NV - 1 - JC));
  const node = (n: number): Spot => [X[n * 3], X[n * 3 + 1], X[n * 3 + 2], N3[n * 3], N3[n * 3 + 1], N3[n * 3 + 2]];
  const loopBack = (): Spot[] => Array.from({ length: RIM }, (_, i) => node(iG(i, NG)));
  const loopFlap = (): Spot[] => { const a: Spot[] = []; for (let j = 0; j < NL; j++) a.push(node(iL(0, j))); for (let i = 1; i < NU; i++) a.push(node(iL(i, NL - 1))); for (let j = NL - 2; j >= 0; j--) a.push(node(iL(NU - 1, j))); return a; };
  /** จุดบนแพทเทิร์น (x, y ของชิ้น) → จุดบนกระเป๋า · off = ลอยออกจากผิว */
  function map3(id: PieceId, x: number, y: number, off = 0): Spot {
    const mm = MAIN[id] ?? id, ins = LINING_IDS[id] ? -0.22 : 0;
    if (mm === "F" || mm === "B") { const s = m.plate(id as "F" | "B" | "LF" | "LB"), r = m.plate(mm), u = x / Math.max(0.5, halfAt(s, y)), q = ins ? (mm === "F" ? fitF : fitB)(clamp(u, -1, 1), clamp(y / s.h, 0, 1)) : null, p = onGrid(mm === "F" ? iF : iB, NU, NV, ((u + 1) / 2) * (NU - 1), rowOf((y / s.h) * r.h, r.h), off + ins - (q?.in ?? 0)); if (q) { p[0] += q.dx; p[1] += q.up; } return p; }
    if (mm === "FO") {
      const s = m.plate(id as "FO" | "FI"), L = m.plate("FO").h - BACK_TAB, d = s.h - y - (id === "FO" ? BACK_TAB : 0);
      if (d < 0) return onGrid(iB, NU, NV, ((x / halfAt(s, s.h) + 1) / 2) * (NU - 1), NV - 1 + (d / BACK_TAB) * (NV - 1 - JC), off);
      return onGrid(iL, NU, NL, ((x / Math.max(0.5, halfAt(s, y)) + 1) / 2) * (NU - 1), (d / L) * (NL - 1), off + (id === "FI" ? -0.12 : 0));
    }
    if (mm === "G") { const q = id as "G" | "LG", t = clamp(x / m.gLen(q) + 0.5, 0, 1), v = t * gx[RIM - 1]; let k = 0; while (k < RIM - 2 && gx[k + 1] < v) k++; return onGrid(iG, RIM, NG + 1, k + (v - gx[k]) / (gx[k + 1] - gx[k] || 1), (1 - y / m.gDep(q, t)) * NG, off + ins); }
    const W = S().P.W;
    if (id === "PB") return onGrid(iF, NU, NV, ((x / (W / 2) + 1) / 2) * (NU - 1), rowOf(m.zipY() + 0.7 - (18 - y) / 2, front().h), -0.12);
    if (id === "LP") return onGrid(iB, NU, NV, (NU - 1) / 2 + (x / W) * (NU - 1) * 0.5, NV - 1 - ((5 - y) / 5) * 3.5, 0.35 + off);
    const p = m.on("flap") ? loopBack().concat(loopFlap().reverse()) : loopBack();   // เทปกุ๊น
    return p[clamp(Math.round((x / m.bindLen() + 0.5) * (p.length - 1)), 0, p.length - 1)];
  }
  return { X, N3, rests, place, step, normals, map3, lin, linG, loopBack, loopFlap };
}
export type Cloth = ReturnType<typeof createCloth>;
