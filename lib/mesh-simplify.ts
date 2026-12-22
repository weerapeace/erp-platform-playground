/**
 * ย่อโมเดล 3D แบบเก็บรูปทรง (เจ้าของขอ 2026-12-22: อะไหล่เล็กถูกย่อจนเป็นก้อน)
 *   ยุบเส้นที่ทำให้ผิวเพี้ยนน้อยสุดก่อน (quadric error) → จุดบนผิวเรียบหายก่อน มุม/ขอบโค้งอยู่ครบ
 *   ยุบไปหาจุดเดิมที่มีอยู่เสมอ = ตำแหน่งรูปผ้า (uv) ไม่เพี้ยน · ขอบเปิดและรอยต่อ uv ไม่ถูกแตะ
 *   ใช้ที่: shrinkToTarget (lib/fabric-lay-3d) ตอนนำเข้า .glb จาก CLO3D
 */
export type SimpleMesh = { pos: Float32Array; uv: Float32Array; idx: Uint32Array };

/** ตารางหาจุดซ้ำ (ตัวเลขล้วน เร็วกว่าต่อข้อความหลายเท่า) · คืนเลขจุดตัวแรกที่เหมือนกัน */
function firstSame(keys: Int32Array, w: number): Uint32Array {
  const n = keys.length / w, out = new Uint32Array(n); let size = 16; while (size < n * 2) size *= 2;
  const slot = new Int32Array(size).fill(-1);
  for (let i = 0; i < n; i++) {
    let h = 0; for (let c = 0; c < w; c++) { h = Math.imul(h ^ keys[i * w + c], 0x9e3779b1); h ^= h >>> 15; }
    h &= size - 1;
    for (;;) {
      const j = slot[h];
      if (j < 0) { slot[h] = i; out[i] = i; break; }
      let same = true; for (let c = 0; c < w; c++) if (keys[j * w + c] !== keys[i * w + c]) { same = false; break; }
      if (same) { out[i] = j; break; }
      h = (h + 1) & (size - 1);
    }
  }
  return out;
}

/** รวมจุดที่ซ้ำกัน · byUv = ตำแหน่งเดียวกันแต่ uv ต่างกัน ถือเป็นคนละจุด (รอยต่อผ้า) */
function weld(m: SimpleMesh, byUv: boolean): { pos: number[]; uv: number[]; idx: number[]; seam: Uint8Array } {
  const n = m.pos.length / 3, map = new Uint32Array(n), w = byUv ? 5 : 3;
  const bits = new Int32Array(new Float32Array(m.pos.map((v) => v + 0)).buffer), keys = new Int32Array(n * w);   // +0 = -0 กับ 0 เป็นค่าเดียวกัน
  for (let i = 0; i < n; i++) {
    keys[i * w] = bits[i * 3]; keys[i * w + 1] = bits[i * 3 + 1]; keys[i * w + 2] = bits[i * 3 + 2];
    if (byUv) { keys[i * w + 3] = Math.round(m.uv[i * 2] * 4096); keys[i * w + 4] = Math.round(m.uv[i * 2 + 1] * 4096); }
  }
  const same = firstSame(keys, w), at = byUv ? firstSame(bits, 3) : same;
  const pos: number[] = [], uv: number[] = [], seams: number[] = [];
  for (let i = 0; i < n; i++) {
    if (same[i] !== i) { map[i] = map[same[i]]; continue; }
    map[i] = pos.length / 3;
    pos.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]); uv.push(m.uv[i * 2], m.uv[i * 2 + 1]);
    if (at[i] !== i) seams.push(map[at[i]], map[i]);
  }
  const idx: number[] = [];
  for (let t = 0; t + 2 < m.idx.length; t += 3) {
    const a = map[m.idx[t]], b = map[m.idx[t + 1]], c = map[m.idx[t + 2]];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  const seam = new Uint8Array(pos.length / 3); for (const s of seams) seam[s] = 1;
  return { pos, uv, idx, seam };
}

