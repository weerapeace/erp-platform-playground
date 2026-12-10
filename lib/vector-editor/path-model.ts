/**
 * Vector Editor — โมเดลเส้นที่แก้จุดได้ (เซสชัน 6a · สเปก 24.2 Pen/Node · Join/Cut · Scissors · Compound)
 *   แปลง d ของ <path> (ทุกคำสั่ง M L H V C S Q T A Z ทั้งตัวเล็ก/ใหญ่) → จุดโหนดพร้อมมือจับ (เส้นโค้ง Bezier ลูกบาศก์ทั้งหมด)
 *   แล้วเขียนกลับเป็น d · ตัดเส้นที่จุดใดก็ได้ (de Casteljau) · หาส่วนเส้นที่ใกล้เมาส์ · ต่อปลายเส้น 2 เส้น
 *   ล้วน (ไม่แตะ DOM) — เทสต์ใน lib/__tests__/vector-editor-core.test.ts
 * ใช้ที่: components/vector-editor/vector-canvas.tsx (แก้จุด/ปากกา) · components/vector-editor/use-path-actions.ts
 */
import { apply, type Mat } from "./geometry";

/** จุดโหนด: ตำแหน่ง + มือจับเข้า (i) / ออก (o) — ไม่มีมือจับ = ค่าเท่าตำแหน่ง */
export type PNode = { x: number; y: number; ix: number; iy: number; ox: number; oy: number };
export type SubPath = { nodes: PNode[]; closed: boolean };
export const node = (x: number, y: number): PNode => ({ x, y, ix: x, iy: y, ox: x, oy: y });
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
export const hasIn = (n: PNode) => !near(n.ix, n.x) || !near(n.iy, n.y);
export const hasOut = (n: PNode) => !near(n.ox, n.x) || !near(n.oy, n.y);

// ───────────── อ่าน d ─────────────
function tokens(d: string): (string | number)[] {
  const out: (string | number)[] = [];
  const re = /([MmLlHhVvCcSsQqTtAaZz])|([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) out.push(m[1] ?? parseFloat(m[2]));
  return out;
}

/** ส่วนโค้งวงรี → เส้นโค้งลูกบาศก์ (สูตร SVG spec F.6) */
function arcToCubics(x1: number, y1: number, rx: number, ry: number, phi: number, fa: number, fs: number, x2: number, y2: number): number[][] {
  if (!rx || !ry) return [[x1, y1, x2, y2, x2, y2]];
  rx = Math.abs(rx); ry = Math.abs(ry);
  const sp = Math.sin((phi * Math.PI) / 180), cp = Math.cos((phi * Math.PI) / 180);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num / den));
  if (fa === fs) co = -co;
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => { const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); return a; };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const segs = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const out: number[][] = [];
  const d = dt / segs, k = (4 / 3) * Math.tan(d / 4);
  const pt = (t: number) => [cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp];
  const dv = (t: number) => [-rx * Math.sin(t) * cp - ry * Math.cos(t) * sp, -rx * Math.sin(t) * sp + ry * Math.cos(t) * cp];
  for (let i = 0; i < segs; i++) {
    const a = t1 + i * d, b = a + d;
    const [ax, ay] = pt(a), [bx, by] = pt(b), [dax, day] = dv(a), [dbx, dby] = dv(b);
    out.push([ax + k * dax, ay + k * day, bx - k * dbx, by - k * dby, bx, by]);
  }
  return out;
}

