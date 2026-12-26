/**
 * 🧊→✂️ แกะไฟล์โมเดล 3D (.glb) เป็นชิ้นแบบตัด — สูตรบริสุทธิ์ ไม่มีหน้าจอ ไม่ใช้ AI ไม่ต่อฐานข้อมูล
 *   เจ้าของเลือก 2026-12-26 "ทำบอมจาก 3D: เริ่มจากไฟล์โมเดล 3D"
 *
 *   ได้แบบ 3 ระดับ (บอกทุกชิ้นว่าอยู่ระดับไหน — ห้ามโชว์รวม ๆ ว่าแม่น):
 *     exact  = ไฟล์จาก CLO เก็บพิกัดแบบตัดไว้ในช่อง UV เป็นมิลลิเมตร → ดึงออกมาตรง ๆ
 *     scaled = มีพิกัดแบบตัด แต่ไม่ใช่มิลลิเมตร → ปรับขนาดเทียบกับผิว 3D (คลาดตามการยืดของผ้าตอนจำลอง)
 *     flat   = ไม่มีพิกัดแบบตัด → แบ่งชิ้นตามรอยหักมุม แล้วคลี่ผิวให้แบน = ร่างแรกเท่านั้น
 *   CLO ส่งออก 1 ชิ้นเป็นผิวหน้า + ผิวหลัง + ขอบหนา → รวมกลับเป็นชิ้นเดียว · รูปเดียวกันอยู่คนละที่ = จำนวน +1
 *   เส้นที่ได้ = เส้นรอบชิ้นในโมเดล ซึ่งไม่บอกว่ารวมเผื่อเย็บแล้วหรือยัง → หน้าจอต้องถามผู้ใช้
 *
 * ใช้ที่: app/fabric-calc/model-import.tsx · เทสต์ lib/__tests__/model-to-pattern.test.ts · คู่มือ docs/pattern-to-bom.md
 */
import { loopShape } from "@/lib/pattern-dxf-import";
import { flattenShape, type Pt, type Shape } from "@/lib/pattern-shape";

export type RawMesh = { name: string; mat: string; pos: Float64Array; uv: Float64Array | null; idx: Uint32Array };
/** pos = จุดบนผิว 3D (ซม.) · flat = จุดเดียวกันบนแบบตัด (x,y ซม. · y ลง · มุมซ้ายบน 0,0) */
/** id = ชื่อผิวคงที่ (ใช้สั่งรวม/ตัดชิ้นในทางคลี่เอง) */
export type ModelSurface = { id: string; pos: Float32Array; flat: Float32Array; idx: Uint32Array };
/** ค่าสั่งแกะ: longestCm = ด้านยาวสุดของใบจริง · crease = มุมหักที่ถือเป็นรอยเย็บ · joins = รวมผิวคู่นี้เป็นชิ้นเดียว · cuts = ผ่าครึ่งผิวนี้ (แกน 0 ซ้าย/ขวา · 1 บน/ล่าง · 2 หน้า/หลัง) */
export type ModelOpts = { crease?: number; ignoreUv?: boolean; longestCm?: number; joins?: [string, string][]; cuts?: { id: string; axis: 0 | 1 | 2 }[] };
export type ModelPieceMode = "exact" | "scaled" | "flat";
export type ModelPiece = {
  key: string; mode: ModelPieceMode; count: number;
  shape: Shape; holes: Shape[]; w: number; h: number; area: number; perimeter: number;
  mat: string;
  /** ค่าคลาดกลาง (%) ของความยาวเส้นบนแบบเทียบกับผิว 3D */ err: number;
  /** ผิวไว้วาดภาพ 3D (ซม.) — 1 รายการต่อ 1 ชิ้นจริง */ surfaces: ModelSurface[];
};
/** อะไหล่ที่อยู่ในไฟล์ · len = ความยาวซิป (ซม.) ถ้าอ่านได้ */
export type ModelTrim = { name: string; count: number; zip: boolean; len: number | null };
export type ModelImport = { pieces: ModelPiece[]; trims: ModelTrim[]; clo: boolean; size: [number, number, number]; skipped: number };
export class ModelReadError extends Error { constructor(public code: "format" | "compressed" | "empty") { super(code); } }

