import { describe, expect, it } from "vitest";
import { fmtYards, materialLengthMm, readSettings, yardPrice, yardsOf } from "../nest-utils";

describe("ความยาวเป็นหลา", () => {
  it("ไม่ปัด / ครึ่งหลา / เต็มหลา", () => {
    const mm = 4270;   // 427 cm = 4.67 หลา
    expect(yardsOf(mm, "none").billed).toBe(4.67);
    expect(yardsOf(mm, "half").billed).toBe(5);
    expect(yardsOf(mm, "whole").billed).toBe(5);
    expect(yardsOf(3800, "half").billed).toBe(4.5);   // 4.16 หลา → 4.5
  });
  it("ยาวพอดีหลา ไม่ปัดเกินจากเศษทศนิยม", () => {
    expect(yardsOf(914.4 * 3, "whole").billed).toBe(3);
    expect(yardsOf(914.4 * 2.5, "half").billed).toBe(2.5);
  });
  it("แผ่นกำหนดขนาด = จำนวนแผ่น × ยาวแผ่น · ม้วน = ยาวที่ใช้", () => {
    expect(materialLengthMm(2600, 3, 1000)).toBe(3000);
    expect(materialLengthMm(2600, 1, null)).toBe(2600);
  });
  it("ราคา = หลาที่ซื้อ × ราคาต่อหลา · ไม่มีราคา = null", () => {
    expect(yardPrice(5, 120)).toBe(600);
    expect(yardPrice(4.5, 99.5)).toBe(447.75);
    expect(yardPrice(5, null)).toBeNull();
    expect(yardPrice(5, 0)).toBeNull();
  });
  it("แสดงผล", () => {
    expect(fmtYards(5, "th")).toBe("5 หลา");
    expect(fmtYards(4.5, "en")).toBe("4.5 yd");
  });
  it("งานเก่าไม่มีค่าใหม่ = เติมเต็ม 100% + ปัดครึ่งหลา", () => {
    const s = readSettings({ fill: true, fill_roll: "used" });
    expect(s.fill_level).toBe(100);
    expect(s.yard_round).toBe("half");
  });
});