export function parsePath(d: string): SubPath[] {
  const t = tokens(d ?? "");
  const subs: SubPath[] = [];
  let cur: SubPath | null = null;
  let x = 0, y = 0, sx = 0, sy = 0, cmd = "", i = 0;
  let lastC: [number, number] | null = null, lastQ: [number, number] | null = null;
  const n = () => (typeof t[i] === "number" ? (t[i++] as number) : NaN);
  const start = (px: number, py: number) => { cur = { nodes: [node(px, py)], closed: false }; subs.push(cur); sx = px; sy = py; };
  const ensure = () => { if (!cur) start(x, y); return cur!; };
  const cubic = (c1x: number, c1y: number, c2x: number, c2y: number, ex: number, ey: number) => {
    const s = ensure(), last = s.nodes[s.nodes.length - 1];
    last.ox = c1x; last.oy = c1y;
    const nn = node(ex, ey); nn.ix = c2x; nn.iy = c2y; s.nodes.push(nn);
    x = ex; y = ey;
  };
  const line = (ex: number, ey: number) => { const s = ensure(); s.nodes.push(node(ex, ey)); x = ex; y = ey; };
  while (i < t.length) {
    if (typeof t[i] === "string") cmd = t[i++] as string;
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "Z") {
      if (cur) { const s = cur as SubPath; const f = s.nodes[0], l = s.nodes[s.nodes.length - 1];
        // จุดปลายทับจุดแรก = รวมเป็นจุดเดียว (เก็บมือจับเข้า)
        if (s.nodes.length > 1 && near(f.x, l.x) && near(f.y, l.y)) { f.ix = l.ix; f.iy = l.iy; s.nodes.pop(); }
        s.closed = true; }
      x = sx; y = sy; cur = null; lastC = lastQ = null;
      if (typeof t[i] !== "string") cmd = "";
      continue;
    }
    if (typeof t[i] !== "number") { cmd = ""; continue; }
    switch (C) {
      case "M": { const px = n() + ox, py = n() + oy; start(px, py); x = px; y = py; cmd = rel ? "l" : "L"; lastC = lastQ = null; break; }
      case "L": { line(n() + ox, n() + oy); lastC = lastQ = null; break; }
      case "H": { line(n() + ox, y); lastC = lastQ = null; break; }
      case "V": { line(x, n() + (rel ? y : 0)); lastC = lastQ = null; break; }
      case "C": { const a = n() + ox, b = n() + oy, c = n() + ox, dd = n() + oy, e = n() + ox, f = n() + oy; cubic(a, b, c, dd, e, f); lastC = [c, dd]; lastQ = null; break; }
      case "S": { const r1x = lastC ? 2 * x - lastC[0] : x, r1y = lastC ? 2 * y - lastC[1] : y; const c = n() + ox, dd = n() + oy, e = n() + ox, f = n() + oy; cubic(r1x, r1y, c, dd, e, f); lastC = [c, dd]; lastQ = null; break; }
      case "Q": { const qx = n() + ox, qy = n() + oy, e = n() + ox, f = n() + oy; cubic(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), e + (2 / 3) * (qx - e), f + (2 / 3) * (qy - f), e, f); lastQ = [qx, qy]; lastC = null; break; }
      case "T": { const qx: number = lastQ ? 2 * x - lastQ[0] : x, qy: number = lastQ ? 2 * y - lastQ[1] : y; const e = n() + ox, f = n() + oy; cubic(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), e + (2 / 3) * (qx - e), f + (2 / 3) * (qy - f), e, f); lastQ = [qx, qy]; lastC = null; break; }
      case "A": { const rx = n(), ry = n(), ph = n(), fa = n(), fs = n(), e = n() + ox, f = n() + oy; for (const c of arcToCubics(x, y, rx, ry, ph, fa, fs, e, f)) cubic(c[0], c[1], c[2], c[3], c[4], c[5]); lastC = lastQ = null; break; }
      default: i++;
    }
  }
  return subs.filter((s) => s.nodes.length > 0);
}

// ───────────── เขียน d ─────────────
const r = (v: number) => { const s = (Math.round(v * 1000) / 1000).toString(); return s === "-0" ? "0" : s; };
export function serializePath(subs: SubPath[]): string {
  const out: string[] = [];
  for (const s of subs) {
    if (!s.nodes.length) continue;
    const ns = s.nodes;
    out.push(`M${r(ns[0].x)} ${r(ns[0].y)}`);
    const seg = (a: PNode, b: PNode) => (hasOut(a) || hasIn(b) ? `C${r(a.ox)} ${r(a.oy)} ${r(b.ix)} ${r(b.iy)} ${r(b.x)} ${r(b.y)}` : `L${r(b.x)} ${r(b.y)}`);
    for (let k = 1; k < ns.length; k++) out.push(seg(ns[k - 1], ns[k]));
    if (s.closed) { if (ns.length > 1 && (hasOut(ns[ns.length - 1]) || hasIn(ns[0]))) out.push(seg(ns[ns.length - 1], ns[0])); out.push("Z"); }
  }
  return out.join("");
}

export const cloneSubs = (subs: SubPath[]): SubPath[] => subs.map((s) => ({ closed: s.closed, nodes: s.nodes.map((n) => ({ ...n })) }));
export function transformSubs(subs: SubPath[], m: Mat): SubPath[] {
  return subs.map((s) => ({ closed: s.closed, nodes: s.nodes.map((n) => {
    const [x, y] = apply(m, n.x, n.y), [ix, iy] = apply(m, n.ix, n.iy), [ox, oy] = apply(m, n.ox, n.oy);
    return { x, y, ix, iy, ox, oy };
  }) }));
}
export const nodeCount = (subs: SubPath[]) => subs.reduce((s, p) => s + p.nodes.length, 0);

