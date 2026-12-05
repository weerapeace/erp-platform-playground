/**
 * 🧵 ไฟล์ปัก — ตัวช่วยหน้าจอแก้ลาย (รอบ 4): แปลงพิกัดงาน ↔ พิกัดไฟล์ · จุดรูปทรงของชิ้น (แก้จุด) · ชิ้นตัวหนังสือ
 *   พิกัดไฟล์ = มม. เดียวกับ ax/ay ของชิ้น (ไม่ขึ้นกับขนาดที่ปัก) · พิกัดงาน = มม. จริงที่ปัก จุดกึ่งกลางงาน = 0,0 (เหมือน buildPlan)
 *   ไม่มีหน้าจอ — ใช้ได้ทั้งเบราว์เซอร์และเทสต์
 */
import { buildPiece, opsBox, OP, pieceShapes, type BlockPiece, type DrawOps } from "@/lib/block-print";
import { designBox, flattenOps, isActive, type EmbSettings, type Pt } from "@/lib/embroidery";

/** ตัวแปลงพิกัดของงานนี้ (ต้องตรงกับ buildPlan: กรอบจากชิ้นที่เลือกปัก · ย่อขยายตามกว้างที่ตั้ง) */
export function planFrame(pieces: BlockPiece[], st: EmbSettings) {
  const box = designBox(pieces.filter(isActive));
  const scale = box.w > 0 ? st.width_mm / box.w : 1;
  const cx = (box.w * scale) / 2, cy = (box.h * scale) / 2;
  return {
    scale, box,
    toPlan: (x: number, y: number): Pt => [(x - box.x) * scale - cx, (y - box.y) * scale - cy],
    toFile: (x: number, y: number): Pt => [(x + cx) / scale + box.x, (y + cy) / scale + box.y],
  };
}

const ARGS: Record<number, number> = { [OP.M]: 2, [OP.L]: 2, [OP.C]: 6, [OP.Q]: 4, [OP.Z]: 0 };

/** จุดที่ลากได้ของชิ้น (ปลายเส้นแต่ละท่อน) — พิกัดไฟล์ · s = เส้นย่อยที่เท่าไร · i = ตำแหน่งตัวเลข x ของจุดใน d */
export type Handle = { s: number; i: number; x: number; y: number };
export function pieceHandles(p: BlockPiece, max = 600): Handle[] {
  const shapes = p.parts?.length ? p.parts.map((q) => ({ d: q.d, ox: q.ax, oy: q.ay })) : [{ d: p.d, ox: p.ax, oy: p.ay }];
  const out: Handle[] = [];
  shapes.forEach((sh, s) => {
    let k = 0;
    while (k < sh.d.length && out.length < max) {
      const op = sh.d[k], n = ARGS[op] ?? 0;
      if (n) out.push({ s, i: k + n - 1, x: sh.d[k + n - 1] + sh.ox, y: sh.d[k + n] + sh.oy });
      k += n + 1;
    }
  });
  return out;
}

/** เลื่อนเส้นให้มุมซ้ายบน = 0,0 → { d, ขยับ ax/ay เท่าไร, ขนาดใหม่ } */
function normalize(d: DrawOps): { d: DrawOps; dx: number; dy: number; w: number; h: number } {
  const b = opsBox(d);
  if (!b) return { d, dx: 0, dy: 0, w: 0, h: 0 };
  const out = d.slice();
  let k = 0;
  while (k < out.length) {
    const n = ARGS[out[k]] ?? 0;
    for (let j = 1; j <= n; j += 2) { out[k + j] = Math.round((out[k + j] - b.x) * 1000) / 1000; out[k + j + 1] = Math.round((out[k + j + 1] - b.y) * 1000) / 1000; }
    k += n + 1;
  }
  return { d: out, dx: b.x, dy: b.y, w: Math.round(b.w * 1000) / 1000, h: Math.round(b.h * 1000) / 1000 };
}

