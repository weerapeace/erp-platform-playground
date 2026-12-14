/**
 * 🖼️ พื้นที่งาน (Work stage) — ส่วนคำนวณล้วน ใช้กับ components/work-stage
 *   เจ้าของขอ 2026-12-14 "แผงขวาเลื่อน พื้นที่งานต้องล็อกไว้ · ต้องซูม + เลื่อนได้ · ทุกหน้าที่ทำงานแบบนี้ต้องมี" (แบบ A + ข้อ 1-5)
 *
 *   หน่วย "unit" = หน่วยของงานเอง (การ์ด = มม. · รูป = พิกเซลรูป) · scale = พิกเซลบนจอต่อ 1 unit
 *   zoom = เทียบกับ "พอดีจอ" (1 = พอดีจอ = 100%) · scale = fitScale × zoom
 *   กล่องเลื่อน (viewport) มีกล่องรอง (spacer) ขนาด = max(จอ, งาน + ขอบ) แล้ววางงานกลาง spacer
 */

export const WS_ZOOM_MIN = 0.25;
export const WS_ZOOM_MAX = 8;
export const WS_ZOOM_LEVELS = [0.25, 0.33, 0.5, 0.67, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];

export type Size = { w: number; h: number };
export type Scroll = { left: number; top: number };

export function clampZoom(z: number, min = WS_ZOOM_MIN, max = WS_ZOOM_MAX): number {
  if (!Number.isFinite(z)) return 1;
  return Math.round(Math.min(max, Math.max(min, z)) * 1000) / 1000;
}

/** ระดับถัดไปตอนกดปุ่ม + / − (ไล่ตาม WS_ZOOM_LEVELS) */
export function stepZoom(z: number, dir: 1 | -1, min = WS_ZOOM_MIN, max = WS_ZOOM_MAX): number {
  const levels = WS_ZOOM_LEVELS.filter((l) => l >= min - 1e-9 && l <= max + 1e-9);
  const next = dir > 0 ? levels.find((l) => l > z + 0.001) ?? max : [...levels].reverse().find((l) => l < z - 0.001) ?? min;
  return clampZoom(next, min, max);
}

/** ตัวคูณซูมจากลูกกลิ้ง (เมาส์ = ทีละขั้น · ทัชแพดถ่างนิ้ว = ละเอียด) */
export function wheelFactor(deltaY: number, deltaMode = 0): number {
  const px = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.min(1.25, Math.max(0.8, Math.pow(1.0015, -px)));
}

/** px ต่อ unit ตอน "พอดีจอ" (เว้นขอบ pad ทุกด้าน) */
export function fitScale(vp: Size, content: Size, pad: number, floor = 0.05): number {
  if (content.w <= 0 || content.h <= 0 || vp.w <= 0 || vp.h <= 0) return floor;
  const s = Math.min((vp.w - pad * 2) / content.w, (vp.h - pad * 2) / content.h);
  return Math.max(floor, s);
}

export type StageGeom = {
  /** ขนาดงานบนจอ (px) */
  cw: number; ch: number;
  /** ขนาดกล่องรองในกล่องเลื่อน (px) */
  sw: number; sh: number;
  /** ตำแหน่งงานในกล่องรอง (px) */
  ox: number; oy: number;
};

export function stageGeom(vp: Size, content: Size, scale: number, pad: number): StageGeom {
  const cw = content.w * scale, ch = content.h * scale;
  const sw = Math.max(vp.w, cw + pad * 2), sh = Math.max(vp.h, ch + pad * 2);
  return { cw, ch, sw, sh, ox: (sw - cw) / 2, oy: (sh - ch) / 2 };
}

/** จุดบนงาน (unit) ที่อยู่ใต้ตำแหน่ง (cx,cy) ในกล่องเลื่อน */
export function pointAt(g: StageGeom, scale: number, scroll: Scroll, cx: number, cy: number): { ux: number; uy: number } {
  const s = Math.max(1e-6, scale);
  return { ux: (scroll.left + cx - g.ox) / s, uy: (scroll.top + cy - g.oy) / s };
}