// ───────── 1) อ่าน .glb ─────────
const COMP: Record<number, [number, (d: DataView, o: number) => number, number]> = {
  5120: [1, (d, o) => d.getInt8(o), 127], 5121: [1, (d, o) => d.getUint8(o), 255], 5122: [2, (d, o) => d.getInt16(o, true), 32767],
  5123: [2, (d, o) => d.getUint16(o, true), 65535], 5125: [4, (d, o) => d.getUint32(o, true), 1], 5126: [4, (d, o) => d.getFloat32(o, true), 1],
};
const NUM: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
type GNode = { name?: string; mesh?: number; children?: number[]; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] };
type GJson = {
  asset?: { generator?: string }; scene?: number; scenes?: { nodes?: number[] }[]; nodes?: GNode[]; materials?: { name?: string }[];
  meshes?: { name?: string; primitives: { attributes: Record<string, number>; indices?: number; material?: number; mode?: number; extensions?: Record<string, unknown> }[] }[];
  accessors?: { bufferView?: number; byteOffset?: number; componentType: number; count: number; type: string; normalized?: boolean }[];
  bufferViews?: { byteOffset?: number; byteStride?: number }[]; extensionsRequired?: string[];
};
/** เมทริกซ์ 4×4 เรียงตามคอลัมน์ (แบบ glTF) */
const mul = (a: number[], b: number[]) => { const r = new Array<number>(16).fill(0); for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) r[c * 4 + i] += a[k * 4 + i] * b[c * 4 + k]; return r; };
function localMatrix(n: GNode): number[] {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1], [a, b, c] = n.scale ?? [1, 1, 1], t = n.translation ?? [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
    2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, t[0], t[1], t[2], 1];
}
export function readGlb(buf: ArrayBuffer): { meshes: RawMesh[]; clo: boolean } {
  const dv = new DataView(buf);
  if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) throw new ModelReadError("format");
  const jl = dv.getUint32(12, true);
  let j: GJson;
  try { j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))) as GJson; } catch { throw new ModelReadError("format"); }
  if (j.extensionsRequired?.some((e) => /draco|meshopt/i.test(e))) throw new ModelReadError("compressed");
  const bin = 28 + jl;
  const read = (i: number): Float64Array => {
    const a = j.accessors![i], n = NUM[a.type] ?? 1, [sz, get, max] = COMP[a.componentType], out = new Float64Array(a.count * n);
    if (a.bufferView == null) return out;
    const v = j.bufferViews![a.bufferView], o = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), st = v.byteStride || sz * n, k = a.normalized ? 1 / max : 1;
    for (let r = 0; r < a.count; r++) for (let c = 0; c < n; c++) out[r * n + c] = get(dv, o + r * st + c * sz) * k;
    return out;
  };
  const meshes: RawMesh[] = [];
  const walk = (i: number, m0: number[], depth: number) => {
    const nd = j.nodes?.[i]; if (!nd || depth > 60) return;
    const m = mul(m0, localMatrix(nd));
    if (nd.mesh != null) for (const p of j.meshes![nd.mesh].primitives) {
      if (p.attributes.POSITION == null || (p.mode ?? 4) !== 4) continue;
      const pos = read(p.attributes.POSITION);
      for (let q = 0; q < pos.length; q += 3) { const [x, y, z] = [pos[q], pos[q + 1], pos[q + 2]]; for (let c = 0; c < 3; c++) pos[q + c] = m[c] * x + m[4 + c] * y + m[8 + c] * z + m[12 + c]; }
      const uv = p.attributes.TEXCOORD_0 != null ? read(p.attributes.TEXCOORD_0) : null;
      const idx = p.indices != null ? Uint32Array.from(read(p.indices)) : Uint32Array.from({ length: pos.length / 3 }, (_, q) => q);
      meshes.push({ name: nd.name || j.meshes![nd.mesh].name || "", mat: j.materials?.[p.material ?? -1]?.name ?? "", pos, uv, idx });
    }
    for (const c of nd.children ?? []) walk(c, m, depth + 1);
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of j.scenes?.[j.scene ?? 0]?.nodes ?? []) walk(r, I, 0);
  return { meshes, clo: /\bCLO\b/.test(j.asset?.generator ?? "") };
}

// ───────── 2) ผิวต่อเนื่อง → เส้นรอบ ─────────
type Patch = { P: Float64Array; Q: Float64Array; F: Uint32Array };   // P = ผิว 3D (ซม.) · Q = พิกัดแบน (ซม.) · F = สามเหลี่ยม
const dist3 = (P: ArrayLike<number>, a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
const dist2 = (Q: ArrayLike<number>, a: number, b: number) => Math.hypot(Q[a * 2] - Q[b * 2], Q[a * 2 + 1] - Q[b * 2 + 1]);
const polyArea = (P: Pt[]) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
const polyLen = (P: Pt[]) => P.reduce((s, a, i) => s + Math.hypot(P[(i + 1) % P.length][0] - a[0], P[(i + 1) % P.length][1] - a[1]), 0);
const median = (a: number[]) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/** รวมจุดที่ซ้อนกัน (ตำแหน่ง + UV ถ้ามี) — ไฟล์มักซ้ำจุดตามเส้นรอยต่อของสามเหลี่ยม */
function weld(cols: Float64Array[], dims: number[], idx: Uint32Array, eps: number[]): { rep: Uint32Array; F: Uint32Array } {
  const n = cols[0].length / dims[0], seen = new Map<string, number>(), rep = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let k = ""; cols.forEach((c, q) => { for (let d = 0; d < dims[q]; d++) k += Math.round(c[i * dims[q] + d] / eps[q]) + ","; }); const s = seen.get(k); if (s == null) { seen.set(k, i); rep[i] = i; } else rep[i] = s; }
  const F: number[] = [];
  for (let t = 0; t + 2 < idx.length; t += 3) { const a = rep[idx[t]], b = rep[idx[t + 1]], c = rep[idx[t + 2]]; if (a !== b && b !== c && a !== c) F.push(a, b, c); }
  return { rep, F: Uint32Array.from(F) };
}
/** แบ่งสามเหลี่ยมเป็นกลุ่มที่ต่อกันทางขอบ · crease = มุมหัก (องศา) ที่ถือว่าเป็นรอยเย็บ */
function splitFaces(F: Uint32Array, P: Float64Array, crease: number | null): Uint32Array[] {
  const T = F.length / 3, par = Int32Array.from({ length: T }, (_, i) => i);
  const find = (x: number) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  const N = crease == null ? null : new Float64Array(T * 3);
  if (N) for (let t = 0; t < T; t++) {
    const [a, b, c] = [F[t * 3] * 3, F[t * 3 + 1] * 3, F[t * 3 + 2] * 3], u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), v = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1; for (let k = 0; k < 3; k++) N[t * 3 + k] = n[k] / l;
  }
  const cos = crease == null ? -2 : Math.cos((crease * Math.PI) / 180), edge = new Map<number, number>();
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) {
    const a = F[t * 3 + k], b = F[t * 3 + ((k + 1) % 3)], key = Math.min(a, b) * 67108864 + Math.max(a, b), o = edge.get(key);
    if (o == null) edge.set(key, t); else if (!N || N[t * 3] * N[o * 3] + N[t * 3 + 1] * N[o * 3 + 1] + N[t * 3 + 2] * N[o * 3 + 2] > cos) par[find(t)] = find(o);
  }
  const g = new Map<number, number[]>();
  for (let t = 0; t < T; t++) { const r = find(t); let a = g.get(r); if (!a) g.set(r, (a = [])); a.push(F[t * 3], F[t * 3 + 1], F[t * 3 + 2]); }
  return [...g.values()].map((a) => Uint32Array.from(a));
}
/** ขอบที่มีสามเหลี่ยมข้างเดียว → วงปิด (วงใหญ่สุดก่อน) */
export function boundaryLoops(F: Uint32Array, Q: ArrayLike<number>): Pt[][] {
  const half = new Map<number, [number, number] | null>();
  for (let t = 0; t < F.length; t += 3) for (let k = 0; k < 3; k++) { const a = F[t + k], b = F[t + ((k + 1) % 3)], key = Math.min(a, b) * 67108864 + Math.max(a, b); half.set(key, half.has(key) ? null : [a, b]); }
  const next = new Map<number, number[]>();
  for (const e of half.values()) if (e) { const l = next.get(e[0]); if (l) l.push(e[1]); else next.set(e[0], [e[1]]); }
  const loops: Pt[][] = [];
  for (const s of [...next.keys()]) while (next.get(s)?.length) {
    const L: Pt[] = []; let v = s;
    while (next.get(v)?.length) { L.push([Q[v * 2], Q[v * 2 + 1]]); v = next.get(v)!.pop()!; if (v === s) break; }
    if (L.length >= 3 && v === s) loops.push(L);
  }
  return loops.sort((a, b) => Math.abs(polyArea(b)) - Math.abs(polyArea(a)));
}

