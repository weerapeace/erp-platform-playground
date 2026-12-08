import { describe, it, expect } from "vitest";
import {
  TV_THEMES, TV_THEME_KEYS, cleanCustomTheme, contrastRatio, fixThemeContrast, themeContrastIssues, normHex, mixHex, randomThemeColors,
  cleanThemeKey, cleanDeco, cleanCdStyle, DEFAULT_CUSTOM_THEME,
} from "@/lib/tv-themes";
import { LEGACY_PAL, palOf, palForLook, backdropStyle } from "@/lib/tv-theme-pal";
import { cleanTvSettings, lookForDept, lookFlags, DEFAULT_TV_LOOK } from "@/lib/tv-dashboard";

describe("ธีมทีวี — ชุดสำเร็จรูป", () => {
  it("มี 10 ธีม + ชื่อไทยตามสเปก", () => {
    expect(TV_THEME_KEYS).toHaveLength(10);
    expect(TV_THEME_KEYS.map((k) => TV_THEMES[k].label)).toEqual(["ขาวสะอาด", "มินิมอล", "มืดทันสมัย", "แฟนตาซี", "นีออน", "หนังสีน้ำตาล", "วินเทจ", "พิกซี่ฝันหวาน", "อวกาศ", "แร็กนาร็อก"]);
  });
  it("ห้ามมีชื่อลิขสิทธิ์ในชื่อ/คำอธิบายธีม", () => {
    const all = TV_THEME_KEYS.map((k) => `${k} ${TV_THEMES[k].label} ${TV_THEMES[k].hint}`).join(" ").toLowerCase();
    for (const bad of ["pandora", "avatar", "อวาตาร์", "พันดอร่า"]) expect(all).not.toContain(bad);
  });
  it("ธีมใหม่ทุกแบบอ่านออก (ผ่านเกณฑ์ contrast)", () => {
    for (const k of TV_THEME_KEYS) expect(themeContrastIssues(TV_THEMES[k].seed), k).toEqual([]);
  });
  it("ขาวสะอาด/มืดทันสมัย = ชุดสีเดิมทุกค่า (ไม่คำนวณใหม่)", () => {
    expect(palOf("classic")).toBe(LEGACY_PAL.classic);
    expect(palOf("digital")).toBe(LEGACY_PAL.digital);
    expect(LEGACY_PAL.digital.card).toBe("#0b1626");
    expect(LEGACY_PAL.classic.page).toBe("#e2e8f0");
    expect(LEGACY_PAL.digital.skin.radius).toBe(24);
    expect(LEGACY_PAL.classic.skin.card).toEqual({});
  });
  it("ธีมเดิม + เลือกลวดลายเอง → คงเส้นฟ้าเดิม + เพิ่มลวดลาย", () => {
    const p = palOf("digital", null, "glowline");
    expect(p.card).toBe(LEGACY_PAL.digital.card);
    expect(String(p.skin.card.boxShadow)).toContain("inset 0 0 0 2px rgba(56,189,248,0.35)");
    expect(String(p.skin.card.boxShadow)).toContain("0 0 28px");
  });
  it("ธีมใหม่: ขอบ/ฟอนต์/มุมโค้ง/พื้นลาย ตาม seed", () => {
    const v = palOf("vintage");
    expect(v.skin.card.border).toBe("4px double #8b5e2b");
    expect(v.skin.font).toContain("serif");
    expect(v.skin.radius).toBe(4);
    const f = palOf("fantasy");
    expect(String(f.skin.backdrop.backgroundImage)).toContain("linear-gradient(160deg, #1e1038, #3b1a6b)");
    expect(f.skin.card.borderRadius).toBe("44px 44px 16px 16px");
  });
  it("พื้นสีเดียวไม่มีลาย = background อย่างเดียว", () => {
    expect(backdropStyle({ ...TV_THEMES.minimal.seed })).toEqual({ background: "#fafafa" });
  });
});

