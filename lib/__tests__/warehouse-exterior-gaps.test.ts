import { describe, it, expect } from "vitest";
import { perimeterGaps, solidSpans, drawBuildingExterior, type ExtOut } from "../../components/warehouse-3d/exterior";
import { WALL_T, type WhFloorPart, type WhBuilding, type WhFloor } from "../warehouse-layout";

const gap = (id: string, x: number, y: number, w: number, d: number): WhFloorPart => ({ id, floor_id: "f1", kind: "gap", label: "", pos_x: x, pos_y: y, width: w, depth: d });

describe("ตึกด้านนอกเปิดโล่งตามผนังที่ลบในหน้าชั้น (เจ้าของขอ 2026-12-10)", () => {
  it("ช่องโล่งรอบตึก → ด้าน + ช่วง (รวมช่วงที่ต่อกัน)", () => {
    const g = perimeterGaps([gap("a", -WALL_T, 1.5, WALL_T, 4), gap("b", -WALL_T, 5.5, WALL_T, 2), gap("c", 2, 20, 3, WALL_T)], 10.5, 20);
    expect(g.w).toEqual([[1.5, 7.5]]);
    expect(g.s).toEqual([[2, 5]]);
    expect(g.n).toEqual([]);
  });
  it("ช่วงผนังทึบ = ทั้งด้านหักช่องโล่ง", () => {
    expect(solidSpans(20, [[1.5, 7.5]])).toEqual([[0, 1.5], [7.5, 20]]);
    expect(solidSpans(20, [[0, 20]])).toEqual([]);
    expect(solidSpans(10, [])).toEqual([[0, 10]]);
  });
  const b = { id: "b1", name: "NCM", pos_x: 0, pos_y: 0, width: 10, depth: 8 } as WhBuilding;
  const floors = [{ id: "f1" }, { id: "f2" }] as WhFloor[];
  const run = (parts: WhFloorPart[]) => {
    const out: ExtOut = { boxes: [], plates: [], labels: [], prisms: [] };
    drawBuildingExterior(b, floors, (fid) => (fid === "f1" ? parts : []), { floorH: 3, sel: false, editable: false, night: false, lit: new Set() }, out);
    return out.boxes.filter((x) => x.pick === "bf:f1");
  };
  it("ชั้นที่ไม่ได้ลบผนัง = ก้อนผนังทึบเต็มชั้นแบบเดิม", () => {
    expect(run([]).some((x) => x.w === 10 && x.d === 8 && x.h === 3)).toBe(true);
  });
  it("ลบผนังด้านหน้าทั้งเส้น = ไม่มีผนังด้านนั้น แต่พื้น/เพดานยังอยู่", () => {
    const bx = run([gap("s", 0, 8, 10, WALL_T)]);
    expect(bx.some((x) => x.w === 10 && x.d === 8 && x.h === 3)).toBe(false);   // ไม่ใช่ก้อนทึบแล้ว
    expect(bx.some((x) => x.z === 0 && x.h === 0.12 && x.w === 10)).toBe(true);   // พื้นชั้น
    expect(bx.some((x) => x.y >= 8 - WALL_T - 1e-6 && x.y < 8 && x.h === 3 && x.w > 1)).toBe(false);   // ผนังหน้าหาย
    expect(bx.filter((x) => x.h === 3).length).toBe(3);   // เหลือผนัง 3 ด้าน
  });
});
