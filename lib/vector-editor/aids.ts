/**
 * Vector Editor — ตัวช่วยจัดวาง (เซสชัน 7): ไม้บรรทัด · เส้นไกด์ · กริด · ดูดติด (Snap / Smart guides)
 *   ฟังก์ชันล้วน ไม่แตะ DOM/ผ้าใบ → เทสต์ใน Node ได้ · ผ้าใบ (vector-canvas) เรียกใช้วาด + ดูดติดตอนลาก
 *   หน่วยทั้งหมด = หน่วยของฉาก (scene units) ยกเว้นที่ระบุ มม. · ตั้งค่าเก็บต่อผู้ใช้ในเครื่อง · เส้นไกด์เก็บต่อไฟล์/หน้า (ไม่ลงในไฟล์ SVG)
 * ใช้ที่: components/vector-editor/vector-canvas.tsx · app/design/vector/[id]/editor-view.tsx
 */
import type { Box } from "./geometry";

export type Guide = { axis: "v" | "h"; pos: number };

export type AidSettings = {
  rulers: boolean;
  /** แสดงเส้นไกด์ */ guides: boolean;
  lockGuides: boolean;
  gridOn: boolean; gridMm: number;
  snapGuides: boolean; snapGrid: boolean; snapObjects: boolean; snapPage: boolean;
};
export const DEFAULT_AIDS: AidSettings = { rulers: false, guides: true, lockGuides: false, gridOn: false, gridMm: 10, snapGuides: true, snapGrid: false, snapObjects: true, snapPage: true };

const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
export function cleanAids(raw: unknown): AidSettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const g = Number(r.gridMm);
  return {
    rulers: bool(r.rulers, DEFAULT_AIDS.rulers), guides: bool(r.guides, DEFAULT_AIDS.guides), lockGuides: bool(r.lockGuides, DEFAULT_AIDS.lockGuides),
    gridOn: bool(r.gridOn, DEFAULT_AIDS.gridOn), gridMm: Number.isFinite(g) && g >= 0.5 && g <= 500 ? g : DEFAULT_AIDS.gridMm,
    snapGuides: bool(r.snapGuides, DEFAULT_AIDS.snapGuides), snapGrid: bool(r.snapGrid, DEFAULT_AIDS.snapGrid),
    snapObjects: bool(r.snapObjects, DEFAULT_AIDS.snapObjects), snapPage: bool(r.snapPage, DEFAULT_AIDS.snapPage),
  };
}
export function cleanGuides(raw: unknown): Guide[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((g): g is Guide => !!g && (g.axis === "v" || g.axis === "h") && typeof g.pos === "number" && Number.isFinite(g.pos)).slice(0, 200);
}

// ───────────── ไม้บรรทัด ─────────────
const STEPS_MM = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
/** ระยะขีดใหญ่ (มม.) ให้ห่างกันไม่ต่ำกว่า minPx บนจอ */
export function rulerMajorMm(pxPerMm: number, minPx = 60): number {
  for (const s of STEPS_MM) if (s * pxPerMm >= minPx) return s;
  return STEPS_MM[STEPS_MM.length - 1];
}
export type RulerTick = { u: number; mm: number; kind: "major" | "mid" | "minor" };
/** ขีดบนไม้บรรทัดช่วง [fromU, toU] (หน่วยฉาก) · ค่า mm นับจาก originU (มุมซ้ายบนของหน้า) */
export function rulerTicks(fromU: number, toU: number, originU: number, mmPerUnit: number, pxPerUnit: number): RulerTick[] {
  const pxPerMm = pxPerUnit / mmPerUnit;
  const major = rulerMajorMm(pxPerMm), minor = major / 10;
  const showMinor = minor * pxPerMm >= 4;
  const lo = Math.floor(((fromU - originU) * mmPerUnit) / minor) - 1, hi = Math.ceil(((toU - originU) * mmPerUnit) / minor) + 1;
  if (hi - lo > 5000) return [];
  const out: RulerTick[] = [];
  for (let i = lo; i <= hi; i++) {
    const mm = Math.round(i * minor * 1e6) / 1e6;
    const kind: RulerTick["kind"] = i % 10 === 0 ? "major" : i % 5 === 0 ? "mid" : "minor";
    if (kind === "minor" && !showMinor) continue;
    out.push({ u: originU + mm / mmPerUnit, mm, kind });
  }
  return out;
}
export function fmtRulerMm(mm: number): string {
  const a = Math.abs(mm);
  return a >= 1000 ? `${Math.round(mm / 10) / 100}m` : String(Math.round(mm * 100) / 100);
}

