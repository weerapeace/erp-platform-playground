// ช่อง "ขนาดภาพ" ในหน้าต่างส่งออก — แปลงหน่วย · ล็อกสัดส่วน · ด้านยาว · เตือนขนาด
import { describe, expect, it } from "vitest";
import { effectiveDpi, estimateBytes, formatBytes, fromUnit, lockedPair, longSideSize, outputPx, parseSizePref, sizeWarning, toUnit } from "@/lib/vector-editor/export-size";

describe("ขนาดภาพ", () => {
  it("แปลงหน่วย px ↔ มม. ↔ ซม. ↔ นิ้ว (ที่ dpi)", () => {
    expect(toUnit(25.4, "px", 300)).toBe(300);
    expect(toUnit(25.4, "in", 300)).toBe(1);
    expect(toUnit(49.8, "cm", 300)).toBe(4.98);
    expect(toUnit(49.8, "mm", 300)).toBe(49.8);
    expect(fromUnit(300, "px", 300)).toBeCloseTo(25.4, 6);
    expect(fromUnit(2, "in", 72)).toBeCloseTo(50.8, 6);
    expect(fromUnit(5, "cm", 72)).toBe(50);
    // ไป-กลับ ได้ค่าเดิม
    expect(toUnit(fromUnit(588, "px", 300), "px", 300)).toBe(588);
  });

  it("ตัวอย่างจากเจ้าของ: 49.8 × 48.6 มม. ที่ 300 dpi = 588 × 574 px", () => {
    expect(outputPx(49.8, 48.6, 300)).toEqual({ w: 588, h: 574 });
    expect(effectiveDpi(588, 49.8)).toBe(300);
  });

  it("แก้ dpi = มม. คงเดิม พิกเซลเปลี่ยนตาม", () => {
    expect(outputPx(49.8, 48.6, 600)).toEqual({ w: 1176, h: 1148 });
    expect(outputPx(49.8, 48.6, 72)).toEqual({ w: 141, h: 138 });
  });

  it("ล็อกสัดส่วน: แก้กว้าง สูงตาม · แก้สูง กว้างตาม", () => {
    const a = 49.8 / 48.6;
    const p = lockedPair("w", 99.6, a);
    expect(p.wMm).toBe(99.6); expect(p.hMm).toBeCloseTo(97.2, 6);
    const q = lockedPair("h", 24.3, a);
    expect(q.wMm).toBeCloseTo(24.9, 6); expect(q.hMm).toBe(24.3);
    expect(lockedPair("w", 10, 0).hMm).toBe(10);   // สัดส่วนเสีย = 1:1
  });

  it("ด้านยาว: ด้านที่ยาวกว่าได้พิกเซลพอดี อีกด้านตามสัดส่วน (แนวตั้ง/แนวนอน)", () => {
    const s = longSideSize(49.8, 48.6, 300, 1000);
    expect(outputPx(s.wMm, s.hMm, 300)).toEqual({ w: 1000, h: 976 });
    const t = longSideSize(20, 80, 72, 500);
    expect(outputPx(t.wMm, t.hMm, 72)).toEqual({ w: 125, h: 500 });
  });

  it("เตือน: ใหญ่เกินที่เบราว์เซอร์ทำได้ = ห้ามกด · >10,000 = แดง · <300 = เหลือง", () => {
    expect(sizeWarning(20000, 100)?.level).toBe("block");
    expect(sizeWarning(14000, 14000)?.level).toBe("block");
    expect(sizeWarning(12000, 3000)?.level).toBe("big");
    expect(sizeWarning(250, 200)?.level).toBe("small");
    expect(sizeWarning(588, 575)).toBeNull();
  });

  it("ขนาดไฟล์โดยประมาณ + ค่าที่จำไว้เสียคืนค่าเริ่มต้น", () => {
    expect(formatBytes(estimateBytes(588, 575, "png"))).toMatch(/KB$/);
    expect(estimateBytes(1000, 1000, "jpg")).toBeLessThan(estimateBytes(1000, 1000, "png"));
    expect(formatBytes(5 * 1024 * 1024)).toBe("~5.0 MB");
    expect(parseSizePref({ unit: "xx", lock: false, preset: "long:1000" })).toEqual({ unit: "cm", lock: false, preset: "long:1000" });
    expect(parseSizePref(undefined)).toEqual({ unit: "cm", lock: true, preset: "dpi:300" });
    // คนที่เคยเลือก px ไว้ ยังได้ px (ค่าเริ่มเปลี่ยนเป็น ซม. เฉพาะคนที่ยังไม่เคยเลือก)
    expect(parseSizePref({ unit: "px", lock: true, preset: "dpi:300" }).unit).toBe("px");
  });
});
