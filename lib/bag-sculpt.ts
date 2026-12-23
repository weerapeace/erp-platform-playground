/**
 * ✋ ดัดทรงโมเดล 3D ด้วยมือ (วางผ้า → แบบตัด · 2026-12-22 · แบบ A "ดึงแล้วค้างทันที" + ข้อ 1–5) — สูตรบริสุทธิ์ ไม่มีหน้าจอ
 *   ดึง     = จุดในรัศมีมือขยับตาม (กลางมือเต็มแรง ขอบมือ 0) · อะไหล่ขยับทั้งก้อน ไม่บิดงอ
 *   เกลี่ย  = จุดในรัศมีค่อย ๆ เข้าหาค่าเฉลี่ยของจุดข้างเคียง (จุดที่ซ้อนกันของคนละชั้น/ตะเข็บนับเป็นจุดเดียว ไม่แยกออกจากกัน)
 *   ย้าย    = ทั้งชิ้นรวมชั้นที่ประกบ (ผิวนอก · ผิวใน · ขอบ · ซับ)
 *   ย้อน    = เก็บเฉพาะชิ้นที่เปลี่ยน
 * ต่างจาก lib/bag-drape: ตัวนั้นจำลองแรงโน้มถ่วง ปล่อยมือแล้วผ้าไหลต่อ — ตัวนี้ดึงตรงไหนอยู่ตรงนั้น
 * ใช้ที่: components/fabric-lay/sculpt-panel · เทสต์ lib/__tests__/bag-sculpt.test.ts · คู่มือ docs/fabric-lay.md
 */
import type { ShapeMesh } from "@/lib/fabric-lay-3d";
import { laminated, sheetsOf, type Vec3 } from "@/lib/bag-drape";

export const MAX_STEPS = 40;
export type Brush = { r: number; strength: number; mirror: boolean };
type Change = { i: number; pos: Float32Array }[];

export type Sculpt = {
  /** ตำแหน่งปัจจุบันรายชั้น (อาร์เรย์เดิมตลอด — ภาพ 3D อ่านตรงนี้) */ pos: Float32Array[];
  grabPull: (at: Vec3, b: Brush) => void;
  grabMove: (mesh: number) => void;
  /** ลากไปจากจุดที่จับเท่าไร (ซม.) */ drag: (d: Vec3) => void;
  startSmooth: () => void; smooth: (at: Vec3, b: Brush) => void;
  /** ปล่อยมือ = จบ 1 ครั้ง (ย้อนได้) → มีอะไรเปลี่ยนไหม */ end: () => boolean;
  undo: () => boolean; redo: () => boolean; canUndo: () => boolean; canRedo: () => boolean;
  /** กลับทรงเดิมจากไฟล์ (ย้อนได้) */ reset: () => boolean;
  /** เหมือนทรงเดิมทุกจุด */ isOriginal: () => boolean;
};

/** น้ำหนักตามระยะจากกลางมือ (0–1 · ขอบเนียน) */
export const falloff = (d: number, r: number) => (d >= r ? 0 : (1 - (d / r) ** 2) ** 2);

