/**
 * 🧩 แบ่งรูปที่ทับกันเป็น "ช่อง" (faces) แบบ Shape Builder ของ Illustrator — เจ้าของขอ 2026-12-15 (หน้าต่างเลือกชิ้นจากไฟล์เวกเตอร์)
 *   arrange(sources) → ตัดเส้นทุกเส้นตรงจุดตัด → เดินรอบหาช่องปิด · แต่ละช่องรู้ว่าอยู่ในรูปต้นทางไหนบ้าง (inside)
 *   dissolve(faces, ids) → รวมช่องที่เลือกเป็นรูปใหม่ (เส้นที่ช่องติดกันหายไป · รูที่เกิดขึ้นคืนเป็น holes) · ได้หลายรูปถ้าไม่ติดกัน
 *   ใช้ทำ: รวม (union) · ตัดส่วนที่ทับออก (subtract) · เอาแค่ส่วนที่ทับ (intersect) · ลากผ่านช่องเพื่อรวม/Alt ลบ
 * หน่วยเดียวกับข้อมูล (ซม.) · ไม่พึ่งไลบรารีนอก · ใช้ที่: components/fabric-lay/import-modal
 */
import type { Pt } from "@/lib/pattern-shape";

export type Region = { outer: Pt[]; holes: Pt[][] };
export type Face = {
  /** เส้นรอบช่อง (ทวน/ตามเข็มตามระบบพิกัด — ใช้ดู/วาดเท่านั้น) */
  poly: Pt[]; holes: Pt[][]; area: number;
  /** รูปต้นทางที่ครอบช่องนี้ (ลำดับใน sources) */
  inside: number[];
  /** จุดในช่อง (วางป้าย/ทดสอบ) */
  at: Pt;
  /** เส้นของช่องแบบมีทิศ (รหัสจุด) — ใช้รวมช่อง */
  edges: [string, string][];
};

