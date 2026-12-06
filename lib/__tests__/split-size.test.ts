import { describe, it, expect } from "vitest";
import { targetLongPx, pieceScale, convertSpec, sizeLabel, isValidSpec } from "../split-size";

describe("split-size", () => {
  it("px = ด้านยาวตรง ๆ", () => {
    expect(targetLongPx({ unit: "px", value: 1024, dpi: 300 }, 200)).toBe(1024);
  });
  it("ซม. ที่ 300 DPI", () => {
    expect(targetLongPx({ unit: "cm", value: 10, dpi: 300 }, 200)).toBe(1181);
    expect(targetLongPx({ unit: "cm", value: 2.54, dpi: 150 }, 200)).toBe(150);
  });
  it("% ของขนาดจริง (PDF 72 หน่วย/นิ้ว)", () => {
    // ชิ้นยาว 72 หน่วย = 1 นิ้ว → 300 px ที่ 300 DPI · 50% = 150
    expect(targetLongPx({ unit: "pct", value: 100, dpi: 300 }, 72, 72)).toBe(300);
    expect(targetLongPx({ unit: "pct", value: 50, dpi: 300 }, 72, 72)).toBe(150);
  });
  it("จำกัดเพดาน/พื้น", () => {
    expect(targetLongPx({ unit: "px", value: 99999, dpi: 300 }, 10)).toBe(6000);
    expect(targetLongPx({ unit: "px", value: 1, dpi: 300 }, 10)).toBe(16);
  });
  it("สเกลคงสัดส่วนตามด้านยาว", () => {
    expect(pieceScale({ unit: "px", value: 1000, dpi: 300 }, { w: 500, h: 250 })).toBe(2);
  });
  it("สลับหน่วยแล้วขนาดใกล้เดิม", () => {
    const cm = convertSpec({ unit: "px", value: 1181, dpi: 300 }, "cm", 100);
    expect(cm.value).toBe(10);
    expect(sizeLabel(cm)).toContain("1181");
  });
  it("ตรวจค่าที่จำไว้", () => {
    expect(isValidSpec({ unit: "cm", value: 5, dpi: 300 })).toBe(true);
    expect(isValidSpec({ unit: "inch", value: 5, dpi: 300 })).toBe(false);
  });
});
