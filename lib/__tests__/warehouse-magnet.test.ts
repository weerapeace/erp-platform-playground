import { describe, it, expect } from "vitest";
import { magnetSnap, canPlace } from "@/lib/warehouse-layout";

const rack = (x: number, y: number, w = 1.4, d = 0.6) => ({ id: `r${x}-${y}`, pos_x: x, pos_y: y, width: w, depth: d });

describe("magnetSnap — วางชิ้นชิดกันได้", () => {
  it("ชั้นกว้าง 1.4 ม. บนตาราง 0.5: ลากเข้าใกล้ = ชิดสนิท ไม่เหลือช่อง", () => {
    const a = rack(1, 2);
    const p = magnetSnap({ x: 2.55, y: 2.1, w: 1.4, d: 0.6 }, [a], 20, 10, 0.5, 0.3);
    expect(p).toEqual({ x: 2.4, y: 2 });   // ขอบซ้ายชิดขอบขวาของ a · แนวหน้าตรงกัน
    expect(canPlace({ pos_x: p.x, pos_y: p.y, width: 1.4, depth: 0.6 }, [a], 20, 10)).toBe(true);
  });
  it("ชิดด้านหลัง/หน้า (แกนลึก) ได้", () => {
    const a = rack(1, 2);
    expect(magnetSnap({ x: 1.05, y: 2.75, w: 1.4, d: 0.6 }, [a], 20, 10, 0.5, 0.3)).toEqual({ x: 1, y: 2.6 });
  });
  it("ชิดผนังพื้น", () => {
    expect(magnetSnap({ x: 18.45, y: 0.2, w: 1.4, d: 0.6 }, [], 20, 10, 0.5, 0.3)).toEqual({ x: 18.6, y: 0 });
  });
  it("ไกลจากทุกอย่าง = ปัดตามตารางเหมือนเดิม", () => {
    expect(magnetSnap({ x: 6.8, y: 5.3, w: 1.4, d: 0.6 }, [rack(1, 2)], 20, 10, 0.5, 0.3)).toEqual({ x: 7, y: 5.5 });
  });
  it("ชิ้นที่อยู่คนละแถว (ไกลในอีกแกน) ไม่ดูด", () => {
    expect(magnetSnap({ x: 2.5, y: 6, w: 1.4, d: 0.6 }, [rack(1, 2)], 20, 10, 0.5, 0.3)).toEqual({ x: 2.5, y: 6 });
  });
});
