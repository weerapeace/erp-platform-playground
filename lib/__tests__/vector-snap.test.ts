import { describe, expect, it } from "vitest";
import { snapMove, snapTargets } from "@/lib/vector-editor/snap";

describe("ดูดติด (smart guides)", () => {
  const t = snapTargets([[100, 0, 200, 50]]);
  it("ขอบซ้ายเข้าใกล้ขอบขวาของชิ้นอื่น = ดูดติด", () => {
    const r = snapMove([0, 0, 50, 50], 152, 0, t, 3);
    expect(r.dx).toBe(150);
    expect(r.guides.some((g) => g.axis === "x")).toBe(true);
  });
  it("ห่างเกินระยะ = ไม่ดูด", () => {
    const r = snapMove([0, 0, 50, 50], 120, 300, t, 3);
    expect(r.dx).toBe(120);
    expect(r.dy).toBe(300);
    expect(r.guides).toEqual([]);
  });
  it("ดูดแนวตั้งด้วย", () => {
    const r = snapMove([0, 0, 10, 10], 500, 49, t, 3);
    expect(r.dy).toBe(50); // ขอบบน 49 → กลางชิ้นอื่น 50
  });
});

import { polygonPoints } from "@/lib/vector-editor/scene-edit";
describe("รูปหลายเหลี่ยม", () => {
  it("6 เหลี่ยม = 6 จุด ห่างจากกลางเท่ารัศมี · ขอบล่างเรียบ", () => {
    const p = polygonPoints(0, 0, 10, 6);
    expect(p.length).toBe(6);
    p.forEach(([x, y]) => expect(Math.hypot(x, y)).toBeCloseTo(10));
    const ys = p.map(([, y]) => Math.round(y * 1000) / 1000).sort((a, b) => b - a);
    expect(ys[0]).toBeCloseTo(ys[1]);
  });
  it("น้อยกว่า 3 = ปัดเป็น 3", () => { expect(polygonPoints(0, 0, 1, 1).length).toBe(3); });
});

import { rulerStep } from "@/lib/vector-editor/snap";
describe("ไม้บรรทัด", () => {
  it("ซูมใกล้ = ขีดถี่ · ซูมไกล = ขีดห่าง", () => {
    expect(rulerStep(10)).toBe(10);   // 10 px/มม. → ทุก 10 มม. (100 px)
    expect(rulerStep(1)).toBe(100);
    expect(rulerStep(200)).toBe(0.5);
  });
});

import { pointGrid, snapPoints } from "@/lib/vector-editor/snap";
describe("ดูดติดจุด", () => {
  const g = pointGrid([0, 0, 100, 50, 300, 300], 12);
  it("จุดในระยะ = ดูดเข้าจุดที่ใกล้สุด", () => {
    const r = snapPoints([10, 10], 88, 37, g, 6);
    expect(r.hit).toEqual([100, 50]);
    expect(r.dx).toBeCloseTo(90); expect(r.dy).toBeCloseTo(40);
  });
  it("ไกลเกิน tol = ไม่ดูด", () => {
    const r = snapPoints([10, 10], 50, 50, g, 6);
    expect(r.hit).toBeNull(); expect(r.dx).toBe(50);
  });
  it("หลายจุดอ้างอิง เลือกคู่ที่ใกล้สุด", () => {
    const r = snapPoints([0, 0, 200, 200], 98, 98, g, 6);
    expect(r.hit).toEqual([300, 300]);
  });
});
