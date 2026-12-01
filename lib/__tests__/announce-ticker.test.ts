import { describe, expect, it } from "vitest";
import { cleanAnnounceDefaults, cleanAnnounceStyle, DEFAULT_ANNOUNCE, resolveTicker, tickerLine, tickerSegments } from "@/lib/announce-ticker";

describe("announce-ticker", () => {
  it("ค่าของแอปเริ่มต้นตามที่เจ้าของเลือก", () => {
    expect(cleanAnnounceDefaults(null)).toEqual({ info: "slide", warn: "scroll", urgent: "scroll_blink", speed: 14 });
    expect(cleanAnnounceDefaults({ info: "bogus", warn: "none", speed: 999 })).toEqual({ ...DEFAULT_ANNOUNCE, warn: "none", speed: 30 });
  });
  it("ล้างค่าหน้าตาที่ผิด", () => {
    expect(cleanAnnounceStyle({ anim: "x", size: "huge", color: "#fff", bold: "yes", italic: true, speed: 2 })).toEqual({ italic: true, speed: 6 });
    expect(cleanAnnounceStyle("junk")).toEqual({});
  });
  it("ประกาศเปลี่ยนเฉพาะตัวได้ · ลดการเคลื่อนไหว = นิ่ง", () => {
    expect(resolveTicker("urgent", {}, DEFAULT_ANNOUNCE)).toEqual({ anim: "scroll_blink", speed: 14 });
    expect(resolveTicker("info", { anim: "shake", speed: 20 }, DEFAULT_ANNOUNCE)).toEqual({ anim: "shake", speed: 20 });
    expect(resolveTicker("warn", null, DEFAULT_ANNOUNCE, true).anim).toBe("none");
  });
  it("แตกข้อความ", () => {
    expect(tickerSegments("หัว", "a\n\n b ")).toEqual(["หัว", "a", "b"]);
    expect(tickerLine("หัว", "a\nb")).toBe("หัว — a · b");
    expect(tickerLine("หัว", null)).toBe("หัว");
  });
});
