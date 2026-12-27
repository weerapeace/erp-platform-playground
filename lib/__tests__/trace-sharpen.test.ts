import { describe, expect, it } from "vitest";
import { sharpenChoices, sharpenSuggest } from "@/lib/vector-editor/trace-sharpen";
import { DEFAULT_PRESET, prepareRaster, qualityWarnings, TRACE_MAX_SIDE } from "@/lib/vector-editor/trace-color";

const blank = (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) });

describe("trace-sharpen (AI เพิ่มความคมก่อนแปลงเป็นเส้น)", () => {
  it("ให้เลือกเฉพาะเท่าที่ช่วยจริง", () => {
    expect(sharpenChoices(420, 300)).toEqual([2, 4]);
    expect(sharpenChoices(1200, 900)).toEqual([2]);
    expect(sharpenChoices(3000, 2000)).toEqual([]);
  });
  it("แนะนำตามขนาดรูป และข้อที่แนะนำเลือกได้เสมอ", () => {
    expect(sharpenSuggest(420, 420)).toBe(4);
    expect(sharpenSuggest(900, 300)).toBe(2);
    expect(sharpenSuggest(1600, 900)).toBeNull();
    for (const w of [50, 600, 601, 1000]) expect(sharpenChoices(w, 10)).toContain(sharpenSuggest(w, 10));
  });
  it("รูปที่ขยายแล้วยังไม่เกินขนาดที่ตัวแปลงรับ · เปิด AI แล้วไม่เตือนรูปเล็ก", () => {
    expect(prepareRaster(blank(2400, 1200), DEFAULT_PRESET.s).img.width).toBe(TRACE_MAX_SIDE);
    expect(qualityWarnings(blank(200, 200), null, DEFAULT_PRESET.s).length).toBe(1);
    expect(qualityWarnings(blank(200, 200), null, DEFAULT_PRESET.s, { ai: true }).length).toBe(0);
  });
});
