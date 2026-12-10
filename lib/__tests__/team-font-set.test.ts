import { describe, expect, it } from "vitest";
import { TEAM_FONT_SET, GOOGLE_THAI_FONTS, GOOGLE_WEIGHT_NUM, cleanGooglePicks, findGoogleFont, googleFontName, googleFontUrl, teamFontPicks } from "@/lib/brand-fonts-catalog";
import { fontRowName } from "@/lib/font-family";

describe("ชุดฟอนต์ที่ทีมใช้บ่อย (F3)", () => {
  it("ทุกตระกูลอยู่ในคลัง + ทุกน้ำหนักมีที่อยู่ไฟล์", () => {
    for (const t of TEAM_FONT_SET) {
      const f = findGoogleFont(t.dir);
      expect(f, t.dir).toBeTruthy();
      for (const w of f!.weights) { expect(googleFontUrl(f!, w)).toMatch(/^https:\/\/raw\.githubusercontent\.com\/google\/fonts\/main\/ofl\//); expect(GOOGLE_WEIGHT_NUM[w]).toBeTruthy(); }
    }
    expect(teamFontPicks().length).toBeGreaterThan(30);
  });
  it("ชื่อแถวตรงกับตัวนำเข้าเดิม (ข้ามตัวซ้ำได้)", () => {
    const f = findGoogleFont("kanit")!;
    for (const w of f.weights) expect(fontRowName(f.family, GOOGLE_WEIGHT_NUM[w], false)).toBe(googleFontName(f, w));
  });
  it("Playfair อยู่ในชุดทีม แต่ไม่โผล่ในรายการฟอนต์ไทยของ Studio", () => {
    expect(GOOGLE_THAI_FONTS.some((f) => f.dir === "playfairdisplay")).toBe(false);
    expect(cleanGooglePicks([{ dir: "playfairdisplay", weight: "Regular" }])).toHaveLength(1);
  });
});
