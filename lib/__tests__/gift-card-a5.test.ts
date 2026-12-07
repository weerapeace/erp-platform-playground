import { describe, expect, it } from "vitest";
import { a5x4Fit, planA5Slots } from "@/lib/gift-card-design";

describe("A5 แผ่นละ 4 ใบ — เติมช่องว่าง", () => {
  it("เลือก 4 ใบพอดี = ไม่เติม", () => {
    expect(planA5Slots([1, 2, 3, 4], [9], ["ขอบคุณ"]).map((s) => s.kind)).toEqual(["picked", "picked", "picked", "picked"]);
  });
  it("เลือก 1 ใบ = เติมการ์ดวันนี้ก่อน แล้วข้อความสำเร็จรูป", () => {
    const s = planA5Slots(["a"], ["x"], ["ขอบคุณ", "รักนะ"]);
    expect(s).toEqual([{ kind: "picked", card: "a" }, { kind: "extra", card: "x" }, { kind: "preset", text: "ขอบคุณ" }, { kind: "preset", text: "รักนะ" }]);
  });
  it("ไม่มีตัวเติม = ช่องว่าง · ข้อความสำเร็จรูปวนซ้ำได้", () => {
    expect(planA5Slots(["a", "b"], [], []).map((s) => s.kind)).toEqual(["picked", "picked", "empty", "empty"]);
    expect(planA5Slots(["a"], [], ["ขอบคุณ"]).filter((s) => s.kind === "preset")).toHaveLength(3);
  });
  it("เลือก 5 ใบ = 2 แผ่น เติม 3 ช่อง", () => {
    expect(planA5Slots([1, 2, 3, 4, 5], [], ["x"])).toHaveLength(8);
  });
});

describe("ย่อการ์ดลงช่อง", () => {
  it("การ์ด A6 แนวนอน 148×105 = หมุนแล้วใหญ่กว่า", () => {
    const f = a5x4Fit(148, 105);
    expect(f.rotate).toBe(true);
    expect(f.scale).toBeCloseTo(69 / 105, 3);
    expect(f.left).toBeGreaterThanOrEqual(0);
    expect(f.top).toBeGreaterThanOrEqual(0);
  });
  it("การ์ดเล็กกว่าช่อง = ไม่ย่อ ไม่หมุน อยู่กลาง", () => {
    expect(a5x4Fit(60, 90)).toEqual({ scale: 1, left: 4.5, top: 5, rotate: false });
  });
});
