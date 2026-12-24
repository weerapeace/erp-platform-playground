/**
 * เส้นทางแม่น้ำหน้าอัลบั้มลูกค้า (คำนวณล้วน ไม่แตะจอ) — วาดที่ components/customer-gallery/river.tsx
 *   ลงขอบข้างหนึ่ง → ข้ามตรงช่องว่างระหว่างแถวการ์ด → ลงอีกขอบ สลับไปเรื่อย ๆ
 */
export type Pt = { x: number; y: number };
export type RowBox = { top: number; bottom: number };
/** จุดบนแม่น้ำ: len = ระยะจากต้นน้ำ · at = เลื่อนจอถึงความสูงไหนน้ำจึงมาถึง (เพิ่มเสมอ แม้ช่วงที่ข้ามแนวนอน) */
export type RiverPoint = Pt & { len: number; at: number };

export function riverPath(rows: readonly RowBox[], o: { left: number; right: number; start: number; end: number; radius: number; every?: number; step?: number }): RiverPoint[] {
  const { left, right, start, end, radius, every = 1, step = 10 } = o;
  const corners: Pt[] = [{ x: left, y: start }];
  let x = left;
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    if (!next || (i + 1) % every) return;
    const y = (r.bottom + next.top) / 2;
    corners.push({ x, y }, { x: (x = x === left ? right : left), y });
  });
  corners.push({ x, y: Math.max(end, corners.at(-1)!.y + 1) });

  const pts: Pt[] = [];
  const line = (a: Pt, b: Pt) => { const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / step)); for (let i = 1; i <= n; i++) pts.push({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n }); };
  let from = corners[0];
  pts.push(from);
  for (let i = 1; i < corners.length - 1; i++) {
    const c = corners[i], n = corners[i + 1], d1 = Math.hypot(c.x - from.x, c.y - from.y), d2 = Math.hypot(n.x - c.x, n.y - c.y);
    const r = Math.min(radius, d1, d2 / 2);
    if (r <= 0) continue;
    const a = { x: c.x + ((from.x - c.x) / (d1 || 1)) * r, y: c.y + ((from.y - c.y) / (d1 || 1)) * r }, b = { x: c.x + ((n.x - c.x) / d2) * r, y: c.y + ((n.y - c.y) / d2) * r };
    line(from, a);
    const k = Math.max(4, Math.round((r * 1.6) / step));
    for (let j = 1; j <= k; j++) { const u = j / k, v = 1 - u; pts.push({ x: v * v * a.x + 2 * u * v * c.x + u * u * b.x, y: v * v * a.y + 2 * u * v * c.y + u * u * b.y }); }
    from = b;
  }
  line(from, corners.at(-1)!);

  // ช่วงข้ามแนวนอนใช้ระยะเลื่อน "ยืม" จากก่อนและหลัง ช้างจะได้พายข้ามตามการเลื่อน ไม่กระโดด
  let len = 0;
  const out = pts.map((p, i) => ({ ...p, len: (len += i ? Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), at: 0 }));
  const span = Math.max(1, end - start), total = len || 1;
  let prev = -Infinity;
  for (const p of out) { p.at = prev = Math.max(prev, 0.55 * p.y + 0.45 * (start + (p.len / total) * span)); }
  return out;
}

/** น้ำมาถึงไหนเมื่อเลื่อนจอถึงความสูง y */
export function riverHead(path: readonly RiverPoint[], y: number): number {
  if (!path.length || y <= path[0].at) return 0;
  let lo = 0, hi = path.length - 1;
  if (y >= path[hi].at) return path[hi].len;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path[m].at <= y) lo = m; else hi = m; }
  const a = path[lo], b = path[hi];
  return a.len + ((b.len - a.len) * (y - a.at)) / (b.at - a.at || 1);
}
/** ตำแหน่ง + ทิศซ้าย/ขวา ณ ระยะ len */
export function riverAt(path: readonly RiverPoint[], len: number): Pt & { dir: -1 | 0 | 1 } {
  let lo = 0, hi = path.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path[m].len <= len) lo = m; else hi = m; }
  const a = path[lo], b = path[hi] ?? a, k = b.len > a.len ? Math.min(1, Math.max(0, (len - a.len) / (b.len - a.len))) : 0, dx = b.x - a.x;
  return { x: a.x + dx * k, y: a.y + (b.y - a.y) * k, dir: Math.abs(dx) < 2 ? 0 : dx > 0 ? 1 : -1 };
}
