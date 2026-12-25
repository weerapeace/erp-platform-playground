import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { BULBS, KRATHONG, KR_X, KR_Y, NIGHT, TURN, nightAt } from "@/components/customer-gallery/mural-night";

describe("กลางวันสลับกลางคืนของฉากเปิด Good Goods", () => {
  it("สว่างจนครบวินาทีที่ตั้ง แล้วมืด ค้าง แล้วเช้า วนไป", () => {
    const at = (t: number) => nightAt(t, 8), day = 8 + TURN + NIGHT + TURN;
    expect([at(-1), at(0), at(7.9), at(8 + TURN), at(8 + TURN + NIGHT - 0.1), at(day), at(day + 7.9)]).toEqual([0, 0, 0, 1, 1, 0, 0]);
    expect(at(8 + TURN / 2)).toBeCloseTo(0.5); expect(at(8 + TURN + NIGHT + TURN / 2)).toBeCloseTo(0.5);
    expect(nightAt(19, 20)).toBe(0); expect(nightAt(20 + TURN, 20)).toBe(1);
  });
  it("กระทงอยู่บนน้ำตลอดทางที่ลอย · ดวงไฟอยู่ในภาพ", async () => {
    const { data, info } = await sharp("public/customer-gallery/good-goods/mask.webp").removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const wet = (x: number, y: number) => data[(Math.round(y) * info.width + Math.round(x)) * info.channels] > 128;
    const dry = KRATHONG.filter(([x, y]) => [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => !wet(x + a * (KR_X + 10), y + b * KR_Y))));
    expect(dry).toEqual([]);
    expect(BULBS.length).toBeGreaterThan(120);
    expect(BULBS.every(([x, y, p]) => x >= 0 && x <= 1125 && y >= 0 && y <= 2000 && p >= 0 && p < 1)).toBe(true);
  });
});
