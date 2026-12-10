/** กรอบของส่วนโค้ง (คำสั่ง A) — เดิมครึ่งวงรีแนวนอนได้ความสูง 0 ทำให้ย่อขยายวงรีกระตุก (2026-12-10) */
import { describe, it, expect } from "vitest";
import { pathBounds, shapeToPath } from "@/lib/vector-editor/geometry";

const box = (d: string) => pathBounds(d).box.map((v) => Math.round(v * 1000) / 1000);
const shape = (tag: string, a: Record<string, string>) => shapeToPath(tag, (k) => a[k] ?? null)!;

describe("กรอบส่วนโค้ง", () => {
  it("วงรี", () => expect(box(shape("ellipse", { cx: "120", cy: "40", rx: "25", ry: "15" }))).toEqual([95, 25, 145, 55]));
  it("วงกลม", () => expect(box(shape("circle", { cx: "0", cy: "0", r: "10" }))).toEqual([-10, -10, 10, 10]));
  it("สี่เหลี่ยมมุมมน", () => expect(box(shape("rect", { x: "0", y: "0", width: "40", height: "20", rx: "5" }))).toEqual([0, 0, 40, 20]));
  it("ครึ่งวงกลมบน (กวาดทวนเข็ม)", () => expect(box("M-10 0A10 10 0 0 1 10 0")).toEqual([-10, -10, 10, 0]));
  it("ครึ่งวงกลมล่าง", () => expect(box("M-10 0A10 10 0 0 0 10 0")).toEqual([-10, 0, 10, 10]));
  it("วงรีหมุน 90° = สลับกว้างยาว", () => expect(box("M0 -20A20 10 90 1 0 0 20A20 10 90 1 0 0 -20Z")).toEqual([-10, -20, 10, 20]));
});