function run(m: SimpleMesh, target: number, byUv: boolean): SimpleMesh {
  const w = weld(m, byUv), P = w.pos, I = w.idx, n = P.length / 3, nt = I.length / 3;
  const lock = w.seam, Q = new Float64Array(n * 10), alive = new Uint8Array(nt).fill(1), ver = new Uint32Array(n);
  const vt: number[][] = Array.from({ length: n }, () => []);
  const normal = (a: number, b: number, c: number): [number, number, number, number] => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    return l ? [x / l, y / l, z / l, l / 2] : [0, 0, 0, 0];
  };
  const edge = new Map<number, number>();
  for (let t = 0; t < nt; t++) {
    const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]], [x, y, z, ar] = normal(v[0], v[1], v[2]);
    const d = -(x * P[v[0] * 3] + y * P[v[0] * 3 + 1] + z * P[v[0] * 3 + 2]);
    const q = [x * x, x * y, x * z, x * d, y * y, y * z, y * d, z * z, z * d, d * d];
    for (let k = 0; k < 3; k++) {
      vt[v[k]].push(t); for (let c = 0; c < 10; c++) Q[v[k] * 10 + c] += q[c] * ar;
      const a = Math.min(v[k], v[(k + 1) % 3]), b = Math.max(v[k], v[(k + 1) % 3]), e = a * n + b;
      edge.set(e, (edge.get(e) ?? 0) + 1);
    }
  }
  edge.forEach((c, e) => { if (c !== 2) { lock[Math.floor(e / n)] = 1; lock[e % n] = 1; } });
  const cost = (from: number, to: number) => {
    const x = P[to * 3], y = P[to * 3 + 1], z = P[to * 3 + 2]; let s = 0;
    for (const v of [from, to]) { const o = v * 10; s += Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9]; }
    // ผิวเรียบสนิท: ยุบเส้นสั้นก่อน (สามเหลี่ยมไม่ยาวเรียว)
    return Math.max(0, s) + 1e-9 * ((P[from * 3] - x) ** 2 + (P[from * 3 + 1] - y) ** 2 + (P[from * 3 + 2] - z) ** 2);
  };
  // กองเรียงค่า (binary heap): [ค่า, จาก, ไป, รุ่นของสองจุด]
  type H = [number, number, number, number, number];
  const heap: H[] = [];
  const push = (h: H) => { let i = heap.push(h) - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= h[0]) break; heap[i] = heap[p]; i = p; } heap[i] = h; };
  const pop = (): H => {
    const top = heap[0], last = heap.pop()!; if (!heap.length) return top;
    let i = 0; for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; }
    heap[i] = last; return top;
  };
  const add = (a: number, b: number) => {
    const ca = lock[a] ? Infinity : cost(a, b), cb = lock[b] ? Infinity : cost(b, a);
    if (ca === Infinity && cb === Infinity) return;
    if (ca <= cb) push([ca, a, b, ver[a], ver[b]]); else push([cb, b, a, ver[b], ver[a]]);
  };
  edge.forEach((_, e) => add(Math.floor(e / n), e % n));
  // เพื่อนบ้านของจุด (ตราประทับกันซ้ำ)
  const mark = new Uint32Array(n); let stamp = 0;
  const around = (v: number) => { const s: number[] = []; stamp++; for (const t of vt[v]) if (alive[t]) for (let k = 0; k < 3; k++) { const x = I[t * 3 + k]; if (x !== v && mark[x] !== stamp) { mark[x] = stamp; s.push(x); } } return s; };
  let left = nt;
  while (left > target && heap.length) {
    const [, a, b, va, vb] = pop();
    if (ver[a] !== va || ver[b] !== vb) continue;
    // เพื่อนบ้านร่วมต้องมีแค่ 2 ไม่งั้นผิวจะพับทับกัน
    const na = around(a); around(b); let common = 0; for (const x of na) if (mark[x] === stamp) common++;
    if (common !== 2) continue;
    let bad = false;
    for (const t of vt[a]) {
      if (!alive[t]) continue; const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]]; if (v.includes(b)) continue;
      const o = normal(v[0], v[1], v[2]), q = v.map((x) => (x === a ? b : x)), r = normal(q[0], q[1], q[2]);
      if (!r[3] || o[0] * r[0] + o[1] * r[1] + o[2] * r[2] < 0.2) { bad = true; break; }   // ผิวพลิก
    }
    if (bad) continue;
    for (const t of vt[a]) {
      if (!alive[t]) continue; const o = t * 3;
      if (I[o] === b || I[o + 1] === b || I[o + 2] === b) { alive[t] = 0; left--; continue; }
      for (let k = 0; k < 3; k++) if (I[o + k] === a) I[o + k] = b;
      vt[b].push(t);
    }
    vt[b] = vt[b].filter((t) => alive[t]); vt[a] = [];
    for (let c = 0; c < 10; c++) Q[b * 10 + c] += Q[a * 10 + c];
    ver[a]++; ver[b]++;
    around(b).forEach((x) => add(b, x));
  }
  const map = new Int32Array(n).fill(-1), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let t = 0; t < nt; t++) if (alive[t]) for (let k = 0; k < 3; k++) {
    const v = I[t * 3 + k]; if (map[v] < 0) { map[v] = pos.length / 3; pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); uv.push(w.uv[v * 2], w.uv[v * 2 + 1]); }
    idx.push(map[v]);
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx: new Uint32Array(idx) };
}

