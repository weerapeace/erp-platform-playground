/**
 * Vector Editor — รวม/ตัดรูปทรง (Pathfinder) + มีด (เซสชัน 6b · 2026-12-10)
 *   ไลบรารี: Paper.js 0.17 (MIT · /vendor/paper-0.17.0 · โหลดเมื่อกดใช้ครั้งแรก ~106 KB gzip)
 *   เลือกเพราะคงเส้นโค้งเบซิเยร์ไว้ (ไม่แตกเป็นเส้นตรงเล็ก ๆ แบบ Clipper) — ใบมีด/เครื่องตัดเลเซอร์ได้เส้นเนียน
 *   และ spike เลือกไว้แล้วเป็น "สมองรูปทรง" (docs/vector-editor/spike-results.md ข้อ 1)
 *   ทุกฟังก์ชันรับ/คืน path d ในพิกัดเดียวกัน (ผู้เรียกแปลงพิกัดเอง) · ไม่ยุ่งกับฉาก → ย้อนกลับ/บันทึกจัดการที่ use-path-actions
 */

export type BoolOp = "unite" | "subtract" | "intersect" | "exclude" | "divide";
export const BOOL_LABEL: Record<BoolOp, string> = { unite: "รวมรูปทรง", subtract: "ลบด้วยชิ้นบน", intersect: "เหลือส่วนที่ทับกัน", exclude: "ตัดส่วนที่ทับออก", divide: "แบ่งตามรอยทับ" };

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
  let acc: PItem = items[0];
  for (const s of items.slice(1)) {
    acc = op === "unite" ? acc.unite(s, opt) : op === "subtract" ? acc.subtract(s, opt) : op === "intersect" ? acc.intersect(s, opt) : acc.exclude(s, opt);
  }
  const d = area(acc) > MIN_AREA ? dOf(acc) : "";
  return d ? [d] : [];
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
