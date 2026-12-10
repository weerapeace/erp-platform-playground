import { describe, expect, it } from "vitest";
import { cleanImportMeta, importMetaChanged, importMetaOf, isCutLineName } from "@/lib/vector-editor/import-meta";

const tree = (types: string[]) => ({ vid: "r", type: "artboard", name: "r", children: types.map((t, i) => ({ vid: `n${i}`, type: t, name: t })) });

describe("import-meta", () => {
  it("รู้ชื่อเส้นตัด", () => {
    for (const n of ["CutContour", "Cut Contour", "Thru-cut", "DieLine", "die cut", "เส้นตัด", "cut"]) expect(isCutLineName(n)).toBe(true);
    for (const n of ["PANTONE 185 C", "Cutter blue", "Layer 1"]) expect(isCutLineName(n)).toBe(false);
  });
  it("นับข้อความ + ฟอนต์ขาด + เส้นตัดจากสี spot", () => {
    const doc = { kind: "pdf" as const, spots: [{ name: "CutContour", count: 2 }], layers: [],
      pages: [{ tree: tree(["text", "path", "text"]) }, { tree: tree(["text"]) }] } as never;
    expect(importMetaOf(doc, new Set(["B", "A", "A"]))).toEqual({ has_cut_line: true, missing_fonts: ["A", "B"], live_text_count: 3 });
  });
  it("PLT = มีเส้นตัดเสมอ · เทียบค่าเดิม · ตรวจค่าจากเบราว์เซอร์", () => {
    const m = importMetaOf({ kind: "plt", spots: [], layers: [], pages: [] } as never, []);
    expect(m.has_cut_line).toBe(true);
    expect(importMetaChanged({ has_cut_line: null, missing_fonts: null, live_text_count: null }, m)).toBe(true);
    expect(importMetaChanged({ has_cut_line: true, missing_fonts: [], live_text_count: 0 }, m)).toBe(false);
    expect(cleanImportMeta({ has_cut_line: "y" })).toBeNull();
    expect(cleanImportMeta({ has_cut_line: false, live_text_count: 2.7, missing_fonts: ["x", 3, " x "] })).toEqual({ has_cut_line: false, live_text_count: 2, missing_fonts: ["x"] });
  });
});