// ───────── 3) พิกัดแบน ─────────
/** หาอัตราส่วน UV → ซม. จากความยาวขอบจริง (รองรับ UV ที่กว้าง/สูงคนละสเกล) — กำลังสองน้อยสุดของ L² = a·du² + 2b·du·dv + c·dv² */
function uvMetric(P: Float64Array, U: Float64Array, F: Uint32Array): [number, number, number] | null {
  const M = [0, 0, 0, 0, 0, 0], y = [0, 0, 0];
  for (let t = 0; t < F.length; t++) {
    const a = F[t], b = F[t % 3 === 2 ? t - 2 : t + 1], du = U[a * 2] - U[b * 2], dv = U[a * 2 + 1] - U[b * 2 + 1], L = dist3(P, a, b) ** 2;
    const r = [du * du, 2 * du * dv, dv * dv], w = 1 / Math.max(L * L, 1e-9);   // ถ่วงให้ขอบสั้น/ยาวมีน้ำหนักเท่ากัน
    M[0] += w * r[0] * r[0]; M[1] += w * r[0] * r[1]; M[2] += w * r[0] * r[2]; M[3] += w * r[1] * r[1]; M[4] += w * r[1] * r[2]; M[5] += w * r[2] * r[2];
    for (let k = 0; k < 3; k++) y[k] += w * r[k] * L;
  }
  const [a, b, c, d, e, f] = M, D = a * (d * f - e * e) - b * (b * f - c * e) + c * (b * e - c * d);
  if (!(Math.abs(D) > 1e-300)) return null;
  const x = [(y[0] * (d * f - e * e) - b * (y[1] * f - e * y[2]) + c * (y[1] * e - d * y[2])) / D, (a * (y[1] * f - e * y[2]) - y[0] * (b * f - c * e) + c * (b * y[2] - y[1] * c)) / D, (a * (d * y[2] - y[1] * e) - b * (b * y[2] - y[1] * c) + y[0] * (b * e - c * d)) / D];
  return x[0] > 0 && x[2] > 0 && x[0] * x[2] > x[1] * x[1] ? [x[0], x[1], x[2]] : null;
}
/** ค่าคลาดความยาวขอบ (สัดส่วน) แบบกลาง + ตัวแย่ 90% */
function edgeError(p: Patch): { mid: number; p90: number } {
  const e: number[] = [];
  for (let t = 0; t < p.F.length; t++) { const a = p.F[t], b = p.F[t % 3 === 2 ? t - 2 : t + 1], L = dist3(p.P, a, b); if (L > 1e-6) e.push(Math.abs(dist2(p.Q, a, b) / L - 1)); }
  e.sort((x, y) => x - y);
  return { mid: e[e.length >> 1] ?? 1, p90: e[Math.floor(e.length * 0.9)] ?? 1 };
}
/** คลี่ผิวโค้งให้แบน: กางสามเหลี่ยมออกจากกลางชิ้น แล้วผ่อนให้ความยาวขอบใกล้ของจริงที่สุด (ผิวโค้งสองทางจะเหลือความคลาดเสมอ) */
export function flattenPatch(P: Float64Array, F: Uint32Array): Float64Array {
  const n = P.length / 3, Q = new Float64Array(n * 2), done = new Uint8Array(n), T = F.length / 3;
  const at: number[][] = Array.from({ length: n }, () => []);
  for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) at[F[t * 3 + k]].push(t);
  const c = [0, 0, 0]; let used = 0;
  for (let i = 0; i < n; i++) if (at[i].length) { used++; for (let k = 0; k < 3; k++) c[k] += P[i * 3 + k]; }
  let t0 = 0, best = Infinity;
  for (let t = 0; t < T; t++) { let s = 0; for (let k = 0; k < 3; k++) { const m = (P[F[t * 3] * 3 + k] + P[F[t * 3 + 1] * 3 + k] + P[F[t * 3 + 2] * 3 + k]) / 3 - c[k] / used; s += m * m; } if (s < best) { best = s; t0 = t; } }
  const place = (a: number, b: number, v: number): Pt => {   // จุด v ของสามเหลี่ยม a→b→v (อยู่ซ้ายมือของ a→b)
    const L = dist3(P, a, b), da = dist3(P, a, v), db = dist3(P, b, v), x = (da * da - db * db + L * L) / (2 * L), h = Math.sqrt(Math.max(0, da * da - x * x));
    const l2 = dist2(Q, a, b) || 1, ux = (Q[b * 2] - Q[a * 2]) / l2, uy = (Q[b * 2 + 1] - Q[a * 2 + 1]) / l2;
    return [Q[a * 2] + ux * x - uy * h, Q[a * 2 + 1] + uy * x + ux * h];
  };
  const [a0, b0, c0] = [F[t0 * 3], F[t0 * 3 + 1], F[t0 * 3 + 2]];
  Q[b0 * 2] = dist3(P, a0, b0); done[a0] = done[b0] = 1; { const q = place(a0, b0, c0); Q[c0 * 2] = q[0]; Q[c0 * 2 + 1] = q[1]; done[c0] = 1; }
  let ring = [a0, b0, c0];
  while (ring.length) {
    const add = new Map<number, Pt[]>();
    for (const v of ring) for (const t of at[v]) for (let k = 0; k < 3; k++) { const [x, y, z] = [F[t * 3 + k], F[t * 3 + ((k + 1) % 3)], F[t * 3 + ((k + 2) % 3)]]; if (done[x] && done[y] && !done[z]) { const l = add.get(z), q = place(x, y, z); if (l) l.push(q); else add.set(z, [q]); } }
    ring = [];
    for (const [v, qs] of add) { Q[v * 2] = qs.reduce((s, q) => s + q[0], 0) / qs.length; Q[v * 2 + 1] = qs.reduce((s, q) => s + q[1], 0) / qs.length; done[v] = 1; ring.push(v); }
  }
  // ผ่อน: เฉลี่ยตำแหน่งที่แต่ละสามเหลี่ยม (คงรูปจริง) อยากให้จุดอยู่ — local/global แบบเฉลี่ย ไม่พับกลับด้านง่ายเหมือนสปริง
  const sx = new Float64Array(n), sy = new Float64Array(n), sw = new Float64Array(n), R = new Float64Array(T * 6);
  for (let t = 0; t < T; t++) { const [a, b, v] = [F[t * 3], F[t * 3 + 1], F[t * 3 + 2]], L = dist3(P, a, b) || 1e-9, da = dist3(P, a, v), db = dist3(P, b, v), x = (da * da - db * db + L * L) / (2 * L), y = Math.sqrt(Math.max(0, da * da - x * x)), mx = (L + x) / 3, my = y / 3; R.set([-mx, -my, L - mx, -my, x - mx, y - my], t * 6); }
  const iters = Math.min(1500, Math.max(200, Math.round(6e6 / Math.max(1, T))));
  for (let it = 0; it < iters; it++) {
    sx.fill(0); sy.fill(0); sw.fill(0);
    for (let t = 0; t < T; t++) {
      let mx = 0, my = 0, p = 0, q = 0;
      for (let k = 0; k < 3; k++) { mx += Q[F[t * 3 + k] * 2] / 3; my += Q[F[t * 3 + k] * 2 + 1] / 3; }
      for (let k = 0; k < 3; k++) { const X = Q[F[t * 3 + k] * 2] - mx, Y = Q[F[t * 3 + k] * 2 + 1] - my, rx = R[t * 6 + k * 2], ry = R[t * 6 + k * 2 + 1]; p += rx * X + ry * Y; q += rx * Y - ry * X; }
      const l = Math.hypot(p, q) || 1, co = p / l, si = q / l;
      for (let k = 0; k < 3; k++) { const v = F[t * 3 + k], rx = R[t * 6 + k * 2], ry = R[t * 6 + k * 2 + 1]; sx[v] += mx + co * rx - si * ry; sy[v] += my + si * rx + co * ry; sw[v]++; }
    }
    let mv = 0;
    for (let v = 0; v < n; v++) if (sw[v]) { const x = sx[v] / sw[v], y = sy[v] / sw[v]; mv = Math.max(mv, Math.abs(x - Q[v * 2]) + Math.abs(y - Q[v * 2 + 1])); Q[v * 2] = x; Q[v * 2 + 1] = y; }
    if (mv < 1e-5) break;
  }
  return Q;
}
/** หมุนชิ้นที่คลี่เองให้ตั้งตรง: กรอบสี่เหลี่ยมที่พื้นที่น้อยสุด */
function upright(P: Pt[]): number {
  const size = (d: number) => { const c = Math.cos((d * Math.PI) / 180), s = Math.sin((d * Math.PI) / 180); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of P) { const X = x * c - y * s, Y = x * s + y * c; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } return (x1 - x0) * (y1 - y0); };
  let best = 0, area = Infinity;
  const scan = (from: number, to: number, step: number) => { for (let d = from; d <= to; d += step) { const v = size(d); if (v < area - 1e-9) { area = v; best = d; } } };
  scan(0, 89.5, 0.5); scan(best - 0.5, best + 0.5, 0.02); scan(best - 0.02, best + 0.02, 0.001);
  return best;
}

