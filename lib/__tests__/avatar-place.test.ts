import { describe, it, expect } from "vitest";
import { normalizePlace, placeCorners, placeTransform, resizePlace, resolvePlace, rotateAt, setSize, normDeg } from "@/lib/avatar-place";

const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-6);
describe("avatar-place transform math", () => {
  it("old {cx, top, w} keeps working (h from aspect, no rotation)", () => {
    const p = resolvePlace({ cx: 183, top: 92, w: 262 }, 0.5);
    expect(p).toEqual({ cx: 183, top: 92, w: 262, h: 131, rot: 0, flip: false });
    expect(normalizePlace({ cx: 1, top: 2, w: 3 })).toEqual({ cx: 1, top: 2, w: 3 });
    expect(normalizePlace({ cx: 1, top: 2, w: 3, h: 4, rot: 370, flip: true })).toEqual({ cx: 1, top: 2, w: 3, h: 4, rot: 10, flip: true });
    expect(normalizePlace({ cx: "x" })).toBeNull();
  });
  it("corners and canvas transform follow rotation and flip", () => {
    const p = resolvePlace({ cx: 100, top: 100, w: 40, h: 20, rot: 90 }, 1);
    const [tl] = placeCorners(p);
    near(tl.x, 110); near(tl.y, 90);   // บนซ้ายหมุน 90° ไปอยู่ขวาบน
    const t = placeTransform({ ...p, flip: true }, 80, 40);
    expect(t.tx).toBe(100); expect(t.ty).toBe(110); near(t.rad, Math.PI / 2); expect(t.sx).toBe(-0.5); expect(t.sy).toBe(0.5);
  });
  it("side handle stretches one side, the opposite side stays", () => {
    const p = resolvePlace({ cx: 100, top: 0, w: 40, h: 20 }, 1);
    const r = resizePlace(p, "e", { x: 10, y: 5 });
    expect(r.w).toBe(50); expect(r.h).toBe(20); expect(r.cx - r.w / 2).toBe(80);
    const s = resizePlace(p, "n", { x: 0, y: -10 });
    expect(s.h).toBe(30); expect(s.top + s.h).toBe(20);
  });
  it("corner with lock keeps the ratio; rotated frame works", () => {
    const p = resolvePlace({ cx: 100, top: 0, w: 40, h: 20 }, 1);
    const r = resizePlace(p, "se", { x: 20, y: 0 }, true);
    expect(r.w).toBe(60); expect(r.h).toBe(30);
    const q = resolvePlace({ cx: 100, top: 90, w: 40, h: 20, rot: 90 }, 1);
    const e = resizePlace(q, "e", { x: 0, y: 10 });   // หมุน 90°: ด้าน "ขวา" ชี้ลง
    near(e.w, 50); near(e.cx, 100); near(e.top + e.h / 2, 105);
  });
  it("rotate snaps to 15 degrees with shift", () => {
    const p = resolvePlace({ cx: 0, top: -10, w: 20, h: 20 }, 1);
    near(rotateAt(p, { x: 10, y: 0 }).rot, 90);
    expect(rotateAt(p, { x: 10, y: -3 }, true).rot % 15).toBe(0);
    expect(normDeg(190)).toBe(-170);
  });
  it("number inputs keep the centre and optional ratio", () => {
    const p = resolvePlace({ cx: 50, top: 0, w: 40, h: 20 }, 1);
    const s = setSize(p, "w", 80, true);
    expect(s.h).toBe(40); expect(s.top + s.h / 2).toBe(10);
    expect(setSize(p, "h", 30, false).w).toBe(40);
  });
});
