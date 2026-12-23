/**
 * 👜 ท่าปิดปากกระเป๋า (2026-12-23 · เจ้าของเลือกแบบ B + ข้อ 1, 2, 3, 5) — คำนวณล้วน ไม่มี React/three
 *   1) หาปาก: กลางขอบหน้า + กลางขอบหลัง (เดาเอง หรือคนแตะเลือก)
 *   2) ทรงเป้าหมายตอนปิด: ปากหน้า/หลังเอนเข้าหากัน · ความยาวผ้าเท่าเดิม (มุมหุบเข้า) · ผ้าข้างพับเข้าใน · หูตามขอบที่ติด
 *   3) lib/bag-drape ดึงผ้าไปหาเป้าทีละนิด + แรงโน้มถ่วง + ความแข็งรายชิ้น → เก็บ 2 ภาพ (ครึ่งทาง · ปิดสุด)
 *   4) ตอนโชว์: เส้นโค้งผ่าน เปิด → ครึ่งทาง → ปิด (foldPos) — ไม่ต้องคำนวณผ้าซ้ำบนเครื่องลูกค้า
 *   เก็บที่ model3d.close (ทรงเดิมไม่ถูกแตะ) · ใช้ได้เฉพาะกับทรงที่คำนวณไว้ (close.base) · คู่มือ docs/fabric-lay.md
 */
import { cleanDrapeParams, createDrape, sheetsOf, DRAPE_DEFAULT, type DrapeMesh, type DrapeParams, type Vec3 } from "@/lib/bag-drape";

export type CloseParams = {
  /** ช่วงกลางปากที่ประกบกัน (0–1 ของความกว้าง) */ width: number;
  /** ปิดชิดแค่ไหน (1 = ชิดสุด) */ tight: number;
  /** เวลาเล่น (วินาที) */ secs: number;
  /** กลางขอบปาก หน้า/หลัง ที่คนเลือกเอง (ตำแหน่งบนทรงเปิด ซม.) · ไม่มี = ระบบหาเอง */ front?: Vec3; back?: Vec3;
  /** ความแข็งทั้งใบ/รายชิ้น (แบบเดียวกับแท็บทิ้งตัว) */ stiff: number; per?: Record<string, number>;
};
/** ค่าตั้งต้น = ค่าที่เจ้าของเลือกใน widget */
export const CLOSE_DEFAULT: CloseParams = { width: 0.42, tight: 0.82, secs: 1.6, stiff: DRAPE_DEFAULT.stiff };

const lim = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
const vec = (v: unknown): Vec3 | undefined => (Array.isArray(v) && v.length === 3 && v.every((x) => Number.isFinite(Number(x)) && Math.abs(Number(x)) < 1e4) ? (v.map((x) => Math.round(Number(x) * 100) / 100) as Vec3) : undefined);
export function cleanCloseParams(raw: unknown): CloseParams {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = cleanDrapeParams({ stiff: o.stiff, per: o.per }), front = vec(o.front), back = vec(o.back);
  return {
    width: lim(o.width, 0.1, 0.8, CLOSE_DEFAULT.width), tight: lim(o.tight, 0.3, 1, CLOSE_DEFAULT.tight), secs: lim(o.secs, 0.5, 5, CLOSE_DEFAULT.secs),
    stiff: d.stiff, ...(d.per ? { per: d.per } : {}), ...(front && back ? { front, back } : {}),
  };
}

const sm = (v: number) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };

export type CloseMouth = { front: Vec3; back: Vec3 };
/** เดากลางขอบปากหน้า/หลัง: ผืนที่กว้างเกินครึ่งใบ (ไม่ใช่หู) · จุดบนสุดช่วงกลางใบของแต่ละฝั่ง · หาไม่เจอ = null */
export function guessMouth(m: DrapeMesh): CloseMouth | null {
  const { rest } = m, soft = m.bodies.filter((b) => !b.rigid && b.verts.length);
  if (!soft.length) return null;
  const span = (vs: number[], k: number): [number, number] => { let a = Infinity, b = -Infinity; for (const i of vs) { const v = rest[i * 3 + k]; if (v < a) a = v; if (v > b) b = v; } return [a, b]; };
  const every = soft.flatMap((b) => b.verts), X = span(every, 0), Z = span(every, 2);
  const w = X[1] - X[0] >= Z[1] - Z[0] ? 0 : 2, d = 2 - w, W = w ? Z : X, D = w ? X : Z, wide = W[1] - W[0], deep = D[1] - D[0];
  if (!(wide > 0) || !(deep > 0)) return null;
  const c = (W[0] + W[1]) / 2, cd = (D[0] + D[1]) / 2;
  const main = soft.filter((b) => { const q = span(b.verts, w); return q[1] - q[0] >= wide * 0.55; }).flatMap((b) => b.verts);
  const top = (side: 1 | -1): Vec3 | null => {
    const mid = main.filter((i) => Math.abs(rest[i * 3 + w] - c) < wide * 0.14 && (rest[i * 3 + d] - cd) * side > deep * 0.12);
    if (!mid.length) return null;
    const hi = Math.max(...mid.map((i) => rest[i * 3 + 1])), rim = mid.filter((i) => rest[i * 3 + 1] > hi - m.cell * 0.7);
    const p: Vec3 = [0, hi, 0]; p[w] = c; p[d] = rim.reduce((n, i) => n + rest[i * 3 + d], 0) / rim.length;
    return p;
  };
  const front = top(1), back = top(-1);
  return front && back ? { front, back } : null;
}

export type ClosePlan = { /** ทิศขวางใบ / ทิศหลัง→หน้า (แนวราบ) */ ax: [number, number]; fx: [number, number]; ca: number; cb: number; half: number; depth: number; lo: number; high: number; edge: number; width: number; tight: number };
/** เตรียมสูตรท่าปิด · จุดที่เลือกใช้ไม่ได้ (ใกล้กันเกิน/ต่างระดับมาก/อยู่ติดก้น) = null */
export function closePlan(m: DrapeMesh, p: CloseParams, mouth?: CloseMouth | null): ClosePlan | null {
  const q = mouth ?? (p.front && p.back ? { front: p.front, back: p.back } : guessMouth(m));
  if (!q) return null;
  const { front: F, back: B } = q, dx = F[0] - B[0], dz = F[2] - B[2], gap = Math.hypot(dx, dz), H = m.hi[1] - m.lo[1], lo = m.lo[1], high = (F[1] + B[1]) / 2;
  if (!(gap > m.cell * 0.8) || Math.abs(F[1] - B[1]) > Math.max(gap, H * 0.25) || high - lo < H * 0.2) return null;
  const fx: [number, number] = [dx / gap, dz / gap], ax: [number, number] = [fx[1], -fx[0]];
  let a0 = Infinity, a1 = -Infinity;
  for (const b of m.bodies) if (!b.rigid) for (const i of b.verts) if (m.rest[i * 3 + 1] <= high + m.cell && m.rest[i * 3 + 1] > lo + (high - lo) * 0.5) { const a = m.rest[i * 3] * ax[0] + m.rest[i * 3 + 2] * ax[1]; if (a < a0) a0 = a; if (a > a1) a1 = a; }
  if (!(a1 - a0 > m.cell)) return null;
  const half = (a1 - a0) / 2, depth = gap / 2;
  // มุมปากต้องหุบตามเท่าไร ขอบหน้า/หลังถึงโค้งเข้าหากันได้โดยผ้าไม่ยืด
  const edge = Math.max(0, Math.min(1, 1 - (0.85 * (1 - p.width) * half) / (1.5 * depth * p.tight)));
  return { ax, fx, ca: (a0 + a1) / 2, cb: ((F[0] + B[0]) * fx[0] + (F[2] + B[2]) * fx[1]) / 2, half, depth, lo, high, edge, width: p.width, tight: p.tight };
}