// ───────────── ส่วนเส้น ─────────────
/** จำนวนส่วนเส้นของ subpath */
export const segCount = (s: SubPath) => (s.closed ? s.nodes.length : Math.max(0, s.nodes.length - 1));
const segEnds = (s: SubPath, k: number): [PNode, PNode] => [s.nodes[k], s.nodes[(k + 1) % s.nodes.length]];
/** จุดบนส่วนเส้นที่ t (0-1) */
export function segPoint(s: SubPath, k: number, t: number): [number, number] {
  const [a, b] = segEnds(s, k), u = 1 - t;
  return [u * u * u * a.x + 3 * u * u * t * a.ox + 3 * u * t * t * b.ix + t * t * t * b.x, u * u * u * a.y + 3 * u * u * t * a.oy + 3 * u * t * t * b.iy + t * t * t * b.y];
}
/** ส่วนเส้นที่ใกล้จุด p ที่สุด (ค้นหยาบ 24 ช่วงแล้วละเอียดรอบ ๆ) */
export function nearestOnPath(subs: SubPath[], px: number, py: number): { sub: number; seg: number; t: number; dist: number; x: number; y: number } | null {
  let best: { sub: number; seg: number; t: number; dist: number; x: number; y: number } | null = null;
  subs.forEach((s, si) => {
    for (let k = 0; k < segCount(s); k++) {
      let bt = 0, bd = Infinity;
      for (let j = 0; j <= 24; j++) { const t = j / 24; const [x, y] = segPoint(s, k, t); const d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; bt = t; } }
      let step = 1 / 48;
      for (let it = 0; it < 12; it++) {
        for (const t of [bt - step, bt + step]) { if (t < 0 || t > 1) continue; const [x, y] = segPoint(s, k, t); const d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; bt = t; } }
        step /= 2;
      }
      if (!best || bd < best.dist) { const [x, y] = segPoint(s, k, bt); best = { sub: si, seg: k, t: bt, dist: bd, x, y }; }
    }
  });
  return best;
}

/** แทรกจุดใหม่บนส่วนเส้น (รูปทรงไม่เปลี่ยน) · คืน index ของจุดใหม่ */
export function insertNode(s: SubPath, k: number, t: number): number {
  const [a, b] = segEnds(s, k);
  const lerp = (p: number, q: number) => p + (q - p) * t;
  const p01x = lerp(a.x, a.ox), p01y = lerp(a.y, a.oy), p12x = lerp(a.ox, b.ix), p12y = lerp(a.oy, b.iy), p23x = lerp(b.ix, b.x), p23y = lerp(b.iy, b.y);
  const p012x = lerp(p01x, p12x), p012y = lerp(p01y, p12y), p123x = lerp(p12x, p23x), p123y = lerp(p12y, p23y);
  const mx = lerp(p012x, p123x), my = lerp(p012y, p123y);
  const curved = hasOut(a) || hasIn(b);
  const nn: PNode = curved ? { x: mx, y: my, ix: p012x, iy: p012y, ox: p123x, oy: p123y } : node(mx, my);
  if (curved) { a.ox = p01x; a.oy = p01y; b.ix = p23x; b.iy = p23y; }
  s.nodes.splice(k + 1, 0, nn);
  return k + 1;
}

/** ตัดเส้นที่จุด (กรรไกร): เส้นปิด → เปิดที่จุดนั้น · เส้นเปิด → แยกเป็น 2 เส้น · คืน subpaths ใหม่แทนตัวเดิม */
export function splitAt(s: SubPath, k: number, t: number): SubPath[] {
  const c: SubPath = { closed: s.closed, nodes: s.nodes.map((n) => ({ ...n })) };
  let idx = k;
  if (t > 1e-6 && t < 1 - 1e-6) idx = insertNode(c, k, t);
  else if (t >= 1 - 1e-6) idx = (k + 1) % c.nodes.length;
  const at = c.nodes[idx];
  if (c.closed) {
    const order = [...c.nodes.slice(idx), ...c.nodes.slice(0, idx), { ...at }];
    order[0] = { ...order[0], ix: order[0].x, iy: order[0].y };
    order[order.length - 1] = { ...order[order.length - 1], ox: order[order.length - 1].x, oy: order[order.length - 1].y };
    return [{ closed: false, nodes: order }];
  }
  const a = c.nodes.slice(0, idx + 1).map((n) => ({ ...n })), b = c.nodes.slice(idx).map((n) => ({ ...n }));
  a[a.length - 1].ox = a[a.length - 1].x; a[a.length - 1].oy = a[a.length - 1].y;
  b[0].ix = b[0].x; b[0].iy = b[0].y;
  return [a, b].filter((x) => x.length > 1).map((nodes) => ({ closed: false, nodes }));
}

