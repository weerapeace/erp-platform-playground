import { describe, it, expect } from "vitest";
import { edgeColor, frameLayout, inpaint, contentBox, maskBounds, snapCenter, toHex, fromHex, aspectValue, editedFileName } from "../image-edit";

function img(w: number, h: number, c: [number, number, number]) {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; }
  return d;
}
const set = (d: Uint8ClampedArray, w: number, x: number, y: number, c: [number, number, number]) => { const p = (y * w + x) * 4; d[p] = c[0]; d[p + 1] = c[1]; d[p + 2] = c[2]; };

describe("image-edit", () => {
  it("edgeColor ใช้ค่ากลางของขอบ ไม่สนสินค้าตรงกลาง", () => {
    const d = img(20, 20, [232, 230, 225]);
    for (let y = 5; y < 15; y++) for (let x = 5; x < 15; x++) set(d, 20, x, y, [80, 80, 50]);
    set(d, 20, 0, 0, [0, 0, 0]);   // จุดเงาที่มุม
    expect(toHex(edgeColor(d, 20, 20))).toBe("#e8e6e1");
  });

  it("hex ไป-กลับ", () => { expect(toHex(fromHex("#1a2b3c"))).toBe("#1a2b3c"); expect(fromHex("xx")).toEqual([255, 255, 255]); });

  it("frameLayout: ตามรูปเดิม ซูม 1 = พอดีรูป", () => {
    const f = frameLayout({ imgW: 2000, imgH: 1000, aspect: 2, zoom: 1, ox: 0, oy: 0 });
    expect([f.frameW, f.frameH, f.drawX, f.drawY]).toEqual([2000, 1000, 0, 0]);
    expect([f.outW, f.outH]).toEqual([2000, 1000]);
  });

  it("frameLayout: 1:1 กับรูปแนวนอน = เติมบนล่าง", () => {
    const f = frameLayout({ imgW: 2000, imgH: 1000, aspect: 1, zoom: 1, ox: 0, oy: 0 });
    expect([f.frameW, f.frameH, f.drawY]).toEqual([2000, 2000, 500]);
  });

  it("frameLayout: ซูมออก = ขอบเกินรูป · ขยับ = เลื่อนรูป · ไม่เกิน maxSide", () => {
    const f = frameLayout({ imgW: 1000, imgH: 1000, aspect: 1, zoom: 0.8, ox: 50, oy: -20 });
    expect(f.drawW).toBe(800); expect(f.drawX).toBe(150); expect(f.drawY).toBe(80);
    const big = frameLayout({ imgW: 3000, imgH: 3000, aspect: 1, zoom: 2, ox: 0, oy: 0 });
    expect(big.outW).toBe(2400);
  });

  it("aspectValue", () => { expect(aspectValue("4:5", 10, 10)).toBe(0.8); expect(aspectValue("orig", 30, 10)).toBe(3); });

  it("snapCenter", () => { expect(snapCenter(3, 5)).toBe(0); expect(snapCenter(-8, 5)).toBe(-8); });

  it("inpaint ลบเส้นเชือกบนพื้นเรียบจนกลืนกับพื้น", () => {
    const w = 30, h = 30, bg: [number, number, number] = [232, 230, 225];
    const d = img(w, h, bg), mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) { set(d, w, 15, y, [200, 198, 195]); mask[y * w + 15] = 1; }
    const n = inpaint(d, w, h, mask);
    expect(n).toBe(30);
    for (let y = 0; y < h; y++) { const p = (y * w + 15) * 4; expect(Math.abs(d[p] - 232)).toBeLessThanOrEqual(1); }
  });

  it("inpaint ไม่แตะพิกเซลนอก mask และไม่ค้างเมื่อระบายทั้งรูป", () => {
    const d = img(4, 4, [10, 20, 30]); const before = d.slice();
    expect(inpaint(d, 4, 4, new Uint8Array(16))).toBe(0); expect(d).toEqual(before);
    expect(inpaint(d, 4, 4, new Uint8Array(16).fill(1))).toBe(16);
  });

  it("maskBounds + contentBox", () => {
    const m = new Uint8Array(100); m[3 * 10 + 4] = 1; m[6 * 10 + 7] = 1;
    expect(maskBounds(m, 10, 10, 1)).toEqual({ x: 3, y: 2, w: 6, h: 6 });
    expect(maskBounds(new Uint8Array(100), 10, 10)).toBeNull();
    const d = img(10, 10, [255, 255, 255]); set(d, 10, 2, 3, [0, 0, 0]); set(d, 10, 5, 8, [0, 0, 0]);
    expect(contentBox(d, 10, 10, [255, 255, 255])).toEqual({ x: 2, y: 3, w: 4, h: 6 });
  });

  it("editedFileName", () => { expect(editedFileName("3M2A1228.JPG", "image/jpeg")).toBe("3M2A1228.jpg"); expect(editedFileName("a.png", "image/png")).toBe("a.png"); });
});
