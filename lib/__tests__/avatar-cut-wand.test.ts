import { describe, it, expect } from "vitest";
import { outlineMask, dilateMask, floodRegion, combineMask } from "@/lib/avatar-cut";

// ภาพ 10×10 สีขาว มีกรอบเส้นดำล้อมช่อง x2..7,y2..7 (เส้นอยู่ที่ 2 และ 7)
function img(gap = false) {
  const w = 10, h = 10, px = new Uint8ClampedArray(w * h * 4).fill(255);
  const dark = (x: number, y: number) => { const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = 10; };
  for (let i = 2; i <= 7; i++) { dark(i, 2); dark(i, 7); dark(2, i); dark(7, i); }
  if (gap) { const i = (2 * w + 5) * 4; px[i] = px[i + 1] = px[i + 2] = 255; }   // รอยขาดบนเส้นบน
  return { px, w, h };
}
const count = (m: Uint8Array) => m.reduce((s, v) => s + v, 0);

describe("magic wand", () => {
  it("outlineMask marks dark and transparent pixels", () => {
    const { px, w, h } = img();
    px[3] = 0;   // จุด (0,0) โปร่ง
    const m = outlineMask(px, w, h, 90);
    expect(m[0]).toBe(1); expect(m[2 * w + 2]).toBe(1); expect(m[5 * w + 5]).toBe(0);
  });
  it("dilateMask grows by r", () => {
    const m = new Uint8Array(25); m[12] = 1;
    expect(count(dilateMask(m, 5, 5, 1))).toBe(9);
    expect(count(dilateMask(m, 5, 5, 0))).toBe(1);
  });
  it("floodRegion stays inside the outline", () => {
    const { px, w, h } = img();
    const r = floodRegion(px, w, h, 5, 5);
    expect(count(r)).toBe(16);   // ช่องใน 4×4
    expect(r[0]).toBe(0);
    expect(count(floodRegion(px, w, h, 2, 2))).toBe(0);   // คลิกโดนเส้น
  });
  it("closeGaps stops a leak through a broken line and refills up to the line", () => {
    const { px, w, h } = img(true);
    expect(count(floodRegion(px, w, h, 5, 5))).toBeGreaterThan(16);   // รั่วออกไป
    const r = floodRegion(px, w, h, 5, 5, { closeGaps: 1 });
    expect(r[0]).toBe(0);
    expect(r[3 * w + 3]).toBe(1); expect(r[6 * w + 6]).toBe(1);   // ชิดเส้นจริง
    expect(count(r)).toBeLessThanOrEqual(17);
  });
  it("combineMask add/sub/set", () => {
    const a = new Uint8Array([1, 1, 0, 0]), b = new Uint8Array([0, 1, 1, 0]);
    expect([...combineMask(a, b, "add")]).toEqual([1, 1, 1, 0]);
    expect([...combineMask(a, b, "sub")]).toEqual([1, 0, 0, 0]);
    expect([...combineMask(a, b, "set")]).toEqual([0, 1, 1, 0]);
    expect([...combineMask(null, b, "add")]).toEqual([0, 1, 1, 0]);
  });
});
