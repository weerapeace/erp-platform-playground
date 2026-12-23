/**
 * 🪂 ทิ้งตัวตามแรงโน้มถ่วงของโมเดล 3D จาก CLO (วางผ้า → แบบตัด · 2026-12-22) — สูตรบริสุทธิ์ ไม่มีหน้าจอ
 *   buildDrape  = รูปทรงจากไฟล์ (ShapeMesh[]) → จุดจำลอง ~1 ซม. ต่อจุด + ระยะที่ห้ามยืด + ตะเข็บ
 *     • ผิวนอก/ผิวใน/ขอบ ของ CLO ใช้จุดชุดเดียวกัน = รวมเป็น "ผืน" เดียว (ชั้นไม่แยกจากกัน)
 *     • ไฟล์ GLB ไม่มีข้อมูลตะเข็บ → ขอบของชิ้นที่ห่างชิ้นอื่นไม่เกิน seamGap = เย็บติดกัน (เดา)
 *     • อะไหล่ (piece "none") = ก้อนแข็ง หมุน/ย้ายได้แต่ไม่บิดงอ และติดอยู่กับผ้ารอบ ๆ
 *   createDrape = ตัวเดินเวลา: แรงโน้มถ่วง · ผ้าไม่ยืด · ต้านพับ · ความอยู่ทรงรายชิ้น · พื้น · กันทะลุ · หมุด · จับลาก
 *   ⚠️ เป็นการประมาณให้เห็นภาพ ไม่ใช่ค่าวัสดุจริง — ห้ามใช้แทนการทำตัวอย่าง
 *
 * ต่างจาก lib/pattern-sim: ตัวนั้นรับกระเป๋าที่ประกอบจากตะเข็บ (AssemblyOk) และดึงทุกจุดกลับ "ตำแหน่งเดิมในห้อง"
 *   ถ้าตั้งรายชิ้นต่างกัน ชิ้นแข็งจะลอยค้าง → ที่นี่ดึงกลับ "ทรงเดิม" (หมุน/ตกลงตามกันได้) · ใช้สูตรความแข็ง → ระยะทรุดเดียวกัน
 * ใช้ที่: components/fabric-lay/drape-panel · เทสต์ lib/__tests__/bag-drape.test.ts · คู่มือ docs/fabric-lay.md
 */
import type { ShapeMesh } from "@/lib/fabric-lay-3d";

export type Vec3 = [number, number, number];
/** ค่าที่ผู้ใช้ตั้ง (เก็บกับแบบตัดได้) · 0–1 */
export type DrapeParams = {
  /** ความแข็งกลาง */ stiff: number;
  /** ความแข็งรายชิ้น — คีย์ = รหัสชิ้นแบบตัด หรือ "m<เลขชิ้นในโมเดล>" */ per?: Record<string, number>;
  /** ของข้างในดันทรง */ fill: number;
  /** table = วางบนโต๊ะ · hang = ถือหู (ตรึงส่วนบนสุด) */ hold: "table" | "hang";
  /** หมุดที่ปักเอง (ตำแหน่งบนทรงเดิม ซม.) */ pins?: Vec3[];
  /** ขอบที่ห่างไม่เกินนี้ = เย็บติดกัน (ซม.) */ seamGap?: number;
};
export const DRAPE_DEFAULT: DrapeParams = { stiff: 0.55, fill: 0, hold: "table" };
export const MAX_PINS = 30;
/** วัสดุสำเร็จรูป (ค่าประมาณ) */
export const DRAPE_MATS: Record<string, { th: string; en: string; s: number }> = {
  hard: { th: "หนังแข็ง", en: "Stiff leather", s: 0.92 },
  soft: { th: "หนังนิ่ม", en: "Soft leather", s: 0.55 },
  canvas: { th: "แคนวาส", en: "Canvas", s: 0.4 },
  nylon: { th: "ไนลอน", en: "Nylon", s: 0.15 },
};
const c01 = (v: unknown, d: number) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : d; };
export function cleanDrapeParams(raw: unknown): DrapeParams {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: DrapeParams = { stiff: c01(o.stiff, DRAPE_DEFAULT.stiff), fill: c01(o.fill, 0), hold: o.hold === "hang" ? "hang" : "table" };
  if (o.per && typeof o.per === "object") {
    const per: Record<string, number> = {};
    for (const [k, v] of Object.entries(o.per as Record<string, unknown>).slice(0, 200)) if (/^[A-Za-z0-9_-]{1,40}$/.test(k) && Number.isFinite(Number(v))) per[k] = c01(v, 0.5);
    if (Object.keys(per).length) out.per = per;
  }
  if (Array.isArray(o.pins)) {
    const pins = o.pins.filter((p) => Array.isArray(p) && p.length === 3 && p.every((x) => Number.isFinite(Number(x)) && Math.abs(Number(x)) < 1e4)).slice(0, MAX_PINS).map((p) => (p as unknown[]).map((x) => Math.round(Number(x) * 100) / 100) as Vec3);
    if (pins.length) out.pins = pins;
  }
  const g = Number(o.seamGap); if (o.seamGap != null && Number.isFinite(g)) out.seamGap = Math.max(0.05, Math.min(2, g));
  return out;
}