/** ตำแหน่งเป้าหมายของจุดหนึ่งตอนปิดไป e (0 = เปิด · 1 = ปิด) */
export function closeAt(P: ClosePlan, e: number, x: number, y: number, z: number): Vec3 {
  if (e <= 0) return [x, y, z];
  const a = x * P.ax[0] + z * P.ax[1] - P.ca, b = x * P.fx[0] + z * P.fx[1] - P.cb, u = Math.max(0, Math.min(1, (y - P.lo) / (P.high - P.lo)));
  const D = P.depth, amt = e * P.tight * Math.pow(u, 1.2), r = Math.abs(a) / P.half;
  const lean = (q: number) => amt * (P.edge + (1 - P.edge) * (1 - sm((q - P.width) / (1 - P.width))));
  const f = lean(r), t = Math.abs(b), t2 = t <= D ? t * (1 - f) : t - D * f;   // ชั้นนอก (หู) เลื่อนตามขอบ ไม่ถูกบีบ
  // ความยาวขอบเท่าเดิม: โค้งเข้ากลางเท่าไร มุมก็ขยับเข้าเท่านั้น
  let a2 = 0; const N = 16, h = Math.abs(a) / N;
  for (let i = 0; i < N; i++) { const s = (D * (lean((i * h) / P.half) - lean(((i + 1) * h) / P.half))) / (h || 1); a2 += h * Math.sqrt(1 - Math.min(0.9, s * s)); }
  // ผ้าข้างแคบลง → ส่วนเกินพับเข้าใน
  const tuck = Math.max(0, D - t) * Math.sqrt(Math.max(0, 1 - (1 - f) ** 2)) * sm((r - 0.8) / 0.2);
  const an = Math.sign(a) * Math.max(0, a2 - tuck) + P.ca, bn = Math.sign(b) * t2 + P.cb, H = P.high - P.lo;
  const side = Math.min(H * 0.9, Math.hypot(D * f, Math.abs(a) - a2 + tuck));
  return [an * P.ax[0] + bn * P.fx[0], y - (H - Math.sqrt(H * H - side * side)) * u, an * P.ax[1] + bn * P.fx[1]];
}

const STICK = 4;
/**
 * ชิ้นเล็ก (หู · กุ๊น · ป้าย) ส่วนที่แนบผ้าผืนใหญ่ → ขยับตามผ้าผืนนั้น กันโผล่ทะลุ/ลอยหลุดตอนผ้าโค้ง
 *   คืน = ตัวแก้ตำแหน่ง (เรียกหลัง skinTo) · แนบ ≤ near ซม. = ตามเต็มที่ · ไกลกว่านั้นค่อย ๆ ปล่อย
 */
export function stickSmall(m: DrapeMesh, near: number): (out: Float32Array[]) => void {
  const area = (p: Float32Array, ix: Uint32Array) => { let t = 0; for (let k = 0; k < ix.length; k += 3) { const a = ix[k] * 3, b = ix[k + 1] * 3, c = ix[k + 2] * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], u = p[c] - p[a], v = p[c + 1] - p[a + 1], w = p[c + 2] - p[a + 2]; t += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) / 2; } return t; };
  const heads = m.bodies.filter((b) => !b.rigid).flatMap((b) => [b.mesh, ...b.riders]), areas = new Map(heads.map((h) => [h, area(m.shapes[h].pos, m.shapes[h].idx)]));
  const big = Math.max(0, ...areas.values()) * 0.2, hosts = heads.filter((h) => (areas.get(h) ?? 0) >= big), R = near * 3;
  const cells = new Map<string, number[]>(), at = (x: number, y: number, z: number) => `${Math.floor(x / R)},${Math.floor(y / R)},${Math.floor(z / R)}`;
  for (const h of hosts) { const p = m.shapes[h].pos; for (let v = 0; v < p.length; v += 3) { const k = at(p[v], p[v + 1], p[v + 2]), l = cells.get(k); if (l) l.push(h, v); else cells.set(k, [h, v]); } }
  type Link = { h: number; v: number; host: number[]; from: number[]; w: number[]; k: number };
  const links: Link[] = [];
  for (const h of heads) {
    if (hosts.includes(h)) continue;
    const p = m.shapes[h].pos;
    for (let v = 0; v < p.length; v += 3) {
      const best: [number, number, number][] = [];
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        const l = cells.get(at(p[v] + i * R, p[v + 1] + j * R, p[v + 2] + k * R)); if (!l) continue;
        for (let q = 0; q < l.length; q += 2) {
          const o = m.shapes[l[q]].pos, u = l[q + 1], d = Math.hypot(o[u] - p[v], o[u + 1] - p[v + 1], o[u + 2] - p[v + 2]);
          if (d >= R || (best.length === STICK && d >= best[STICK - 1][0])) continue;
          best.push([d, l[q], u]); best.sort((a, b) => a[0] - b[0]); if (best.length > STICK) best.pop();
        }
      }
      if (!best.length) continue;
      const w = best.map((b) => 1 / (b[0] + 0.05)), t = w.reduce((a, b) => a + b, 0);
      links.push({ h, v, host: best.map((b) => b[1]), from: best.map((b) => b[2]), w: w.map((x) => x / t), k: 1 - sm((best[0][0] - near) / (R - near)) });
    }
  }
  return (out) => {
    for (const l of links) {
      const o = out[l.h], src = m.shapes[l.h].pos;
      for (let a = 0; a < 3; a++) { let d = 0; for (let q = 0; q < l.w.length; q++) d += (out[l.host[q]][l.from[q] + a] - m.shapes[l.host[q]].pos[l.from[q] + a]) * l.w[q]; o[l.v + a] += (src[l.v + a] + d - o[l.v + a]) * l.k; }
    }
    for (const h of new Set(links.map((l) => l.h))) m.sheet.forEach((s, i) => { if (s === h && i !== h) out[i].set(out[h]); });
  };
}

