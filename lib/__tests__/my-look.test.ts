import { describe, it, expect } from "vitest";
import {
  parseMyLook, parseTeam, effectiveGlobal, themePickFor, effectiveSection, flashColors, setGlobal, setAppTheme, setSectionField,
  resetGlobal, resetSection, sectionForPath, allLockKeys, presetChoices, configForPick, EMPTY_LOOK, EMPTY_TEAM, GLOBAL_DEFAULTS,
} from "@/lib/my-look";

const TID = "a9ebfcdd-94ed-48da-b1e3-f70c0b2b8ffe";

describe("my-look", () => {
  it("ทำความสะอาดค่าที่อ่านมา (ผิดรูป = ทิ้ง)", () => {
    const me = parseMyLook({ global: { theme: "p:ocean", size: 133, motion: "x" }, apps: { marketplace: { theme: `t:${TID}` }, "bad key!": { theme: "p:ocean" }, x: { theme: "evil" } }, sections: { packing: { flash: "colorblind", volume: 47, imgSize: "xl", dark: true, junk: 1 }, nope: { a: 1 } } });
    expect(me.global).toEqual({ theme: "p:ocean", size: 130 });
    expect(me.apps).toEqual({ marketplace: { theme: `t:${TID}` } });
    expect(me.sections).toEqual({ packing: { flash: "colorblind", volume: 50, dark: true } });
    expect(parseMyLook("nope")).toEqual(EMPTY_LOOK);
  });

  it("ลำดับ: ล็อก → ของฉัน → ทีม → ค่าเริ่ม", () => {
    const me = parseMyLook({ global: { size: 140 } });
    expect(effectiveGlobal(me, EMPTY_TEAM)).toEqual({ ...GLOBAL_DEFAULTS, size: 140 });
    const team = parseTeam({ global: { size: 120, motion: "off" }, locks: [] });
    expect(effectiveGlobal(me, team)).toEqual({ theme: "", size: 140, motion: "off" });
    const locked = parseTeam({ global: { size: 120 }, locks: ["global.size", "global.unknown"] });
    expect(locked.locks).toEqual(["global.size"]);
    expect(effectiveGlobal(me, locked).size).toBe(120);
  });

  it("ธีม: เฉพาะแอปนี้ > ทุกแอป > ทีม · ล็อกธีม = ค่าทีม", () => {
    let me = setGlobal(EMPTY_LOOK, "theme", "p:sakura");
    me = setAppTheme(me, "marketplace", "p:luxury-black");
    expect(themePickFor(me, EMPTY_TEAM, "marketplace")).toBe("p:luxury-black");
    expect(themePickFor(me, EMPTY_TEAM, "creative")).toBe("p:sakura");
    expect(themePickFor(EMPTY_LOOK, parseTeam({ global: { theme: "p:ocean" } }), "x")).toBe("p:ocean");
    expect(themePickFor(me, parseTeam({ global: { theme: "p:ocean" }, locks: ["global.theme"] }), "marketplace")).toBe("p:ocean");
    expect(setAppTheme(me, "marketplace", "").apps.marketplace).toBeUndefined();
  });

  it("ส่วนของแอปแพ็ค: ค่าเริ่ม · แก้ · ล็อก · คืนค่า", () => {
    expect(effectiveSection("packing", EMPTY_LOOK, EMPTY_TEAM)).toMatchObject({ flash: "standard", volume: 100, imgSize: "m", dark: false, showCam: true });
    const me = setSectionField(EMPTY_LOOK, "packing", "imgSize", "l");
    expect(effectiveSection("packing", me, EMPTY_TEAM).imgSize).toBe("l");
    expect(setSectionField(me, "packing", "imgSize", "huge").sections.packing.imgSize).toBeUndefined();
    const team = parseTeam({ sections: { packing: { imgSize: "s" } }, locks: ["section.packing.imgSize"] });
    expect(effectiveSection("packing", me, team).imgSize).toBe("s");
    expect(resetSection(me, "packing").sections.packing).toBeUndefined();
    expect(resetGlobal(setGlobal(me, "size", 120)).global).toEqual({});
  });

  it("สีตอนยิง: ชุดตาบอดสี / เลือกเอง", () => {
    expect(flashColors({ flash: "colorblind" }).ok).toBe("#2563eb");
    expect(flashColors({ flash: "custom", flashOk: "#111111", flashBad: "#222222" })).toMatchObject({ ok: "#111111", bad: "#222222" });
    expect(flashColors({}).bad).toBe("#dc2626");
  });

  it("หาส่วนจากหน้า + ธีมสำเร็จรูป", () => {
    expect(sectionForPath("/packing")?.id).toBe("packing");
    expect(sectionForPath("/packing/x")?.id).toBe("packing");
    expect(sectionForPath("/packingx")).toBeNull();
    expect(allLockKeys()).toContain("section.packing.flash");
    expect(presetChoices().length).toBeGreaterThanOrEqual(8);
    expect(configForPick("p:ocean", null)?.colors.primary).toBeTruthy();
    expect(configForPick(`t:${TID}`, {})).toBeNull();
    expect(configForPick("", null)).toBeNull();
  });
});
