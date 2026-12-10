/**
 * ดูดติด / Smart Guides (แบบ Illustrator · 2026-12-10)
 *   ลากย้ายชิ้น → ขอบซ้าย/กลาง/ขวา (บน/กลาง/ล่าง) ของกรอบที่ลาก ดูดเข้าหาขอบ/กลางของชิ้นอื่นและหน้ากระดาษ ในระยะ tol
 *   คืนระยะที่ปรับ + เส้นนำ (พิกัดเอกสาร) ไว้วาดสีชมพู
 */
import type { Box } from "./geometry";

export type SnapTargets = { xs: Float64Array; ys: Float64Array };
export type SnapGuide = { axis: "x" | "y"; at: number };

/** เก็บขอบ/กลางของกรอบทั้งหมด (ทำครั้งเดียวตอนเริ่มลาก) */
export function snapTargets(boxes: Box[], max = 30000, extra?: { x: number[]; y: number[] }): SnapTargets {
  const list = boxes.length > max ? boxes.slice(0, max) : boxes;
  const ex = extra?.x ?? [], ey = extra?.y ?? [];
  const xs = new Float64Array(list.length * 3 + ex.length), ys = new Float64Array(list.length * 3 + ey.length);
  ex.forEach((v, i) => { xs[list.length * 3 + i] = v; });
  ey.forEach((v, i) => { ys[list.length * 3 + i] = v; });
  list.forEach((b, i) => {
    xs[i * 3] = b[0]; xs[i * 3 + 1] = (b[0] + b[2]) / 2; xs[i * 3 + 2] = b[2];
    ys[i * 3] = b[1]; ys[i * 3 + 1] = (b[1] + b[3]) / 2; ys[i * 3 + 2] = b[3];
  });
  return { xs, ys };
}

function best(vals: number[], targets: Float64Array, tol: number): { d: number; at: number } | null {
  let bd = tol, out: { d: number; at: number } | null = null;
  for (const v of vals) for (let i = 0; i < targets.length; i++) {
    const diff = targets[i] - v, a = Math.abs(diff);
    if (a <= bd) { bd = a; out = { d: diff, at: targets[i] }; }
  }
  return out;
}

/** ไม้บรรทัด: ระยะขีด (มม.) ที่ทำให้ตัวเลขห่างกันอย่างน้อย minPx */
export function rulerStep(pxPerMm: number, minPx = 56): number {
  for (const s of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000]) if (s * pxPerMm >= minPx) return s;
  return 10000;
}

/** กรอบเดิม box0 + ระยะลาก (dx,dy) → ระยะหลังดูด + เส้นนำ */
export function snapMove(box0: Box, dx: number, dy: number, t: SnapTargets, tol: number): { dx: number; dy: number; guides: SnapGuide[] } {
  const x0 = box0[0] + dx, x1 = box0[2] + dx, y0 = box0[1] + dy, y1 = box0[3] + dy;
  const guides: SnapGuide[] = [];
  const bx = best([x0, (x0 + x1) / 2, x1], t.xs, tol);
  const by = best([y0, (y0 + y1) / 2, y1], t.ys, tol);
  if (bx) { dx += bx.d; guides.push({ axis: "x", at: bx.at }); }
  if (by) { dy += by.d; guides.push({ axis: "y", at: by.at }); }
  return { dx, dy, guides };
}

/**
 * ดูดติดจุด (Snap to Point แบบ Illustrator): จุดยึดของชิ้นที่ลาก ดูดเข้าหาจุดยึด/มุม/กลางของชิ้นอื่น
 *   เก็บจุดเป้าเป็นตาราง (grid) ขนาดช่อง = cell → ค้นแค่ 9 ช่องรอบจุด เร็วแม้มีหลายหมื่นจุด
 */
export type PointGrid = { cell: number; map: Map<string, number[]> };
export function pointGrid(pts: ArrayLike<number>, cell: number): PointGrid {
  const map = new Map<string, number[]>(), c = Math.max(cell, 1e-9);
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const k = `${Math.floor(pts[i] / c)},${Math.floor(pts[i + 1] / c)}`;
    const b = map.get(k); if (b) b.push(pts[i], pts[i + 1]); else map.set(k, [pts[i], pts[i + 1]]);
  }
  return { cell: c, map };
}
/** จุดอ้างอิง refs (x,y สลับกัน) + ระยะลาก → ระยะหลังดูด + จุดที่ดูดติด (null = ไม่มีจุดในระยะ tol) */
export function snapPoints(refs: ArrayLike<number>, dx: number, dy: number, g: PointGrid, tol: number): { dx: number; dy: number; hit: [number, number] | null } {
  let bd = tol, hit: [number, number] | null = null, bdx = 0, bdy = 0;
  for (let i = 0; i + 1 < refs.length; i += 2) {
    const x = refs[i] + dx, y = refs[i + 1] + dy, cx = Math.floor(x / g.cell), cy = Math.floor(y / g.cell);
    for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
      const b = g.map.get(`${cx + ox},${cy + oy}`);
      if (!b) continue;
      for (let j = 0; j < b.length; j += 2) {
        const dd = Math.hypot(b[j] - x, b[j + 1] - y);
        if (dd <= bd) { bd = dd; hit = [b[j], b[j + 1]]; bdx = b[j] - x; bdy = b[j + 1] - y; }
      }
    }
  }
  return hit ? { dx: dx + bdx, dy: dy + bdy, hit } : { dx, dy, hit: null };
}