/** ย้ายจุดปลายเส้น (พร้อมจุดดัดโค้งที่ติดกับจุดนั้น — โค้งไม่หัก) · dx,dy = มม. พิกัดไฟล์ → ชิ้นใหม่ (คิดกรอบใหม่ให้) */
export function moveHandle(p: BlockPiece, h: { s: number; i: number }, dx: number, dy: number): BlockPiece {
  const shift = (d: DrawOps): DrawOps => {
    const out = d.slice();
    out[h.i] += dx; out[h.i + 1] += dy;
    // หาคำสั่งที่จุดนี้อยู่ + คำสั่งถัดไป
    let k = 0, opAt = -1, next = -1;
    while (k < out.length) { const n = ARGS[out[k]] ?? 0; if (opAt >= 0) { next = k; break; } if (h.i > k && h.i <= k + n) opAt = k; k += n + 1; }
    if (opAt >= 0 && out[opAt] === OP.C) { out[opAt + 3] += dx; out[opAt + 4] += dy; }
    if (next >= 0 && out[next] === OP.C) { out[next + 1] += dx; out[next + 2] += dy; }
    return out;
  };
  if (!p.parts?.length) {
    const nz = normalize(shift(p.d));
    return { ...p, d: nz.d, ax: p.ax + nz.dx, ay: p.ay + nz.dy, ow: nz.w, oh: nz.h, w: nz.w, h: nz.h };
  }
  const atoms: BlockPiece[] = p.parts.map((q, s) => {
    if (s !== h.s) return { id: q.id, name: q.name, d: q.d, fill: q.fill, ow: q.ow, oh: q.oh, w: q.ow, h: q.oh, ax: q.ax, ay: q.ay, on: true };
    const nz = normalize(shift(q.d));
    return { id: q.id, name: q.name, d: nz.d, fill: q.fill, ow: nz.w, oh: nz.h, w: nz.w, h: nz.h, ax: q.ax + nz.dx, ay: q.ay + nz.dy, on: true };
  });
  const np = buildPiece(atoms, p.id, p.name);
  return { ...np, on: p.on, ...(p.color ? { color: p.color } : {}), ...(p.kind ? { kind: p.kind } : {}) };
}

/**
 * ชิ้นตัวหนังสือจากเส้นของ textToOps (ขนาดตัวอักษร 10 มม.) → วางในพิกัดไฟล์
 *   heightFile = สูงที่ต้องการ (มม. พิกัดไฟล์) · at = มุมซ้ายบน (พิกัดไฟล์)
 */
export function textPiece(t: { d: DrawOps; w: number; h: number }, opts: { id: string; name: string; color: string; heightFile: number; at: Pt }): BlockPiece {
  const k = t.h > 0 ? opts.heightFile / t.h : 1;
  const d = t.d.slice();
  let i = 0;
  while (i < d.length) { const n = ARGS[d[i]] ?? 0; for (let j = 1; j <= n; j++) d[i + j] = Math.round(d[i + j] * k * 1000) / 1000; i += n + 1; }
  const w = Math.round(t.w * k * 1000) / 1000, h = Math.round(t.h * k * 1000) / 1000;
  return { id: opts.id, name: opts.name, d, fill: "nonzero", ow: w, oh: h, w, h, ax: opts.at[0], ay: opts.at[1], on: true, color: opts.color };
}

/** ย้ายลำดับ id ใน sequence (ว่าง = ใช้ลำดับปัจจุบันของแผนเป็นตั้งต้น) */
export function reorderSequence(current: string[], planOrder: string[], from: number, to: number): string[] {
  const base = current.length ? [...current, ...planOrder.filter((id) => !current.includes(id))] : [...planOrder];
  const [m] = base.splice(from, 1);
  base.splice(to, 0, m);
  return base;
}

// ───────── มีดตัดชิ้น (ชุด P · 2026-12-05) ─────────

/** ชิ้นที่ตัดแล้วได้ id = id เดิม + "~1" / "~2" → id ชิ้นก่อนตัด (null = ไม่ใช่ชิ้นที่ตัดมา) */
export const cutBaseId = (id: string): string | null => { const i = id.lastIndexOf("~"); return i > 0 ? id.slice(0, i) : null; };

