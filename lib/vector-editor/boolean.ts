/**
 * Vector Editor — รวม/ตัดรูปทรง (Pathfinder) + มีด (เซสชัน 6b · 2026-12-10)
 *   ไลบรารี: Paper.js 0.17 (MIT · /vendor/paper-0.17.0 · โหลดเมื่อกดใช้ครั้งแรก ~106 KB gzip)
 *   เลือกเพราะคงเส้นโค้งเบซิเยร์ไว้ (ไม่แตกเป็นเส้นตรงเล็ก ๆ แบบ Clipper) — ใบมีด/เครื่องตัดเลเซอร์ได้เส้นเนียน
 *   และ spike เลือกไว้แล้วเป็น "สมองรูปทรง" (docs/vector-editor/spike-results.md ข้อ 1)
 *   ทุกฟังก์ชันรับ/คืน path d ในพิกัดเดียวกัน (ผู้เรียกแปลงพิกัดเอง) · ไม่ยุ่งกับฉาก → ย้อนกลับ/บันทึกจัดการที่ use-path-actions
 */

export type BoolOp = "unite" | "subtract" | "intersect" | "exclude" | "divide" | "minusBack";
/** ตัดแต่ง (trim) / รวมสีเดียวกัน (merge) — แต่ละชิ้นคงสีของตัวเอง */
export type KeepOp = "trim" | "merge";
export const BOOL_LABEL: Record<BoolOp | KeepOp, string> = { unite: "รวมรูปทรง", subtract: "ลบด้วยชิ้นบน", intersect: "เหลือส่วนที่ทับกัน", exclude: "ตัดส่วนที่ทับออก", divide: "แบ่งตามรอยทับ", minusBack: "ลบด้วยชิ้นล่าง", trim: "ตัดส่วนที่ถูกบัง", merge: "ตัดส่วนที่ถูกบัง + รวมสีเดียวกัน" };

/* eslint-disable @typescript-eslint/no-explicit-any */
type PItem = any;
type PScope = any;

export const PAPER_SRC = "/vendor/paper-0.17.0/paper-core.min.js";
let loader: Promise<PScope> | null = null;
/** โหลด Paper.js (ครั้งเดียว) → scope ที่ไม่ผูกกับผ้าใบ */
export function loadPaper(): Promise<PScope> {
  const w = window as unknown as { paper?: PScope };
  loader ??= new Promise<PScope>((resolve, reject) => {
    const done = () => { const p = w.paper; if (!p) return reject(new Error("โหลดตัวรวมรูปทรงไม่สำเร็จ")); const sc = new p.PaperScope(); sc.setup(new sc.Size(1, 1)); resolve(sc); };
    if (w.paper) return done();
    const s = document.createElement("script");
    s.src = PAPER_SRC; s.async = true;
    s.onload = done; s.onerror = () => { loader = null; reject(new Error("โหลดตัวรวมรูปทรงไม่สำเร็จ — ลองใหม่")); };
    document.head.appendChild(s);
  });
  return loader;
}

export type Shape = { d: string; evenOdd?: boolean };
const mk = (sc: PScope, s: Shape): PItem => { const it = new sc.CompoundPath({ pathData: s.d, insert: false }); it.fillRule = s.evenOdd ? "evenodd" : "nonzero"; return it; };
const dOf = (it: PItem): string => (it && !it.isEmpty() ? String(it.pathData) : "");
const area = (it: PItem): number => Math.abs(it?.area ?? 0);
const MIN_AREA = 1e-6;

/**
 * Pathfinder ตามลำดับซ้อน (ตัวแรก = ล่างสุด)
 *   unite/intersect/exclude → 1 ผล · subtract = ชิ้นล่างลบด้วยทุกชิ้นบน · divide = ทุกส่วนที่แบ่งได้
 */
export function booleanShapes(sc: PScope, shapes: Shape[], op: BoolOp): string[] {
  if (shapes.length < 2) return [];
  const items = shapes.map((s) => mk(sc, s));
  const opt = { insert: false };
  if (op === "divide") {
    let pieces: PItem[] = [items[0]];
    let union: PItem = items[0];
    for (const s of items.slice(1)) {
      const next: PItem[] = [];
      for (const p of pieces) { next.push(p.intersect(s, opt), p.subtract(s, opt)); }
      next.push(s.subtract(union, opt));
      pieces = next.filter((p) => area(p) > MIN_AREA);
      union = union.unite(s, opt);
    }
    return pieces.flatMap((p) => splitPieces(sc, p)).filter(Boolean);
  }
  if (op === "minusBack") {
    let top: PItem = items[items.length - 1];
    for (const s of items.slice(0, -1)) top = top.subtract(s, opt);
    const d = area(top) > MIN_AREA ? dOf(top) : "";
    return d ? [d] : [];
  }
  let acc: PItem = items[0];
  for (const s of items.slice(1)) {
    acc = op === "unite" ? acc.unite(s, opt) : op === "subtract" ? acc.subtract(s, opt) : op === "intersect" ? acc.intersect(s, opt) : acc.exclude(s, opt);
  }
  const d = area(acc) > MIN_AREA ? dOf(acc) : "";
  return d ? [d] : [];
}

