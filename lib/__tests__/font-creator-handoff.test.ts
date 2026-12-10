/**
 * สร้างฟอนต์เอง ↔ ตัวแก้ไข (C5) — เส้นตัวอักษร → SVG → อ่านกลับได้เส้นเดิม · transform ซ้อน · ข้ามเส้นอ้างอิง/เส้นขอบล้วน
 */
import { describe, expect, it } from "vitest";
import { glyphToSvg, svgToGlyph } from "@/lib/font-creator/handoff";
import { contourBounds, parsePathD } from "@/lib/vector-editor/trace";

const SQUARE = "M100 0L400 0L400 500L100 500Z";   // หน่วยฟอนต์ y ขึ้น

describe("handoff ฟอนต์ ↔ ตัวแก้ไข", () => {
  it("ไป-กลับ ได้กรอบเดิม · เส้นอ้างอิงไม่ถูกนับ", () => {
    const svg = glyphToSvg({ ch: "ก", path: SQUARE, advance: 500, fontName: "ทดสอบ" });
    expect(svg).toContain('id="font-guides"');
    expect(svg).toContain('data-ve-locked="1"');
    const back = svgToGlyph(svg);
    expect(back.count).toBe(1);
    const b = contourBounds(parsePathD(back.path))!;
    expect([Math.round(b.minX), Math.round(b.minY), Math.round(b.maxX), Math.round(b.maxY)]).toEqual([100, 0, 400, 500]);
  });
  it("ตัวแก้ไขย้ายด้วย transform + วาดสี่เหลี่ยมเพิ่ม · ข้ามเส้นขอบล้วน", () => {
    const svg = glyphToSvg({ ch: "ก", path: SQUARE, advance: 500 })
      .replace('<g id="glyph"', '<g id="glyph" transform="translate(10 0)"')
      .replace("</g>\n</svg>", '<rect x="0" y="870" width="50" height="50" fill="#000"/><path d="M0 0L10 10" fill="none" stroke="#000"/></g>\n</svg>');
    const back = svgToGlyph(svg);
    expect(back.count).toBe(2);
    expect(back.skippedStroke).toBe(1);
    const b = contourBounds(parsePathD(back.path))!;
    // ตัวเดิมเลื่อนขวา 10 · สี่เหลี่ยมใหม่ y_svg 870..920 → หน่วยฟอนต์ 0..50 ที่ x 10..60
    expect(Math.round(b.minX)).toBe(10);
    expect(Math.round(b.maxX)).toBe(410);
    expect(Math.round(b.minY)).toBe(0);
  });
  it("ตัวว่าง → SVG ไม่มีเส้น · อ่านกลับได้ path ว่าง", () => {
    const back = svgToGlyph(glyphToSvg({ ch: "ข", path: null, advance: null }));
    expect(back.path).toBe("");
    expect(back.count).toBe(0);
  });
});