// ───────────── ดูดติด ─────────────
export type SnapTargets = { xs: number[]; ys: number[] };
export type SnapSources = {
  guides: Guide[]; page: Box; boxes: Box[];
  opts: Pick<AidSettings, "snapGuides" | "snapObjects" | "snapPage"> & { guidesVisible: boolean };
};
/** รวมเส้นเป้าหมาย: ไกด์ · ขอบ/กลางหน้า · ขอบ/กลางชิ้นอื่น (เลิกกรองซ้ำ) */
export function buildTargets(src: SnapSources): SnapTargets {
  const xs = new Set<number>(), ys = new Set<number>();
  const r = (n: number) => Math.round(n * 1000) / 1000;
  if (src.opts.snapGuides && src.opts.guidesVisible) for (const g of src.guides) (g.axis === "v" ? xs : ys).add(r(g.pos));
  if (src.opts.snapPage) { const p = src.page; [p[0], (p[0] + p[2]) / 2, p[2]].forEach((x) => xs.add(r(x))); [p[1], (p[1] + p[3]) / 2, p[3]].forEach((y) => ys.add(r(y))); }
  if (src.opts.snapObjects) for (const b of src.boxes) { [b[0], (b[0] + b[2]) / 2, b[2]].forEach((x) => xs.add(r(x))); [b[1], (b[1] + b[3]) / 2, b[3]].forEach((y) => ys.add(r(y))); }
  return { xs: [...xs].sort((a, b) => a - b), ys: [...ys].sort((a, b) => a - b) };
}

/** เลื่อนค่าตัวเลข (ขอบ/กลางของกรอบ) ให้เข้าเป้าหมายที่ใกล้สุดในระยะ tol · คืนระยะที่ต้องเพิ่ม + ตำแหน่งเส้นที่ติด */
function snapAxis(edges: number[], targets: number[], tol: number, grid: { step: number; origin: number } | null): { add: number; line: number | null } {
  let best: { add: number; line: number } | null = null;
  const consider = (add: number, line: number) => { if (Math.abs(add) <= tol && (!best || Math.abs(add) < Math.abs(best.add) - 1e-9)) best = { add, line }; };
  for (const e of edges) {
    // หา target ใกล้สุดด้วยการค้นแบบไบนารี (targets เรียงแล้ว)
    let lo = 0, hi = targets.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (targets[m] < e) lo = m + 1; else hi = m; }
    for (const i of [lo - 1, lo]) if (i >= 0 && i < targets.length) consider(targets[i] - e, targets[i]);
    if (grid && grid.step > 0) { const g = Math.round((e - grid.origin) / grid.step) * grid.step + grid.origin; consider(g - e, g); }
  }
  return best ?? { add: 0, line: null };
}

export type SnapGrid = { stepU: number; originX: number; originY: number } | null;
/** ย้ายกรอบ box ไป (dx, dy) แล้วดูดติด → dx/dy ใหม่ + เส้นที่ติด (lx = เส้นตั้ง · ly = เส้นนอน) */
export function snapMove(box: Box, dx: number, dy: number, t: SnapTargets, grid: SnapGrid, tol: number): { dx: number; dy: number; lx: number | null; ly: number | null } {
  const xs = [box[0] + dx, (box[0] + box[2]) / 2 + dx, box[2] + dx], ys = [box[1] + dy, (box[1] + box[3]) / 2 + dy, box[3] + dy];
  const ax = snapAxis(xs, t.xs, tol, grid ? { step: grid.stepU, origin: grid.originX } : null);
  const ay = snapAxis(ys, t.ys, tol, grid ? { step: grid.stepU, origin: grid.originY } : null);
  return { dx: dx + ax.add, dy: dy + ay.add, lx: ax.line, ly: ay.line };
}
/** ดูดติดจุดเดียว (วาดรูปทรง/ปากกา/ลากไกด์) */
export function snapPoint(x: number, y: number, t: SnapTargets, grid: SnapGrid, tol: number): { x: number; y: number; lx: number | null; ly: number | null } {
  const ax = snapAxis([x], t.xs, tol, grid ? { step: grid.stepU, origin: grid.originX } : null);
  const ay = snapAxis([y], t.ys, tol, grid ? { step: grid.stepU, origin: grid.originY } : null);
  return { x: x + ax.add, y: y + ay.add, lx: ax.line, ly: ay.line };
}
