import { describe, expect, it } from "vitest";
import { arrange, dissolve, facesFor, regionArea, type Region } from "@/lib/poly-faces";
import type { Pt } from "@/lib/pattern-shape";

const rect = (x: number, y: number, w: number, h: number): Region => ({ outer: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Pt[], holes: [] });
const total = (rs: Region[]) => rs.reduce((s, r) => s + regionArea(r), 0);

describe("poly-faces", () => {
  const A = rect(0, 0, 10, 10), B = rect(5, 5, 10, 10);
  const faces = arrange([A, B]);
  it("two overlapping squares → 3 faces", () => {
    expect(faces.length).toBe(3);
    expect(faces.map((f) => Math.round(f.area)).sort((a, b) => a - b)).toEqual([25, 75, 75]);
  });
  it("union / intersect / subtract areas", () => {
    expect(Math.round(total(dissolve(faces, facesFor(faces, "union", 2))))).toBe(175);
    expect(Math.round(total(dissolve(faces, facesFor(faces, "intersect", 2))))).toBe(25);
    expect(Math.round(total(dissolve(faces, facesFor(faces, "subtract", 2, 0))))).toBe(75);
    expect(dissolve(faces, facesFor(faces, "union", 2))).toHaveLength(1);
  });
  it("y-down orientation (clockwise input) works too", () => {
    const C: Region = { outer: [...A.outer].reverse(), holes: [] };
    const f2 = arrange([C, B]);
    expect(f2.length).toBe(3);
    expect(Math.round(total(dissolve(f2, facesFor(f2, "union", 2))))).toBe(175);
  });
  it("square inside square → ring + inner, subtract leaves hole", () => {
    const big = rect(0, 0, 10, 10), small = rect(3, 3, 2, 2);
    const f = arrange([big, small]);
    expect(f.length).toBe(2);
    const sub = dissolve(f, facesFor(f, "subtract", 2, 0));
    expect(sub).toHaveLength(1);
    expect(sub[0].holes).toHaveLength(1);
    expect(Math.round(regionArea(sub[0]))).toBe(96);
    const uni = dissolve(f, facesFor(f, "union", 2));
    expect(uni[0].holes).toHaveLength(0);
    expect(Math.round(regionArea(uni[0]))).toBe(100);
  });
  it("identical squares stacked → 1 face", () => {
    const f = arrange([rect(0, 0, 4, 4), rect(0, 0, 4, 4)]);
    expect(f.length).toBe(1);
    expect(f[0].inside).toEqual([0, 1]);
  });
  it("sharing half an edge", () => {
    const f = arrange([rect(0, 0, 4, 4), rect(4, 2, 4, 4)]);
    expect(f.length).toBe(2);
    expect(Math.round(total(dissolve(f, [0, 1])))).toBe(32);
    expect(dissolve(f, [0, 1])).toHaveLength(1);
  });
  it("cross shape → 5 faces, drag middle+arms", () => {
    const f = arrange([rect(0, 4, 12, 4), rect(4, 0, 4, 12)]);
    expect(f.length).toBe(5);
    expect(Math.round(total(dissolve(f, f.map((_, i) => i))))).toBe(80);
  });
});
