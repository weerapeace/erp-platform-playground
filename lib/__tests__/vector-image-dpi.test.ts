// PNG/JPG ที่ส่งออกต้องมี DPI ในไฟล์ (ไม่งั้นโปรแกรมอื่นเปิดเป็น 72 ppi = ภาพเล็ก/แตกเมื่อย่อลงขนาดจริง)
import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { jpgWithDpi, pngWithDpi } from "@/lib/vector-editor/image-dpi";
import { crc32 } from "@/lib/zip";

const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
function chunk(type: string, data: number[]): number[] {
  const td = [...type].map((c) => c.charCodeAt(0)).concat(data);
  return [...u32(data.length), ...td, ...u32(crc32(new Uint8Array(td)))];
}
/** PNG 1×1 จริง (ไม่มี pHYs) */
function tinyPng(): Uint8Array {
  const ihdr = [...u32(1), ...u32(1), 8, 6, 0, 0, 0];
  const idat = [...deflateSync(Buffer.from([0, 255, 0, 0, 255]))];
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk("IHDR", ihdr), ...chunk("IDAT", idat), ...chunk("IEND", [])]);
}
/** อ่าน DPI แบบเดียวกับ readImageDpi ของคลังรูป */
function pngDpi(b: Uint8Array): number | null {
  let p = 8;
  while (p + 12 <= b.length) {
    const len = ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
    const t = String.fromCharCode(...b.subarray(p + 4, p + 8));
    if (t === "pHYs") return b[p + 16] === 1 ? Math.round((((b[p + 8] << 24) | (b[p + 9] << 16) | (b[p + 10] << 8) | b[p + 11]) >>> 0) * 0.0254) : null;
    p += 12 + len;
  }
  return null;
}
const chunkTypes = (b: Uint8Array) => { const out: string[] = []; let p = 8; while (p + 12 <= b.length) { const len = ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0; out.push(String.fromCharCode(...b.subarray(p + 4, p + 8))); p += 12 + len; } return out; };

describe("DPI ในไฟล์ที่ส่งออก", () => {
  it("PNG: ใส่ pHYs หลัง IHDR · อ่านกลับได้ 300 · CRC ถูก", () => {
    const out = pngWithDpi(tinyPng(), 300);
    expect(pngDpi(tinyPng())).toBeNull();
    expect(pngDpi(out)).toBe(300);
    expect(chunkTypes(out)).toEqual(["IHDR", "pHYs", "IDAT", "IEND"]);
    const p = 33; expect((((out[p + 17] << 24) | (out[p + 18] << 16) | (out[p + 19] << 8) | out[p + 20]) >>> 0)).toBe(crc32(out.subarray(p + 4, p + 17)));
  });
  it("PNG ที่มี DPI แล้ว = แทนค่าเดิม ไม่ซ้อน 2 ก้อน", () => {
    const twice = pngWithDpi(pngWithDpi(tinyPng(), 150), 600);
    expect(chunkTypes(twice).filter((t) => t === "pHYs")).toHaveLength(1);
    expect(pngDpi(twice)).toBe(600);
  });
  it("ไม่ใช่ PNG / dpi ผิด = คืนไฟล์เดิม", () => {
    const junk = new Uint8Array([1, 2, 3]);
    expect(pngWithDpi(junk, 300)).toBe(junk);
    const png = tinyPng(); expect(pngWithDpi(png, 0)).toBe(png);
  });
  it("JPG: แก้ density ในหัว JFIF เป็นหน่วยนิ้ว", () => {
    const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
    const out = jpgWithDpi(jfif, 300);
    expect(out[13]).toBe(1);
    expect((out[14] << 8) | out[15]).toBe(300);
    expect((out[16] << 8) | out[17]).toBe(300);
    expect(jfif[13]).toBe(0);   // ไฟล์เดิมไม่ถูกแก้
  });
});