// ───────── 4) รวมเป็นชิ้นแบบตัด ─────────
export const NOT_FABRIC = /topstitch|avatar|bakedinstancedtrim/i;
const ZIPPER = /^zipper\b/i;
const MIN_WIDTH = 0.4;   // แถบแคบกว่านี้ (ซม.) = ความหนาของวัสดุ ไม่ใช่ชิ้นตัด
const MIN_AREA = 1.5;   // เล็กกว่านี้ (ตร.ซม.) = เศษผิว/อะไหล่ ไม่ใช่ชิ้นตัด
type Face = { mode: ModelPieceMode; outer: Pt[]; holes: Pt[][]; w: number; h: number; net: number; full: number; per: number; mat: string; err: number; c: number[]; n: number; /** รูปเดียวกันใน UV ของ CLO (ผิวหน้า/หลัง · ชิ้นคู่) */ sig?: string; surf: ModelSurface };

/** CLO เติมเลขท้ายชื่อวัสดุ (Leather_12345) → ตัดออก */
const matName = (s: string) => s.replace(/_\d+$/, "").trim();

export function unitToCm(span: number): number { return span < 5 ? 100 : span < 400 ? 1 : 0.1; }

/** ซิปของ CLO แตกเป็นหลายก้อน (เทป ฟัน หัวซิป) → นับเป็นซิป 1 เส้น + ความยาวจากเทป */
function addTrim(all: Map<string, ModelTrim>, m: RawMesh, clo: boolean) {
  const raw = matName(m.mat) || m.name, z = /^zipper\s*\d*/i.exec(ZIPPER.test(raw) ? raw : m.name), key = z ? z[0].trim() : raw, o = all.get(key) ?? { name: key, count: z ? 1 : 0, zip: !!z, len: null };
  if (!z) o.count++;
  else if (clo && /tape/i.test(raw) && m.uv) { const v = [0, 1].map((k) => { let a = Infinity, b = -Infinity; for (let i = k; i < m.uv!.length; i += 2) { a = Math.min(a, m.uv![i]); b = Math.max(b, m.uv![i]); } return (b - a) / 10; }), L = Math.max(...v); if (L > 3 && L < 400) o.len = Math.max(o.len ?? 0, Math.round(L * 10) / 10); }
  all.set(key, o);
}

