import { describe, expect, it } from "vitest";
import { bangkokDayBounds, bangkokDayKey, cleanDay, parseOwnLabel } from "../platform-order-settings";

describe("platform-order-settings", () => {
  it("สวิตช์ใบปะหน้าของเรา ค่าเริ่ม = ปิด", () => {
    expect(parseOwnLabel(null)).toBe(false);
    expect(parseOwnLabel({})).toBe(false);
    expect(parseOwnLabel({ on: "true" })).toBe(false);
    expect(parseOwnLabel({ on: true })).toBe(true);
  });
  it("ช่วงวันที่เวลาไทย (รวมวันสุดท้ายทั้งวัน · ข้ามเดือน/ปี)", () => {
    expect(bangkokDayBounds("2026-09-01", "2026-12-31")).toEqual({ gte: "2026-09-01T00:00:00+07:00", lt: "2027-01-01T00:00:00+07:00" });
    expect(bangkokDayBounds("", "2026-02-28")).toEqual({ gte: null, lt: "2026-03-01T00:00:00+07:00" });
    expect(bangkokDayBounds("bad", "")).toEqual({ gte: null, lt: null });
    expect(cleanDay("2026-13-40")).toBe("");
  });
  it("กองวันที่ใช้วันไทย (ตี 1 ไทย = วันใหม่)", () => {
    expect(bangkokDayKey("2026-12-16T18:30:00Z")).toBe("2026-12-17");
    expect(bangkokDayKey("2026-12-16T16:59:00Z")).toBe("2026-12-16");
    expect(bangkokDayKey(null)).toBe("");
  });
});