/** ตัดจุดที่ไม่มีสามเหลี่ยมไหนใช้ (CLO แชร์จุดชุดเดียวกันหลายชิ้น) — รูปทรงเท่าเดิมทุกอย่าง */
export function dropUnused(m: SimpleMesh): SimpleMesh {
  const n = m.pos.length / 3, map = new Int32Array(n).fill(-1); let c = 0;
  for (const v of m.idx) if (map[v] < 0) map[v] = c++;
  if (c === n) return { pos: m.pos, uv: m.uv, idx: m.idx };
  const pos = new Float32Array(c * 3), uv = new Float32Array(c * 2);
  for (let v = 0; v < n; v++) if (map[v] >= 0) { pos.set(m.pos.subarray(v * 3, v * 3 + 3), map[v] * 3); uv.set(m.uv.subarray(v * 2, v * 2 + 2), map[v] * 2); }
  return { pos, uv, idx: m.idx.map((v) => map[v]) };
}

/** ย่อให้เหลือประมาณ target สามเหลี่ยม · เล็กกว่าอยู่แล้ว = คืนตัวเดิม · ติดรอยต่อ uv จนย่อไม่ลง = รวมรอยต่อแล้วลองอีกครั้ง */
export function simplifyMesh(m: SimpleMesh, target: number): SimpleMesh {
  if (m.idx.length / 3 <= target) return m;
  const a = run(m, target, true);
  if (a.idx.length / 3 <= target * 1.5) return a;
  const b = run(m, target, false);
  return b.idx.length < a.idx.length ? b : a;
}

/** ผิวเงาโลหะ: เฉลี่ยทิศผิวเฉพาะหน้าที่เอียงใกล้กัน (มุมคมยังคม ผิวโค้งยังเนียน) · คืนค่าแบบไม่ใช้ดัชนี */
export function creasedMesh(pos: Float32Array, idx: Uint32Array, deg = 40): { pos: Float32Array; normal: Float32Array } {
  const nt = idx.length / 3, out = new Float32Array(nt * 9), nor = new Float32Array(nt * 9), F = new Float32Array(nt * 3), lim = Math.cos((deg * Math.PI) / 180);
  const ids = new Map<string, number[]>(), corner: number[][] = [];
  for (let t = 0; t < nt; t++) {
    const p = [0, 1, 2].map((k) => { const v = idx[t * 3 + k] * 3; return [pos[v], pos[v + 1], pos[v + 2]]; });
    const u = [0, 1, 2].map((c) => p[1][c] - p[0][c]), v = [0, 1, 2].map((c) => p[2][c] - p[0][c]);
    F[t * 3] = u[1] * v[2] - u[2] * v[1]; F[t * 3 + 1] = u[2] * v[0] - u[0] * v[2]; F[t * 3 + 2] = u[0] * v[1] - u[1] * v[0];
    for (let k = 0; k < 3; k++) {
      out.set(p[k], t * 9 + k * 3);
      const key = `${p[k][0]},${p[k][1]},${p[k][2]}`; let l = ids.get(key); if (!l) { l = []; ids.set(key, l); } l.push(t); corner.push(l);
    }
  }
  const len = (t: number) => Math.hypot(F[t * 3], F[t * 3 + 1], F[t * 3 + 2]) || 1;
  for (let t = 0; t < nt; t++) for (let k = 0; k < 3; k++) {
    let x = 0, y = 0, z = 0; const lt = len(t);
    for (const o of corner[t * 3 + k]) if ((F[t * 3] * F[o * 3] + F[t * 3 + 1] * F[o * 3 + 1] + F[t * 3 + 2] * F[o * 3 + 2]) / (lt * len(o)) >= lim) { x += F[o * 3]; y += F[o * 3 + 1]; z += F[o * 3 + 2]; }
    const l = Math.hypot(x, y, z) || 1; nor.set([x / l, y / l, z / l], t * 9 + k * 3);
  }
  return { pos: out, normal: nor };
}