export function modelToPattern(raw: RawMesh[], clo: boolean, opts: ModelOpts = {}): ModelImport {
  const trims = new Map<string, ModelTrim>(), cloth: RawMesh[] = [];
  for (const m of raw) {
    if (NOT_FABRIC.test(m.name) || NOT_FABRIC.test(m.mat)) continue;
    if ((clo && !/^cloth/i.test(m.name)) || ZIPPER.test(m.mat) || ZIPPER.test(m.name)) { addTrim(trims, m, clo); continue; }
    cloth.push(m);
  }
  if (!cloth.length) throw new ModelReadError("empty");
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of cloth) for (let i = 0; i < m.pos.length; i++) { const k = i % 3; if (m.pos[i] < lo[k]) lo[k] = m.pos[i]; if (m.pos[i] > hi[k]) hi[k] = m.pos[i]; }
  const span = [0, 1, 2].map((k) => hi[k] - lo[k]), big = Math.max(...span), cm = opts.longestCm && opts.longestCm > 0 ? opts.longestCm / big : unitToCm(big);
  const faces: Face[] = []; let skipped = 0;
  for (const [mi, m] of cloth.entries()) {
    const P = Float64Array.from(m.pos, (v) => v * cm);
    const useUv = !opts.ignoreUv && !!m.uv;
    let uvSpan = 0; if (useUv) { let a = Infinity, b = -Infinity; for (const v of m.uv!) { a = Math.min(a, v); b = Math.max(b, v); } uvSpan = b - a; }
    const wu = useUv && uvSpan > 0 ? weld([P, m.uv!], [3, 2], m.idx, [0.002, uvSpan * 1e-6]) : null;
    const groups = wu ? splitFaces(wu.F, P, null) : [];
    let ok: Face[] | null = [];
    for (const F of groups) {
      const g = uvMetric(P, m.uv!, F);
      if (!g) { if (groups.length === 1) ok = null; continue; }
      // ทุกแกนเท่ากับ 1 มม. ต่อหน่วย (คลาดไม่เกิน 6% จากผ้ายืดตอนจำลอง) = พิกัดแบบตัดจริงของ CLO
      const sx = Math.sqrt(g[0]), sy = Math.sqrt(g[2]), exact = clo && Math.abs(sx / 0.1 - 1) < 0.06 && Math.abs(sy / 0.1 - 1) < 0.06;
      const shear = exact || clo ? 0 : g[1] / sx, k = exact ? [0.1, 0.1] : [sx, Math.sqrt(Math.max(1e-12, g[2] - shear * shear))], U = m.uv!, Q = new Float64Array(U.length);
      for (let i = 0; i < U.length; i += 2) { Q[i] = U[i] * k[0] + U[i + 1] * shear; Q[i + 1] = U[i + 1] * k[1]; }
      const p = { P, Q, F }, e = edgeError(p);
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity; for (const i of F) { u0 = Math.min(u0, U[i * 2]); u1 = Math.max(u1, U[i * 2]); v0 = Math.min(v0, U[i * 2 + 1]); v1 = Math.max(v1, U[i * 2 + 1]); }
      // CLO: UV คือแบบตัดเสมอ — ชิ้นที่ม้วน (หูหิ้ว) คลาดมากก็ยังใช้รูปจาก UV แล้วบอกค่าคลาดให้คนตรวจ ดีกว่าคลี่ผิวใหม่
      // ไฟล์อื่น: ชิ้นที่ UV ไม่ใช่แบบตัด (ยืดคนละอัตราทั่วชิ้น) → ไปทางคลี่ผิวแทน
      if (!exact && !clo && e.p90 > 0.15) { const f0 = F.length / 3; if (f0 > 8) { ok = null; break; } continue; }
      const f = toFace(p, exact ? "exact" : "scaled", m.mat, e.mid, `u${mi}:${F[0]}.${F[1]}.${F[2]}`); if (f && clo) f.sig = `${((u1 - u0) / uvSpan).toFixed(4)}|${((v1 - v0) / uvSpan).toFixed(4)}|${uvSpan.toPrecision(5)}|${F.length}`; if (f) ok!.push(f); else skipped++;
    }
    if (!wu || ok === null) {
      const r = unwrapMesh(P, m, mi, opts); ok = r.faces; skipped += r.skipped;
    }
    faces.push(...ok);
  }
  return { pieces: groupFaces(faces, clo), trims: [...trims.values()], clo, size: span.map((v) => Math.round(v * cm * 10) / 10) as [number, number, number], skipped };
}