/** ตัดวงด้วยเส้นตรง (ครึ่งระนาบ side = 1 ฝั่งซ้ายของเส้น a→b · −1 ฝั่งขวา) — Sutherland–Hodgman */
function clipRing(r: Pt[], a: Pt, b: Pt, side: 1 | -1): Pt[] {
  const f = (p: Pt) => side * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  const out: Pt[] = [];
  for (let i = 0; i < r.length; i++) {
    const p = r[i], q = r[(i + 1) % r.length], fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}
const ringArea = (r: Pt[]) => { let s = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1]; } return Math.abs(s) / 2; };
const ringsToOps = (rings: Pt[][]): DrawOps => rings.flatMap((r) => [OP.M, r[0][0], r[0][1], ...r.slice(1).flatMap((p) => [OP.L, p[0], p[1]]), OP.Z]);

/**
 * เย็บรอยตัดคืน: วงที่เคยตัดจากรูปเดียวกันมีด้านตัดทับกันพอดี (ทิศสวนกัน) → ลบด้านคู่นั้นแล้วต่อวงใหม่
 *   ด้านตรงยาวที่มีจุดยอดของวงอื่นอยู่บนเส้น จะถูกแบ่งที่จุดนั้นก่อน (รอยตัดผ่านรูปเว้า) · ต่อวงไม่ครบ = คืนวงเดิม
 */
export function stitchRings(rings0: Pt[][]): Pt[][] {
  // จุดที่ห่างกันไม่ถึง 0.005 มม. = จุดเดียวกัน (พิกัดแต่ละชิ้นถูกปัดเศษตอนเก็บ)
  const SNAP = 0.005, grid = new Map<string, Pt[]>();
  const snap = (p: Pt): Pt => {
    const gx = Math.floor(p[0] / SNAP), gy = Math.floor(p[1] / SNAP);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get(`${gx + i},${gy + j}`) ?? []) if (Math.abs(q[0] - p[0]) <= SNAP && Math.abs(q[1] - p[1]) <= SNAP) return q;
    const k = `${gx},${gy}`, l = grid.get(k);
    if (l) l.push(p); else grid.set(k, [p]);
    return p;
  };
  const rings = rings0.map((r) => r.map(snap).filter((p, i, a) => i === 0 || p !== a[i - 1]));
  const ids = new Map<Pt, number>();
  const key = (p: Pt) => { let n = ids.get(p); if (n === undefined) { n = ids.size; ids.set(p, n); } return String(n); };
  const verts = [...new Set(rings.flat())];
  const edges: [Pt, Pt][] = [];
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    if (L2 < 1e-12) continue;
    if (L2 < 0.09) { edges.push([a, b]); continue; }   // ด้านสั้น (เส้นโค้งที่แปลงแล้ว) ไม่ใช่รอยตัด
    const cuts: { u: number; p: Pt }[] = [];
    for (const v of verts) {
      const u = ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / L2;
      if (u <= 1e-6 || u >= 1 - 1e-6) continue;
      if (v !== a && v !== b && Math.abs((v[0] - a[0]) * dy - (v[1] - a[1]) * dx) / Math.sqrt(L2) < SNAP) cuts.push({ u, p: v });
    }
    cuts.sort((x, y) => x.u - y.u);
    let prev = a;
    for (const c of cuts) { edges.push([prev, c.p]); prev = c.p; }
    edges.push([prev, b]);
  }
  // ด้าน a→b กับ b→a หักล้างกันเป็นคู่ ๆ
  const ek = (e: [Pt, Pt]) => key(e[0]) + ">" + key(e[1]);
  const count = new Map<string, number>();
  for (const e of edges) count.set(ek(e), (count.get(ek(e)) ?? 0) + 1);
  const drop = new Map<string, number>();
  for (const [k, n] of count) {
    const [a, b] = k.split(">"), back = b + ">" + a, m = Math.min(n, count.get(back) ?? 0);
    if (m > 0 && a !== b) drop.set(k, m);
  }
  const kept = edges.filter((e) => { const k = ek(e), n = drop.get(k) ?? 0; if (n > 0) { drop.set(k, n - 1); return false; } return true; });
  if (kept.length === edges.length) return rings;
  const from = new Map<string, [Pt, Pt][]>();
  for (const e of kept) { const k = key(e[0]); const l = from.get(k); if (l) l.push(e); else from.set(k, [e]); }
  const out: Pt[][] = [];
  let used = 0;
  for (const e0 of kept) {
    const l0 = from.get(key(e0[0]));
    if (!l0 || !l0.includes(e0)) continue;
    l0.splice(l0.indexOf(e0), 1);
    const ring: Pt[] = [e0[0]];
    let cur = e0; used++;
    const start = key(e0[0]);
    for (let guard = 0; guard < kept.length && key(cur[1]) !== start; guard++) {
      ring.push(cur[1]);
      const l = from.get(key(cur[1]));
      if (!l?.length) return rings;
      cur = l.shift()!; used++;
    }
    if (key(cur[1]) !== start) return rings;
    if (ring.length >= 3 && ringArea(ring) > 1e-4) out.push(ring);
  }
  return used === kept.length && out.length ? out : rings;
}

