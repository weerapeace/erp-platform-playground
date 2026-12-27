import { describe, expect, it } from "vitest";
import { buildingCopySpot, copyBuilding } from "@/lib/warehouse-building-copy";
import { canPlace, type WhLayoutTree, type WhSite } from "@/lib/warehouse-layout";

const site = { id: "S", name: "สาขา", sort: 0, grid_w: 40, grid_d: 30 } as WhSite;
const box = { pos_x: 1, pos_y: 1, width: 2, depth: 1 };
const tree = {
  sites: [site],
  buildings: [{ id: "A", site_id: "S", code: "A", name: "NCM", pos_x: 24, pos_y: 1, width: 8, depth: 24, sort: 0, style: { roof: "gable" } }, { id: "X", site_id: "S2", code: "B", name: "อื่น", pos_x: 0, pos_y: 0, width: 5, depth: 5, sort: 9 }],
  floors: [{ id: "f1", building_id: "A", name: "1F", sort: 0, wall_paint: { n: { i: { c: "#FF0000" } } } }, { id: "f2", building_id: "A", name: "2F", sort: 1 }, { id: "fx", building_id: "X", name: "1F", sort: 0 }],
  racks: [{ id: "r1", floor_id: "f1", code: "R-01", ...box, levels: 2, bins: 2, warehouse_id: "RAW", fill: { "1": { kind: "fabric", colors: ["#ffffff"], sku_id: "SKU1", sku_code: "C", full_m: 50 } } }, { id: "r2", floor_id: "f1", code: "R-02", ...box, levels: 1, bins: 1, warehouse_id: null, stack_on: "r1" }, { id: "rx", floor_id: "fx", code: "R-01", ...box, levels: 1, bins: 1, warehouse_id: null }],
  zones: [{ id: "z1", floor_id: "f2", label: "QC", kind: "paint", ...box, department_id: "D1", color: "#00ff00" }],
  parts: [{ id: "p1", floor_id: "f1", kind: "column", label: "", ...box, span: { from: "f1", to: "f2" } }, { id: "p2", floor_id: "f1", kind: "column", label: "", ...box, span: "all" }, { id: "p3", floor_id: "f2", kind: "door", label: "", ...box }],
  items: [{ id: "i1", floor_id: "f2", kind: "obj_table", label: "", ...box, grp: "G", grp_label: "ชุด" }, { id: "i2", floor_id: "f2", kind: "obj_table", label: "", ...box, grp: "G" }, { id: "i3", floor_id: "f2", kind: "box_stack", label: "", ...box }],
} as unknown as WhLayoutTree;
const ids = () => { let n = 0; return () => `n${++n}`; };

describe("ก๊อปตึก", () => {
  const before = JSON.stringify(tree), c = copyBuilding(tree, "A", { x: 2, y: 3 }, "all", ids())!;
  it("ตึกใหม่: รหัสใหม่ในสาขาเดียวกัน ขนาด/ดีไซน์เดิม และต้นฉบับไม่เปลี่ยน", () => {
    expect(c.building).toMatchObject({ code: "B", name: "ตึก B", site_id: "S", pos_x: 2, pos_y: 3, width: 8, depth: 24, sort: 1, style: { roof: "gable" } });
    expect(JSON.stringify(tree)).toBe(before);
  });
  it("id ใหม่ทุกชิ้น ไม่ซ้ำกัน และของทุกชิ้นอยู่ในชั้นใหม่ (ไม่ลากของตึกอื่นมา)", () => {
    const pieces = [...c.racks, ...c.zones, ...c.parts, ...c.items], all = [c.building, ...c.floors, ...pieces].map((x) => x.id), fl = new Set(c.floors.map((f) => f.id));
    expect(new Set(all).size).toBe(all.length); expect(all.every((x) => x.startsWith("n"))).toBe(true);
    expect(pieces.every((x) => fl.has(x.floor_id))).toBe(true); expect([c.floors.length, c.racks.length, c.parts.length, c.items.length]).toEqual([2, 2, 3, 2]);
    expect(c.floors[0].wall_paint).toEqual(tree.floors[0].wall_paint);
  });
  it("เสาช่วงชั้น / ชั้นซ้อน / กลุ่ม ชี้ตัวใหม่", () => {
    expect(c.parts[0].span).toEqual({ from: c.floors[0].id, to: c.floors[1].id }); expect(c.parts[1].span).toBe("all");
    expect(c.racks[1].stack_on).toBe(c.racks[0].id);
    expect(c.items[0].grp).toBe(c.items[1].grp); expect(c.items[0].grp).not.toBe("G");
  });
  it("ไม่เอาวัตถุดิบที่ผูก ป้ายแผนก และกองกล่อง", () => {
    expect(c.racks[0].fill).toEqual({ "1": { kind: "fabric", colors: ["#ffffff"] } });
    expect(c.zones[0].department_id).toBeNull(); expect(c.items.some((x) => x.kind === "box_stack")).toBe(false);
  });
  it("แค่ตัวตึก = ชั้น + โครงอาคาร", () => {
    const s = copyBuilding(tree, "A", { x: 0, y: 0 }, "shell", ids())!;
    expect([s.floors.length, s.parts.length, s.racks.length, s.zones.length, s.items.length]).toEqual([2, 3, 0, 0, 0]);
    expect(copyBuilding(tree, "ไม่มี", { x: 0, y: 0 }, "all", ids())).toBeNull();
  });
});

describe("ที่วางตึกสำเนา", () => {
  const src = tree.buildings[0], mine = [src];
  it("มีที่ว่าง: เว้นจากตึกเดิม 1 ม. ไม่ต้องขยาย", () => {
    const p = buildingCopySpot(tree, site, src)!; expect(p.grow).toBeNull();
    expect(canPlace({ pos_x: p.x, pos_y: p.y, width: 8, depth: 24 }, mine, 40, 30)).toBe(true); expect(p.x + 8).toBeLessThanOrEqual(23);
  });
  it("หลบของตกแต่งรอบตึก", () => {
    const s = { ...site, decor: [{ id: "d", kind: "tree", x: 14, y: 0, w: 9, d: 30 }] } as unknown as WhSite, p = buildingCopySpot(tree, s, src)!;
    expect(p.grow).toBeNull(); expect(p.x + 8).toBeLessThanOrEqual(14);
  });
  it("เต็ม: บอกขนาดพื้นที่ใหม่ที่วางได้จริง", () => {
    const s = { ...site, grid_w: 33, grid_d: 26, decor: [{ id: "d", kind: "tree", x: 0, y: 0, w: 23, d: 26 }] } as unknown as WhSite, p = buildingCopySpot(tree, s, src)!;
    expect(p.grow).toEqual({ grid_w: 41, grid_d: 26 });
    expect(canPlace({ pos_x: p.x, pos_y: p.y, width: 8, depth: 24 }, mine, p.grow!.grid_w, p.grow!.grid_d)).toBe(true);
  });
  it("ขยายจนสุดแล้วยังไม่พอ = null", () => {
    const big = { ...src, pos_x: 0, pos_y: 0, width: 500, depth: 500 };
    expect(buildingCopySpot({ buildings: [big] }, { ...site, grid_w: 500, grid_d: 500 }, big)).toBeNull();
  });
});