// ── ทางคลี่เอง (ไฟล์ไม่มีพิกัดแบบตัด) ──
type Part = { id: string; S: Float64Array; G: Uint32Array };
function compact(P: ArrayLike<number>, F: ArrayLike<number>): { S: Float64Array; G: Uint32Array } {
  const map = new Map<number, number>(), G = new Uint32Array(F.length);
  for (let i = 0; i < F.length; i++) { let q = map.get(F[i]); if (q == null) map.set(F[i], (q = map.size)); G[i] = q; }
  const S = new Float64Array(map.size * 3); for (const [v, q] of map) for (let k = 0; k < 3; k++) S[q * 3 + k] = P[v * 3 + k];
  return { S, G };
}
const surfaceArea = (S: Float64Array, G: Uint32Array) => { let ar = 0; for (let t = 0; t < G.length; t += 3) { const a = dist3(S, G[t], G[t + 1]), b = dist3(S, G[t + 1], G[t + 2]), c = dist3(S, G[t + 2], G[t]), s = (a + b + c) / 2; ar += Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c))); } return ar; };
/** ผ่าผิวตรงกลางกรอบ ตั้งฉากกับแกน (ตัดสามเหลี่ยมตามแนวจริง ขอบไม่หยัก) */
function cutPart(p: Part, axis: 0 | 1 | 2): Part[] {
  let lo = Infinity, hi = -Infinity; for (let i = axis; i < p.S.length; i += 3) { lo = Math.min(lo, p.S[i]); hi = Math.max(hi, p.S[i]); }
  const at = (lo + hi) / 2, V = Array.from(p.S), eps = (hi - lo) * 1e-5, d = Array.from({ length: p.S.length / 3 }, (_, i) => { const x = p.S[i * 3 + axis] - at; return Math.abs(x) < eps ? 0 : x; });
  const mid = new Map<string, number>(), side: [number[], number[]] = [[], []];
  const cross = (a: number, b: number) => { const k = a < b ? `${a},${b}` : `${b},${a}`; let q = mid.get(k); if (q == null) { const u = d[a] / (d[a] - d[b]); q = V.length / 3; for (let c = 0; c < 3; c++) V.push(V[a * 3 + c] + (V[b * 3 + c] - V[a * 3 + c]) * u); mid.set(k, q); } return q; };
  for (let t = 0; t < p.G.length; t += 3) {
    const tri = [p.G[t], p.G[t + 1], p.G[t + 2]];
    if (tri.every((v) => d[v] === 0)) { side[0].push(...tri); continue; }
    for (const sg of [0, 1] as const) {
      const poly: number[] = [], inn = (v: number) => (sg ? d[v] <= 0 : d[v] >= 0);
      for (let k = 0; k < 3; k++) { const a = tri[k], b = tri[(k + 1) % 3]; if (inn(a)) poly.push(a); if (d[a] * d[b] < 0) poly.push(cross(a, b)); }
      if (poly.length < 3 || poly.every((v) => v < d.length && d[v] === 0)) continue;
      if (poly.filter((v) => v < d.length && d[v] !== 0).length === 0) continue;
      for (let k = 1; k + 1 < poly.length; k++) side[sg].push(poly[0], poly[k], poly[k + 1]);
    }
  }
  const all = Float64Array.from(V);
  return side.flatMap((F, i) => (F.length ? splitFaces(Uint32Array.from(F), all, null).map((g, k) => ({ id: `${p.id}/${i ? "b" : "a"}${k || ""}`, ...compact(all, g) })) : []));
}
function unwrapMesh(P: Float64Array, m: RawMesh, mi: number, opts: ModelOpts): { faces: Face[]; skipped: number } {
  const w = weld([P], [3], m.idx, [0.002]), groups = new Map<string, number[]>();
  const vid = (F: Uint32Array) => `f${mi}:${F[0]}.${F[1]}.${F[2]}`;   // สามเหลี่ยมแรกของผิว = ไม่ซ้ำกันแน่
  for (const F of splitFaces(w.F, P, opts.crease ?? 35)) groups.set(vid(F), Array.from(F));
  const into = new Map<string, string>(), root = (x: string): string => { const n = into.get(x); return n ? root(n) : x; };
  for (const [a, b] of opts.joins ?? []) { const x = root(a), y = root(b); if (x === y || !groups.has(x) || !groups.has(y)) continue; groups.set(x, groups.get(x)!.concat(groups.get(y)!)); groups.delete(y); into.set(y, x); }
  let parts: Part[] = [...groups].flatMap(([id, F]) => splitFaces(Uint32Array.from(F), P, null).map((g, k) => ({ id: k ? `${id}+${k}` : id, ...compact(P, g) })));
  for (const c of opts.cuts ?? []) parts = parts.flatMap((p) => (p.id === c.id ? cutPart(p, c.axis) : [p]));
  const faces: Face[] = []; let skipped = 0;
  const run = (p: Part, depth: number) => {
    if (p.G.length < 6 || surfaceArea(p.S, p.G) < MIN_AREA) { skipped++; return; }
    const patch: Patch = { P: p.S, Q: new Float64Array(0), F: p.G }, open = boundaryLoops(p.G, p.S).length > 0;
    if (open) patch.Q = flattenPatch(p.S, p.G);
    const e = open ? edgeError(patch) : null;
    // ผิวปิด (ลูกบอล/ท่อ) คลี่ไม่ได้ถ้าไม่มีรอยเย็บ → ผ่าหน้า/หลังให้เอง
    if ((!e || e.p90 > 0.15) && depth < 2) { const ex = [0, 2].map((k) => { let a = Infinity, b = -Infinity; for (let i = k; i < p.S.length; i += 3) { a = Math.min(a, p.S[i]); b = Math.max(b, p.S[i]); } return b - a; }); const half = cutPart(p, (ex[0] < ex[1]) === (depth === 0) ? 0 : 2); if (half.length > 1) { half.forEach((h) => run(h, depth + 1)); return; } }
    const f = e ? toFace(patch, "flat", m.mat, e.mid, p.id) : null;
    if (f) faces.push(f); else skipped++;
  };
  parts.forEach((p) => run(p, 0));
  return { faces, skipped };
}