/**
 * Trim / Merge (แบบ Illustrator) — ตัดส่วนที่ถูกชิ้นบนบังออกจากแต่ละชิ้น (ตัวแรก = ล่างสุด) · แต่ละชิ้นคงสีของตัวเอง
 *   merge: ชิ้นสีพื้นเดียวกัน (keys เท่ากัน) ที่เหลือ รวมเป็นก้อนเดียว (เก็บไว้ที่ชิ้นล่างสุดของสีนั้น)
 *   คืน ds[i] = ผลของชิ้นที่ i (ว่าง = ชิ้นนั้นหายหมด/ถูกรวมไปแล้ว)
 */
export function keepShapes(sc: PScope, shapes: Shape[], op: KeepOp, keys: string[] = []): string[][] {
  const opt = { insert: false };
  const items = shapes.map((s) => mk(sc, s));
  let res: PItem[] = items.map((it, i) => {
    let a: PItem = it;
    for (const above of items.slice(i + 1)) a = a.subtract(above, opt);
    return area(a) > MIN_AREA ? a : null;
  });
  if (op === "merge") {
    const firstOf = new Map<string, number>();
    for (let i = 0; i < res.length; i++) {
      const it = res[i], k = keys[i];
      if (!it || k == null || k === "") continue;
      const f = firstOf.get(k);
      if (f == null) { firstOf.set(k, i); continue; }
      res[f] = res[f].unite(it, opt);
      res[i] = null;
    }
  }
  return res.map((it) => (it ? splitPieces(sc, it) : []));
}

/** ผลที่มีหลายก้อนแยกกัน → ก้อนละ d (รูในก้อนติดไปกับก้อนที่ล้อมมัน) */
export function splitPieces(sc: PScope, it: PItem): string[] {
  const kids: PItem[] = it.className === "CompoundPath" ? [...it.children] : [it];
  if (kids.length <= 1) { const d = dOf(it); return d ? [d] : []; }
  const outerCw = kids.reduce((a: PItem, b: PItem) => (area(b) > area(a) ? b : a)).clockwise;
  const outers = kids.filter((k) => k.clockwise === outerCw);
  const holes = kids.filter((k) => k.clockwise !== outerCw);
  const groups = outers.map((o) => [o] as PItem[]);
  for (const h of holes) {
    const pt = h.interiorPoint ?? h.firstSegment?.point;
    // รูอยู่ในก้อนที่เล็กสุดที่ล้อมมัน
    let best = -1, bestA = Infinity;
    outers.forEach((o, i) => { if (pt && o.contains(pt) && area(o) < bestA) { best = i; bestA = area(o); } });
    if (best >= 0) groups[best].push(h); else groups.push([h]);
  }
  return groups.map((g) => g.map((k) => dOf(k)).join("")).filter(Boolean);
}

/**
 * มีด: ผ่ารูปทรงปิดตามรอยลาก (จุด polyline) → ชิ้นที่ถูกผ่าคืนเป็นหลายก้อน
 *   คืน null = รอยมีดไม่ได้ผ่าชิ้นนี้ขาด (ไม่ต้องแก้)
 *   ใบมีดหนา gap หน่วยเอกสาร (ค่าเริ่มต้นเล็กมาก → ชิ้นแทบชิดกัน)
 */
export function knifeShape(sc: PScope, shape: Shape, pts: { x: number; y: number }[], gap = 0.01): string[] | null {
  if (pts.length < 2) return null;
  const target = mk(sc, shape);
  const line = new sc.Path({ segments: pts.map((p) => [p.x, p.y]), insert: false });
  if (!target.getIntersections(line).length) return null;
  // ใบมีด = แถบบาง ๆ ตามรอยลาก
  const h = gap / 2, left: [number, number][] = [], right: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    const nx = (-dy / L) * h, ny = (dx / L) * h;
    // ยืดปลายออกนิดให้ทะลุขอบแน่นอน
    const ext = i === 0 ? -1 : i === pts.length - 1 ? 1 : 0;
    const ex = (dx / L) * h * 4 * ext, ey = (dy / L) * h * 4 * ext;
    left.push([pts[i].x + nx + ex, pts[i].y + ny + ey]); right.push([pts[i].x - nx + ex, pts[i].y - ny + ey]);
  }
  const blade = new sc.Path({ segments: [...left, ...right.reverse()], closed: true, insert: false });
  const res = target.subtract(blade, { insert: false });
  const parts = splitPieces(sc, res);
  return parts.length >= 2 ? parts : null;
}

