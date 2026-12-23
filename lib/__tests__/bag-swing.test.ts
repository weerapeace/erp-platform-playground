import { describe, expect, it } from "vitest";
import { SWING_H, cleanWeight, newSwing, swingDrop, swingGrab, swingLow, swingShow, swingStep, swingTo, type Swing, type SwingEnv } from "@/lib/bag-swing";

const rim = [-1.3, -SWING_H, 1.3, -SWING_H, -1, -1.1, 1, -1.1, 0, 0];
const env = (weight = 4): SwingEnv => ({ weight, halfW: 5, top: 6.5, rim });
const run = (s: Swing, sec: number, e = env(), each?: (s: Swing) => void) => { for (let t = 0; t < sec; t += 1 / 60) { swingStep(s, 1 / 60, e); each?.(s); } };

describe("bag-swing", () => {
  it("ไม่จับ = นิ่ง ไม่ต้องวาดใหม่", () => { const s = newSwing(); expect(swingStep(s, 0.016, env())).toBe(false); expect(s).toEqual(newSwing()); });
  it("ลากไปขวา: ก้นกระเป๋าตามหลัง แล้วนิ่งห้อยตรงใต้มือ", () => {
    const s = newSwing(); swingGrab(s); swingTo(s, 2, 5, env()); run(s, 0.15);
    expect(s.a).toBeLessThan(-0.1);
    run(s, 9); expect(s.x).toBeCloseTo(2, 1); expect(Math.abs(s.a)).toBeLessThan(0.05);
  });
  it("ปล่อยเบา ๆ = วางกลับที่เดิม ตั้งตรง", () => {
    const s = newSwing(); swingGrab(s); swingTo(s, 2, 5, env()); run(s, 3); swingDrop(s);
    expect(s.mode).toBe("home"); run(s, 8); expect(s).toEqual(newSwing());
  });
  it("เหวี่ยงแล้วปล่อย = โยน · ไม่จมพื้น ไม่หลุดจอ แล้วกลับมาตั้งเอง ทุกน้ำหนัก", () => {
    for (const w of [1, 4, 10]) for (const x of [-4.5, 4.5]) {
      const s = newSwing(), e = env(w); swingGrab(s); swingTo(s, -x, 5, e); run(s, 1, e); swingTo(s, x, 6, e); run(s, 0.14, e); swingDrop(s);
      expect(s.mode).toBe("fly"); let up = 0;
      run(s, 14, e, (q) => { up = Math.max(up, q.y); expect(swingLow(q, rim)).toBeGreaterThan(-1e-6); expect(Math.abs(q.x)).toBeLessThan(5.01); expect(Object.values(q).every((v) => typeof v === "string" || Number.isFinite(v))).toBe(true); });
      expect(up).toBeGreaterThan(SWING_H + 0.5); expect(up).toBeLessThan(e.top + 0.3); expect(s.mode).toBe("rest");
    }
  });
  it("คว้ากลางอากาศได้", () => { const s = newSwing(); Object.assign(s, { mode: "fly", y: 6, a: 7, w: 5 }); swingGrab(s); expect(Math.abs(s.a)).toBeLessThan(Math.PI + 0.01); expect(s.mode).toBe("hold"); });
  it("เบาแกว่งไวกว่าหนัก", () => {
    const n = (w: number) => { const s = newSwing(), e = env(w); swingGrab(s); swingTo(s, 0, 6, e); run(s, 3, e); s.a = 0.6; s.w = 0; let c = 0, p = s.a; run(s, 6, e, (q) => { if (q.a * p < 0) c++; p = q.a; }); return c; };
    expect(n(1)).toBeGreaterThan(n(10));
  });
  it("แกว่งโชว์: แกว่งสองฝั่ง · ปิดแล้วกลับที่", () => {
    const s = newSwing(); swingShow(s, true); let lo = 0, hi = 0; run(s, 6, env(), (q) => { lo = Math.min(lo, q.x); hi = Math.max(hi, q.x); });
    expect(lo).toBeLessThan(-0.8); expect(hi).toBeGreaterThan(0.8); swingShow(s, false); run(s, 8); expect(s.mode).toBe("rest");
  });
  it("น้ำหนักที่จำไว้เพี้ยน = ค่าเริ่ม 4", () => { expect(cleanWeight(null)).toBe(4); expect(cleanWeight("x")).toBe(4); expect(cleanWeight(99)).toBe(10); expect(cleanWeight("7")).toBe(7); });
});