describe("ธีมแต่งเอง", () => {
  it("ค่าเสีย/ว่าง → ตั้งต้นจากธีม base · สีต้องเป็น hex", () => {
    const c = cleanCustomTheme({ base: "neon", bg: "red", accent: "#ABC", cardAlpha: 5, radius: 999, deco: "xx", font: "Kanit<script>" });
    expect(c.base).toBe("neon");
    expect(c.bg).toBe(TV_THEMES.neon.seed.bg);
    expect(c.accent).toBe("#aabbcc");
    expect(c.cardAlpha).toBe(40);
    expect(c.radius).toBe(48);
    expect(c.deco).toBe(TV_THEMES.neon.seed.deco);
    expect(c.font).toBe("Kanitscript");
  });
  it("ภาพพื้นหลัง: รับ r2 key / https เท่านั้น", () => {
    expect(cleanCustomTheme({ image: { src: "tv/bg.jpg", opacity: 50, blur: 99 } }).image).toEqual({ src: "tv/bg.jpg", fit: "cover", opacity: 50, blur: 20 });
    expect(cleanCustomTheme({ image: { src: "javascript:alert(1)" } }).image).toBeNull();
    expect(cleanCustomTheme({ image: { src: "http://x.com/a.jpg" } }).image).toBeNull();
    expect(cleanCustomTheme({ image: { src: "https://x.com/a.jpg", fit: "tile" } }).image?.fit).toBe("tile");
  });
  it("ตรวจ contrast เจอปัญหา → ปุ่มช่วยปรับแก้จนผ่าน", () => {
    const bad = { ...DEFAULT_CUSTOM_THEME, dark: false, bg: "#ffffff", card: "#ffffff", text: "#dddddd", sub: "#eeeeee", accent: "#ffee88" };
    expect(themeContrastIssues(bad).length).toBeGreaterThan(0);
    const fixed = fixThemeContrast(bad);
    expect(themeContrastIssues(fixed)).toEqual([]);
    expect(fixed.bg).toBe("#ffffff");
  });
  it("สุ่มสีแล้วผ่าน contrast หลังกดช่วยปรับ", () => {
    let i = 0; const r = () => [0.1, 0.7, 0.3, 0.9][i++ % 4];
    for (const dark of [true, false]) {
      const s = fixThemeContrast({ ...DEFAULT_CUSTOM_THEME, dark, ...randomThemeColors(r, dark) });
      expect(themeContrastIssues(s)).toEqual([]);
    }
  });
  it("ธีมแต่งเองใช้สีที่ตั้ง", () => {
    const custom = cleanCustomTheme({ base: "minimal", accent: "#ff0000" });
    expect(palForLook({ theme: "custom", custom, deco: "auto" }).accent.blue).toBe("#ff0000");
  });
});

describe("ค่าตั้งทีวี — ธีมต่อแผนก / ทุกแผนก", () => {
  it("ค่าเก่า (ไม่มีช่องธีมใหม่) ยังเปิดได้ + ค่าตั้งต้น", () => {
    const s = cleanTvSettings({ look: { theme: "classic" } });
    expect(s.look.theme).toBe("classic");
    expect(s.look.deco).toBe("auto");
    expect(s.look.cdStyle).toBe("digits");
    expect(s.look.custom.base).toBe("digital");
    expect(cleanTvSettings({ look: { theme: "avatar" } }).look.theme).toBe(DEFAULT_TV_LOOK.theme);
  });
  it("ตั้งธีมเฉพาะแผนก → แผนกนั้นต่าง แผนกอื่นตามธีมหลัก", () => {
    const s = cleanTvSettings({ look: { theme: "neon" }, playlist: [{ dept: "production", seconds: 30, on: true, theme: "vintage" }, { dept: "design", seconds: 30, on: true, theme: "bogus" }] });
    expect(s.playlist[0].theme).toBe("vintage");
    expect(s.playlist[1].theme).toBeUndefined();
    expect(lookForDept(s, "production").theme).toBe("vintage");
    expect(lookForDept(s, "design").theme).toBe("neon");
    expect(lookForDept(s, null).theme).toBe("neon");
  });
  it("lookFlags ส่งธีม/ลวดลาย/นับถอยหลังต่อ", () => {
    const f = lookFlags({ ...DEFAULT_TV_LOOK, theme: "pixie", deco: "stitch", cdStyle: "ring" });
    expect([f.theme, f.deco, f.cdStyle]).toEqual(["pixie", "stitch", "ring"]);
  });
  it("ตัวช่วยเล็ก ๆ", () => {
    expect(normHex("#FFF")).toBe("#ffffff");
    expect(normHex("nope")).toBeNull();
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(contrastRatio("#000000", "#ffffff")).toBe(21);
    expect(cleanThemeKey("custom", "digital")).toBe("custom");
    expect(cleanDeco("auto")).toBe("auto");
    expect(cleanCdStyle("flip")).toBe("flip");
    expect(cleanCdStyle("x")).toBe("digits");
  });
});

import { cleanAnnounceStyle, announceRuns, marqueeSeconds, cleanTvLive, DEFAULT_ANNOUNCE_STYLE } from "@/lib/tv-dashboard";
import { announceColors, announceEnterCss, announceLoopCss } from "@/lib/tv-theme-pal";