/** ผืนเดียวกัน = ชั้นที่เรียงติดกันและใช้จุดชุดเดียวกัน (ผิวนอก · ผิวใน · ขอบ) → เลขชั้นแรกของผืน */
export function sheetsOf(shapes: Pick<ShapeMesh, "pos">[]): number[] {
  const out: number[] = [];
  shapes.forEach((s, i) => {
    const b = i ? out[i - 1] : -1, q = b >= 0 ? shapes[b].pos : null;
    let same = !!q && q.length === s.pos.length && s.pos.length > 0;
    if (same && q) for (let k = 0; k < q.length; k++) if (Math.abs(q[k] - s.pos[k]) > 0.02) { same = false; break; }
    out.push(same ? b : i);
  });
  return out;
}

export type DrapeMesh = {
  shapes: ShapeMesh[];
  /** ชั้นแรกของผืนของแต่ละ mesh */ sheet: number[];
  n: number; rest: Float32Array;
  /** ก้อน (ผืนผ้า/อะไหล่) ของจุด */ body: Uint16Array;
  bodies: { mesh: number; rigid: boolean; verts: number[]; /** ผืนที่ประกบขยับตาม */ riders: number[] }[];
  edges: Uint32Array; edgeLen: Float32Array;
  bends: Uint32Array; bendLen: Float32Array;
  bonds: Uint32Array; bondLen: Float32Array;
  /** ผิวของแต่ละผืน: จุดจำลอง K ตัว + น้ำหนัก ต่อจุดผิว */
  skin: Map<number, { ix: Uint32Array; w: Float32Array }>;
  cell: number; lo: Vec3; hi: Vec3;
};
const K = 6;
const d3 = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number) => Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1], a[i + 2] - b[j + 2]);

/** ตารางช่องลูกบาศก์สำหรับหาจุดใกล้ */
function grid(pos: ArrayLike<number>, n: number, cell: number) {
  const m = new Map<number, number[]>();
  const h = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512);
  const f = (v: number) => Math.max(-511, Math.min(510, Math.floor(v / cell)));
  for (let i = 0; i < n; i++) { const k = h(f(pos[i * 3]), f(pos[i * 3 + 1]), f(pos[i * 3 + 2])); const a = m.get(k); if (a) a.push(i); else m.set(k, [i]); }
  return (x: number, y: number, z: number, cb: (i: number) => void) => {
    const X = f(x), Y = f(y), Z = f(z);
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const l = m.get(h(X + a, Y + b, Z + c)); if (l) for (const i of l) cb(i); }
  };
}

/** ระยะ² จากจุดถึงสามเหลี่ยม */
function ptTri(p: ArrayLike<number>, o: number, T: ArrayLike<number>, a: number, b: number, c: number): number {
  const ab = [T[b] - T[a], T[b + 1] - T[a + 1], T[b + 2] - T[a + 2]], ac = [T[c] - T[a], T[c + 1] - T[a + 1], T[c + 2] - T[a + 2]], ap = [p[o] - T[a], p[o + 1] - T[a + 1], p[o + 2] - T[a + 2]];
  const dot = (x: number[], y: number[]) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  const d00 = dot(ab, ab), d01 = dot(ab, ac), d11 = dot(ac, ac), d20 = dot(ap, ab), d21 = dot(ap, ac), den = d00 * d11 - d01 * d01;
  let v = den > 1e-12 ? (d11 * d20 - d01 * d21) / den : 0, w = den > 1e-12 ? (d00 * d21 - d01 * d20) / den : 0;
  v = Math.max(0, Math.min(1, v)); w = Math.max(0, Math.min(1, w)); if (v + w > 1) { const q = v + w; v /= q; w /= q; }   // ใกล้เคียงพอสำหรับเช็กว่าชั้นประกบกันไหม
  return (ap[0] - v * ab[0] - w * ac[0]) ** 2 + (ap[1] - v * ab[1] - w * ac[1]) ** 2 + (ap[2] - v * ab[2] - w * ac[2]) ** 2;
}
/** ผืนที่ประกบอยู่บนอีกผืนเกือบทั้งผืน (ผ้าซับ ↔ ตัวนอก · หนังหูสองชั้น) → ขยับตามผืนใหญ่ ไม่คิดแยก กันโผล่ทะลุกัน · คืน ผืน → ผืนหลัก */
export function laminated(shapes: ShapeMesh[], sheet: number[], heads: number[], rigid: (h: number) => boolean, gap = 0.6): Map<number, number> {
  const out = new Map<number, number>();
  const tris = new Map(heads.map((h) => { let b = h; shapes.forEach((s, i) => { if (sheet[i] === h && s.idx.length > shapes[b].idx.length) b = i; }); return [h, shapes[b].idx] as const; }));
  const box = (p: Float32Array) => { const l = [Infinity, Infinity, Infinity], u = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { l[i % 3] = Math.min(l[i % 3], p[i]); u[i % 3] = Math.max(u[i % 3], p[i]); } return { l, u }; };
  const bx = new Map(heads.map((h) => [h, box(shapes[h].pos)]));
  const order = heads.filter((h) => !rigid(h)).sort((a, b) => shapes[b].pos.length - shapes[a].pos.length || a - b);
  order.forEach((h, k) => {
    const p = shapes[h].pos, m = p.length / 3, step = Math.max(1, Math.floor(m / 80)), B = bx.get(h)!;
    let best = -1, bs = 0.85;
    for (const g of order.slice(0, k)) {
      const G = bx.get(g)!; if (out.has(g) || [0, 1, 2].some((a) => B.l[a] < G.l[a] - 1 || B.u[a] > G.u[a] + 1)) continue;
      const q = shapes[g].pos, I = tris.get(g)!; let near = 0, cnt = 0;
      for (let v = 0; v < m; v += step) {
        cnt++;
        for (let t = 0; t + 2 < I.length; t += 3) if (ptTri(p, v * 3, q, I[t] * 3, I[t + 1] * 3, I[t + 2] * 3) < gap * gap) { near++; break; }
      }
      if (near / cnt >= bs) { bs = near / cnt; best = g; }
    }
    if (best >= 0) out.set(h, best);
  });
  return out;
}

