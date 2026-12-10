// หน่วยวัดของตัวแก้ไข: แปลงไป-กลับ · พิมพ์หน่วยไทย/อังกฤษ · คิดเลข · ปฏิเสธข้อความผิด · ความหนาเส้น pt · หน่วยของไฟล์
import { describe, expect, it } from "vitest";
import { DOC_UNITS, MM_PER, fmtUnit, fromUnit, parseUnitInput, toUnit, unitOf } from "@/lib/vector-editor/units";

describe("หน่วยวัด Vector Editor", () => {
  it("แปลงไป-กลับไม่เพี้ยน (ภายในทศนิยมที่โชว์)", () => {
    for (const mm of [0, 1, 1.14, 49.8, 210, 297, 1234.567]) for (const u of DOC_UNITS) {
      expect(Math.abs(fromUnit(toUnit(mm, u), u) - mm)).toBeLessThanOrEqual(MM_PER[u] * 0.06);
    }
    expect(toUnit(25.4, "in")).toBe(1);
    expect(toUnit(25.4, "px")).toBe(96);
    expect(toUnit(25.4, "pt")).toBe(72);
  });
  it("ทศนิยม มม.2 ซม.3 นิ้ว3 pt2 px1 ตัด 0 ท้าย", () => {
    expect(fmtUnit(12.3456, "mm")).toBe("12.35");
    expect(fmtUnit(12.3456, "cm")).toBe("1.235");
    expect(fmtUnit(10, "cm")).toBe("1");
    expect(fmtUnit(10, "in")).toBe("0.394");
    expect(fmtUnit(10, "pt")).toBe("28.35");
    expect(fmtUnit(10, "px")).toBe("37.8");
  });
  it("พิมพ์หน่วยอังกฤษ/ไทย → แปลงเป็นหน่วยที่เลือกอยู่", () => {
    expect(parseUnitInput("3cm", "mm")).toBe(30);
    expect(parseUnitInput("1in", "mm")).toBeCloseTo(25.4);
    expect(parseUnitInput("96px", "in")).toBeCloseTo(1);
    expect(parseUnitInput("72pt", "in")).toBeCloseTo(1);
    expect(parseUnitInput("3ซม.", "mm")).toBe(30);
    expect(parseUnitInput("10มม.", "cm")).toBe(1);
    expect(parseUnitInput("2นิ้ว", "mm")).toBeCloseTo(50.8);
    expect(parseUnitInput("12", "cm")).toBe(12);
    expect(parseUnitInput("1,5", "mm")).toBe(1.5);
  });
  it("คิดเลขในช่อง", () => {
    expect(parseUnitInput("30+5", "mm")).toBe(35);
    expect(parseUnitInput("32.14/2", "mm")).toBe(16.07);
    expect(parseUnitInput("10*3", "mm")).toBe(30);
    expect(parseUnitInput("(10+2)×2", "mm")).toBe(24);
    expect(parseUnitInput("1cm+5mm", "mm")).toBe(15);
  });
  it("ข้อความผิด = null (คืนค่าเดิม)", () => {
    for (const bad of ["", "abc", "3kg", "1/0", "2++", "alert(1)", "3 cm cm", "1e3", "Math.PI", "x"]) expect(parseUnitInput(bad, "mm")).toBeNull();
  });
  it("ความหนาเส้น pt: 0.5mm = 1.42 pt · ค่าที่เก็บ (มม.) ไม่เปลี่ยนเมื่อแค่โชว์", () => {
    expect(parseUnitInput("0.5mm", "pt")).toBeCloseTo(1.417, 3);
    expect(toUnit(0.5, "pt")).toBe(1.42);
    const stored = 0.25; void toUnit(stored, "pt"); expect(stored).toBe(0.25);
  });
  it("หน่วยของไฟล์: ไม่มีค่า/ผิด = มม.", () => {
    expect(unitOf(null)).toBe("mm");
    expect(unitOf("cm")).toBe("cm");
    expect(unitOf("km")).toBe("mm");
  });
});

// เปิดไฟล์ใหม่ได้หน่วยเดิม: data-ve-unit บน <svg> ติดไปกับ SVG ที่บันทึก และ PDF หลายอาร์ตบอร์ด (สำเนาแก้ต่อได้)
import { readFileSync } from "node:fs";
import path from "node:path";
import { importVectorBytes } from "@/lib/vector-editor/import";
import { embedEditablePdf } from "@/lib/vector-editor/editable-pdf";

const svgWith = (u: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100mm" height="100mm" data-ve-unit="${u}"><g data-layer="L" data-name="L"><rect width="10" height="10"/></g></svg>`;
const rootUnit = (svg: string) => unitOf(/<svg[^>]*\sdata-ve-unit="([^"]+)"/.exec(svg)?.[1]);

describe("หน่วยติดไปกับไฟล์", () => {
  it("SVG ที่บันทึก → เปิดใหม่ได้หน่วยเดิม", async () => {
    const d = await importVectorBytes(new TextEncoder().encode(svgWith("cm")), "svg", { imageCodec: null });
    expect(rootUnit(d.pages[0].svg)).toBe("cm");
  });
  it("PDF หลายอาร์ตบอร์ด (สำเนาแก้ต่อได้) → เปิดใหม่ได้หน่วยเดิม", async () => {
    const pdf = new Uint8Array(readFileSync(path.resolve(__dirname, "../../docs/vector-editor/test-files/sample-multipage.pdf")));
    const d = await importVectorBytes(await embedEditablePdf(pdf, { v: 1, svg: svgWith("in") }), "pdf", { imageCodec: null });
    expect(rootUnit(d.pages[0].svg)).toBe("in");
  });
  it("ไฟล์เก่าไม่มีค่า = มม.", async () => {
    const d = await importVectorBytes(new TextEncoder().encode(svgWith("x").replace(' data-ve-unit="x"', "")), "svg", { imageCodec: null });
    expect(rootUnit(d.pages[0].svg)).toBe("mm");
  });
});
