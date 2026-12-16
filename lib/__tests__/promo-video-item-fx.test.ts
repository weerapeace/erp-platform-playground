import { describe, expect, it } from "vitest";
import { cleanItemFx, itemExitLen, itemExitPoseAt, itemExitStart, itemOutPose, resolveItemFx, setItemFx } from "@/lib/promo-video/item-fx";
import { reorder, snapTime, stepTime } from "@/lib/promo-video/timeline-math";
import type { ResolvedMotion } from "@/lib/promo-video/motions";

const m = (base: string, speed = 1, dir = "up"): ResolvedMotion => ({ base, speed, overshoot: 1, dir });

describe("promo-video ท่ารายชิ้น (item-fx)", () => {
  it("เวลาเริ่มออก: ไม่ตั้ง = จบก่อนจบฉาก · ตั้งแล้ว = ตามที่ตั้ง แต่ไม่เกินจบฉาก", () => {
    const len = itemExitLen(m("out_fade"));
    expect(itemExitStart({ motion: m("out_fade"), start: null }, 4)).toBeCloseTo(4 - len - 0.05);
    expect(itemExitStart({ motion: null, start: 1.2 }, 4)).toBe(1.2);
    expect(itemExitStart({ motion: null, start: 9 }, 4)).toBeCloseTo(3.95);
  });
  it("ก่อนถึงเวลาออก = วาดปกติ (null) · ออกจบ = มองไม่เห็น", () => {
    const ex = { motion: m("out_zoom"), start: 2 };
    expect(itemExitPoseAt(ex, 1.9, 4)).toBeNull();
    expect(itemExitPoseAt(ex, 2 + itemExitLen(ex.motion) + 0.1, 4)?.a).toBe(0);
    expect(itemExitPoseAt(null, 3, 4)).toBeNull();
  });
  it("ท่าออก: บินตามทิศ · ย่อหาย · ไม่รู้จัก = จาง", () => {
    expect(itemOutPose(m("out_fly", 1, "right"), 1).dx).toBeGreaterThan(0);
    expect(itemOutPose(m("out_fly", 1, "up"), 1).dy).toBeLessThan(0);
    expect(itemOutPose(m("out_shrink"), 1).s).toBe(0);
    expect(itemOutPose(m("อะไรก็ไม่รู้"), 0.5)).toEqual({ dx: 0, dy: 0, s: 1, a: 0.5, r: 0 });
  });
  it("resolveItemFx: ไม่ตั้ง = null ทั้งคู่ · ตั้งแค่เวลาออก = ออกแบบจาง", () => {
    const rIn = (k: string) => m(k); const rOut = (k: string) => m(k);
    expect(resolveItemFx(undefined, rIn, rOut)).toEqual({ fxIn: null, exit: null });
    expect(resolveItemFx({ out_at: 1.5 }, rIn, rOut).exit).toEqual({ motion: null, start: 1.5 });
    expect(resolveItemFx({ in: "slide" }, rIn, rOut)).toEqual({ fxIn: m("slide"), exit: null });
  });
  it("setItemFx: ล้างค่าว่าง · ลบชิ้นเดียวไม่กระทบชิ้นอื่น · ว่างหมด = undefined", () => {
    expect(cleanItemFx({ in: "", out_at: -1 })).toBeUndefined();
    const a = setItemFx(undefined, "s1", { out: "out_zoom", out_at: 1.234 });
    expect(a).toEqual({ s1: { out: "out_zoom", out_at: 1.23 } });
    const b = setItemFx(a, "s2", { in: "pop" });
    expect(Object.keys(b!)).toEqual(["s1", "s2"]);
    expect(setItemFx(b, "s1", undefined)).toEqual({ s2: { in: "pop" } });
    expect(setItemFx({ s2: { in: "pop" } }, "s2", {})).toBeUndefined();
  });
});

describe("promo-video แถบเวลา (timeline-math)", () => {
  it("snapTime: ดูดขอบหน้า/ขอบหลังเข้าจุดใกล้ · ไกลเกิน = ครึ่งวินาที หรือไม่ดูด", () => {
    expect(snapTime(1.03, 0.5, [1], 0.05)).toEqual({ start: 1, at: 1 });
    expect(snapTime(1.47, 0.5, [2], 0.05)).toEqual({ start: 1.5, at: 2 });
    expect(snapTime(2.48, 0.3, [], 0.05)).toEqual({ start: 2.5, at: 2.5 });
    expect(snapTime(2.3, 0.3, [5], 0.05)).toEqual({ start: 2.3, at: null });
    expect(snapTime(-0.02, 0.3, [0], 0.05).start).toBe(0);
  });
  it("reorder: ย้ายตำแหน่ง · ตำแหน่งผิด = ตัวเดิม", () => {
    expect(reorder(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(reorder(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    const l = ["a"]; expect(reorder(l, 0, 3)).toBe(l);
  });
  it("stepTime: ไม่ต่ำกว่า 0 ไม่เกินความยาว", () => {
    expect(stepTime(0.05, -0.1, 10)).toBe(0);
    expect(stepTime(9.95, 1, 10)).toBe(9.99);
    expect(stepTime(1, 0.1, 10)).toBe(1.1);
  });
});
