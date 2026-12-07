import { describe, it, expect } from "vitest";
import {
  cleanOverscan, hasOverscan, overscanLabel, NO_OVERSCAN, cleanTvSettings, DEFAULT_TV_SETTINGS,
  cleanTvOverride, mergeTvSettings, overrideGroups, cleanTvLive, freshGuide,
} from "@/lib/tv-dashboard";

describe("ขอบจอทีวี (overscan)", () => {
  it("ค่าเริ่มต้น = ไม่เว้นขอบ", () => {
    expect(DEFAULT_TV_SETTINGS.overscan).toEqual(NO_OVERSCAN);
    expect(cleanTvSettings({}).overscan).toEqual(NO_OVERSCAN);
    expect(hasOverscan(NO_OVERSCAN)).toBe(false);
  });
  it("ทำความสะอาด: 0–10 ทีละ 0.5 · ค่าเสีย = 0", () => {
    expect(cleanOverscan({ top: 3.3, right: -2, bottom: 99, left: "abc" })).toEqual({ top: 3.5, right: 0, bottom: 10, left: 0 });
    expect(cleanOverscan(null)).toEqual(NO_OVERSCAN);
  });
  it("ป้ายสั้น", () => {
    expect(overscanLabel(NO_OVERSCAN)).toBe("ไม่เว้นขอบ");
    expect(overscanLabel({ top: 3, right: 3, bottom: 3, left: 3 })).toBe("ทุกด้าน 3%");
    expect(overscanLabel({ top: 2, right: 0, bottom: 0, left: 1.5 })).toBe("บน 2% · ซ้าย 1.5%");
  });
  it("ตั้งแยกเครื่องได้ (หัวข้อ ขอบจอ) — เครื่องอื่นตามค่ากลาง", () => {
    const central = cleanTvSettings({ overscan: { top: 1, right: 1, bottom: 1, left: 1 } });
    const ov = cleanTvOverride({ overscan: { top: 4 } });
    expect(overrideGroups(ov)).toEqual(["screen"]);
    expect(mergeTvSettings(central, ov).overscan).toEqual({ top: 4, right: 0, bottom: 0, left: 0 });
    expect(mergeTvSettings(central, {}).overscan).toEqual(central.overscan);
    // ค่าเดิมของเครื่องที่ตั้งหัวข้ออื่นไว้ ไม่ถูกนับว่าตั้งขอบจอเอง
    expect(overrideGroups(cleanTvOverride({ burnIn: false }))).not.toContain("screen");
  });
  it("กรอบเล็ง: สดไม่เกิน 2 นาที · เฉพาะเครื่องที่สั่ง", () => {
    const now = new Date("2026-12-07T05:00:00Z");
    const live = cleanTvLive({ guide: { id: "g1", device: "A", seconds: 60, at: "2026-12-07T04:59:30Z" } });
    expect(live.guide?.seconds).toBe(60);
    expect(freshGuide(live, now, "A")?.id).toBe("g1");
    expect(freshGuide(live, now, "B")).toBeNull();
    expect(freshGuide(cleanTvLive({ guide: { id: "g2", device: null, seconds: 0, at: "2026-12-07T04:59:30Z" } }), now, "B")?.seconds).toBe(0);
    expect(freshGuide(cleanTvLive({ guide: { id: "g3", device: null, seconds: 60, at: "2026-12-07T04:50:00Z" } }), now, "B")).toBeNull();
    expect(cleanTvLive(null)).toEqual({ announce: null, soundTest: null });
  });
});
