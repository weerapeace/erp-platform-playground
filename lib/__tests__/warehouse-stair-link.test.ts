import { describe, expect, it } from "vitest";
import { floorNeighbor, stairHoles, upperStairClash, stairTopEdge, type WhLayoutTree } from "@/lib/warehouse-layout";
import { floorModel, parsePick } from "@/components/warehouse-3d/models";

const tree: WhLayoutTree = {
  sites: [{ id: "s", name: "S", sort: 0, grid_w: 40, grid_d: 28 }],
  buildings: [{ id: "b", site_id: "s", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 12, depth: 8, sort: 0 } as never],
  floors: [{ id: "f2", building_id: "b", name: "2F", sort: 1 }, { id: "f1", building_id: "b", name: "1F", sort: 0 }, { id: "g", building_id: "other", name: "X", sort: 0 }],
  racks: [{ id: "r", floor_id: "f2", code: "R-01", pos_x: 10, pos_y: 1, width: 1, depth: 1, levels: 3, bins: 2 } as never],
  zones: [], items: [],
  parts: [{ id: "st", floor_id: "f1", kind: "stairs", label: "", pos_x: 10, pos_y: 0.5, width: 1.2, depth: 3 }],
};

describe("บันไดเชื่อม 2 ชั้น (รอบ ② · 2026-12-10)", () => {
  it("หาชั้นบน/ล่างตามลำดับในตึกเดียวกัน", () => {
    expect(floorNeighbor(tree, "f1", 1)?.id).toBe("f2");
    expect(floorNeighbor(tree, "f2", -1)?.id).toBe("f1");
    expect(floorNeighbor(tree, "f2", 1)).toBeNull();
  });
  it("ชั้นบนมีช่องบันไดเสมือนตรงตำแหน่งบันไดชั้นล่าง", () => {
    const h = stairHoles(tree, "f2");
    expect(h).toHaveLength(1);
    // เจาะเฉพาะช่วงที่บันไดสูงเกิน 3 − 2.1 = 0.9 ม. (11 ขั้น → ตั้งแต่ขั้นที่ 4) ปลายสูงถึงขอบบันได
    expect(h[0]).toMatchObject({ id: "hole:st", floor_id: "f2", pos_x: 10, width: 1.2 });
    expect(h[0].pos_y).toBeCloseTo(0.5 + 3 * 3 / 11);
    expect(h[0].pos_y + h[0].depth).toBeCloseTo(3.5);
    expect(stairHoles(tree, "f1")).toHaveLength(0);
    expect(stairTopEdge(h[0])).toBe("s");
  });
  it("ของชั้นบนที่ทับช่องบันได = เตือนชื่อ", () => {
    expect(upperStairClash(tree, "f1", tree.parts[0])).toBe("ชั้นวาง R-01");
    expect(upperStairClash(tree, "f1", { pos_x: 1, pos_y: 1, width: 1, depth: 1 })).toBeNull();
    expect(upperStairClash(tree, "f2", tree.parts[0])).toBeNull();
  });
  it("ผังชั้นบนวาดช่องบันไดกดแล้วไปชั้นล่าง · บันไดชั้นล่างบอกว่าขึ้นชั้นไหน", () => {
    const m2 = floorModel(tree, "f2", { editable: false, stockZones: [], zoneFilter: null });
    expect(m2.boxes.some((b) => b.pick === "sg:f1")).toBe(true);
    expect(m2.labels.some((l) => l.text.includes("ลง 1F"))).toBe(true);
    expect(parsePick("sg:f1")).toEqual({ kind: "stairgo", id: "f1" });
    const m1 = floorModel(tree, "f1", { editable: false, stockZones: [], zoneFilter: null });
    expect(m1.labels.some((l) => l.text.includes("ขึ้น 2F"))).toBe(true);
  });
});