/** ต่อเส้นเปิด 2 เส้นที่ปลายที่ใกล้กันที่สุด (ปลายทับกัน = รวมเป็นจุดเดียว) */
export function joinOpen(a: SubPath, b: SubPath): SubPath {
  const A = a.nodes.map((n) => ({ ...n })), B = b.nodes.map((n) => ({ ...n }));
  const rev = (ns: PNode[]) => ns.reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy }));
  const d = (p: PNode, q: PNode) => Math.hypot(p.x - q.x, p.y - q.y);
  const opts = [
    { a: A, b: B, dist: d(A[A.length - 1], B[0]) },
    { a: A, b: rev([...B]), dist: d(A[A.length - 1], B[B.length - 1]) },
    { a: rev([...A]), b: B, dist: d(A[0], B[0]) },
    { a: rev([...A]), b: rev([...B]), dist: d(A[0], B[B.length - 1]) },
  ].sort((x, y) => x.dist - y.dist)[0];
  const end = opts.a[opts.a.length - 1], first = opts.b[0];
  const nodes = [...opts.a];
  if (Math.hypot(end.x - first.x, end.y - first.y) < 1e-6) { end.ox = first.ox; end.oy = first.oy; nodes.push(...opts.b.slice(1)); }
  else nodes.push(...opts.b);
  return { closed: false, nodes };
}

/** สลับจุดมุม ↔ จุดโค้ง (Alt+คลิกจุด) · จุดโค้ง = มือจับขนานกัน ยาว 1/3 ของระยะเพื่อนบ้าน */
export function toggleSmooth(s: SubPath, idx: number): void {
  const n = s.nodes[idx];
  if (hasIn(n) || hasOut(n)) { n.ix = n.ox = n.x; n.iy = n.oy = n.y; return; }
  const prev = s.nodes[(idx - 1 + s.nodes.length) % s.nodes.length], next = s.nodes[(idx + 1) % s.nodes.length];
  const hasPrev = s.closed || idx > 0, hasNext = s.closed || idx < s.nodes.length - 1;
  const p = hasPrev ? prev : n, q = hasNext ? next : n;
  let dx = q.x - p.x, dy = q.y - p.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const li = hasPrev ? Math.hypot(n.x - prev.x, n.y - prev.y) / 3 : 0, lo = hasNext ? Math.hypot(next.x - n.x, next.y - n.y) / 3 : 0;
  n.ix = n.x - dx * li; n.iy = n.y - dy * li; n.ox = n.x + dx * lo; n.oy = n.y + dy * lo;
}

// ───────────── วัดงาน (เซสชัน 7 · สเปก 6 ความยาวเส้นรวม / พื้นที่งาน) ─────────────
/** แตกเส้นเป็นจุดถี่ ๆ (พิกัดหลังคูณเมทริกซ์ m) — ใช้วัดความยาว/พื้นที่ */
export function flatten(s: SubPath, m: Mat, steps = 16): [number, number][] {
  const pts: [number, number][] = [];
  if (!s.nodes.length) return pts;
  pts.push(apply(m, s.nodes[0].x, s.nodes[0].y));
  for (let k = 0; k < segCount(s); k++) {
    const [a, b] = segEnds(s, k);
    const curved = hasOut(a) || hasIn(b);
    if (!curved) { pts.push(apply(m, b.x, b.y)); continue; }
    for (let j = 1; j <= steps; j++) { const [x, y] = segPoint(s, k, j / steps); pts.push(apply(m, x, y)); }
  }
  return pts;
}
/** ความยาวเส้นรวม (หน่วยหลังคูณ m) — เส้นปิดนับรอบสุดท้ายด้วย */
export function pathLength(subs: SubPath[], m: Mat): number {
  let len = 0;
  for (const s of subs) { const p = flatten(s, m); for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); }
  return len;
}
/** พื้นที่ที่ระบายได้ (หน่วย² หลังคูณ m) · even-odd: ท่อนที่อยู่ในท่อนอื่นหักออก (ประมาณด้วยทิศทาง) · ทุกท่อนนับเป็นเส้นปิด */
export function pathArea(subs: SubPath[], m: Mat): number {
  let sum = 0;
  for (const s of subs) {
    const p = flatten(s, m);
    let a = 0;
    for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
    sum += a / 2;
  }
  // ท่อนทิศสวนกัน (รูเจาะ) หักกันเอง · ทิศเดียวกันทั้งหมด = รวม
  return Math.abs(sum);
}

/** กลับทิศเส้น (สลับมือจับเข้า/ออก) — ปากกาต่อจากจุดแรกของเส้นเดิม */
export function reverseSub(s: SubPath): SubPath {
  return { closed: s.closed, nodes: [...s.nodes].reverse().map((n) => ({ ...n, ix: n.ox, iy: n.oy, ox: n.ix, oy: n.iy })) };
}
