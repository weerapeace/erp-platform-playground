import { describe, expect, it } from "vitest";
import { addDaysYmd, daysLeftText, thaiShortDate } from "../discord-events-detect-server";
import { albumCountText } from "../discord-events-album-server";

describe("discord events 5-7 helpers", () => {
  it("addDaysYmd ข้ามเดือน/ปีได้", () => {
    expect(addDaysYmd("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDaysYmd("2026-02-27", 2)).toBe("2026-03-01");
    expect(addDaysYmd("2026-12-06", 0)).toBe("2026-12-06");
  });
  it("daysLeftText", () => {
    expect(daysLeftText(0)).toBe("วันนี้");
    expect(daysLeftText(1)).toBe("พรุ่งนี้");
    expect(daysLeftText(3)).toBe("อีก 3 วัน");
  });
  it("thaiShortDate ไม่เลื่อนวัน", () => {
    expect(thaiShortDate("2026-12-12")).toContain("12");
  });
  it("albumCountText", () => {
    expect(albumCountText(12, 2)).toBe("12 รูป · 2 วิดีโอ");
    expect(albumCountText(12, 0, 5)).toBe("12 รูป (เพิ่ม 5 ไฟล์)");
    expect(albumCountText(3, 0, 3)).toBe("3 รูป");
    expect(albumCountText(0, 0)).toBe("ยังไม่มีไฟล์");
  });
});
