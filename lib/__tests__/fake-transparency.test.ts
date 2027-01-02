import { describe, expect, it } from "vitest";
import { dropChecker } from "@/lib/fake-transparency";
import { LETTER_SHEET_KEY } from "@/lib/letter-sheet-prompt";
import { promptButton } from "@/lib/ai-prompt-mode";

const W = 120;
const make = (f: (x: number, y: number) => number[]) => { const d = new Uint8ClampedArray(W * W * 4); for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) d.set([...f(x, y), 255], (y * W + x) * 4); return d; };
const a = (d: Uint8ClampedArray, x: number, y: number) => d[(y * W + x) * 4 + 3];
describe("dropChecker", () => {
  it("ลบลายตารางปลอม เหลือตัวอักษร", () => {
    const d = make((x, y) => (x > 40 && x < 80 && y > 40 && y < 80 ? [180, 20, 30] : ((x >> 3) + (y >> 3)) % 2 ? [204, 204, 204] : [255, 255, 255]));
    expect(dropChecker(d, W, W)).toBe(true); expect(a(d, 5, 5)).toBe(0); expect(a(d, 60, 60)).toBe(255);
  });
  it("พื้นสีเดียวไม่แตะ", () => { const d = make(() => [255, 255, 255]); expect(dropChecker(d, W, W)).toBe(false); expect(a(d, 5, 5)).toBe(255); });
  it("พร้อมป์แผ่นตัวอักษรอยู่ในทะเบียน แบบคัดลอกอย่างเดียว", () => { expect(promptButton(LETTER_SHEET_KEY)?.copyOnly).toBe(true); });
});
