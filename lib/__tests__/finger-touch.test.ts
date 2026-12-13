import { describe, expect, it } from "vitest";
import { FINGER_TOUCH, flingVelocity, inertiaFrames, pickAxis } from "@/lib/finger-touch";

describe("finger-touch (โหมดนิ้วในหน้าต่างดูแบบ iPhone)", () => {
  it("ลากแนวนอนเด่น + มีที่เลื่อนข้าง = เลื่อนข้าง · นอกนั้นเลื่อนขึ้นลง", () => {
    expect(pickAxis(30, 5, true, true)).toBe("x");
    expect(pickAxis(30, 5, false, true)).toBe("y");
    expect(pickAxis(5, 30, true, true)).toBe("y");
    expect(pickAxis(5, 30, true, false)).toBe("x");
    expect(pickAxis(5, 30, false, false)).toBeNull();
  });
  it("ความเร็วตอนปล่อย ทิศเดียวกับการลาก", () => {
    const s = [{ t: 0, x: 0, y: 0 }, { t: 50, x: 0, y: -100 }];
    const v = flingVelocity(s, 55);
    expect(v.vx).toBe(0);
    expect(v.vy).toBeCloseTo(-32, 5);
  });
  it("นิ่งก่อนปล่อย = ไม่ไหลต่อ · จุดเดียว = 0", () => {
    expect(flingVelocity([{ t: 0, x: 0, y: 0 }, { t: 20, x: 0, y: 50 }], 20 + FINGER_TOUCH.idleStopMs + 1)).toEqual({ vx: 0, vy: 0 });
    expect(flingVelocity([{ t: 0, x: 0, y: 0 }], 0)).toEqual({ vx: 0, vy: 0 });
  });
  it("แรงเฉื่อยหยุดเองภายในไม่กี่วินาที", () => {
    expect(inertiaFrames(0)).toBe(0);
    expect(inertiaFrames(60)).toBeGreaterThan(30);
    expect(inertiaFrames(60)).toBeLessThan(200);
  });
});