/** ระยะเลื่อนที่ทำให้จุด (ux,uy) บนงานอยู่ใต้ตำแหน่ง (cx,cy) ในกล่องเลื่อน — ไม่เกินขอบ */
export function anchorScroll(g: StageGeom, vp: Size, scale: number, ux: number, uy: number, cx: number, cy: number): Scroll {
  const left = g.ox + ux * scale - cx, top = g.oy + uy * scale - cy;
  return clampScroll(g, vp, { left, top });
}

export function clampScroll(g: StageGeom, vp: Size, s: Scroll): Scroll {
  return {
    left: Math.round(Math.min(Math.max(0, g.sw - vp.w), Math.max(0, s.left))),
    top: Math.round(Math.min(Math.max(0, g.sh - vp.h), Math.max(0, s.top))),
  };
}

/** เลื่อนให้งานอยู่กลางจอ */
export function centerScroll(g: StageGeom, vp: Size): Scroll {
  return clampScroll(g, vp, { left: (g.sw - vp.w) / 2, top: (g.sh - vp.h) / 2 });
}

/** งานล้นจอไหม (ล้น = โชว์แผนที่ย่อ) */
export function overflows(g: StageGeom, vp: Size): boolean {
  return g.cw > vp.w + 1 || g.ch > vp.h + 1;
}

/** กรอบ "ส่วนที่เห็น" บนแผนที่ย่อ เป็นสัดส่วน 0..1 ของงาน */
export function viewRect(g: StageGeom, vp: Size, scroll: Scroll): { x: number; y: number; w: number; h: number } {
  const c = (v: number) => Math.min(1, Math.max(0, v));
  const x0 = c((scroll.left - g.ox) / Math.max(1, g.cw)), y0 = c((scroll.top - g.oy) / Math.max(1, g.ch));
  const x1 = c((scroll.left + vp.w - g.ox) / Math.max(1, g.cw)), y1 = c((scroll.top + vp.h - g.oy) / Math.max(1, g.ch));
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** กดแผนที่ย่อที่สัดส่วน (fx,fy) → เลื่อนให้จุดนั้นอยู่กลางจอ */
export function scrollForMinimap(g: StageGeom, vp: Size, fx: number, fy: number): Scroll {
  return clampScroll(g, vp, { left: g.ox + fx * g.cw - vp.w / 2, top: g.oy + fy * g.ch - vp.h / 2 });
}

/** ขนาดแผนที่ย่อ (พอดีกรอบ maxW × maxH ตามสัดส่วนงาน) */
export function minimapSize(content: Size, maxW = 132, maxH = 96): Size {
  if (content.w <= 0 || content.h <= 0) return { w: maxW, h: maxH };
  const s = Math.min(maxW / content.w, maxH / content.h);
  return { w: Math.round(content.w * s), h: Math.round(content.h * s) };
}

/** ความสูงพื้นที่งานแบบ "เต็มจอ" (แบบ A): จากขอบบนของกล่องถึงล่างจอ — ไม่ต่ำกว่า min */
export function fillHeight(windowH: number, top: number, gap: number, min: number): number {
  return Math.round(Math.max(min, Math.min(windowH - gap * 2, windowH - Math.max(0, top) - gap)));
}

/** ค่าซูมที่จำไว้ต่อคน */
export function parseZoomPref(raw: unknown): number | null {
  const z = typeof raw === "number" ? raw : Number.NaN;
  return Number.isFinite(z) && z >= WS_ZOOM_MIN && z <= WS_ZOOM_MAX ? z : null;
}

/** ปุ่มลัดของพื้นที่งาน (key = shortcutKey ของปุ่มที่กด) */
export type StageHotkey = "fit" | "real" | "in" | "out" | null;
export function stageHotkey(key: string, mod: boolean): StageHotkey {
  if (!mod) return null;
  if (key === "0") return "fit";
  if (key === "1") return "real";
  if (key === "=" || key === "+") return "in";
  if (key === "-" || key === "_") return "out";
  return null;
}