/** none(i) = ชั้นนี้เป็นอะไหล่ · maxPts = จุดจำลองไม่เกิน (ความละเอียดปรับเอง) */
export function buildDrape(shapes: ShapeMesh[], none: (i: number) => boolean, opt: { maxPts?: number; seamGap?: number } = {}): DrapeMesh {
  const maxPts = opt.maxPts ?? 1700, seamGap = opt.seamGap ?? 0.5;
  const sheet = sheetsOf(shapes), heads = [...new Set(sheet)].filter((h) => shapes[h].pos.length >= 9);
  const lo: Vec3 = [Infinity, Infinity, Infinity], hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const h of heads) { const p = shapes[h].pos; for (let i = 0; i < p.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], p[i]); hi[k] = Math.max(hi[k], p[i]); } }
  const size = heads.length ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 1;
  // จุดจำลอง = รวมจุดผิวที่อยู่ช่องเดียวกันของผืนเดียวกัน
  const rigidOf = (h: number) => shapes.every((_, i) => sheet[i] !== h || none(i));
  const host = laminated(shapes, sheet, heads, rigidOf), own = heads.filter((h) => !host.has(h));
  const cluster = (cell: number) => {
    const pos: number[] = [], maps = new Map<number, Uint32Array>(), body: number[] = [];
    own.forEach((h, bi) => {
      const p = shapes[h].pos, n = p.length / 3, map = new Uint32Array(n), at = new Map<string, number>(), cnt: number[] = [], base = pos.length / 3;
      const c = rigidOf(h) ? cell * 1.5 : cell;
      for (let i = 0; i < n; i++) {
        const k = `${Math.round(p[i * 3] / c)},${Math.round(p[i * 3 + 1] / c)},${Math.round(p[i * 3 + 2] / c)}`;
        let j = at.get(k);
        if (j === undefined) { j = pos.length / 3; at.set(k, j); pos.push(0, 0, 0); body.push(bi); cnt.push(0); }
        map[i] = j; pos[j * 3] += p[i * 3]; pos[j * 3 + 1] += p[i * 3 + 1]; pos[j * 3 + 2] += p[i * 3 + 2]; cnt[j - base]++;
      }
      cnt.forEach((q, j) => { for (let k = 0; k < 3; k++) pos[(base + j) * 3 + k] /= q; });
      maps.set(h, map);
    });
    return { pos, maps, body };
  };
  let cell = Math.max(0.5, size / 45), c = cluster(cell);
  for (let g = 0; g < 12 && c.pos.length / 3 > maxPts; g++) { cell *= 1.15; c = cluster(cell); }
  const rest = Float32Array.from(c.pos), n = rest.length / 3, body = Uint16Array.from(c.body);
  const bodies = own.map((h) => ({ mesh: h, rigid: rigidOf(h), verts: [] as number[], riders: heads.filter((x) => host.get(x) === h) }));
  // ผืนที่ประกบ: จุดผิว → จุดจำลองของผืนหลักที่ใกล้สุด
  for (const [h, g] of host) {
    const p = shapes[h].pos, q = shapes[g].pos, gm = c.maps.get(g)!, map = new Uint32Array(p.length / 3);
    for (let i = 0; i < map.length; i++) { let b = 0, d = Infinity; for (let j = 0; j < q.length; j += 3) { const e = (q[j] - p[i * 3]) ** 2 + (q[j + 1] - p[i * 3 + 1]) ** 2 + (q[j + 2] - p[i * 3 + 2]) ** 2; if (e < d) { d = e; b = j / 3; } } map[i] = gm[b]; }
    c.maps.set(h, map);
  }
  for (let i = 0; i < n; i++) bodies[body[i]].verts.push(i);
  // ระยะห้ามยืด + ต้านพับ จากสามเหลี่ยมทุกชั้นของผืน
  const em = new Map<number, number[]>(), key = (a: number, b: number) => (a < b ? a * 65536 + b : b * 65536 + a);
  shapes.forEach((s, i) => {
    const map = c.maps.get(sheet[i]); if (!map || host.has(sheet[i]) || (none(i) && rigidOf(sheet[i]))) return;
    for (let t = 0; t + 2 < s.idx.length; t += 3) {
      const v = [map[s.idx[t]], map[s.idx[t + 1]], map[s.idx[t + 2]]];
      if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
      for (let e = 0; e < 3; e++) { const k = key(v[e], v[(e + 1) % 3]), o = v[(e + 2) % 3], l = em.get(k); if (!l) em.set(k, [o]); else if (!l.includes(o)) l.push(o); }
    }
  });
  const edges: number[] = [], bends: number[] = [], bset = new Set<number>();
  for (const [k, o] of em) {
    edges.push(Math.floor(k / 65536), k % 65536);
    for (let a = 0; a < Math.min(o.length, 4); a++) for (let b = a + 1; b < Math.min(o.length, 4); b++) { const q = key(o[a], o[b]); if (!em.has(q) && !bset.has(q)) { bset.add(q); bends.push(o[a], o[b]); } }
  }
  // ตะเข็บ: จุดขอบของผืน (ด้านที่มีสามเหลี่ยมเดียวในชั้นใหญ่สุด) ↔ จุดของก้อนอื่นที่ใกล้ที่สุดในแต่ละก้อน
  const vp: number[] = [], vb: number[] = [], vc: number[] = [], edgeV: number[] = [];
  heads.forEach((h) => {
    const bi = own.indexOf(host.get(h) ?? h), p = shapes[h].pos, map = c.maps.get(h)!, off = vp.length / 3, m = p.length / 3;
    for (let i = 0; i < m; i++) { vp.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); vb.push(bi); vc.push(map[i]); }
    if (bodies[bi].rigid) { for (let i = 0; i < m; i++) edgeV.push(off + i); return; }
    let big = h; shapes.forEach((s, i) => { if (sheet[i] === h && s.idx.length > shapes[big].idx.length) big = i; });
    const I = shapes[big].idx, cn = new Map<number, number>(), kk = (a: number, b: number) => Math.min(a, b) * m + Math.max(a, b);
    for (let t = 0; t + 2 < I.length; t += 3) for (let e = 0; e < 3; e++) { const k = kk(I[t + e], I[t + (e + 1) % 3]); cn.set(k, (cn.get(k) ?? 0) + 1); }
    const bv = new Set<number>(); for (const [k, q] of cn) if (q === 1) { bv.add(Math.floor(k / m)); bv.add(k % m); }
    for (const v of bv) edgeV.push(off + v);
  });
  const bonds: number[] = [], bondSet = new Set<number>(), up = bodies.map((_, i) => i);
  const find = (x: number): number => (up[x] === x ? x : (up[x] = find(up[x])));
  const bond = (a: number, b: number) => { const k = key(a, b); if (a !== b && !bondSet.has(k)) { bondSet.add(k); bonds.push(a, b); up[find(body[a])] = find(body[b]); } };
  const sew = (gap: number, onlyApart: boolean) => {
    const near = grid(vp, vb.length, Math.max(gap, 0.05));
    const best = new Map<number, [number, number]>();
    for (const v of edgeV) {
      best.clear();
      near(vp[v * 3], vp[v * 3 + 1], vp[v * 3 + 2], (u) => {
        if (vb[u] === vb[v]) return;
        const d = d3(vp, u * 3, vp, v * 3); if (d > gap) return;
        const o = best.get(vb[u]); if (!o || d < o[1]) best.set(vb[u], [u, d]);
      });
      for (const [b, [u]] of best) if (!onlyApart || find(b) !== find(vb[v])) bond(vc[v], vc[u]);
    }
  };
  sew(seamGap, false);
  // ก้อนที่ยังไม่ติดกับใคร (ช่องว่างใหญ่กว่าปกติ) → ขยายระยะหาเฉพาะก้อนนั้น ไม่ให้หลุดร่วง
  for (let g = seamGap * 1.5; g < Math.max(4, seamGap * 2) && new Set(up.map((_, i) => find(i))).size > 1; g *= 1.5) sew(g, true);
  // ผิว: ถ่วงน้ำหนักจุดจำลองที่ใกล้ในผืนเดียวกัน
  const skin: DrapeMesh["skin"] = new Map();
  bodies.forEach((b) => { if (!b.rigid) for (const h of [b.mesh, ...b.riders]) {
    const p = shapes[h].pos, m = p.length / 3, ix = new Uint32Array(m * K), w = new Float32Array(m * K), V = b.verts;
    const bi = new Int32Array(K + 1), bd = new Float64Array(K + 1);
    for (let i = 0; i < m; i++) {
      bd.fill(Infinity); bi.fill(-1);
      for (const v of V) {
        const d = d3(p, i * 3, rest, v * 3); if (d >= bd[K]) continue;
        let j = K; while (j > 0 && bd[j - 1] > d) { bd[j] = bd[j - 1]; bi[j] = bi[j - 1]; j--; }
        bd[j] = d; bi[j] = v;
      }
      const R = Number.isFinite(bd[K]) ? bd[K] : (Number.isFinite(bd[0]) ? bd[0] : 1) * 4 + 1;
      let sum = 0;
      for (let k = 0; k < K; k++) { ix[i * K + k] = bi[k] < 0 ? V[0] : bi[k]; const q = bi[k] < 0 ? 0 : (1 - Math.min(bd[k] / (R + 1e-6), 1)) ** 2 + 1e-6; w[i * K + k] = q; sum += q; }
      for (let k = 0; k < K; k++) w[i * K + k] /= sum;
    }
    skin.set(h, { ix, w });
  } });
  const lens = (e: number[]) => Float32Array.from({ length: e.length / 2 }, (_, i) => d3(rest, e[i * 2] * 3, rest, e[i * 2 + 1] * 3));
  return { shapes, sheet, n, rest, body, bodies, edges: Uint32Array.from(edges), edgeLen: lens(edges), bends: Uint32Array.from(bends), bendLen: lens(bends), bonds: Uint32Array.from(bonds), bondLen: lens(bonds), skin, cell, lo, hi };
}

