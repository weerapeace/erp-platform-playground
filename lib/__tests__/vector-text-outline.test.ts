import { describe, it, expect } from "vitest";
import fs from "node:fs";
import * as fontkitMod from "fontkit";
import { textOutlineD, pickLibraryFont, type FkFont } from "@/lib/vector-editor/text-outline";

const fk = ((fontkitMod as any).default ?? fontkitMod) as { create(b: Uint8Array): FkFont };
const bytes = new Uint8Array(fs.readFileSync("node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf"));
const font = fk.create(bytes);

describe("text outline", () => {
  it("วางตัวอักษรที่ baseline ตามขนาด (H สูง ≈ cap height)", () => {
    const d = textOutlineD(font, [{ text: "H", x: 10, y: 50 }], { sizeU: 10, spacingU: 0, anchor: "start", underline: false });
    const nums = [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
    const ys = nums.filter((_, i) => i % 2 === 1), xs = nums.filter((_, i) => i % 2 === 0);
    expect(Math.max(...ys)).toBeCloseTo(50, 1);      // ฐานอยู่ที่ baseline
    expect(50 - Math.min(...ys)).toBeGreaterThan(6); // สูงกว่า 6 หน่วย (cap ~0.72 em)
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(10);
  });
  it("anchor middle/end เลื่อนซ้ายตามความกว้าง · tracking ขยายความกว้าง", () => {
    const first = (d: string) => Number(/M(-?\d+(?:\.\d+)?)/.exec(d)![1]);
    const o = { sizeU: 10, spacingU: 0, underline: false } as const;
    const a = first(textOutlineD(font, [{ text: "Hi", x: 100, y: 0 }], { ...o, anchor: "start" }));
    const m = first(textOutlineD(font, [{ text: "Hi", x: 100, y: 0 }], { ...o, anchor: "middle" }));
    const e = first(textOutlineD(font, [{ text: "Hi", x: 100, y: 0 }], { ...o, anchor: "end" }));
    expect(a).toBeGreaterThan(m); expect(m).toBeGreaterThan(e);
    expect(a - m).toBeCloseTo((a - e) / 2, 0);
  });
  it("ฟอนต์ไม่มีอักษรไทย = แจ้งตัวที่ขาด (ไม่ได้เส้นว่าง ๆ แบบเงียบ)", () => {
    expect(() => textOutlineD(font, [{ text: "กข", x: 0, y: 0 }], { sizeU: 10, spacingU: 0, anchor: "start", underline: false })).toThrow(/ไม่มีตัวอักษร/);
  });
  it("ขีดเส้นใต้เพิ่มสี่เหลี่ยม · บรรทัดเปล่าข้าม", () => {
    const d = textOutlineD(font, [{ text: "A", x: 0, y: 10 }, { text: "  ", x: 0, y: 20 }], { sizeU: 10, spacingU: 0, anchor: "start", underline: true });
    expect((d.match(/Z/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
  it("เลือกฟอนต์ในคลัง: ชื่อตรงก่อน · น้ำหนัก/เอียงใกล้สุด · ข้ามที่ลบแล้ว", () => {
    const L = [
      { id: "a", name: "Prompt Regular", family: "Prompt", weight: 400, italic: false },
      { id: "b", name: "Prompt Bold", family: "Prompt", weight: 700, italic: false },
      { id: "c", name: "Prompt Bold Italic", family: "Prompt", weight: 700, italic: true },
      { id: "d", name: "Prompt Black", family: "Prompt", weight: 900, italic: false, deleted_at: "x" },
    ];
    expect(pickLibraryFont(L, "Prompt Regular", 700, false)?.id).toBe("a");
    expect(pickLibraryFont(L, "Prompt", 700, false)?.id).toBe("b");
    expect(pickLibraryFont(L, "prompt", 700, true)?.id).toBe("c");
    expect(pickLibraryFont(L, "Prompt", 900, false)?.id).toBe("b");
    expect(pickLibraryFont(L, "ไม่มี", 400, false)).toBeNull();
  });
});
