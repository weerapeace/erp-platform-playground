// รวม/ตัดรูปทรง + มีด (Paper.js ตัวเดียวกับที่โหลดในเบราว์เซอร์ /vendor/paper-0.17.0)
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { booleanShapes, keepShapes, knifeShape, outlineStrokeD } from "@/lib/vector-editor/boolean";

// โหลดแบบเบราว์เซอร์ (ไม่มี module/require) → ไฟล์ตัวเดียวกับที่ใช้จริง
const src = readFileSync(resolve("public/vendor/paper-0.17.0/paper-core.min.js"), "utf8");
const paper = new Function("self", "module", "require", "define", src + ";return paper;")({ navigator: { userAgent: "node" } }, undefined, undefined, undefined);
const sc = new paper.PaperScope(); sc.setup(new sc.Size(1, 1));
const areaOf = (d: string) => Math.abs(new sc.CompoundPath({ pathData: d, insert: false }).area);
const A = { d: "M0 0H10V10H0Z" }, B = { d: "M5 5H15V15H5Z" };

describe("pathfinder", () => {
  it("รวม / ลบ / ทับ / ตัดทับ", () => {
    expect(areaOf(booleanShapes(sc, [A, B], "unite")[0])).toBeCloseTo(175);
    expect(areaOf(booleanShapes(sc, [A, B], "subtract")[0])).toBeCloseTo(75);
    expect(areaOf(booleanShapes(sc, [A, B], "intersect")[0])).toBeCloseTo(25);
    expect(areaOf(booleanShapes(sc, [A, B], "exclude")[0])).toBeCloseTo(150);
  });
  it("ไม่ทับกันเลย → เหลือส่วนที่ทับ = ว่าง", () => {
    expect(booleanShapes(sc, [A, { d: "M20 20H30V30H20Z" }], "intersect")).toEqual([]);
  });
  it("แบ่งตามรอยทับ = 3 ก้อน พื้นที่รวมเท่าเดิม", () => {
    const parts = booleanShapes(sc, [A, B], "divide");
    expect(parts.length).toBe(3);
    expect(parts.reduce((s, d) => s + areaOf(d), 0)).toBeCloseTo(175);
  });
});

describe("knife", () => {
  it("ผ่ากลางสี่เหลี่ยม → 2 ก้อน", () => {
    const parts = knifeShape(sc, A, [{ x: 5, y: -2 }, { x: 5, y: 12 }])!;
    expect(parts.length).toBe(2);
    expect(areaOf(parts[0]) + areaOf(parts[1])).toBeCloseTo(100, 0);
  });
  it("รอยมีดไม่โดนชิ้น / ผ่าไม่ขาด → null", () => {
    expect(knifeShape(sc, A, [{ x: 20, y: 0 }, { x: 20, y: 10 }])).toBeNull();
    expect(knifeShape(sc, A, [{ x: 5, y: -2 }, { x: 5, y: 4 }])).toBeNull();
  });
});

describe("pathfinder แบบคงสี + ลบด้วยชิ้นล่าง + แปลงเส้นขอบ (2026-12-10)", () => {
  it("ลบด้วยชิ้นล่าง = ชิ้นบนลบชิ้นล่าง", () => {
    expect(areaOf(booleanShapes(sc, [A, B], "minusBack")[0])).toBeCloseTo(75);
  });
  it("Trim: ชิ้นล่างโดนบังส่วนทับ · ชิ้นบนเต็ม", () => {
    const r = keepShapes(sc, [A, B], "trim");
    expect(areaOf(r[0][0])).toBeCloseTo(75);
    expect(areaOf(r[1][0])).toBeCloseTo(100);
  });
  it("Merge: สีเดียวกัน = รวมเป็นก้อนเดียวที่ชิ้นล่าง", () => {
    const r = keepShapes(sc, [A, B], "merge", ["#f00", "#f00"]);
    expect(r[1]).toEqual([]);
    expect(areaOf(r[0][0])).toBeCloseTo(175);
    const r2 = keepShapes(sc, [A, B], "merge", ["#f00", "#00f"]);
    expect(r2[1].length).toBe(1);
  });
  it("แปลงเส้นขอบ: เส้นตรงยาว 10 หนา 2 (ปลายตัด) = พื้นที่ 20", () => {
    expect(areaOf(outlineStrokeD(sc, "M0 0H10", { width: 2 }))).toBeCloseTo(20, 1);
  });
  it("แปลงเส้นขอบ: กรอบสี่เหลี่ยม 10×10 หนา 2 มุมแหลม = 12²−8² = 80", () => {
    expect(areaOf(outlineStrokeD(sc, "M0 0H10V10H0Z", { width: 2, join: "miter" }))).toBeCloseTo(80, 1);
  });
  it("แปลงเส้นขอบ: ปลายเหลี่ยมยื่นออกครึ่งความหนา", () => {
    expect(areaOf(outlineStrokeD(sc, "M0 0H10", { width: 2, cap: "square" }))).toBeCloseTo(24, 1);
  });
  it("แปลงเส้นขอบ: วงกลมคงเป็นเส้นโค้ง (จุดน้อย) และพื้นที่วงแหวนถูก", () => {
    const d = outlineStrokeD(sc, "M50 0A50 50 0 1 1 -50 0A50 50 0 1 1 50 0Z", { width: 10 });
    expect(areaOf(d) / (Math.PI * (55 * 55 - 45 * 45))).toBeGreaterThan(0.99);
    expect(areaOf(d) / (Math.PI * (55 * 55 - 45 * 45))).toBeLessThan(1.01);
    expect((d.match(/[MLC]/gi) ?? []).length).toBeLessThan(40);
    expect(d).toMatch(/c/i);
  });
  it("แปลงเส้นขอบ: มุมสี่เหลี่ยมยังคม (จุดยอดมุมนอกอยู่ครบ)", () => {
    const d = outlineStrokeD(sc, "M0 0H10V10H0Z", { width: 2, join: "miter" });
    expect(d).not.toMatch(/c/i);
  });
});