/** การหมุนที่ใกล้ที่สุดของเมทริกซ์ A (Müller 2016) · q = ควอเทอร์เนียนเดิม เริ่มต่อจากครั้งก่อน */
function rotFrom(A: Float64Array, q: Float64Array, iters: number, R: Float64Array) {
  for (let it = 0; ; it++) {
    const [x, y, z, w] = q;
    R[0] = 1 - 2 * (y * y + z * z); R[1] = 2 * (x * y - z * w); R[2] = 2 * (x * z + y * w);
    R[3] = 2 * (x * y + z * w); R[4] = 1 - 2 * (x * x + z * z); R[5] = 2 * (y * z - x * w);
    R[6] = 2 * (x * z - y * w); R[7] = 2 * (y * z + x * w); R[8] = 1 - 2 * (x * x + y * y);
    if (it >= iters) return;
    let ox = 0, oy = 0, oz = 0, dot = 0;
    for (let c = 0; c < 3; c++) {
      const r0 = R[c], r1 = R[c + 3], r2 = R[c + 6], a0 = A[c], a1 = A[c + 3], a2 = A[c + 6];
      ox += r1 * a2 - r2 * a1; oy += r2 * a0 - r0 * a2; oz += r0 * a1 - r1 * a0; dot += r0 * a0 + r1 * a1 + r2 * a2;
    }
    const s = 1 / (Math.abs(dot) + 1e-9); ox *= s; oy *= s; oz *= s;
    const a = Math.hypot(ox, oy, oz); if (a < 1e-9) return;
    const sn = Math.sin(a / 2) / a, cw = Math.cos(a / 2), X = ox * sn, Y = oy * sn, Z = oz * sn;
    const nx = cw * x + X * w + Y * z - Z * y, ny = cw * y - X * z + Y * w + Z * x, nz = cw * z + X * y - Y * x + Z * w, nw = cw * w - X * x - Y * y - Z * z;
    const l = Math.hypot(nx, ny, nz, nw) || 1; q[0] = nx / l; q[1] = ny / l; q[2] = nz / l; q[3] = nw / l;
  }
}
type Frame = { v: number[]; q: Float64Array; R: Float64Array; c0: Vec3; c: Vec3 };

