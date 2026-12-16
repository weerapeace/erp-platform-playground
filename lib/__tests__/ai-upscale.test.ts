import { describe, expect, it } from "vitest";
import { maxUpscale, planTiles } from "@/lib/ai-upscale";

describe("ai-upscale (ขยายรูปด้วย AI)", () => {
  it("maxUpscale ไม่ให้รูปที่ได้เกิน 8192px", () => {
    expect(maxUpscale(1000, 800)).toBe(4);
    expect(maxUpscale(3000, 2000)).toBe(2);
    expect(maxUpscale(5000, 100)).toBe(1);
  });
  it("planTiles ครอบทั้งรูปพอดี ไม่ซ้อน · ขอบเผื่อไม่เกินรูป", () => {
    const W = 600, H = 300, tiles = planTiles(W, H, 256, 12);
    expect(tiles.length).toBe(3 * 2);
    expect(tiles.reduce((s, t) => s + t.w * t.h, 0)).toBe(W * H);
    for (const t of tiles) {
      expect(t.px).toBeGreaterThanOrEqual(0); expect(t.py).toBeGreaterThanOrEqual(0);
      expect(t.px + t.pw).toBeLessThanOrEqual(W); expect(t.py + t.ph).toBeLessThanOrEqual(H);
      expect(t.px).toBeLessThanOrEqual(t.x); expect(t.px + t.pw).toBeGreaterThanOrEqual(t.x + t.w);
    }
    expect(tiles[1]).toMatchObject({ x: 256, px: 244, w: 256, pw: 280 });
  });
});
