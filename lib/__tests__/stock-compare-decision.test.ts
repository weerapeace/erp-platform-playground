import { describe, it, expect } from "vitest";
import { recommendDecision, canAutoStop, pctSame, isSkipped, isDecision } from "../stock-compare-decision";

describe("คำตัดสินรหัสที่ไม่พบ SKU (เทียบโปรแกรมเดิม)", () => {
  it("แนะนำ: อยู่บนร้าน / มีขาย / มียอด = ยังใช้ · ไม่มีอะไรเลย = น่าจะเลิก", () => {
    expect(recommendDecision(0, { shops: ["Shopee"], open: true, sold_30: 0 })).toBe("use");
    expect(recommendDecision(0, { shops: [], open: false, sold_30: 2 })).toBe("use");
    expect(recommendDecision(3, { shops: [], open: false, sold_30: 0 })).toBe("use");
    expect(recommendDecision(0, { shops: [], open: false, sold_30: 0 })).toBe("stop");
  });

  it("ตั้งเลิกขายทีละชุดได้เฉพาะ ยอด 0 + ไม่อยู่บนร้าน + ไม่มีขาย + ยังไม่ตัดสิน/ไว้ก่อน", () => {
    expect(canAutoStop({ ext: 0, shops: [], sold_30: 0 })).toBe(true);
    expect(canAutoStop({ ext: 0, shops: [], sold_30: 0, decision: "later" })).toBe(true);
    expect(canAutoStop({ ext: 0, shops: [], sold_30: 0, decision: "use" })).toBe(false);
    expect(canAutoStop({ ext: 0, shops: [], sold_30: 0, decision: "stop" })).toBe(false);
    expect(canAutoStop({ ext: 1, shops: [], sold_30: 0 })).toBe(false);
    expect(canAutoStop({ ext: 0, shops: ["Lazada"], sold_30: 0 })).toBe(false);
    expect(canAutoStop({ ext: 0, shops: [], sold_30: 1 })).toBe(false);
  });

  it("% ตรง ไม่นับตัวที่ตัดออก (เลิกขาย/ไม่ใช่สินค้า)", () => {
    expect(pctSame(3703, 7962, 0)).toBe(46.5);
    expect(pctSame(3703, 7962, 1962)).toBe(61.7);
    expect(pctSame(0, 5, 5)).toBe(0);
  });

  it("ตัดออก = stop/non เท่านั้น · ตรวจค่าคำตัดสิน", () => {
    expect(isSkipped("stop")).toBe(true);
    expect(isSkipped("non")).toBe(true);
    expect(isSkipped("later")).toBe(false);
    expect(isSkipped(null)).toBe(false);
    expect(isDecision("use")).toBe(true);
    expect(isDecision("delete")).toBe(false);
  });
});
