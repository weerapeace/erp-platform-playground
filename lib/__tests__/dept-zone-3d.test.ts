import { describe, it, expect } from "vitest";
import { findDepartment, deptZonePieces, deptFloors, zoneBounds, cropModel, fillTone } from "@/components/dept-zone-3d/crop";
import type { WhFloorZone } from "@/lib/warehouse-layout";
import type { StageModel } from "@/components/warehouse-3d";

const z = (id: string, o: Partial<WhFloorZone>): WhFloorZone => ({
  id, floor_id: "f1", kind: "paint", label: "QC", color: "#1D9E75", pos_x: 0, pos_y: 0, width: 2, depth: 2, ...o,
} as WhFloorZone);

describe("dept-zone-3d crop", () => {
  it("finds department by code (case-insensitive) or id", () => {
    const list = [{ id: "d1", code: "QC", name: "QC", name_en: null }];
    expect(findDepartment(list, "qc")?.id).toBe("d1");
    expect(findDepartment(list, "d1")?.id).toBe("d1");
    expect(findDepartment(list, "XX")).toBeNull();
  });

  it("collects tagged pieces plus same-zone untagged pieces, ignores other kinds", () => {
    const zones = [
      z("a", { department_id: "d1", pos_x: 1, pos_y: 1 }),
      z("b", { department_id: null, pos_x: 5, pos_y: 1 }),          // ชื่อ+สีเดียวกัน = โซนเดียวกัน
      z("c", { department_id: null, label: "อื่น", color: "#000000" }),
      z("d", { department_id: "d1", kind: "block" as WhFloorZone["kind"] }),
    ];
    const ids = deptZonePieces(zones, "d1").map((p) => p.id).sort();
    expect(ids).toEqual(["a", "b"]);
    expect(deptFloors(deptZonePieces(zones, "d1"))).toEqual(["f1"]);
  });

  it("bounds with padding clamp at 0", () => {
    const r = zoneBounds([z("a", { pos_x: 0.1, pos_y: 2, width: 3, depth: 1 })], "f1", 0.3)!;
    expect(r.x).toBe(0);
    expect(r.y).toBeCloseTo(1.7);
    expect(r.w).toBeCloseTo(3.4);
    expect(r.d).toBeCloseTo(1.6);
    expect(zoneBounds([], "f1")).toBeNull();
  });

  it("crops by element centre and shifts to origin, view only", () => {
    const m = {
      viewKey: "f", area: { w: 20, d: 20, h: 3 }, editable: true,
      boxes: [{ x: 5, y: 5, z: 0, w: 1, d: 1, h: 1 }, { x: 15, y: 15, z: 0, w: 1, d: 1, h: 1 }],
      plates: [{ x: 0, y: 0, z: 0, w: 20, d: 20, grid: true }], labels: [], draggables: [{}],
    } as unknown as StageModel;
    const out = cropModel(m, { x: 4, y: 4, w: 4, d: 4 }, "QC");
    expect(out.boxes).toHaveLength(1);
    expect(out.boxes[0].x).toBe(1);
    expect(out.area.w).toBe(4);
    expect(out.editable).toBe(false);
    expect(out.draggables).toEqual([]);
    expect(out.plates[0].grid).toBe(true);
  });

  it("fill tone thresholds", () => {
    expect(fillTone(5, null)).toBeNull();
    expect(fillTone(5, 10)?.label).toBe("ok");
    expect(fillTone(6, 10)?.label).toBe("near");
    expect(fillTone(9, 10)?.label).toBe("full");
  });
});