/**
 * มีดตัดชิ้น: ลากเส้นผ่านชิ้น (พิกัดไฟล์ · เส้นยาวไม่สิ้นสุดตามแนวที่ลาก) → 2 ชิ้น ตั้งชนิดฝี/ทิศแยกกันได้
 *   เส้นโค้งของชิ้นแปลงเป็นเส้นตรงถี่ ๆ (ละเอียด 0.05 มม. — ปักแล้วไม่ต่าง) · ส่วนที่ไม่โดนเส้นตัดก็แปลงด้วย (รวมกลับได้ด้วย mergeCut)
 *   เส้นไม่ผ่านชิ้น / ได้ชิ้นเล็กเกินไป (ต่ำกว่า 1% ของชิ้น) = null
 */
export function splitPiece(p: BlockPiece, line: [number, number, number, number], taken: Set<string>): [BlockPiece, BlockPiece] | null {
  const a: Pt = [line[0], line[1]], b: Pt = [line[2], line[3]];
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) return null;
  const shapes = pieceShapes(p);
  const sides = ([1, -1] as const).map((side) => shapes.map((sh) => ({
    fill: sh.fill,
    rings: flattenOps(sh.d, 0.05).map((r) => clipRing(r.map(([x, y]) => [x + p.ax, y + p.ay] as Pt), a, b, side)).filter((r) => r.length >= 3 && ringArea(r) > 1e-4),
  })).filter((s) => s.rings.length));
  const area = (ss: { rings: Pt[][] }[]) => ss.reduce((n, s) => n + s.rings.reduce((m, r) => m + ringArea(r), 0), 0);
  const aA = area(sides[0]), aB = area(sides[1]), tot = aA + aB;
  if (!(tot > 0) || aA < tot * 0.01 || aB < tot * 0.01) return null;
  let n = 1;
  const nextId = () => { while (taken.has(`${p.id}~${n}`)) n++; const id = `${p.id}~${n}`; taken.add(id); return id; };
  const make = (ss: { fill: BlockPiece["fill"]; rings: Pt[][] }[], k: number): BlockPiece => {
    const id = nextId(), name = `${p.name}-${k}`;
    const atoms: BlockPiece[] = ss.map((s, i) => { const nz = normalize(ringsToOps(s.rings)); return { id: `${id}.${i}`, name, d: nz.d, fill: s.fill, ow: nz.w, oh: nz.h, w: nz.w, h: nz.h, ax: nz.dx, ay: nz.dy, on: true }; });
    const base = atoms.length === 1 ? { ...atoms[0], id, name } : buildPiece(atoms, id, name);
    return { ...base, on: p.on, ...(p.color ? { color: p.color } : {}), ...(p.kind ? { kind: p.kind } : {}) };
  };
  return [make(sides[0], 1), make(sides[1], 2)];
}