/**
 * แปลงเส้นขอบเป็นรูปทรง (Outline Stroke · 2026-12-10)
 *   Paper.js ไม่มีคำสั่งขยายเส้น → แตกเส้นโค้งเป็นเส้นตรงถี่ ๆ (ละเอียด ~1/20 ของความหนา) แล้วรวม แถบ+มุม+ปลายเส้น
 *   มุม: miter (เกินเกณฑ์ 4 เท่า = bevel) / round / bevel · ปลาย: butt / square / round · เส้นประยังไม่รองรับ
 *   คืน d รูปทรงปิด (พิกัดเดียวกับที่ส่งมา) หรือ "" ถ้าไม่มีเส้น
 */
export type StrokeSpec = { width: number; join?: "miter" | "round" | "bevel"; cap?: "butt" | "square" | "round"; miterLimit?: number };
export function outlineStrokeD(sc: PScope, d: string, spec: StrokeSpec): string {
  const h = spec.width / 2;
  if (!(h > 0)) return "";
  const src = new sc.CompoundPath({ pathData: d, insert: false });
  const kids: PItem[] = src.className === "CompoundPath" ? [...src.children] : [src];
  const parts: PItem[] = [];
  const poly = (pts: [number, number][]) => parts.push(new sc.Path({ segments: pts, closed: true, insert: false }));
  const circle = (x: number, y: number) => parts.push(new sc.Path.Circle({ center: [x, y], radius: h, insert: false }));
  const join = spec.join ?? "miter", cap = spec.cap ?? "butt", limit = spec.miterLimit ?? 4;
  for (const k0 of kids) {
    const k = k0.clone({ insert: false });
    k.flatten(Math.max(h / 10, 1e-4));
    const raw: [number, number][] = k.segments.map((sg: PItem) => [sg.point.x, sg.point.y]);
    const pts = raw.filter((p, i) => i === 0 || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > 1e-9);
    const closed = !!k0.closed;
    if (closed && pts.length > 2 && Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop();
    if (pts.length < 2) continue;
    const n = pts.length, segs = closed ? n : n - 1;
    const dir = (i: number) => { const a = pts[i % n], b = pts[(i + 1) % n]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L] as const; };
    for (let i = 0; i < segs; i++) {
      const a = pts[i], b = pts[(i + 1) % n], [ux, uy] = dir(i), nx = -uy * h, ny = ux * h;
      let ax = a[0], ay = a[1], bx = b[0], by = b[1];
      if (!closed && cap === "square") { if (i === 0) { ax -= ux * h; ay -= uy * h; } if (i === segs - 1) { bx += ux * h; by += uy * h; } }
      poly([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]);
    }
    // มุมต่อ
    const joinAt = (i: number) => {
      const p = pts[i], [ux, uy] = dir((i - 1 + n) % n), [vx, vy] = dir(i);
      const cross = ux * vy - uy * vx;
      if (Math.abs(cross) < 1e-9 && ux * vx + uy * vy > 0) return;
      if (join === "round") { circle(p[0], p[1]); return; }
      const s = cross > 0 ? -1 : 1;
      const A: [number, number] = [p[0] + s * -uy * h, p[1] + s * ux * h], B: [number, number] = [p[0] + s * -vy * h, p[1] + s * vx * h];
      const mx = -uy + -vy, my = ux + vx, dot = 1 + (ux * vx + uy * vy);
      if (join === "miter" && dot > 1e-6) {
        const M: [number, number] = [p[0] + (s * mx * h) / dot, p[1] + (s * my * h) / dot];
        if (Math.hypot(M[0] - p[0], M[1] - p[1]) <= limit * h) { poly([p, A, M, B]); return; }
      }
      poly([p, A, B]);
    };
    for (let i = closed ? 0 : 1; i < (closed ? n : n - 1); i++) joinAt(i);
    if (!closed && cap === "round") { circle(pts[0][0], pts[0][1]); circle(pts[n - 1][0], pts[n - 1][1]); }
  }
  if (!parts.length) return "";
  // รวมแบบจับคู่ (เร็วกว่ารวมทีละชิ้น)
  let level = parts;
  while (level.length > 1) {
    const next: PItem[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? level[i].unite(level[i + 1], { insert: false }) : level[i]);
    level = next;
  }
  return area(level[0]) > MIN_AREA ? dOf(level[0]) : "";
}
