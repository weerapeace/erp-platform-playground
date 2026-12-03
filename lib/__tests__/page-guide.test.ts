import { describe, expect, it } from "vitest";
import { PAGE_TOURS_SEEN_MAX, isPageGuideKey, markTourSeen, matchPageGuide, pageGuideKey, parseToursSeen, shouldShowTour } from "@/lib/page-guide";

describe("คู่มือประจำหน้า", () => {
  it("สร้าง key จาก path (ตัด query / ท้าย /)", () => {
    expect(pageGuideKey("/master/platform-orders/?card=today")).toBe("page:/master/platform-orders");
    expect(isPageGuideKey("page:/chat")).toBe(true);
    expect(isPageGuideKey("page:")).toBe(false);
    expect(isPageGuideKey("payroll-run")).toBe(false);
  });
  it("หน้าลูกใช้คู่มือหน้าแม่ · ตรงเป๊ะ/ยาวสุดชนะ · ไม่ตรงคำนำหน้าเฉย ๆ", () => {
    const rows = [{ key: "page:/master/platform-orders" }, { key: "page:/master/platform-orders/pull-status" }, { key: "page:/master/platform" }];
    expect(matchPageGuide("/master/platform-orders/abc", rows)?.key).toBe("page:/master/platform-orders");
    expect(matchPageGuide("/master/platform-orders/pull-status", rows)?.key).toBe("page:/master/platform-orders/pull-status");
    expect(matchPageGuide("/master/platform-sales", rows)).toBeNull();
    expect(matchPageGuide("/chat", rows)).toBeNull();
  });
  it("ทัวร์: ยังไม่ดู = โชว์ · คู่มือแก้ใหม่ = โชว์อีกรอบ", () => {
    const row = { key: "page:/chat", title: "แชท", updated_at: "2026-12-03T10:00:00Z" };
    expect(shouldShowTour(row, {})).toBe(true);
    const seen = markTourSeen({}, row, "2026-12-03T11:00:00Z");
    expect(shouldShowTour(row, seen)).toBe(false);
    expect(shouldShowTour({ ...row, updated_at: "2026-12-04T00:00:00Z" }, seen)).toBe(true);
  });
  it("ค่าที่อ่านมาผิดรูป = null · กรอง key แปลก · เพดาน", () => {
    expect(parseToursSeen([])).toBeNull();
    expect(parseToursSeen({ "page:/a": "x", foo: "y", "page:/b": 1 })).toEqual({ "page:/a": "x" });
    let s = {};
    for (let i = 0; i < PAGE_TOURS_SEEN_MAX + 5; i++) s = markTourSeen(s, { key: `page:/p${i}`, title: "", updated_at: `2026-01-01T00:00:${String(i).padStart(5, "0")}` }, "x");
    expect(Object.keys(s).length).toBe(PAGE_TOURS_SEEN_MAX);
  });
});