/** ตัดชิ้นในรายการ + ค่าตั้งรายชิ้นตามไปทั้ง 2 ชิ้น (ชนิดฝี · มุม · เส้นทิศ · ลำดับปัก) */
export function applySplit(pieces: BlockPiece[], st: EmbSettings, id: string, halves: [BlockPiece, BlockPiece]): { pieces: BlockPiece[]; settings: EmbSettings } {
  const at = pieces.findIndex((p) => p.id === id);
  if (at < 0) return { pieces, settings: st };
  const out = [...pieces.slice(0, at), ...halves, ...pieces.slice(at + 1)];
  const [h1, h2] = halves.map((h) => h.id);
  const piece_types = { ...st.piece_types }, piece_opts = { ...st.piece_opts };
  if (piece_types[id]) { piece_types[h1] = piece_types[h2] = piece_types[id]; delete piece_types[id]; }
  if (piece_opts[id]) { piece_opts[h1] = { ...piece_opts[id] }; piece_opts[h2] = { ...piece_opts[id] }; delete piece_opts[id]; }
  const sequence = st.sequence.flatMap((s) => (s === id ? [h1, h2] : [s]));
  return { pieces: out, settings: { ...st, piece_types, piece_opts, sequence } };
}

/**
 * รวมกลับ: ชิ้นที่ตัดมาจากชิ้นเดียวกัน (id เดิม~n ทุกชิ้น) → ชิ้นเดียว id เดิม (ค่าตั้งรายชิ้นใช้ของชิ้นแรก)
 *   รูปร่างรวม = ทุกส่วนต่อกัน (เส้นโค้งเป็นเส้นตรงถี่แล้ว — ปักเหมือนเดิม) · ยังไม่ครบ 2 ชิ้น = null
 */
export function mergeCut(pieces: BlockPiece[], st: EmbSettings, id: string): { pieces: BlockPiece[]; settings: EmbSettings; id: string } | null {
  const base = cutBaseId(id);
  if (!base) return null;
  const sibs = pieces.filter((p) => cutBaseId(p.id) === base);
  if (sibs.length < 2) return null;
  // วงของทุกส่วนต่อกันตามวิธีเติมสี (ด้านตัดซ้อนกันพอดี → ถมรวมเป็นผืนเดียวเหมือนก่อนตัด)
  const byFill = new Map<BlockPiece["fill"], Pt[][]>();
  for (const p of sibs) for (const sh of pieceShapes(p)) {
    const rs = flattenOps(sh.d, 0.05).map((r) => r.map(([x, y]) => [x + p.ax, y + p.ay] as Pt));
    byFill.set(sh.fill, [...(byFill.get(sh.fill) ?? []), ...rs]);
  }
  const atoms: BlockPiece[] = [...byFill].map(([fill, rings], i) => { const nz = normalize(ringsToOps(stitchRings(rings))); return { id: `${base}.${i}`, name: base, d: nz.d, fill, ow: nz.w, oh: nz.h, w: nz.w, h: nz.h, ax: nz.dx, ay: nz.dy, on: true as const }; });
  const first = sibs[0];
  const name = first.name.replace(/-\d+$/, "");
  const merged0 = atoms.length === 1 ? { ...atoms[0], id: base, name } : buildPiece(atoms, base, name);
  const merged: BlockPiece = { ...merged0, on: first.on, ...(first.color ? { color: first.color } : {}), ...(first.kind ? { kind: first.kind } : {}) };
  const ids = new Set(sibs.map((p) => p.id));
  const at = pieces.findIndex((p) => ids.has(p.id));
  const out = [...pieces.slice(0, at).filter((p) => !ids.has(p.id)), merged, ...pieces.slice(at).filter((p) => !ids.has(p.id))];
  const piece_types = { ...st.piece_types }, piece_opts = { ...st.piece_opts };
  if (piece_types[first.id]) piece_types[base] = piece_types[first.id];
  if (piece_opts[first.id]) piece_opts[base] = piece_opts[first.id];
  for (const s of ids) { delete piece_types[s]; delete piece_opts[s]; }
  let placed = false;
  const sequence = st.sequence.flatMap((s) => { if (!ids.has(s)) return [s]; if (placed) return []; placed = true; return [base]; });
  return { pieces: out, settings: { ...st, piece_types, piece_opts, sequence }, id: base };
}