export type Drape = {
  mesh: DrapeMesh; pos: Float32Array;
  setParams: (p: DrapeParams) => void;
  /** เดินหน้า → true = ยังขยับ */ advance: (steps?: number) => boolean;
  /** เปลี่ยนทรงเป้าหมาย (ท่าปิดปาก) · hold = แรงดึงเข้าหาเป้ารายจุด 0–1 */ setGoal: (fn: (x: number, y: number, z: number) => Vec3, hold?: Float32Array | null) => void;
  settled: () => boolean; reset: () => void;
  /** จับลาก: จุดใกล้ตำแหน่ง (บนภาพปัจจุบัน) · ย้าย · ปล่อย */
  grab: (at: Vec3) => boolean; moveGrab: (to: Vec3) => void; release: () => void;
  /** ตำแหน่งผิวปัจจุบันของแต่ละ mesh ลงอาร์เรย์เดิม (ชั้นของผืนเดียวกันได้ค่าเดียวกัน) */
  skinTo: (out: Float32Array[]) => void;
  height: () => number;
  /** จุดที่ตรึงตอนนี้ (ตำแหน่งปัจจุบัน) */ pinned: () => number;
  /** หมุดบนทรงเดิม → ตำแหน่งตอนนี้ */ at: (p: Vec3) => Vec3;
  /** จุดบนภาพปัจจุบัน → ตำแหน่งบนทรงเดิม (ปักหมุด) */ toRest: (p: Vec3) => Vec3;
};

const SAG = 0.16, G_TABLE = 0.02, G_HANG = 0.01, DAMP = 0.9, MAX_STEPS = 1400;

