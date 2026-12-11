import { describe, it, expect } from "vitest";
import { binSlotCm, boxOverSlot } from "@/lib/warehouse-layout";

// ขนาดช่องชั้นวาง + เตือนกล่องใหญ่เกินช่อง (ขนาดกล่อง ข้อเสนอ 3 · 2026-12-11)
describe("binSlotCm / boxOverSlot", () => {
  const rack = { width: 3, depth: 1, bins: 3, levels: 4, level_heights: [0.45, 0.45, 0.45, 0.45] };
  it("ช่อง = ความยาวชั้น / จำนวนช่อง · ลึก = ด้านสั้น · สูง = ความสูงระดับหักแผ่นชั้น", () => {
    expect(binSlotCm(rack, 1)).toEqual({ w: 100, d: 100, h: 42 });
  });
  it("ชั้นวางหันข้าง (ลึกยาวกว่ากว้าง) ใช้ด้านยาวแบ่งช่อง", () => {
    expect(binSlotCm({ ...rack, width: 1, depth: 3 }, 1)).toEqual({ w: 100, d: 100, h: 42 });
  });
  it("บอกด้านที่เกิน · นับความสูงที่กล่องอื่นในช่องใช้ไปแล้ว", () => {
    const slot = { w: 100, d: 60, h: 42 };
    expect(boxOverSlot({ w_cm: 40, d_cm: 30, h_cm: 25 }, slot)).toEqual([]);
    expect(boxOverSlot({ w_cm: 80, d_cm: 60, h_cm: 50 }, slot)).toEqual(["h"]);
    expect(boxOverSlot({ w_cm: 40, d_cm: 70, h_cm: 25 }, slot, 20)).toEqual(["d", "h"]);
  });
});
