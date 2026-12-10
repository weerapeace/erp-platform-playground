// อบการย่อ/ขยายลงรูปทรง — เส้นขอบต้องไม่ยืด (ไม่เหลือสเกลใน transform)
import { describe, it, expect } from "vitest";
import { bakeTransform, hasScale, splitScale, type BakeEl } from "@/lib/vector-editor/bake";
import { parseTransform } from "@/lib/vector-editor/geometry";

type F = BakeEl & { a: Record<string, string>; kids: F[] };
function el(tagName: string, a: Record<string, string>, kids: F[] = []): F {
  const o: F = { tagName, a: { ...a }, kids, get children() { return o.kids; },
    getAttribute: (n) => (n in o.a ? o.a[n] : null), setAttribute: (n, v) => { o.a[n] = v; }, removeAttribute: (n) => { delete o.a[n]; } };
  return o;
}
const scaleOf = (e: F) => { const s = splitScale(parseTransform(e.getAttribute("transform"))); return s ? [Math.abs(s.sx), Math.abs(s.sy)] : null; };

describe("bakeTransform", () => {
  it("สี่เหลี่ยมยืดสูง → เปลี่ยนขนาดจริง ไม่เหลือ transform · มุมมนคงเดิม", () => {
    const r = el("rect", { x: "10", y: "10", width: "20", height: "20", rx: "4", transform: "matrix(1 0 0 5 0 0)", "stroke-width": "1" });
    expect(bakeTransform(r)).toBe(true);
    expect(r.a).toMatchObject({ x: "10", y: "50", width: "20", height: "100", rx: "4", "stroke-width": "1" });
    expect(r.a.transform).toBeUndefined();
  });
  it("พลิก (สเกลติดลบ) → x/y ปรับให้กว้าง/สูงเป็นบวก · หมุนอยู่ต่อใน transform", () => {
    const r = el("rect", { x: "0", y: "0", width: "10", height: "10", transform: "matrix(-2 0 0 1 0 0)" });
    bakeTransform(r);
    expect(r.a).toMatchObject({ x: "-20", width: "20", height: "10" });
    const rot = el("rect", { x: "0", y: "0", width: "10", height: "10", transform: "matrix(0 3 -1 0 5 5)" });
    bakeTransform(rot);
    expect(scaleOf(rot)).toEqual([1, 1]);
    expect(rot.a).toMatchObject({ width: "30", height: "10" });
  });
  it("วงรี / เส้น / polygon / path อบได้ · วงกลมสเกลไม่เท่า = คงเดิม", () => {
    const e = el("ellipse", { cx: "5", cy: "5", rx: "5", ry: "5", transform: "matrix(2 0 0 1 0 0)" });
    bakeTransform(e); expect(e.a).toMatchObject({ cx: "10", rx: "10", ry: "5" }); expect(e.a.transform).toBeUndefined();
    const l = el("line", { x1: "0", y1: "0", x2: "1", y2: "1", transform: "matrix(3 0 0 1 2 0)" });
    bakeTransform(l); expect(l.a).toMatchObject({ x1: "2", x2: "5", y2: "1" });
    const pg = el("polygon", { points: "0,0 1,0 1,1", transform: "matrix(2 0 0 2 0 0)" });
    bakeTransform(pg); expect(pg.a.points).toBe("0,0 2,0 2,2");
    const p = el("path", { d: "M0 0L10 0", transform: "matrix(1 0 0 4 0 0)" });
    bakeTransform(p); expect(p.a.transform).toBeUndefined(); expect(p.a.d).toMatch(/10/);
    const c = el("circle", { cx: "0", cy: "0", r: "1", transform: "matrix(2 0 0 1 0 0)" });
    expect(bakeTransform(c)).toBe(false);
  });
  it("กลุ่ม → ดันลงลูก · กลุ่มมี clip-path = คงเดิม", () => {
    const r = el("rect", { x: "0", y: "0", width: "1", height: "1" });
    const g = el("g", { transform: "matrix(1 0 0 3 0 0)" }, [r, el("title", {})]);
    expect(bakeTransform(g)).toBe(true);
    expect(g.a.transform).toBeUndefined(); expect(r.a.height).toBe("3"); expect(r.a.transform).toBeUndefined();
    const g2 = el("g", { transform: "matrix(1 0 0 3 0 0)", "clip-path": "url(#c)" }, [el("rect", {})]);
    expect(bakeTransform(g2)).toBe(false);
  });
  it("hasScale: หมุนอย่างเดียว = ไม่มีสเกล", () => {
    expect(hasScale([0, 1, -1, 0, 10, 10])).toBe(false);
    expect(hasScale([1, 0, 0, 2, 0, 0])).toBe(true);
    expect(hasScale([-1, 0, 0, 1, 0, 0])).toBe(true);
  });
});
