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

import { alphaBox, cropMap, placeMap } from "@/lib/avatar-place";
describe("zone map follows the placement", () => {
  // แผนที่ 8×8: ซ้ายครึ่ง = 1 · ขวาครึ่ง = 4
  const src = new Uint8Array(64).map((_, i) => (i % 8 < 4 ? 1 : 4));
  const row = (m: Uint8Array, w: number, y: number) => [...m.subarray(y * w, (y + 1) * w)];
  it("identity placement keeps the map where it was", () => {
    const o = placeMap(src, 8, 8, resolvePlace({ cx: 8, top: 4, w: 8, h: 8 }, 1), 16, 16);
    expect(row(o, 16, 5)).toEqual([0, 0, 0, 0, 1, 1, 1, 1, 4, 4, 4, 4, 0, 0, 0, 0]);
    expect(o[0]).toBe(0);
  });
  it("scale, flip and rotation move the zones with the layer", () => {
    const big = placeMap(src, 8, 8, resolvePlace({ cx: 8, top: 0, w: 16, h: 16 }, 1), 16, 16);
    expect(row(big, 16, 0)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4]);
    const fl = placeMap(src, 8, 8, resolvePlace({ cx: 4, top: 0, w: 8, h: 8, flip: true }, 1), 8, 8);
    expect(row(fl, 8, 0)).toEqual([4, 4, 4, 4, 1, 1, 1, 1]);
    const r = placeMap(src, 8, 8, resolvePlace({ cx: 8, top: 4, w: 8, h: 8, rot: 90 }, 1), 16, 16);
    expect(r[5 * 16 + 8]).toBe(1); expect(r[10 * 16 + 8]).toBe(4);   // หมุน 90°: ซ้าย → บน · ขวา → ล่าง
  });
  it("alphaBox + cropMap find and cut the part's box", () => {
    const px = new Uint8ClampedArray(5 * 4 * 4); for (const [x, y] of [[1, 1], [3, 2]]) px[(y * 5 + x) * 4 + 3] = 255;
    const b = alphaBox(px, 5, 4)!; expect(b).toEqual({ x: 1, y: 1, w: 3, h: 2 });
    const m = new Uint8Array(20).map((_, i) => i);
    expect([...cropMap(m, 5, b)]).toEqual([6, 7, 8, 11, 12, 13]);
    expect(alphaBox(new Uint8ClampedArray(16), 2, 2)).toBeNull();
  });
});

import { localRadii, localToStage, paddedBox, placeOfBox, stageToLocal } from "@/lib/avatar-place";
describe("non-destructive part editing", () => {
  const P = resolvePlace({ cx: 150, top: 200, w: 120, h: 60, rot: 33, flip: true }, 0.5);
  it("screen ↔ part-local mapping round-trips", () => {
    for (const q of [{ x: 0, y: 0 }, { x: 40, y: 12 }, { x: 99.5, y: 49.5 }, { x: 17, y: 3 }]) {
      const s = localToStage(q, P, 100, 50), b = stageToLocal(s, P, 100, 50);
      expect(b.x).toBeCloseTo(q.x, 6); expect(b.y).toBeCloseTo(q.y, 6);
    }
    expect(localToStage({ x: 50, y: 25 }, P, 100, 50)).toEqual({ x: 150, y: 230 });   // กลางรูป = กลางกรอบ
    const id = placeOfBox({ x: 10, y: 20, w: 100, h: 50 });
    expect(stageToLocal({ x: 15, y: 27 }, id, 100, 50)).toEqual({ x: 5, y: 7 });
  });
  it("erase mask survives move, stretch, rotate and flip", () => {
    // ชิ้น 8×8 ทึบ · ลบมุมซ้ายบน 2×2 (ในพิกัดของชิ้น) · เปลี่ยนตำแหน่งกี่ครั้งรอยลบก็ยังอยู่ที่มุมเดิมของชิ้น
    const a = new Uint8Array(64).fill(1); for (const p of [0, 1, 8, 9]) a[p] = 0;
    const keep = Uint8Array.from(a);
    for (const pl of [{ cx: 8, top: 4, w: 8, h: 8 }, { cx: 20, top: 2, w: 16, h: 24 }, { cx: 16, top: 6, w: 8, h: 8, rot: 90 }, { cx: 8, top: 4, w: 8, h: 8, flip: true }]) {
      const P2 = resolvePlace(pl, 1), m = placeMap(a, 8, 8, P2, 40, 40);
      const at = (lx: number, ly: number) => { const s = localToStage({ x: lx, y: ly }, P2, 8, 8); return m[Math.floor(s.y) * 40 + Math.floor(s.x)]; };
      expect(at(0.5, 0.5)).toBe(0); expect(at(1.5, 1.5)).toBe(0); expect(at(6.5, 6.5)).toBe(1); expect(at(4.5, 0.5)).toBe(1);
    }
    expect(a).toEqual(keep);   // ข้อมูลของชิ้นไม่ถูกแตะเลย
  });
  it("brush radii follow the stretch; padded box stays inside the image", () => {
    expect(localRadii(10, resolvePlace({ cx: 0, top: 0, w: 50, h: 200 }, 1), 100, 100)).toEqual({ rx: 20, ry: 5 });
    const px = new Uint8ClampedArray(20 * 10 * 4); px[(5 * 20 + 3) * 4 + 3] = 255;
    expect(paddedBox(px, 20, 10, 4)).toEqual({ x: 0, y: 1, w: 8, h: 9 });
    expect(paddedBox(new Uint8ClampedArray(16), 2, 2, 1)).toEqual({ x: 0, y: 0, w: 2, h: 2 });
  });
});