/** ขั้นคำนวณ: เคลื่อน 130 ก้าว + รอนิ่ง → เก็บครึ่งทาง · อีกครึ่ง + รอนิ่ง → เก็บตอนปิด */
const MOVE = 130, REST_MID = 50, REST_END = 130;
export const CLOSE_STEPS = MOVE * 2 + REST_MID + REST_END;
export type CloseRun = { /** ทำต่อ n ก้าว → เสร็จหรือยัง */ advance: (n: number) => boolean; /** 0–1 */ progress: () => number; /** ทรงตอนนี้ (ดูสดระหว่างคิด) */ skinTo: (out: Float32Array[]) => void; /** [ครึ่งทาง, ปิดสุด] ต่อชั้นในโมเดล */ frames: Float32Array[][] };
export function createClose(m: DrapeMesh, p: CloseParams, plan: ClosePlan, keysOf: (mesh: number) => string[]): CloseRun {
  // หู (ผืนที่โผล่พ้นปาก) ต้องอยู่ทรง ไม่งั้นยวบระหว่างปิด
  const top = m.bodies.filter((b) => !b.rigid && b.verts.some((i) => m.rest[i * 3 + 1] > plan.high + (m.hi[1] - m.lo[1]) * 0.08));
  const strap = new Set(top.flatMap((b) => [b.mesh, ...b.riders]));
  const params: DrapeParams = { stiff: p.stiff, fill: 0, hold: "table", per: { ...p.per, "~strap": 0.95 } };
  const d = createDrape(m, params, (i) => (strap.has(i) ? ["~strap"] : keysOf(i)));
  // ขอบปากช่วงที่ประกบ = ดึงแรงกว่าที่อื่น
  const grip = new Float32Array(m.n);
  for (const b of m.bodies) if (!b.rigid) for (const i of b.verts) {
    const x = m.rest[i * 3], y = m.rest[i * 3 + 1], z = m.rest[i * 3 + 2];
    const a = Math.abs(x * plan.ax[0] + z * plan.ax[1] - plan.ca), t = Math.abs(x * plan.fx[0] + z * plan.fx[1] - plan.cb);
    if (Math.abs(y - plan.high) < m.cell * 1.3 && a < plan.half * Math.max(0.12, plan.width) && t > plan.depth * 0.7) grip[i] = 0.35;
  }
  const stick = stickSmall(m, m.cell * 0.25), spare: Float32Array[] = [];
  // ชั้นที่จอไม่ได้วาดไม่มีช่องมาให้ → ใช้ช่องสำรอง (ชิ้นเล็กอาจเกาะตามชั้นนั้น)
  const skinTo = (o: Float32Array[]) => { const all = m.shapes.map((s, i) => o[i] ?? (spare[i] ??= new Float32Array(s.pos.length))); d.skinTo(all); stick(all); };
  const frames: Float32Array[][] = [];
  const snap = () => { const o = m.shapes.map((s) => new Float32Array(s.pos.length)); skinTo(o); frames.push(o); };
  let k = 0;
  return {
    frames, progress: () => k / CLOSE_STEPS, skinTo,
    advance: (n) => {
      for (let j = 0; j < n && k < CLOSE_STEPS; j++, k++) {
        const e = k < MOVE ? k / MOVE / 2 : k < MOVE + REST_MID ? 0.5 : Math.min(1, 0.5 + (k - MOVE - REST_MID) / MOVE / 2);
        if (k % 3 === 0 && (k <= MOVE + 3 || k >= MOVE + REST_MID) && k <= MOVE * 2 + REST_MID + 3) d.setGoal((x, y, z) => closeAt(plan, e, x, y, z), grip);
        d.advance(1);
        if (k === MOVE + REST_MID - 1 || k === CLOSE_STEPS - 1) snap();
      }
      return k >= CLOSE_STEPS;
    },
  };
}

