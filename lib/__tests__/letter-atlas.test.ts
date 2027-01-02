import { describe, expect, it } from "vitest";
import { separateGlyphs } from "@/lib/letter-atlas";
import { detectPieceMap } from "@/lib/vector-split";
import type { Glyph } from "@/lib/letter-set";

const W = 200, H = 100;
/** ขีดเอียง 2 ตัว กรอบซ้อนกัน (เหมือน W กับ X ตัวเอน) + ตัวตรงที่ไม่ซ้อนใคร */
function sheet() {
  const m = new Uint8Array(W * H), put = (x: number, y: number) => { m[y * W + x] = 1; };
  for (let y = 10; y < 60; y++) for (let k = 0; k < 8; k++) { put(10 + (60 - y) + k, y); put(30 + (60 - y) + k, y); put(150 + k, y); }
  return m;
}
const box = (c: string, p: { x: number; y: number; w: number; h: number }): Glyph => [c, p.x, p.y, p.w, p.h, p.y + p.h];
describe("separateGlyphs", () => {
  it("กรอบซ้อนกัน → ทิ้งเศษของตัวข้าง ๆ เก็บตัวเองครบ · ตัวที่ไม่ซ้อนอยู่ที่เดิม", () => {
    const m = sheet(), { pieces, map } = detectPieceMap(m, W, H, { gap: 3, minFrac: 0.0008 });
    expect(pieces).toHaveLength(3);
    const g = [...pieces].sort((a, b) => a.x - b.x).map((p, i) => box("WXI"[i], p)), r = separateGlyphs(g, pieces, map, W, H);
    expect(r.copies).toHaveLength(2); expect(r.g[2]).toEqual(g[2]); expect(r.h).toBeGreaterThan(H);
    r.copies.forEach((c) => {
      let kept = 0; const [x, y, w, h] = c.from;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (m[(y + j) * W + x + i] && !c.drop[j * w + i]) kept++;
      expect(kept).toBe(50 * 8);
    });
    r.g.forEach((q, i) => { expect(q[5] - q[2]).toBe(g[i][5] - g[i][2]); expect(q[1] + q[3]).toBeLessThanOrEqual(W); expect(q[2] + q[4]).toBeLessThanOrEqual(r.h); });
  });
  it("ก้อนที่สองตัวแตะกัน (ผ่าครึ่ง) ไม่ถูกทิ้ง", () => {
    const m = new Uint8Array(W * H); for (let y = 10; y < 50; y++) for (let x = 10; x < 90; x++) m[y * W + x] = 1;
    const { pieces, map } = detectPieceMap(m, W, H, { gap: 3, minFrac: 0.0008 }), g: Glyph[] = [["A", 10, 10, 40, 40, 50], ["B", 50, 10, 40, 40, 50]];
    expect(separateGlyphs(g, pieces, map, W, H)).toEqual({ g, copies: [], h: H });
  });
});
