import { describe, expect, it } from "vitest";
import { makeTour } from "@/components/customer-gallery/mural-tour";
describe("เส้นทางชมวิวฉากเปิด", () => {
  for (const [name, spots, max] of [["คอม", [{ y: 899 }, { y: 884 }, { y: 134 }], 1297], ["มือถือ", [{ y: 522 }, { x: 176, y: 260 }, { y: 299 }], 920]] as const) it(`${name}: เริ่มที่จุดแรก เห็นครบบนสุดถึงล่างสุด ไม่กระโดด วนต่อเนื่อง`, () => {
    const tour = makeTour(spots, max, 80), p = Array.from({ length: 1601 }, (_, i) => tour.at(i / 20));
    expect(p[0].y).toBe(spots[0].y); expect(p[1600].y).toBeCloseTo(p[0].y, 0);
    expect(Math.min(...p.map((q) => q.y))).toBeLessThan(1); expect(Math.max(...p.map((q) => q.y))).toBeGreaterThan(max - 1);
    for (let i = 1; i < p.length; i++) { expect(Math.abs(p[i].y - p[i - 1].y)).toBeLessThan(5); expect(Math.abs(p[i].x - p[i - 1].x)).toBeLessThan(5); }
    expect(p.filter((q) => q.y === spots[0].y).length / 20).toBeGreaterThan(3.5);
  });
  it("จอสูงเท่าภาพ = อยู่นิ่ง ไม่พัง", () => { expect(makeTour([{ y: 500 }], 0, 80).at(33)).toEqual({ x: 0, y: 0 }); expect(makeTour([], 0, 80).at(3)).toEqual({ x: 0, y: 0 }); });
});
