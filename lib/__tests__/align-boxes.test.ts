import { describe, expect, it } from "vitest";
import { alignBoxes, boundsOf } from "@/lib/align-boxes";
import { cleanDoc, cleanQuad, cleanRulerGuides, elBox, elCorners, quadMatrix3d, toElLocalDelta, withFace, faceDoc, newFoldedDoc, type CardEl } from "@/lib/gift-card-design";

describe("alignBoxes", () => {
  const boxes: [number, number, number, number][] = [[0, 0, 10, 10], [30, 5, 40, 25], [60, 0, 80, 10]];
  it("aligns left/right/center to the selection bounds", () => {
    expect(alignBoxes(boxes, "left").map((o) => o[0])).toEqual([0, -30, -60]);
    expect(alignBoxes(boxes, "right").map((o) => o[0])).toEqual([70, 40, 0]);
    expect(alignBoxes(boxes, "vcenter").map((o) => o[1])).toEqual([7.5, -2.5, 7.5]);
  });
  it("aligns to a given reference (whole card)", () => {
    expect(alignBoxes([[10, 10, 20, 20]], "hcenter", [0, 0, 100, 50])).toEqual([[35, 0]]);
  });
  it("distributes equal gaps keeping the ends fixed", () => {
    const offs = alignBoxes(boxes, "dist-h");
    expect(offs[0][0]).toBe(0);
    expect(offs[2][0]).toBe(0);
    expect(offs[1][0]).toBeCloseTo(0);   // gaps 20 and 20 already
    expect(alignBoxes(boxes.slice(0, 2), "dist-h")).toEqual([[0, 0], [0, 0]]);   // needs 3+
  });
  it("boundsOf", () => expect(boundsOf(boxes)).toEqual([0, 0, 80, 25]));
});

describe("card transform (skew / distort / guides)", () => {
  const el = (p: Partial<CardEl> = {}): CardEl => ({ id: "a", kind: "shape", x: 10, y: 10, w: 40, h: 20, rot: 0, opacity: 1, shape: "rect", ...p });
  it("quadMatrix3d with no offsets is identity", () => {
    expect(quadMatrix3d(40, 20, [0, 0, 0, 0, 0, 0, 0, 0])).toBe("matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)");
  });
  it("quadMatrix3d maps corners to the moved points", () => {
    const m = quadMatrix3d(40, 20, [5, 0, 0, 0, 0, 0, 0, 0]).match(/[-\d.e]+/g)!.slice(1).map(Number);
    const [a, b, , g, c, d, , h, , , , , tx, ty] = m;   // column-major 4x4
    const map = (x: number, y: number) => { const w = g * x + h * y + 1; return [(a * x + c * y + tx) / w, (b * x + d * y + ty) / w]; };
    const [u, v] = map(-20, -10);
    expect(u).toBeCloseTo(-15); expect(v).toBeCloseTo(-10);
    const [u2, v2] = map(20, 10);
    expect(u2).toBeCloseTo(20); expect(v2).toBeCloseTo(10);
  });
  it("elBox adds skew and distort; print scales distort to CSS px", () => {
    expect(elBox(el({ skewX: 10 })).transform).toBe("skew(10deg, 0deg)");
    expect(elBox(el({ quad: [1, 0, 0, 0, 0, 0, 0, 0] }), 1, 2).transform).toMatch(/^matrix3d\(/);
    expect(elBox(el()).transform).toBe("none");
  });
  it("elCorners follows rotation and quad offsets", () => {
    const c = elCorners(el({ quad: [2, 3, 0, 0, 0, 0, 0, 0] }));
    expect(c[0]).toEqual({ x: 12, y: 13 });
    const r = elCorners(el({ rot: 180 }));
    expect(r[0].x).toBeCloseTo(50); expect(r[0].y).toBeCloseTo(30);
  });
  it("toElLocalDelta undoes rotation and flip", () => {
    const d = toElLocalDelta(el({ rot: 90 }), 0, 5);
    expect(d.x).toBeCloseTo(5); expect(d.y).toBeCloseTo(0);
    expect(toElLocalDelta(el({ flipX: true }), 3, 0).x).toBeCloseTo(-3);
  });
  it("cleaners drop junk and keep valid values", () => {
    expect(cleanQuad([0, 0, 0, 0, 0, 0, 0, 0])).toBeUndefined();
    expect(cleanQuad([1, "x", 0, 0, 0, 0, 0, 0])).toEqual([1, 0, 0, 0, 0, 0, 0, 0]);
    expect(cleanQuad([1, 2])).toBeUndefined();
    expect(cleanRulerGuides({ v: [10, "a", 9999], h: [] }, { w: 100, h: 50 })).toEqual({ v: [10], h: [] });
    expect(cleanRulerGuides({ v: [], h: [] }, { w: 100, h: 50 })).toBeNull();
    const d = cleanDoc({ w: 100, h: 50, els: [{ kind: "shape", x: 0, y: 0, w: 10, h: 10, skewX: 99, quad: [1, 1, 0, 0, 0, 0, 0, 0] }], rulerGuides: { v: [20], h: [5] } });
    expect(d.els[0].skewX).toBe(60);
    expect(d.els[0].quad).toEqual([1, 1, 0, 0, 0, 0, 0, 0]);
    expect(d.rulerGuides).toEqual({ v: [20], h: [5] });
  });
  it("folded cards share ruler guides across faces", () => {
    const doc = { ...newFoldedDoc("side"), rulerGuides: { v: [30], h: [] } };
    const inside = faceDoc(doc, "in");
    expect(inside.rulerGuides).toEqual({ v: [30], h: [] });
    const back = withFace(doc, "in", { ...inside, rulerGuides: { v: [30, 40], h: [] } });
    expect(back.rulerGuides).toEqual({ v: [30, 40], h: [] });
  });
});
