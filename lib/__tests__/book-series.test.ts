import { describe, it, expect } from "vitest";
import { bookEnTitleFor, bookTitleFor, seriesEnOf, seriesVolumeSummary, titleFollowsSeries, volumeRangeText } from "@/lib/book-series";

describe("book-series", () => {
  it("สรุปเล่มที่ขาด (ไม่นับ .5 เป็นช่องว่าง)", () => {
    const s = seriesVolumeSummary(["1", "2", "4", "4.5", "6", "Official Book", ""]);
    expect(s.min).toBe(1);
    expect(s.max).toBe(6);
    expect(s.missing).toEqual([3, 5]);
    expect(s.specials).toBe(1);
    expect(s.unnumbered).toBe(1);
  });
  it("ช่วงเลขเล่ม", () => {
    expect(volumeRangeText([1, 2, 3, 5, 6, 9])).toBe("1-3, 5-6, 9");
  });
  it("ชื่อเล่มไทย/อังกฤษ", () => {
    expect(bookTitleFor("ดาบพิฆาตอสูร", "23")).toBe("ดาบพิฆาตอสูร เล่ม 23");
    expect(bookTitleFor("ดาบพิฆาตอสูร", "Official Book")).toBe("ดาบพิฆาตอสูร Official Book");
    expect(bookEnTitleFor("Demon Slayer", "2")).toBe("Demon Slayer Vol. 2");
    expect(bookEnTitleFor("", "2")).toBe("");
    expect(seriesEnOf("Demon Slayer Vol. 23")).toBe("Demon Slayer");
  });
  it("ชื่อเล่มเปลี่ยนตามชื่อเรื่องเฉพาะที่ขึ้นต้นด้วยชื่อเดิม", () => {
    expect(titleFollowsSeries("ซาตาโนฟานี เล่ม 3", "ซาตาโนฟานี")).toBe(true);
    expect(titleFollowsSeries("ชื่อตั้งเอง", "ซาตาโนฟานี")).toBe(false);
    expect(titleFollowsSeries("อะไรก็ได้", "")).toBe(false);
  });
});
