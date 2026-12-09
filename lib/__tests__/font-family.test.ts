import { describe, expect, it } from "vitest";
import { fontRowName, groupFontFamilies, guessFontType, styleFromName } from "@/lib/font-family";
import { buildZip, readZip } from "@/lib/zip";
import type { BrandFont } from "@/lib/creative-studio-type";

describe("styleFromName", () => {
  it("อ่านน้ำหนักจากชื่อไฟล์", () => {
    expect(styleFromName("Prompt-SemiBold.ttf")).toEqual({ family: "Prompt", weight: 600, italic: false });
    expect(styleFromName("Prompt-ExtraBoldItalic.otf")).toEqual({ family: "Prompt", weight: 800, italic: true });
    expect(styleFromName("Kanit Bold")).toEqual({ family: "Kanit", weight: 700, italic: false });
    expect(styleFromName("NotoSansThai-Regular.ttf").family).toBe("Noto Sans Thai");
    expect(styleFromName("TH-Sarabun.ttf")).toEqual({ family: "TH Sarabun", weight: 400, italic: false });
  });
  it("ชื่อแถว Regular = ชื่อตระกูล", () => {
    expect(fontRowName("Kanit", 400, false)).toBe("Kanit");
    expect(fontRowName("Kanit", 700, true)).toBe("Kanit Bold Italic");
  });
  it("เดาประเภท", () => {
    expect(guessFontType("Charm")).toBe("script");
    expect(guessFontType("Sriracha")).toBe("hand");
    expect(guessFontType("Playfair Display")).toBe("serif");
    expect(guessFontType("Chakra Petch")).toBe("display");
    expect(guessFontType("Sarabun")).toBe("head");
    expect(guessFontType("Kanit")).toBe("modern");
  });
});

describe("groupFontFamilies", () => {
  const f = (id: string, family: string, weight: number, extra: Partial<BrandFont> = {}): BrandFont => ({
    id, name: family, format: "ttf", size_bytes: 1, license: "commercial", license_note: null, ps_name: null, uses: [], thai_no_gpos: false,
    created_by_name: null, deleted_at: null, created_at: "2026-12-09", updated_at: "2026-12-09", family, weight, italic: false, font_type: "modern", covers_thai: true, ...extra,
  });
  it("รวมตามชื่อตระกูล (ไม่สนตัวพิมพ์) แถวหลัก = ใกล้ Regular", () => {
    const g = groupFontFamilies([f("1", "Kanit", 700), f("2", "kanit", 400), f("3", "Charm", 400, { uses: ["engrave"], thai_no_gpos: true })]);
    expect(g).toHaveLength(2);
    const k = g.find((x) => x.key === "kanit")!;
    expect(k.weights.map((w) => w.weight)).toEqual([400, 700]);
    expect(k.main.id).toBe("2");
    expect(g.find((x) => x.key === "charm")!.old).toBe(true);
  });
});

describe("readZip", () => {
  it("แตกไฟล์ที่ buildZip สร้าง + กรองชื่อ", async () => {
    const z = buildZip([{ name: "a/Prompt-Bold.ttf", data: new Uint8Array([1, 2, 3]) }, { name: "readme.txt", data: new Uint8Array([9]) }]);
    const out = await readZip(z, (n) => /\.ttf$/.test(n));
    expect(out.map((e) => e.name)).toEqual(["Prompt-Bold.ttf"]);
    expect([...out[0].data]).toEqual([1, 2, 3]);
  });
});
