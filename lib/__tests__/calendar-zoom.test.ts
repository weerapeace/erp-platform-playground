import { describe, expect, it } from "vitest";
import { calHeat, isCalZoomLevel, overviewMonths, overviewRange } from "@/components/calendar-zoom";

describe("calendar-zoom (ซูมปฏิทินกลาง)", () => {
  it("3 เดือน = เดือนก่อน/เดือนนี้/เดือนหน้า ข้ามปีได้", () => {
    expect(overviewMonths("quarter", new Date(2026, 11, 1))).toEqual([{ y: 2026, m: 10 }, { y: 2026, m: 11 }, { y: 2027, m: 0 }]);
    expect(overviewRange("quarter", new Date(2026, 0, 1))).toEqual({ from: "2025-12-01", to: "2026-02-28" });
  });
  it("ปี = ม.ค.–ธ.ค. (วันสุดท้ายถูก ไม่เพี้ยน timezone)", () => {
    expect(overviewRange("year", new Date(2028, 6, 1))).toEqual({ from: "2028-01-01", to: "2028-12-31" });
    expect(overviewMonths("year", new Date(2028, 6, 1))).toHaveLength(12);
  });
  it("สีเข้ม-อ่อนตามจำนวน", () => {
    expect([0, 1, 2, 3, 4, 5, 7, 8, 30].map(calHeat)).toEqual([null, 0, 1, 2, 2, 3, 3, 4, 4]);
  });
  it("ตรวจชื่อระดับ", () => {
    expect(isCalZoomLevel("quarter")).toBe(true);
    expect(isCalZoomLevel("list")).toBe(false);
  });
});
