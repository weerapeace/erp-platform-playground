/**
 * ดูดติด / Smart Guides (แบบ Illustrator · 2026-12-10)
 *   ลากย้ายชิ้น → ขอบซ้าย/กลาง/ขวา (บน/กลาง/ล่าง) ของกรอบที่ลาก ดูดเข้าหาขอบ/กลางของชิ้นอื่นและหน้ากระดาษ ในระยะ tol
 *   คืนระยะที่ปรับ + เส้นนำ (พิกัดเอกสาร) ไว้วาดสีชมพู
 */
import type { Box } from "./geometry";

export type SnapTargets = { xs: Float64Array; ys: Float64Array };
export type SnapGuide = { axis: "x" | "y"; at: number };

/** เก็บขอบ/กลางของกรอบทั้งหมด (ทำครั้งเดียวตอนเริ่มลาก) */
export function snapTargets(boxes: Box[], max = 30000): SnapTargets {
  const list = boxes.length > max ? boxes.slice(0, max) : boxes;
  const xs = new Float64Array(list.length * 3), ys = new Float64Array(list.length * 3);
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
