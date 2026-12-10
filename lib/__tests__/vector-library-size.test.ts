// ส่งออกลงคลัง → ใส่ขนาดชิ้นงานลงการ์ดลาย (cm) · ไม่ซ้ำ · ไม่ทับขนาดเดิม
import { describe, expect, it } from "vitest";
import { addExportSize, sizeFromMm } from "@/lib/vector-editor/library-size";
import type { AssetSize } from "@/app/api/assets/shared";

describe("ขนาดจากการส่งออก → การ์ดลาย", () => {
  it("มม. → cm ทศนิยม 2 ตำแหน่ง (แพะ 49.8 × 48.6 มม. = 4.98 × 4.86 cm)", () => {
    expect(sizeFromMm(49.8, 48.6)).toEqual({ w: 4.98, h: 4.86 });
    expect(sizeFromMm(49.8123, 48.5961)).toEqual({ w: 4.98, h: 4.86 });
    expect(sizeFromMm(0, 10)).toBeNull();
    expect(sizeFromMm(NaN, 10)).toBeNull();
  });
  it("การ์ดยังไม่มีขนาด = เพิ่ม 'ขนาด #1'", () => {
    const r = addExportSize([], { w: 4.98, h: 4.86 });
    expect(r.added).toEqual({ label: "ขนาด #1", w: 4.98, h: 4.86, unit: "cm" });
    expect(r.sizes).toHaveLength(1);
  });
  it("ส่งออกซ้ำขนาดเดิม = ไม่เพิ่มซ้ำ (เทียบข้ามหน่วยได้)", () => {
    const old: AssetSize[] = [{ label: "ขนาด #1", w: 4.98, h: 4.86, unit: "cm" }];
    expect(addExportSize(old, { w: 4.98, h: 4.86 }).added).toBeNull();
    expect(addExportSize([{ label: "หน้า", w: 49.8, h: 48.6, unit: "mm" }], { w: 4.98, h: 4.86 }).added).toBeNull();
  });
  it("ขนาดใหม่ = ต่อท้าย · ขนาดเดิมที่คนตั้งไว้อยู่ครบ", () => {
    const old: AssetSize[] = [{ label: "ป้ายใหญ่", w: 8, h: 8.05, unit: "cm" }, { label: "ขนาด #2", w: null, h: 3, unit: "cm" }];
    const r = addExportSize(old, { w: 4.98, h: 4.86 });
    expect(r.sizes.slice(0, 2)).toEqual(old);
    expect(r.added?.label).toBe("ขนาด #3");
  });
});