function toFace(p: Patch, mode: ModelPieceMode, mat: string, err: number, id: string): Face | null {
  let loops = boundaryLoops(p.F, p.Q);
  if (!loops.length) return null;
  let to = (q: Pt): Pt => q;
  if (mode === "flat") { const d = (upright(loops[0]) * Math.PI) / 180, c = Math.cos(d), s = Math.sin(d); to = ([x, y]) => [x * c - y * s, x * s + y * c]; loops = loops.map((L) => L.map(to)); }
  // แกน y ของกระดานชี้ลง: ชิ้นต้องเห็นจาก "ด้านถูก" (สามเหลี่ยมทวนเข็มเมื่อมองจากด้านนอก) — กลับด้านถ้าไม่ตรง
  if (polyArea(loops[0]) > 0) { const a = to; to = (q) => { const [x, y] = a(q); return [x, -y]; }; loops = loops.map((L) => L.map(([x, y]) => [x, -y] as Pt)); }
  const o = loops[0], xs = o.map((q) => q[0]), ys = o.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const mv = (L: Pt[]) => L.map(([x, y]) => [x - x0, y - y0] as Pt), full = Math.abs(polyArea(o));
  const holes = loops.slice(1).filter((L) => Math.abs(polyArea(L)) > 0.2).map(mv), net = full - holes.reduce((s, L) => s + Math.abs(polyArea(L)), 0);
  if (net < MIN_AREA || (2 * net) / loops.reduce((s, L) => s + polyLen(L), 0) < MIN_WIDTH) return null;
  const c = [0, 0, 0], seen = new Map<number, number>(), pos: number[] = [], flat: number[] = [];
  const idx = p.F.map((v) => { let q = seen.get(v); if (q == null) { seen.set(v, (q = seen.size)); pos.push(p.P[v * 3], p.P[v * 3 + 1], p.P[v * 3 + 2]); const e = to([p.Q[v * 2], p.Q[v * 2 + 1]]); flat.push(e[0] - x0, e[1] - y0); for (let k = 0; k < 3; k++) c[k] += p.P[v * 3 + k]; } return q; });
  return { mode, outer: mv(o), holes, w, h, net, full, per: polyLen(o), mat, err, c: c.map((v) => v / seen.size), n: seen.size, surf: { id, pos: Float32Array.from(pos), flat: Float32Array.from(flat), idx } };
}
/** รูปเดียวกันไหม (กว้าง สูง พื้นที่ เส้นรอบ) — ยอมคลาด = มากกว่าของ 1.5 มม. หรือ tol */
function same(a: Face, b: Face, tol: number): boolean {
  if (a.sig && a.sig === b.sig) return true;
  if (a.mode === "flat" && Math.abs(a.w - b.w) > Math.abs(a.w - b.h)) b = { ...b, w: b.h, h: b.w };   // คลี่เอง: แนวตั้ง/นอนสลับกันได้
  const near = (x: number, y: number) => Math.abs(x - y) <= Math.max(0.15, tol * Math.max(x, y));
  return near(a.w, b.w) && near(a.h, b.h) && Math.abs(a.full - b.full) <= Math.max(0.5, 2 * tol * a.full) && near(a.per, b.per);
}
/** เส้นรอบ → รูปทรงแก้ได้ · ถ้าลากเส้นโค้งแล้วพื้นที่เพี้ยนเกิน 3% (รูปซับซ้อน/แถบบาง) ใช้จุดจริงแทน */
function outline(L: Pt[]): Shape {
  const s = loopShape(L), a = Math.abs(polyArea(L));
  if (s && Math.abs(Math.abs(polyArea(flattenShape(s))) - a) <= Math.max(0.3, a * 0.03)) return s;
  const step = Math.max(1, Math.ceil(L.length / 240));
  return { k: "path", nodes: L.filter((_, i) => i % step === 0).map(([x, y]) => ({ x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 })) };
}
function groupFaces(all: Face[], clo: boolean): ModelPiece[] {
  const tolOf = (f: Face) => (f.mode === "exact" ? 0.002 : f.mode === "flat" ? 0.03 : 0.015);
  // ขอบหนาของ CLO = วงแหวนบาง ๆ ที่กรอบเท่ากับชิ้นของมัน
  const bands: Face[] = [], solid: Face[] = [];
  for (const f of all) (f.holes.length && f.net < f.full * 0.35 && all.some((g) => g !== f && g.net > f.net * 3 && Math.abs(g.w - f.w) < 0.3 && Math.abs(g.h - f.h) < 0.3) ? bands : solid).push(f);
  // ผิวหน้า/หลังของชิ้นเดียวกัน = รูปเดียวกัน จำนวนจุดเท่ากัน และอยู่ห่างกันไม่กี่มิล (CLO เขียนเป็นคู่)
  const phys: { f: Face; near: Face[] }[] = [];
  for (const f of solid) {
    const o = phys.find((p) => p.near.length < 2 && same(p.f, f, tolOf(f)) && (!clo || p.f.n === f.n) && Math.hypot(...f.c.map((v, k) => v - p.f.c[k])) < 0.8);
    if (o) o.near.push(f); else phys.push({ f, near: [f] });
  }
  const out: { f: Face; list: Face[] }[] = [];
  for (const p of phys) { const o = out.find((x) => x.f.mode === p.f.mode && matName(x.f.mat) === matName(p.f.mat) && same(x.f, p.f, tolOf(p.f))); if (o) o.list.push(p.f); else out.push({ f: p.f, list: [p.f] }); }
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return out.sort((a, b) => b.f.net - a.f.net).map(({ f, list }, i) => {
    return { key: `m${i + 1}`, mode: f.mode, count: list.length, shape: outline(f.outer), holes: f.holes.map(outline), w: r2(f.w), h: r2(f.h), area: r2(f.net), perimeter: r2(f.per), mat: matName(f.mat), err: Math.round(f.err * 1000) / 10, surfaces: list.map((x) => x.surf) };
  });
}
/** ค่ากลางความคลาดของทุกชิ้น (%) — ไว้สรุปบนหน้าจอ */
export const importError = (m: ModelImport) => median(m.pieces.map((p) => p.err));