/** ตำแหน่งตอนปิดไป e: โค้งเรียบผ่าน เปิด (0) → ครึ่งทาง (0.5) → ปิด (1) */
export function foldPos(base: ArrayLike<number>, mid: ArrayLike<number>, end: ArrayLike<number>, e: number, out: Float32Array): void {
  const a = 2 * (e - 0.5) * (e - 1), b = 4 * e * (1 - e), c = 2 * e * (e - 0.5);
  for (let i = 0; i < out.length; i++) out[i] = base[i] * a + mid[i] * b + end[i] * c;
}

// ───────── ไฟล์ท่าปิด (เก็บเฉพาะตำแหน่ง · ชั้นที่ใช้จุดชุดเดียวกันเก็บครั้งเดียว)
export type PackedClose = { v: 1; kind: "close"; box: number[]; /** จำนวนจุดต่อชั้น */ n: number[]; /** ชั้นที่ i ใช้จุดของชั้นไหน */ sheet: number[]; f: string[][] };
const b64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
export function packClose(shapes: { pos: Float32Array }[], frames: Float32Array[][]): PackedClose {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], sheet = sheetsOf(shapes);
  for (const f of frames) for (const p of f) for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < lo[k]) lo[k] = p[i]; if (p[i] > hi[k]) hi[k] = p[i]; }
  const span = [0, 1, 2].map((k) => hi[k] - lo[k] || 1);
  return {
    v: 1, kind: "close", box: [...lo, ...span].map((v) => Math.round(v * 1e4) / 1e4), n: shapes.map((s) => s.pos.length / 3), sheet,
    f: frames.map((f) => f.map((p, i) => { if (sheet[i] !== i) return ""; const q = new Uint16Array(p.length); for (let j = 0; j < p.length; j++) { const k = j % 3; q[j] = Math.max(0, Math.min(65535, Math.round(((p[j] - lo[k]) / span[k]) * 65535))); } return b64(new Uint8Array(q.buffer)); })),
  };
}
export function unpackClose(j: PackedClose): Float32Array[][] {
  if (!j || j.v !== 1 || j.kind !== "close" || !Array.isArray(j.f) || j.f.length !== 2 || !Array.isArray(j.n)) throw new Error("bad close file");
  return j.f.map((f) => {
    const out: Float32Array[] = [];
    f.forEach((s, i) => {
      if (j.sheet[i] !== i && out[j.sheet[i]]) { out.push(out[j.sheet[i]]); return; }
      const u = unb64(s), q = new Uint16Array(u.buffer, 0, u.byteLength >> 1), p = new Float32Array(q.length);
      for (let k = 0; k < q.length; k++) p[k] = (q[k] / 65535) * j.box[(k % 3) + 3] + j.box[k % 3];
      out.push(p);
    });
    return out;
  });
}