/** orig = ทรงจากไฟล์ · start = ทรงที่เริ่มดัด (ทรงที่บันทึกไว้) · none(i) = อะไหล่ */
export function createSculpt(orig: ShapeMesh[], start: Float32Array[], none: (i: number) => boolean): Sculpt {
  const pos = orig.map((s, i) => Float32Array.from(start[i]?.length === s.pos.length ? start[i] : s.pos));
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  const boxes = orig.map((s) => {
    const l: Vec3 = [Infinity, Infinity, Infinity], u: Vec3 = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < s.pos.length; k++) { const a = k % 3; l[a] = Math.min(l[a], s.pos[k]); u[a] = Math.max(u[a], s.pos[k]); }
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], l[a]); hi[a] = Math.max(hi[a], u[a]); }
    return { l, u };
  });
  // ซ้าย-ขวาของกระเป๋า = แกนแนวนอนที่กว้างกว่า (CLO ส่งหน้ากระเป๋าหันแกน z เสมอ แต่กันไฟล์ที่หันข้าง)
  const ax: 0 | 2 = hi[0] - lo[0] >= hi[2] - lo[2] ? 0 : 2, mid = (lo[ax] + hi[ax]) / 2;
  const flip = (p: Vec3): Vec3 => { const q: Vec3 = [p[0], p[1], p[2]]; q[ax] = 2 * mid - q[ax]; return q; };

  // อะไหล่ที่กล่องแตะกัน = ก้อนเดียว (ตัวล็อกมีหลายชิ้น ต้องไปด้วยกัน)
  const lump = orig.map((_, i) => i);
  const root = (i: number): number => (lump[i] === i ? i : (lump[i] = root(lump[i])));
  for (let i = 0; i < orig.length; i++) for (let j = 0; j < i; j++) {
    if (!none(i) || !none(j)) continue;
    if ([0, 1, 2].every((a) => boxes[i].l[a] <= boxes[j].u[a] + 0.05 && boxes[j].l[a] <= boxes[i].u[a] + 0.05)) lump[root(i)] = root(j);
  }

  let body: number[] | null = null;   // ชิ้น → ก้อนที่ย้ายด้วยกัน (คิดครั้งแรกที่ใช้ "ย้ายทั้งชิ้น")
  const bodyOf = () => {
    if (body) return body;
    const sheet = sheetsOf(orig), heads = [...new Set(sheet)].filter((h) => orig[h].pos.length >= 9), lam = laminated(orig, sheet, heads, none);
    body = sheet.map((h, i) => (none(i) ? root(i) : lam.get(h) ?? h));
    return body;
  };

  // จุดรวมสำหรับเกลี่ย (ครั้งแรกที่ใช้): จุดที่ซ้อนกัน = 1 จุด + เพื่อนบ้าน · ขอบเปิดใช้เฉพาะเพื่อนบนขอบ (ขอบไม่หด)
  type Net = { ids: Int32Array[]; n: number; first: Int32Array; adj: Int32Array; at: Float64Array; cnt: Int32Array };
  let net: Net | null = null;
  const netOf = (): Net => {
    if (net) return net;
    const map = new Map<string, number>(), ids: Int32Array[] = []; let n = 0;
    orig.forEach((s, i) => {
      const id = new Int32Array(s.pos.length / 3).fill(-1); ids.push(id);
      if (none(i)) return;
      for (let v = 0; v < id.length; v++) { const k = `${Math.round(s.pos[v * 3] * 50)},${Math.round(s.pos[v * 3 + 1] * 50)},${Math.round(s.pos[v * 3 + 2] * 50)}`; let q = map.get(k); if (q == null) { q = n++; map.set(k, q); } id[v] = q; }
    });
    const uses = new Map<number, number>();
    orig.forEach((s, i) => { if (none(i)) return; for (let t = 0; t + 2 < s.idx.length; t += 3) for (let e = 0; e < 3; e++) { const a = ids[i][s.idx[t + e]], b = ids[i][s.idx[t + ((e + 1) % 3)]]; if (a !== b) { const k = Math.min(a, b) * n + Math.max(a, b); uses.set(k, (uses.get(k) ?? 0) + 1); } } });
    const rim = new Uint8Array(n); for (const [k, c] of uses) if (c === 1) { rim[Math.floor(k / n)] = 1; rim[k % n] = 1; }
    const nb: number[][] = Array.from({ length: n }, () => []);
    for (const [k, c] of uses) { const a = Math.floor(k / n), b = k % n; if (!rim[a] || c === 1) nb[a].push(b); if (!rim[b] || c === 1) nb[b].push(a); }
    const first = new Int32Array(n + 1); nb.forEach((x, i) => { first[i + 1] = first[i] + x.length; });
    const cnt = new Int32Array(n); for (const id of ids) for (const q of id) if (q >= 0) cnt[q]++;
    net = { ids, n, first, adj: Int32Array.from(nb.flat()), at: new Float64Array(n * 3), cnt };
    return net;
  };

  const past: Change[] = [], future: Change[] = [];
  let live = new Map<number, Float32Array>();   // ค่าก่อนเริ่มครั้งนี้ ของชั้นที่กำลังเปลี่ยน
  const touch = (i: number) => { if (!live.has(i)) live.set(i, Float32Array.from(pos[i])); };
  let hold: { i: number; v: number[]; k: number[]; m: number[] }[] = [];   // k = แรงฝั่งที่จับ · m = แรงฝั่งกระจก

  const end = () => {
    const ch: Change = [];
    for (const [i, p] of live) if (p.some((x, k) => x !== pos[i][k])) ch.push({ i, pos: p });
    live = new Map(); hold = [];
    if (!ch.length) return false;
    past.push(ch); if (past.length > MAX_STEPS) past.shift(); future.length = 0;
    return true;
  };
  const swap = (from: Change[], to: Change[]) => {
    if (live.size) end();
    const ch = from.pop(); if (!ch) return false;
    to.push(ch.map(({ i }) => ({ i, pos: Float32Array.from(pos[i]) })));
    for (const { i, pos: p } of ch) pos[i].set(p);
    return true;
  };
  return {
    pos,
    grabPull: (at, b) => {
      end();
      const w = (p: Float32Array, v: number, c: Vec3) => falloff(Math.hypot(p[v] - c[0], p[v + 1] - c[1], p[v + 2] - c[2]), b.r) * b.strength;
      const at2 = flip(at), rigid = new Map<number, [number, number]>();
      pos.forEach((p, i) => {
        if (none(i)) { const r = root(i), q = rigid.get(r) ?? [0, 0]; for (let v = 0; v < p.length; v += 3) { q[0] = Math.max(q[0], w(p, v, at)); if (b.mirror) q[1] = Math.max(q[1], w(p, v, at2)); } rigid.set(r, q); return; }
        const h = { i, v: [] as number[], k: [] as number[], m: [] as number[] };
        for (let v = 0; v < p.length; v += 3) { const k = w(p, v, at), m = b.mirror ? w(p, v, at2) : 0; if (k > 0 || m > 0) { h.v.push(v); h.k.push(k); h.m.push(m); } }
        if (h.v.length) hold.push(h);
      });
      pos.forEach((p, i) => { const q = none(i) ? rigid.get(root(i)) : null; if (q && (q[0] > 0 || q[1] > 0)) { const v = Array.from({ length: p.length / 3 }, (_, j) => j * 3); hold.push({ i, v, k: v.map(() => q[0]), m: v.map(() => q[1]) }); } });
      for (const h of hold) touch(h.i);
    },
    grabMove: (mesh) => {
      end();
      const b = bodyOf();
      pos.forEach((p, i) => { if (b[i] !== b[mesh]) return; const v = Array.from({ length: p.length / 3 }, (_, j) => j * 3); hold.push({ i, v, k: v.map(() => 1), m: v.map(() => 0) }); touch(i); });
    },
    drag: (d) => {
      for (const h of hold) {
        const p = pos[h.i], o = live.get(h.i)!;
        for (let j = 0; j < h.v.length; j++) {
          const v = h.v[j], k = h.k[j], m = h.m[j], q = Math.max(1, k + m);   // กลางกระเป๋า 2 มือทับกัน: ไม่เกินระยะที่ลาก · ซ้าย-ขวาหักล้าง
          for (let a = 0; a < 3; a++) p[v + a] = o[v + a] + (d[a] * (a === ax ? k - m : k + m)) / q;
        }
      }
    },
    startSmooth: () => { end(); netOf(); },
    smooth: (at, b) => {
      const { ids, n, first, adj, at: P, cnt } = netOf(), at2 = flip(at);
      P.fill(0);
      ids.forEach((id, i) => { const p = pos[i]; for (let v = 0; v < id.length; v++) { const q = id[v]; if (q >= 0) for (let a = 0; a < 3; a++) P[q * 3 + a] += p[v * 3 + a] / cnt[q]; } });
      const near: number[] = [], w: number[] = [];
      for (let q = 0; q < n; q++) {
        const d = (c: Vec3) => falloff(Math.hypot(P[q * 3] - c[0], P[q * 3 + 1] - c[1], P[q * 3 + 2] - c[2]), b.r);
        const k = Math.max(d(at), b.mirror ? d(at2) : 0) * b.strength * 0.5;
        if (k > 0 && first[q + 1] > first[q]) { near.push(q); w.push(k); }
      }
      const from = Float64Array.from(P), next = new Float64Array(near.length * 3);
      for (let it = 0; it < 4; it++) {
        near.forEach((q, j) => { const c = first[q + 1] - first[q]; for (let a = 0; a < 3; a++) { let s = 0; for (let e = first[q]; e < first[q + 1]; e++) s += P[adj[e] * 3 + a]; next[j * 3 + a] = P[q * 3 + a] + (s / c - P[q * 3 + a]) * w[j]; } });
        near.forEach((q, j) => { for (let a = 0; a < 3; a++) P[q * 3 + a] = next[j * 3 + a]; });
      }
      ids.forEach((id, i) => { const p = pos[i]; for (let v = 0; v < id.length; v++) { const q = id[v]; if (q < 0) continue; const x = P[q * 3] - from[q * 3], y = P[q * 3 + 1] - from[q * 3 + 1], z = P[q * 3 + 2] - from[q * 3 + 2]; if (x || y || z) { touch(i); p[v * 3] += x; p[v * 3 + 1] += y; p[v * 3 + 2] += z; } } });
    },
    end,
    undo: () => swap(past, future), redo: () => swap(future, past),
    canUndo: () => past.length > 0, canRedo: () => future.length > 0,
    reset: () => { end(); orig.forEach((s, i) => { touch(i); pos[i].set(s.pos); }); return end(); },
    isOriginal: () => orig.every((s, i) => s.pos.every((x, k) => x === pos[i][k])),
  };
}