// ───────── 5) เทียบกับแบบของช่าง ─────────
export type CompareRow = { key: string; ref: string | null; refCount: number; w: number; h: number; dW: number; dH: number; dArea: number };
type RefPiece = { name: string; count: number; w: number; h: number; area: number };
/** จับคู่ชิ้นที่แกะได้กับชิ้นในไฟล์ของช่างด้วยขนาด (หมุน 90° ได้) · ต่างเกิน 15% = ไม่จับคู่ · ค่าต่างเป็น % ของแบบช่าง */
export function comparePieces(mine: Pick<ModelPiece, "key" | "w" | "h" | "area" | "count">[], refs: RefPiece[]): { rows: CompareRow[]; missing: RefPiece[]; mid: number | null } {
  const cand: { i: number; j: number; s: number; dW: number; dH: number; dA: number; w: number; h: number }[] = [];
  mine.forEach((a, i) => refs.forEach((b, j) => {
    for (const [w, h] of [[b.w, b.h], [b.h, b.w]]) { const dW = (a.w / w - 1) * 100, dH = (a.h / h - 1) * 100, dA = (a.area / b.area - 1) * 100; if (Math.max(Math.abs(dW), Math.abs(dH)) <= 15 && Math.abs(dA) <= 25) cand.push({ i, j, s: Math.abs(dW) + Math.abs(dH) + Math.abs(dA) / 4, dW, dH, dA, w, h }); }
  }));
  cand.sort((a, b) => a.s - b.s);
  // ชิ้นที่แกะได้ ×2 จับคู่ได้หลายชิ้นของช่าง (ช่างมักแยกซ้าย/ขวาเป็นคนละชิ้น)
  const left = mine.map((m) => m.count), used = new Set<number>(), got = new Map<number, typeof cand>();
  for (const c of cand) if (!used.has(c.j) && left[c.i] > 0) { used.add(c.j); left[c.i] -= Math.max(1, refs[c.j].count); const l = got.get(c.i); if (l) l.push(c); else got.set(c.i, [c]); }
  const r1 = (v: number) => Math.round(v * 10) / 10 + 0;   // +0 = ไม่ให้ได้ "-0"
  const rows = mine.map((m, i): CompareRow => { const l = got.get(i), c = l?.[0]; return c ? { key: m.key, ref: l!.map((x) => refs[x.j].name).join(" + "), refCount: l!.reduce((s, x) => s + refs[x.j].count, 0), w: c.w, h: c.h, dW: r1(c.dW), dH: r1(c.dH), dArea: r1(c.dA) } : { key: m.key, ref: null, refCount: 0, w: 0, h: 0, dW: 0, dH: 0, dArea: 0 }; });
  const ok = rows.filter((r) => r.ref);
  return { rows, missing: refs.filter((_, j) => !used.has(j)), mid: ok.length ? r1(median(ok.map((r) => Math.max(Math.abs(r.dW), Math.abs(r.dH))))) : null };
}
/** ไฟล์ของช่างบางไฟล์ย่อ/ขยายมา 10 เท่า (CLO ส่งออกคนละสเกล) → ลองสเกลที่พบบ่อย เลือกอันที่จับคู่ได้มากสุดแล้วคลาดน้อยสุด */
export function compareAuto(mine: Pick<ModelPiece, "key" | "w" | "h" | "area" | "count">[], refs: RefPiece[]) {
  return [1, 10, 0.1, 2.54, 25.4].map((k) => ({ scale: k, ...comparePieces(mine, refs.map((r) => ({ ...r, w: r.w * k, h: r.h * k, area: r.area * k * k }))) }))
    .sort((a, b) => a.missing.length - b.missing.length || (a.mid ?? 999) - (b.mid ?? 999))[0];
}

/** หน่วยความยาวของวัตถุดิบ → ซม. ต่อ 1 หน่วย (หน่วยนับ เช่น เส้น/อัน = 0) */
export function lengthUnitCm(uom: string | null): number {
  const u = (uom ?? "").trim().toLowerCase();
  return /^(ซม\.?|cm|เซนติเมตร)$/.test(u) ? 1 : /^(ม\.?|m|เมตร|meter)$/.test(u) ? 100 : /^(หลา|yard|yards|yd|y)$/.test(u) ? 91.44 : /^(นิ้ว|inch|in)$/.test(u) ? 2.54 : 0;
}
/** อะไหล่ในไฟล์ (จำนวน + ความยาว ซม.) → จำนวนตามหน่วยของวัตถุดิบจริง */
export function trimQty(uom: string | null, count: number, lenCm: number | null): number {
  const k = lengthUnitCm(uom); return k && lenCm ? Math.round((count * lenCm * 1000) / k) / 1000 : count;
}
