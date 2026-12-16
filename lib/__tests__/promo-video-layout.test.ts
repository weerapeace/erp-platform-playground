import { describe, expect, it } from "vitest";
import { DEFAULT_PV_LAYOUT, parsePvLayout, pvPanels, pvTimelineShare } from "@/lib/promo-video/layout";

describe("promo-video layout pref", () => {
  it("ค่าเริ่ม = ล็อก + มาตรฐาน", () => {
    expect(DEFAULT_PV_LAYOUT).toEqual({ locked: true, view: "std" });
  });
  it("อ่านค่าที่ถูกต้อง", () => {
    expect(parsePvLayout({ locked: false, view: "focus" })).toEqual({ locked: false, view: "focus" });
  });
  it("ค่าผิดรูป = ใช้ค่าเริ่มเฉพาะช่องนั้น", () => {
    expect(parsePvLayout({ locked: "yes", view: "weird" })).toEqual(DEFAULT_PV_LAYOUT);
    expect(parsePvLayout({ view: "one" })).toEqual({ locked: true, view: "one" });
    expect(parsePvLayout(null)).toBeNull();
    expect(parsePvLayout("std")).toBeNull();
  });
  it("แผงตามมุมมอง", () => {
    expect(pvPanels("std")).toEqual({ left: true, right: true, merged: false });
    expect(pvPanels("focus")).toEqual({ left: false, right: false, merged: false });
    expect(pvPanels("one")).toEqual({ left: false, right: false, merged: true });
    expect(pvPanels("timeline").left).toBe(true);
  });
  it("เน้นแถบเวลา = แถบเวลาสูงขึ้น", () => {
    expect(pvTimelineShare("timeline")).toBeGreaterThan(pvTimelineShare("std"));
  });
});