const Q = 1e4;
const keyOf = (p: Pt) => `${Math.round(p[0] * Q)},${Math.round(p[1] * Q)}`;
const sArea = (P: Pt[]) => { let a = 0; for (let i = 0; i < P.length; i++) { const [x1, y1] = P[i], [x2, y2] = P[(i + 1) % P.length]; a += x1 * y2 - x2 * y1; } return a / 2; };
export function inPoly(p: Pt, P: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const inRegion = (p: Pt, r: Region) => inPoly(p, r.outer) && !r.holes.some((h) => inPoly(p, h));
function hit(p: Pt, p2: Pt, q: Pt, q2: Pt): { t: number; u: number } | null {
  const rx = p2[0] - p[0], ry = p2[1] - p[1], sx = q2[0] - q[0], sy = q2[1] - q[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = q[0] - p[0], qy = q[1] - p[1];
  const t = (qx * sy - qy * sx) / den, u = (qx * ry - qy * rx) / den;
  const e = 1e-9;
  if (t < -e || t > 1 + e || u < -e || u > 1 + e) return null;
  return { t: Math.min(1, Math.max(0, t)), u: Math.min(1, Math.max(0, u)) };
}
/** ตำแหน่งตามเส้น (0..1) ของจุดที่อยู่บนเส้น · ไม่อยู่บนเส้น = null */
function onSeg(m: Pt, a: Pt, b: Pt, tol: number): number | null {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  if (!L) return null;
  const t = ((m[0] - a[0]) * dx + (m[1] - a[1]) * dy) / L;
  if (t <= 1e-9 || t >= 1 - 1e-9) return null;
  return Math.hypot(m[0] - a[0] - t * dx, m[1] - a[1] - t * dy) <= tol ? t : null;
}
const clean = (P: Pt[]) => { const out: Pt[] = []; for (const p of P) { const l = out[out.length - 1]; if (!l || keyOf(l) !== keyOf(p)) out.push(p); } if (out.length > 1 && keyOf(out[0]) === keyOf(out[out.length - 1])) out.pop(); return out; };

type Graph = { pts: Map<string, Pt>; out: Map<string, { to: string; ang: number }[]> };
/** เดินรอบเส้นที่มีทิศ: ที่จุดปลาย เลือกเส้นที่ "หมุนตามเข็มติดกับเส้นย้อนกลับ" → ได้ช่องทางซ้ายมือ */
function nextEdge(g: Graph, from: string, at: string, allowed?: (a: string, b: string) => boolean): string | null {
  const list = (g.out.get(at) ?? []).filter((e) => !allowed || allowed(at, e.to));
  if (!list.length) return null;
  const P = g.pts.get(at)!, F = g.pts.get(from)!;
  const back = Math.atan2(F[1] - P[1], F[0] - P[0]);
  // มุมจากเส้นย้อนกลับ หมุนลด (ตามเข็มในพิกัดคณิต) — เลือกตัวที่ใกล้สุด (ไม่ใช่ย้อนกลับ ถ้ามีทางอื่น)
  let best: string | null = null, bestD = Infinity;
  for (const e of list) {
    let d = back - e.ang;
    while (d <= 1e-12) d += Math.PI * 2;
    if (e.to === from && list.length > 1) d += Math.PI * 4;
    if (d < bestD) { bestD = d; best = e.to; }
  }
  return best;
}

/** แบ่งรูปต้นทาง (มีรูได้) เป็นช่อง · ช่องที่ไม่อยู่ในรูปไหนเลย (รูของรูป/ช่องว่างตรงกลาง) ไม่คืน */
export function arrange(sources: Region[]): Face[] {
  const rings: Pt[][] = [];
  for (const s of sources) { const o = clean(s.outer); if (o.length >= 3) rings.push(o); for (const h of s.holes) { const c = clean(h); if (c.length >= 3) rings.push(c); } }
  type S = { a: Pt; b: Pt; ts: number[]; bb: [number, number, number, number] };
  const segs: S[] = [];
  for (const R of rings) for (let i = 0; i < R.length; i++) {
    const a = R[i], b = R[(i + 1) % R.length];
    if (keyOf(a) === keyOf(b)) continue;
    segs.push({ a, b, ts: [0, 1], bb: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] });
  }
  const span = Math.max(1, ...segs.map((s) => Math.max(s.bb[2], s.bb[3])));
  const tol = Math.max(1e-4, span * 1e-6);
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) {
    const A = segs[i], B = segs[j];
    if (A.bb[0] > B.bb[2] + tol || B.bb[0] > A.bb[2] + tol || A.bb[1] > B.bb[3] + tol || B.bb[1] > A.bb[3] + tol) continue;
    const h = hit(A.a, A.b, B.a, B.b);
    if (h) { A.ts.push(h.t); B.ts.push(h.u); continue; }
    // ขนาน/ทับแนวเดียวกัน → ตัดที่ปลายของอีกเส้น (กันเส้นซ้อนกันครึ่งเส้น)
    for (const p of [B.a, B.b]) { const t = onSeg(p, A.a, A.b, tol); if (t != null) A.ts.push(t); }
    for (const p of [A.a, A.b]) { const t = onSeg(p, B.a, B.b, tol); if (t != null) B.ts.push(t); }
  }
  const g: Graph = { pts: new Map(), out: new Map() };
  const seen = new Set<string>();
  const add = (p: Pt) => { const k = keyOf(p); if (!g.pts.has(k)) g.pts.set(k, [Math.round(p[0] * Q) / Q, Math.round(p[1] * Q) / Q]); return k; };
  for (const s of segs) {
    const ts = [...new Set(s.ts)].sort((x, y) => x - y);
    for (let k = 0; k + 1 < ts.length; k++) {
      const p: Pt = [s.a[0] + (s.b[0] - s.a[0]) * ts[k], s.a[1] + (s.b[1] - s.a[1]) * ts[k]];
      const q: Pt = [s.a[0] + (s.b[0] - s.a[0]) * ts[k + 1], s.a[1] + (s.b[1] - s.a[1]) * ts[k + 1]];
      const ka = add(p), kb = add(q);
      if (ka === kb) continue;
      const u = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (seen.has(u)) continue;
      seen.add(u);
      const A = g.pts.get(ka)!, B = g.pts.get(kb)!;
      (g.out.get(ka) ?? g.out.set(ka, []).get(ka)!).push({ to: kb, ang: Math.atan2(B[1] - A[1], B[0] - A[0]) });
      (g.out.get(kb) ?? g.out.set(kb, []).get(kb)!).push({ to: ka, ang: Math.atan2(A[1] - B[1], A[0] - B[0]) });
    }
  }
  // เดินทุกเส้นมีทิศ 1 ครั้ง
  const used = new Set<string>();
  const loops: { keys: string[]; poly: Pt[]; area: number }[] = [];
  for (const [ka, list] of g.out) for (const e of list) {
    const he0 = `${ka}>${e.to}`;
    if (used.has(he0)) continue;
    const keys: string[] = [ka];
    let from = ka, at = e.to; used.add(he0);
    for (let guard = 0; guard < 200000; guard++) {
      if (at === ka) break;
      keys.push(at);
      const nx = nextEdge(g, from, at);
      if (!nx) break;
      const he = `${at}>${nx}`;
      if (used.has(he)) break;
      used.add(he); from = at; at = nx;
    }
    if (at !== ka || keys.length < 3) continue;
    const poly = keys.map((k) => g.pts.get(k)!);
    loops.push({ keys, poly, area: sArea(poly) });
  }
  const pos = loops.filter((l) => l.area > 1e-8), neg = loops.filter((l) => l.area < -1e-8);
  const faces: Face[] = pos.map((l) => ({ poly: l.poly, holes: [], area: l.area, inside: [], at: l.poly[0], edges: l.keys.map((k, i) => [k, l.keys[(i + 1) % l.keys.length]] as [string, string]) }));
  // วงลบ = ขอบนอกของกลุ่มเส้นแต่ละกลุ่ม → ถ้าอยู่ในช่องของกลุ่มอื่น = รูของช่องนั้น
  for (const n of neg) {
    const own = new Set(n.keys);
    const host = faces.filter((f) => !f.edges.some(([a]) => own.has(a)) && inPoly(n.poly[0], f.poly)).sort((a, b) => a.area - b.area)[0];
    if (!host) continue;
    host.holes.push(n.poly);
    for (let i = 0; i < n.keys.length; i++) host.edges.push([n.keys[i], n.keys[(i + 1) % n.keys.length]]);
  }
  for (const f of faces) {
    f.at = samplePoint(f);
    f.inside = sources.map((s, i) => (inRegion(f.at, s) ? i : -1)).filter((i) => i >= 0);
    f.area = Math.abs(f.area) - f.holes.reduce((s, h) => s + Math.abs(sArea(h)), 0);
  }
  return faces.filter((f) => f.inside.length > 0 && f.area > 1e-6);
}

