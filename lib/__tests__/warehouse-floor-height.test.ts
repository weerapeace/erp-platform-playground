import { describe, it, expect } from "vitest";
import { cleanFloor, floorBases, floorHeight, fitFloorHeights, partsOnFloor, stairHoles, stairHoleRects, stairFlights, type WhLayoutTree } from "@/lib/warehouse-layout";
import { siteModel, floorModel } from "@/components/warehouse-3d/models";

const fl = (id: string, b: string, sort: number, height_m?: number | null) => ({ id, building_id: b, name: id, sort, height_m });
const stair = { id: "s", floor_id: "a1", kind: "stairs", label: "", pos_x: 1, pos_y: 1, width: 1, depth: 4 };
const tree = (h?: number | null) => ({
  sites: [{ id: "x", name: "x", grid_w: 40, grid_d: 28 }],
  buildings: [{ id: "A", site_id: "x", code: "A", name: "A", pos_x: 1, pos_y: 1, width: 8, depth: 10, sort: 0, style: null }],
  floors: [fl("a1", "A", 0, h), fl("a2", "A", 1, h)], racks: [], zones: [], parts: [stair], items: [],
}) as unknown as WhLayoutTree;
const o = { editable: false, stockZones: [], zoneFilter: null } as never;

describe("ความสูงแยกชั้น", () => {
  it("ไม่ตั้ง = 3 ม. · ตั้งแล้วซ้อนตามจริง", () => {
    expect(floorHeight({})).toBe(3);
    expect(floorHeight({ height_m: null })).toBe(3);
    expect(floorBases([{ height_m: 4.5 }, { height_m: 4.5 }])).toEqual([0, 4.5, 9]);
    expect(floorBases([{}, {}, {}])[3]).toBe(9);
  });
  it("ค่าที่บันทึก: ว่าง = null · เกินช่วงถูกบีบ", () => {
    expect(cleanFloor({ name: "1F", sort: 0 }).height_m).toBeNull();
    expect(cleanFloor({ name: "1F", sort: 0, height_m: 99 }).height_m).toBe(8);
    expect(cleanFloor({ name: "1F", sort: 0, height_m: 4.5 }).height_m).toBe(4.5);
  });
  it("ปรับให้เสมอ: 2 ชั้นให้รวม 9 ม. · ปัดเศษแล้วยังรวมพอดี · เกินช่วง = ทำไม่ได้", () => {
    expect(fitFloorHeights([{ id: "a" }, { id: "b" }], 2, 9)).toEqual({ a: 4.5, b: 4.5 });
    const r = fitFloorHeights([{ id: "a" }, { id: "b" }, { id: "c" }], 3, 10)!;
    expect(Math.round(Object.values(r).reduce((x, y) => x + y, 0) * 100)).toBe(1000);
    expect(fitFloorHeights([{ id: "a" }], 1, 9)).toBeNull();
  });
  it("บันไดและช่องพื้นชั้นบนคิดตามความสูงชั้นล่าง", () => {
    const p = partsOnFloor(tree(4.5), "a1")[0];
    expect(stairFlights(p).flights[0].z1).toBe(4.5);
    expect(stairHoles(tree(4.5), "a2")[0].depth).toBeCloseTo(stairHoleRects(stair as never, 4.5)[0].depth);
    expect(stairHoles(tree(4.5), "a2")[0].depth).toBeLessThan(stairHoles(tree(), "a2")[0].depth);
    // ตั้งแล้วกลับค่าเริ่มต้น = ค่าที่ติดไปกับบันไดไม่ค้าง
    const back = { ...tree(), parts: [{ ...stair, rise: 4.5 }] } as unknown as WhLayoutTree;
    expect(partsOnFloor(back, "a1")[0].rise).toBeUndefined();
  });
  it("ภาพ 3D: ตึกสูงขึ้น · ผนังเต็มสูงตาม · ชั้นที่ไม่ตั้งเหมือนเดิม", () => {
    expect(siteModel(tree(4.5), "x", o).area.h - siteModel(tree(), "x", o).area.h).toBeCloseTo(3);
    const wall = (h?: number) => floorModel(tree(h), "a1", { editable: false, stockZones: [], zoneFilter: null, fullWalls: true } as never).area.h;
    expect(wall(4.5)).toBeCloseTo(4.3);
    expect(wall()).toBeCloseTo(2.8);
  });
});
