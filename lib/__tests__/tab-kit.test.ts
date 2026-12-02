import { describe, expect, it } from "vitest";
import { DEFAULT_TAB_KIT, DEFAULT_THEME_TABS, LEGACY_TABS, TAB_STYLES, normalizeThemeTabs, resolveTabKit, tabButtonStyle, tabListStyle, themeTabKit } from "../tab-kit";
import { pickRememberedTab } from "../use-remembered-tab";
import { DEFAULT_CHROME, normalizeChrome } from "../erp-theme-chrome";
import { mergeThemeConfig, DEFAULT_THEME_CONFIG } from "../erp-theme-config";

describe("หน้าตาแท็บกลาง (tab-kit)", () => {
  it("ค่าเริ่ม = เม็ดยา ม่วง มุม 20 มือถือรวมเป็นเมนู (เจ้าของเลือก 2026-12-02)", () => {
    expect(DEFAULT_TAB_KIT).toMatchObject({ style: "pill", color: "#7c3aed", radius: 20, mobile: "menu" });
    expect(DEFAULT_CHROME.tabs.custom).toBe(false);
  });

  it("กรองค่าเพี้ยน · ธีมเก่าไม่มี tabs = ค่าเริ่ม", () => {
    expect(normalizeThemeTabs(undefined)).toEqual(DEFAULT_THEME_TABS);
    expect(normalizeChrome({}).tabs).toEqual(DEFAULT_THEME_TABS);
    const n = normalizeThemeTabs({ custom: true, style: "x", color: "red", radius: 99, gap: -4, size: "xl", mobile: "y", icons: "no" });
    expect(n).toMatchObject({ custom: true, style: "pill", color: "primary", radius: 20, gap: 0, size: "md", mobile: "menu", icons: true });
    expect(normalizeThemeTabs({ color: "#0891B2" }).color).toBe("#0891B2");
  });

  it("ไม่ติ๊กตั้งเอง = ธีมไม่บังคับ (null) · ติ๊ก = แปลงสีธีมเป็น hex", () => {
    expect(themeTabKit(DEFAULT_THEME_TABS, "#111111", "#222222")).toBeNull();
    expect(themeTabKit({ ...DEFAULT_THEME_TABS, custom: true }, "#111111", "#222222")?.color).toBe("#111111");
    expect(themeTabKit({ ...DEFAULT_THEME_TABS, custom: true, color: "accent" }, "#111111", "#222222")?.color).toBe("#222222");
    expect(themeTabKit({ ...DEFAULT_THEME_TABS, custom: true, color: "#abcdef" }, "#111111", "#222222")?.color).toBe("#abcdef");
  });

  it("ลำดับ: ธีม > หน้า > ค่าเริ่ม", () => {
    expect(resolveTabKit(null)).toEqual(DEFAULT_TAB_KIT);
    expect(resolveTabKit(null, { style: "underline", color: undefined }).style).toBe("underline");
    expect(resolveTabKit(null, { color: undefined }).color).toBe(DEFAULT_TAB_KIT.color);
    const theme = { ...DEFAULT_TAB_KIT, style: "segment" as const };
    expect(resolveTabKit(theme, { style: "underline" }).style).toBe("segment");
  });

  it("ทุกแบบวาดได้ · แท็บที่เลือกต่างจากไม่เลือก", () => {
    for (const style of TAB_STYLES) {
      const k = { ...DEFAULT_TAB_KIT, style };
      expect(JSON.stringify(tabButtonStyle(k, true))).not.toBe(JSON.stringify(tabButtonStyle(k, false)));
      expect(tabListStyle(k)).toBeTruthy();
      expect(LEGACY_TABS[style]).toBeTruthy();
    }
  });

  it("บันทึกผ่าน mergeThemeConfig ได้ (patch ทีละช่อง)", () => {
    const c = mergeThemeConfig(DEFAULT_THEME_CONFIG, { chrome: { tabs: { custom: true, style: "steps" } } });
    expect(c.chrome.tabs).toMatchObject({ custom: true, style: "steps", radius: 20 });
  });

  it("จำแท็บ: ลิงก์ ?tab= ก่อน → ที่จำไว้ → ค่าเริ่ม · แท็บที่ไม่มีจริงไม่เอา", () => {
    const keys = ["info", "menus", "who"] as const;
    expect(pickRememberedTab("who", "menus", keys, "info")).toBe("who");
    expect(pickRememberedTab("nope", "menus", keys, "info")).toBe("menus");
    expect(pickRememberedTab(null, "gone", keys, "info")).toBe("info");
  });
});