/** จุดที่อยู่ในช่องแน่ ๆ — ถัดจากกลางเส้นยาวเข้าไปทางซ้าย (ด้านในของวงบวก) */
function samplePoint(f: Pick<Face, "poly" | "holes" | "area">): Pt {
  const P = f.poly;
  const idx = P.map((_, i) => i).sort((i, j) => {
    const a = P[i], b = P[(i + 1) % P.length], c = P[j], d = P[(j + 1) % P.length];
    return Math.hypot(d[0] - c[0], d[1] - c[1]) - Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
  const ok = (p: Pt) => inPoly(p, P) && !f.holes.some((h) => inPoly(p, h));
  const scale = Math.sqrt(Math.abs(f.area)) || 1;
  for (const eps of [scale * 0.02, scale * 0.002, scale * 0.0002]) {
    for (const i of idx.slice(0, 12)) {
      const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (const s of [1, -1]) { const p: Pt = [m[0] - ((b[1] - a[1]) / L) * eps * s, m[1] + ((b[0] - a[0]) / L) * eps * s]; if (ok(p)) return p; }
    }
  }
  let x = 0, y = 0; for (const p of P) { x += p[0]; y += p[1]; } return [x / P.length, y / P.length];
}

/** รวมช่องที่เลือกเป็นรูป (เส้นที่ช่องติดกันหายไป) · ไม่ติดกัน = หลายรูป */
export function dissolve(faces: Face[], pick: number[]): Region[] {
  if (!pick.length) return [];
  const cnt = new Map<string, number>(), pts = new Map<string, Pt>();
  for (const i of pick) {
    const f = faces[i];
    const all = [f.poly, ...f.holes];
    for (const ring of all) for (const p of ring) pts.set(keyOf(p), p);
    for (const [a, b] of f.edges) cnt.set(`${a}>${b}`, (cnt.get(`${a}>${b}`) ?? 0) + 1);
  }
  const keep = new Set<string>();
  for (const [he, n] of cnt) { const [a, b] = he.split(">"); const tw = cnt.get(`${b}>${a}`) ?? 0; if (n > tw) keep.add(he); }
  const g: Graph = { pts, out: new Map() };
  for (const he of keep) {
    const [a, b] = he.split(">"); const A = pts.get(a)!, B = pts.get(b)!;
    (g.out.get(a) ?? g.out.set(a, []).get(a)!).push({ to: b, ang: Math.atan2(B[1] - A[1], B[0] - A[0]) });
  }
  const used = new Set<string>(), loops: Pt[][] = [];
  for (const he0 of keep) {
    if (used.has(he0)) continue;
    const [s0, s1] = he0.split(">");
    const keys = [s0]; used.add(he0);
    let from = s0, at = s1, closed = false;
    for (let guard = 0; guard <= keep.size; guard++) {
      if (at === s0) { closed = true; break; }
      keys.push(at);
      const nx = nextEdge(g, from, at, (a, b) => !used.has(`${a}>${b}`));
      if (!nx) break;
      used.add(`${at}>${nx}`); from = at; at = nx;
    }
    if (closed && keys.length >= 3) loops.push(keys.map((k) => pts.get(k)!));
  }
  const outers = loops.filter((l) => sArea(l) > 1e-8).sort((a, b) => sArea(a) - sArea(b));
  const holes = loops.filter((l) => sArea(l) < -1e-8);
  const out: Region[] = outers.map((o) => ({ outer: o, holes: [] }));
  for (const h of holes) { const host = out.find((r) => inPoly(h[0], r.outer) || h.some((p) => inPoly(p, r.outer))); if (host) host.holes.push(h); }
  return out.map((r) => ({ outer: simplify(r.outer), holes: r.holes.map(simplify) }));
}
/** ตัดจุดที่อยู่บนเส้นตรงเดียวกัน (เกิดจากการตัดเส้นตรงจุดตัด) */
function simplify(P: Pt[]): Pt[] {
  if (P.length <= 3) return P;
  const out: Pt[] = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[(i - 1 + P.length) % P.length], b = P[i], c = P[(i + 1) % P.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    if (Math.abs(cross) / L > 1e-6) out.push(b);
  }
  return out.length >= 3 ? out : P;
}

/** ช่องตามการกระทำสำเร็จรูป: union = ทุกช่อง · intersect = ช่องที่อยู่ในทุกรูป · subtract = ช่องที่อยู่ในรูป base เท่านั้น */
export function facesFor(faces: Face[], op: "union" | "intersect" | "subtract", n: number, base = 0): number[] {
  return faces.map((f, i) => ({ f, i })).filter(({ f }) =>
    op === "union" ? true : op === "intersect" ? f.inside.length === n : f.inside.length === 1 && f.inside[0] === base).map(({ i }) => i);
}
export const regionArea = (r: Region) => Math.abs(sArea(r.outer)) - r.holes.reduce((s, h) => s + Math.abs(sArea(h)), 0);
