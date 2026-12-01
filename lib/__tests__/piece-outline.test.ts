import { describe, expect, it } from "vitest";
import { outlineWaste, placedOutline, polyArea, pieceBoxSvg, type Pt } from "../piece-outline";

describe("ทรงจริงในผังการวาง (piece-outline)", () => {
  const tri: Pt[] = [[0, 0], [10, 0], [0, 20]];
  it("พื้นที่ + เศษรอบทรง", () => {
    expect(polyArea(tri)).toBe(100);
    expect(outlineWaste(tri)).toBeCloseTo(0.5, 5);
  });
  it("ย่อให้พอดีกรอบ · หมุน 90° แล้วกว้าง/ยาวสลับ", () => {
    const p = placedOutline(tri, { x: 5, y: 5, w: 10, h: 20 });
    expect(p[0]).toEqual([5, 5]);
    const r = placedOutline(tri, { x: 0, y: 0, w: 20, h: 10, rotated: true });
    const xs = r.map((q) => q[0]), ys = r.map((q) => q[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(20, 5);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(10, 5);
  });
  it("ใบพิมพ์: สี่เหลี่ยม = ไม่มีทรง · ทั้งคู่ = กรอบ + ทรง", () => {
    const it0 = { key: "a", x: 0, y: 0, w: 10, h: 20 };
    expect(pieceBoxSvg(it0, "#c7d2fe", "#4f46e5", 0.1, { outlines: { a: tri }, mode: "box" })).not.toContain("polygon");
    expect(pieceBoxSvg(it0, "#c7d2fe", "#4f46e5", 0.1, { outlines: { a: tri }, mode: "both" })).toContain("polygon");
    expect(pieceBoxSvg(it0, "#c7d2fe", "#4f46e5", 0.1, { outlines: {}, mode: "both" })).not.toContain("polygon");
  });
});