/** stiffOf(mesh) = คีย์รายชิ้นของ mesh นั้น (รหัสชิ้นแบบตัด ก่อน · "m<i>" ทีหลัง) */
export function createDrape(m: DrapeMesh, params: DrapeParams, keysOf: (mesh: number) => string[]): Drape {
  const { n, rest, body, bodies, cell } = m, H = Math.max(1, m.hi[1] - m.lo[1]);
  const pos = Float32Array.from(rest), prev = Float32Array.from(rest);
  /** ทรงที่ผ้าพยายามกลับไปหา (ปกติ = ทรงเดิม · ท่าปิดปาก = ทรงเป้าหมาย) */ const goal = Float32Array.from(rest); let grip: Float32Array | null = null;
  let p = params, quiet = 0, steps = 0, done = false;
  const s = new Float32Array(n), kr = new Float32Array(n), kb = new Float32Array(m.bendLen.length), pin = new Uint8Array(n);
  let grabbed: { v: number[]; w: number[]; off: Vec3[]; to: Vec3 } | null = null;
  const cen = (v: number[], P: ArrayLike<number>, w?: Float32Array): Vec3 => { let x = 0, y = 0, z = 0, t = 0; for (const i of v) { const q = w ? w[i] : 1; x += P[i * 3] * q; y += P[i * 3 + 1] * q; z += P[i * 3 + 2] * q; t += q; } return [x / t, y / t, z / t]; };
  const frame = (v: number[]): Frame => ({ v, q: Float64Array.from([0, 0, 0, 1]), R: Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]), c0: cen(v, goal), c: [0, 0, 0] });
  const all = frame(Array.from({ length: n }, (_, i) => i)), per = bodies.map((b) => frame(b.verts));
  const A = new Float64Array(9);
  /** หาทรงเดิมที่หมุน/ย้ายให้ใกล้ตอนนี้ที่สุด (w = น้ำหนักรายจุด) */
  const fit = (f: Frame, iters: number, w?: Float32Array) => {
    f.c = cen(f.v, pos, w); A.fill(0);
    for (const i of f.v) {
      const q = w ? w[i] : 1, a = (pos[i * 3] - f.c[0]) * q, b = (pos[i * 3 + 1] - f.c[1]) * q, c = (pos[i * 3 + 2] - f.c[2]) * q;
      const x = goal[i * 3] - f.c0[0], y = goal[i * 3 + 1] - f.c0[1], z = goal[i * 3 + 2] - f.c0[2];
      A[0] += a * x; A[1] += a * y; A[2] += a * z; A[3] += b * x; A[4] += b * y; A[5] += b * z; A[6] += c * x; A[7] += c * y; A[8] += c * z;
    }
    rotFrom(A, f.q, iters, f.R);
  };
  const pull = (f: Frame, i: number, k: number) => {
    const x = goal[i * 3] - f.c0[0], y = goal[i * 3 + 1] - f.c0[1], z = goal[i * 3 + 2] - f.c0[2], R = f.R;
    pos[i * 3] += (R[0] * x + R[1] * y + R[2] * z + f.c[0] - pos[i * 3]) * k;
    pos[i * 3 + 1] += (R[3] * x + R[4] * y + R[5] * z + f.c[1] - pos[i * 3 + 1]) * k;
    pos[i * 3 + 2] += (R[6] * x + R[7] * y + R[8] * z + f.c[2] - pos[i * 3 + 2]) * k;
  };
  const nearestRest = (q: Vec3) => { let b = 0, d = Infinity; for (let i = 0; i < n; i++) { const e = (rest[i * 3] - q[0]) ** 2 + (rest[i * 3 + 1] - q[1]) ** 2 + (rest[i * 3 + 2] - q[2]) ** 2; if (e < d) { d = e; b = i; } } return b; };
  const prepare = () => {
    const bs = bodies.map((b) => { if (b.rigid) return 1;
      const set = [b.mesh, ...b.riders].flatMap((h) => keysOf(h).map((k) => p.per?.[k]).filter((v): v is number => v != null && Number.isFinite(v)).slice(0, 1));
      return set.length ? c01(Math.max(...set), p.stiff) : c01(p.stiff, 0.5);   // หลายชั้นประกบกัน = เท่าชั้นที่แข็งสุด
    });
    const fillY = m.lo[1] + H * 0.72 * p.fill;
    for (let i = 0; i < n; i++) {
      s[i] = p.fill > 0 && rest[i * 3 + 1] <= fillY ? Math.max(bs[body[i]], 0.88) : bs[body[i]];
      const sag = H * SAG * (1 - s[i]) ** 2; kr[i] = sag < 1e-4 ? 0.6 : Math.min(0.6, (p.hold === "hang" ? G_HANG : G_TABLE) / sag);
    }
    for (let e = 0; e < kb.length; e++) { const q = (s[m.bends[e * 2]] + s[m.bends[e * 2 + 1]]) / 2; kb[e] = 0.02 + 0.85 * q * q; }
    all.c0 = cen(all.v, goal, kr);
    pin.fill(0);
    if (p.hold === "hang") { const y = m.hi[1] - Math.max(cell, H * 0.03); for (let i = 0; i < n; i++) if (rest[i * 3 + 1] >= y) pin[i] = 1; }
    for (const q of p.pins ?? []) {
      const c = nearestRest(q);
      for (const i of bodies[body[c]].verts) if (i === c || d3(rest, i * 3, rest, c * 3) < cell * 1.05) pin[i] = 1;
    }
  };
  // กันทะลุ: คู่จุดที่เข้าใกล้กัน — ห่างอย่างน้อย ~0.85 ช่อง หรือเท่าระยะเดิมถ้าเดิมชิดกว่านั้น
  let pairs: number[] = [], pairD: number[] = [];
  const skip = new Set<number>(); const kk = (a: number, b: number) => (a < b ? a * 65536 + b : b * 65536 + a);
  for (const E of [m.edges, m.bends, m.bonds]) for (let e = 0; e < E.length; e += 2) skip.add(kk(E[e], E[e + 1]));
  const thick = cell * 0.85;
  const collect = () => {
    pairs = []; pairD = [];
    const R = thick * 1.4, near = grid(pos, n, R);
    for (let i = 0; i < n; i++) near(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], (j) => {
      if (j <= i || (bodies[body[i]].rigid && bodies[body[j]].rigid) || d3(pos, i * 3, pos, j * 3) > R || skip.has(kk(i, j))) return;
      pairs.push(i, j); pairD.push(Math.min(thick, d3(rest, i * 3, rest, j * 3) * 0.95));
    });
  };
  const link = (a: number, b: number, len: number, k: number, min: boolean) => {
    const x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2], d = Math.sqrt(x * x + y * y + z * z);
    if (d < 1e-7 || (min && d >= len)) return;
    const f = (0.5 * k * (d - len)) / d;
    pos[a] += x * f; pos[a + 1] += y * f; pos[a + 2] += z * f; pos[b] -= x * f; pos[b + 1] -= y * f; pos[b + 2] -= z * f;
  };
  const floor = () => (p.hold === "hang" ? m.lo[1] - H * 0.6 : m.lo[1]);
  const step = () => {
    if (steps % 5 === 0) collect();
    const fl = floor(), hang = p.hold === "hang", G = hang ? G_HANG : G_TABLE, ITER = hang ? 12 : 6;   // ถือหู: น้ำหนักทั้งใบอยู่ที่หู → รอบแก้มากขึ้น หูไม่ยืด
    for (let i = 0; i < n * 3; i++) { const v = (pos[i] - prev[i]) * DAMP; prev[i] = pos[i]; pos[i] += v - (i % 3 === 1 ? G : 0); }
    // ความอยู่ทรง: ทั้งใบ (น้ำหนักตามความแข็ง · ไม่หมุน = กระเป๋าไม่ล้มคว่ำ) + ทีละผืน (หมุนได้)
    all.c = cen(all.v, pos, kr); for (const f of per) fit(f, 2);
    for (let i = 0; i < n; i++) if (!bodies[body[i]].rigid) { pull(per[body[i]], i, kr[i] * 0.6); pull(all, i, kr[i] * 0.6); }
    for (let it = 0; it < ITER; it++) {
      const e = m.edges, b = m.bends, o = m.bonds;
      for (let k = 0; k < m.edgeLen.length; k++) link(e[k * 2] * 3, e[k * 2 + 1] * 3, m.edgeLen[k], 1, false);
      for (let k = 0; k < kb.length; k++) link(b[k * 2] * 3, b[k * 2 + 1] * 3, m.bendLen[k], kb[k], false);
      for (let k = 0; k < m.bondLen.length; k++) link(o[k * 2] * 3, o[k * 2 + 1] * 3, m.bondLen[k], 1, false);
      for (let k = 0; k < pairD.length; k++) link(pairs[k * 2] * 3, pairs[k * 2 + 1] * 3, pairD[k], 0.8, true);
      bodies.forEach((q, k) => { if (q.rigid) { fit(per[k], 2); for (const i of q.verts) pull(per[k], i, 1); } });
      if (grabbed) grabbed.v.forEach((i, k) => { for (let a = 0; a < 3; a++) pos[i * 3 + a] += (grabbed!.to[a] + grabbed!.off[k][a] - pos[i * 3 + a]) * grabbed!.w[k]; });
      if (grip) for (let i = 0; i < n; i++) if (grip[i]) for (let a = i * 3; a < i * 3 + 3; a++) pos[a] += (goal[a] - pos[a]) * grip[i];
      for (let i = 0; i < n; i++) {
        if (pin[i]) { pos[i * 3] = rest[i * 3]; pos[i * 3 + 1] = rest[i * 3 + 1]; pos[i * 3 + 2] = rest[i * 3 + 2]; continue; }
        if (pos[i * 3 + 1] < fl) { pos[i * 3 + 1] = fl; pos[i * 3] += (prev[i * 3] - pos[i * 3]) * 0.6; pos[i * 3 + 2] += (prev[i * 3 + 2] - pos[i * 3 + 2]) * 0.6; }
      }
    }
    let mv = 0;
    for (let i = 0; i < n * 3; i++) { if (!Number.isFinite(pos[i])) { pos[i] = rest[i]; prev[i] = rest[i]; } mv += Math.abs(pos[i] - prev[i]); }
    return mv / (n * 3);
  };
  const wake = () => { done = false; quiet = 0; steps = 0; };
  prepare();
  return {
    mesh: m, pos,
    setParams: (q) => { p = q; prepare(); wake(); },
    advance: (c = 1) => {
      if (done && !grabbed) return false;
      for (let k = 0; k < c; k++) { const v = step(); steps++; quiet = v < 0.0012 && !grabbed ? quiet + 1 : 0; if (!grabbed && (quiet > 30 || steps > MAX_STEPS)) { done = true; break; } }
      return !done;
    },
    setGoal: (fn, hold) => {
      bodies.forEach((b, k) => {
        if (!b.rigid) { for (const i of b.verts) goal.set(fn(rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]), i * 3); }
        else { const c = cen(b.verts, rest), g = fn(c[0], c[1], c[2]); for (const i of b.verts) for (let a = 0; a < 3; a++) goal[i * 3 + a] = rest[i * 3 + a] + g[a] - c[a]; }   // อะไหล่ = ย้ายทั้งก้อน ไม่บิด
        per[k].c0 = cen(b.verts, goal);
      });
      all.c0 = cen(all.v, goal, kr); grip = hold ?? null; wake();
    },
    settled: () => done,
    reset: () => { pos.set(rest); prev.set(rest); all.q.set([0, 0, 0, 1]); per.forEach((f) => f.q.set([0, 0, 0, 1])); grabbed = null; wake(); },
    grab: (at) => {
      let c = -1, d = Infinity; for (let i = 0; i < n; i++) { const e = Math.hypot(pos[i * 3] - at[0], pos[i * 3 + 1] - at[1], pos[i * 3 + 2] - at[2]); if (e < d) { d = e; c = i; } }
      if (c < 0) return false;
      const R = cell * 2.2, v: number[] = [], w: number[] = [], off: Vec3[] = [];
      for (const i of bodies[body[c]].verts) { const e = d3(pos, i * 3, pos, c * 3); if (e < R) { v.push(i); w.push(0.5 * (1 - e / R)); off.push([pos[i * 3] - at[0], pos[i * 3 + 1] - at[1], pos[i * 3 + 2] - at[2]]); } }
      grabbed = { v, w, off, to: at }; wake(); return true;
    },
    moveGrab: (to) => { if (grabbed) { grabbed.to = to; done = false; } },
    release: () => { grabbed = null; wake(); },
    skinTo: (out) => {
      const fl = floor();
      // เกลี่ยการขยับของจุดข้างเคียง 2 รอบ (ลดรอยยับจุกจิกจากตาข่ายหยาบ)
      const dp = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) dp[i] = pos[i] - rest[i];
      for (let t = 0; t < 2; t++) {
        const sum = Float32Array.from(dp), cnt = new Float32Array(n).fill(1);
        for (let e = 0; e < m.edges.length; e += 2) { const a = m.edges[e], b = m.edges[e + 1]; for (let k = 0; k < 3; k++) { sum[a * 3 + k] += dp[b * 3 + k]; sum[b * 3 + k] += dp[a * 3 + k]; } cnt[a]++; cnt[b]++; }
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) dp[i * 3 + k] = sum[i * 3 + k] / cnt[i];
      }
      m.shapes.forEach((sh, i) => {
        const h = m.sheet[i], o = out[i]; if (!o || o.length !== sh.pos.length) return;
        if (h !== i && out[h]) { o.set(out[h]); return; }
        const src = sh.pos, sk = m.skin.get(h);
        if (sk) {
          for (let v = 0; v < src.length / 3; v++) {
            let x = src[v * 3], y = src[v * 3 + 1], z = src[v * 3 + 2];
            for (let k = v * K; k < v * K + K; k++) { const j = sk.ix[k] * 3, w = sk.w[k]; x += dp[j] * w; y += dp[j + 1] * w; z += dp[j + 2] * w; }
            o[v * 3] = x; o[v * 3 + 1] = Math.max(y, fl); o[v * 3 + 2] = z;   // ผิวไม่จมพื้น
          }
          return;
        }
        const bi = bodies.findIndex((b) => b.mesh === h); if (bi < 0) { o.set(src); return; }
        const f = per[bi], R = f.R; fit(f, 6); const c0 = cen(f.v, rest);
        for (let v = 0; v < src.length; v += 3) { const x = src[v] - c0[0], y = src[v + 1] - c0[1], z = src[v + 2] - c0[2]; o[v] = R[0] * x + R[1] * y + R[2] * z + f.c[0]; o[v + 1] = R[3] * x + R[4] * y + R[5] * z + f.c[1]; o[v + 2] = R[6] * x + R[7] * y + R[8] * z + f.c[2]; }
      });
    },
    height: () => { let a = Infinity, b = -Infinity; for (let i = 1; i < n * 3; i += 3) { if (pos[i] < a) a = pos[i]; if (pos[i] > b) b = pos[i]; } return b - a; },
    pinned: () => { let c = 0; for (let i = 0; i < n; i++) c += pin[i]; return c; },
    at: (q) => { const c = nearestRest(q); return [q[0] + pos[c * 3] - rest[c * 3], q[1] + pos[c * 3 + 1] - rest[c * 3 + 1], q[2] + pos[c * 3 + 2] - rest[c * 3 + 2]]; },
    toRest: (q) => { let c = 0, d = Infinity; for (let i = 0; i < n; i++) { const e = (pos[i * 3] - q[0]) ** 2 + (pos[i * 3 + 1] - q[1]) ** 2 + (pos[i * 3 + 2] - q[2]) ** 2; if (e < d) { d = e; c = i; } } return [rest[c * 3], rest[c * 3 + 1], rest[c * 3 + 2]]; },
  };
}
