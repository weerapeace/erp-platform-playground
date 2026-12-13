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

import { floodSimilar, maskPercent } from "@/lib/avatar-cut";
describe("magic wand: similar colour (light line art)", () => {
  // 12×12 ผ้าคลุมขาวโปร่ง (alpha 140) · ลายลูกไม้สีทองอ่อน (235,215,150) เป็นวงรอบช่อง 3..8 · มงกุฎทองข้างใน · ไม่มีเส้นเข้มเลย
  function veil() {
    const w = 12, h = 12, px = new Uint8ClampedArray(w * h * 4);
    const set = (x: number, y: number, c: number[]) => px.set(c, (y * w + x) * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) set(x, y, [250, 248, 244, 140]);
    for (let i = 3; i <= 8; i++) { set(i, 3, [235, 215, 150, 255]); set(i, 8, [235, 215, 150, 255]); set(3, i, [235, 215, 150, 255]); set(8, i, [235, 215, 150, 255]); }
    for (let y = 4; y <= 7; y++) for (let x = 4; x <= 7; x++) set(x, y, [210, 160, 40, 255]);
    set(0, 0, [230, 210, 155, 255]);   // ทองอีกจุดที่ไม่ติดกัน
    return { px, w, h };
  }
  const count = (m: Uint8Array) => m.reduce((s, v) => s + v, 0);
  it("old outline mode leaks through light lines", () => {
    const { px, w, h } = veil();
    expect(count(floodRegion(px, w, h, 5, 5))).toBeGreaterThan(100);
  });
  it("similar colour stays inside: veil, lace and crown are separate", () => {
    const { px, w, h } = veil();
    expect(count(floodSimilar(px, w, h, 5, 5, { tol: 32 }))).toBe(16);   // มงกุฎ 4×4
    const lace = floodSimilar(px, w, h, 3, 3, { tol: 32 });
    expect(count(lace)).toBe(20); expect(lace[0]).toBe(0);   // วงลูกไม้ · จุดทองที่ไม่ติดกันไม่โดน
    const v = floodSimilar(px, w, h, 1, 1, { tol: 32 });
    expect(v[5 * w + 5]).toBe(0); expect(count(v)).toBe(144 - 36 - 1);
  });
  it("contiguous off selects every similar colour; alpha edge stops it", () => {
    const { px, w, h } = veil();
    const all = floodSimilar(px, w, h, 3, 3, { tol: 32, contiguous: false });
    expect(all[0]).toBe(1); expect(count(all)).toBe(21);
    expect(count(floodSimilar(px, w, h, 1, 1, { tol: 255, alphaTol: 20 }))).toBe(144 - 36 - 1);   // ความโปร่งต่าง = กั้น
    expect(count(floodSimilar(px, w, h, 5, 5, { tol: 0 }))).toBe(16);
  });
  it("maskPercent counts only solid pixels", () => {
    const px = new Uint8ClampedArray(16); px[3] = 255; px[7] = 255;
    expect(maskPercent(new Uint8Array([1, 0, 1, 1]), px)).toBe(50);
  });
});