describe("แถบประกาศขึ้นทีวี — ธีม/แอนิเมชัน/ตัววิ่ง", () => {
  const look = lookFlags({ ...DEFAULT_TV_LOOK, theme: "neon" });
  it("ค่าตั้งต้น = หน้าตาเดิม (แถบส้ม · ไม่มีแอนิเมชันเข้า)", () => {
    expect(DEFAULT_ANNOUNCE_STYLE).toEqual({ theme: "original", enter: "none", loop: "marquee", speed: "normal", calmAfter: 0 });
    expect(announceColors("original", look).bg).toBe("#b45309");
    expect(announceEnterCss("none", "bottom", true)).toBeUndefined();
  });
  it("ทำความสะอาดค่า · ธีมไม่รู้จัก → แบบเดิม", () => {
    expect(cleanAnnounceStyle({ theme: "pandora", enter: "spin", marquee: "yes", speed: "warp" })).toEqual(DEFAULT_ANNOUNCE_STYLE);
    expect(cleanAnnounceStyle({ theme: "vintage", enter: "bounce", marquee: false, speed: "fast" })).toEqual({ theme: "vintage", enter: "bounce", loop: "none", speed: "fast", calmAfter: 0 });
    // ค่าใหม่ (ดีไซน์ 2026-12-08): ระหว่างค้างจอ 1 แบบ + ความแรง
    expect(cleanAnnounceStyle({ theme: "neon", enter: "fade", loop: "glow", speed: "calm", calmAfter: 30 })).toEqual({ theme: "neon", enter: "fade", loop: "glow", speed: "calm", calmAfter: 30 });
    expect(cleanAnnounceStyle({ loop: "spin", calmAfter: -5 })).toMatchObject({ loop: "marquee", calmAfter: -1 });
    expect(cleanAnnounceStyle(null)).toBeNull();
    expect(cleanTvLive({ announce: null, soundTest: null, announceStyle: { theme: "follow" } }).announceStyle?.theme).toBe("follow");
  });
  it("วิ่งไหม: แบบเดิมวิ่งเมื่อยาว >60 · ธีมอื่นวิ่งเสมอ · ปิดแอนิเมชัน = นิ่ง", () => {
    const short = "ประชุม 14:00";
    expect(announceRuns(DEFAULT_ANNOUNCE_STYLE, short, true)).toBe(false);
    expect(announceRuns(DEFAULT_ANNOUNCE_STYLE, "x".repeat(61), true)).toBe(true);
    expect(announceRuns({ ...DEFAULT_ANNOUNCE_STYLE, theme: "neon" }, short, true)).toBe(true);
    expect(announceRuns({ ...DEFAULT_ANNOUNCE_STYLE, theme: "neon", loop: "none" }, short, true)).toBe(false);
    expect(announceRuns({ ...DEFAULT_ANNOUNCE_STYLE, theme: "neon", loop: "blink" }, short, true)).toBe(false);
    expect(announceRuns({ ...DEFAULT_ANNOUNCE_STYLE, theme: "neon" }, short, false)).toBe(false);
  });
  it("ความเร็ว: ช้า > ปานกลาง > เร็ว", () => {
    const t = "ข้อความประกาศยาวพอสมควรสำหรับทดสอบความเร็ว".repeat(2);
    expect(marqueeSeconds(t, "calm")).toBeGreaterThan(marqueeSeconds(t, "normal"));
    expect(marqueeSeconds(t, "normal")).toBeGreaterThan(marqueeSeconds(t, "fast"));
  });
  it("ตามธีมจอ = ใช้สีธีมจอ · แอนิเมชันเข้า slide บน/ล่างคนละทาง", () => {
    expect(announceColors("follow", look).badgeBg).toBe(TV_THEMES.neon.seed.accent);
    expect(announceEnterCss("slide", "top", true)).toContain("tvAnnDown");
    expect(announceEnterCss("slide", "bottom", true)).toContain("tvAnnUp");
    expect(announceEnterCss("zoom", "top", false)).toBeUndefined();
  });
  it("ระหว่างค้างจอ: กะพริบ/เต้น/เรือง/สั่น · ความแรงจำกัดรอบ · ตัววิ่ง/ไม่มี/ไม่ทำซ้ำ/ปิดแอนิเมชัน = ไม่มี", () => {
    expect(announceLoopCss("blink", 0, true)).toContain("tvAnnBlink");
    expect(announceLoopCss("glow", 0, true)).toContain("infinite");
    expect(announceLoopCss("pulse", 18, true)).toMatch(/ 10$/);
    expect(announceLoopCss("marquee", 0, true)).toBeUndefined();
    expect(announceLoopCss("none", 0, true)).toBeUndefined();
    expect(announceLoopCss("shake", -1, true)).toBeUndefined();
    expect(announceLoopCss("shake", 0, false)).toBeUndefined();
  });
});
