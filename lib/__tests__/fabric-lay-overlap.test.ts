import { describe, expect, it } from "vitest";
import { polyArea, sameOutline, unionPolys } from "@/lib/fabric-lay";
import type { Pt } from "@/lib/pattern-shape";

const rect = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

describe("รวมชิ้นที่ซ้อนกัน (unionPolys)", () => {
  it("สี่เหลี่ยม 2 ชิ้นทับกันบางส่วน → รูปตัว L เดียว พื้นที่ = รวม − ส่วนทับ", () => {
    const r = unionPolys(rect(0, 0, 10, 10), rect(5, 5, 10, 10));
    expect(r).not.toBeNull();
    expect(polyArea(r!.outer)).toBeCloseTo(175, 5);
    expect(r!.holes).toHaveLength(0);
  });
  it("ทิศวาดต่างกันก็รวมได้", () => {
    const r = unionPolys(rect(0, 0, 10, 10), [...rect(5, 2, 10, 4)].reverse());
    expect(polyArea(r!.outer)).toBeCloseTo(100 + 20, 5);
  });
  it("ไม่ทับกันเลย = null", () => {
    expect(unionPolys(rect(0, 0, 5, 5), rect(10, 10, 5, 5))).toBeNull();
  });
  it("ชิ้นหนึ่งอยู่ในอีกชิ้น = ได้ชิ้นใหญ่", () => {
    const r = unionPolys(rect(0, 0, 10, 10), rect(2, 2, 3, 3));
    expect(polyArea(r!.outer)).toBeCloseTo(100, 5);
  });
  it("รวมแล้วเกิดช่องตรงกลาง = รู", () => {
    // ตัว U คว่ำ + แท่งปิดล่าง → วงปิดมีช่องว่างกลาง
    const U: Pt[] = [[0, 0], [12, 0], [12, 10], [9, 10], [9, 3], [3, 3], [3, 10], [0, 10]];
    const r = unionPolys(U, rect(-1, 8, 14, 4));
    expect(r).not.toBeNull();
    expect(r!.holes).toHaveLength(1);
    expect(polyArea(r!.holes[0])).toBeCloseTo(30, 5);
  });
});

describe("ชิ้นเหมือนกันวางทับ (sameOutline)", () => {
  const it0 = { box: { x: 0, y: 0, w: 20, h: 10 }, area: 200 };
  it("เหลื่อมนิดเดียว = เหมือนกัน", () => expect(sameOutline(it0, { box: { x: 0.1, y: 0, w: 20.1, h: 10 }, area: 201 })).toBe(true));
  it("ขนาดต่างชัด = ไม่เหมือน", () => expect(sameOutline(it0, { box: { x: 0, y: 0, w: 18, h: 10 }, area: 180 })).toBe(false));
  it("วางคนละที่ = ไม่เหมือน", () => expect(sameOutline(it0, { box: { x: 5, y: 0, w: 20, h: 10 }, area: 200 })).toBe(false));
});
