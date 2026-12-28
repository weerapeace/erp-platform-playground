import { describe, expect, it } from "vitest";
import { layerCounts, layerIndex, layerOfRef, layerTree, lockedChange, parseWh3dLayers, toggleLayer, NO_LAYERS } from "@/lib/wh3d-layers";
import { floorModel } from "@/components/warehouse-3d/models";
import type { WhLayoutTree } from "@/lib/warehouse-layout";

const tree = {
  sites: [{ id: "s", name: "S", grid_w: 40, grid_d: 28, decor: [{ id: "dc", kind: "tree", x: 1, y: 1, w: 1, d: 1 }] }],
  buildings: [{ id: "b", site_id: "s", name: "B", width: 12, depth: 8, pos_x: 5, pos_y: 5 }],
  floors: [{ id: "f", building_id: "b", name: "1", level: 1 }],
  racks: [{ id: "r", floor_id: "f", code: "A", pos_x: 2, pos_y: 2, width: 1, depth: 0.5, levels: 3, bins: 2, fill: null }, { id: "r2", floor_id: "f", code: "B", pos_x: 6, pos_y: 2, width: 1, depth: 0.5, levels: 3, bins: 2 }],
  zones: [{ id: "z", floor_id: "f", label: "Z", kind: "normal", pos_x: 0, pos_y: 5, width: 2, depth: 2 }],
  parts: [{ id: "w", floor_id: "f", kind: "wall", label: "", pos_x: 4, pos_y: 1, width: 0.1, depth: 4 }, { id: "d", floor_id: "f", kind: "door", label: "", pos_x: 4, pos_y: 2, width: 0.1, depth: 1 }],
  items: [{ id: "i", floor_id: "f", kind: "worktable", label: "T", pos_x: 8, pos_y: 5, width: 1, depth: 1, height: 0.8, elev: 0, rot: 0, levels: 1, bins: 1 }],
} as unknown as WhLayoutTree;
const o = { editable: true, zoneFilter: null, selected: null, stockZones: [], zoneColors: {}, hits: [] } as never as Parameters<typeof floorModel>[2];
const picks = (m: ReturnType<typeof floorModel>) => new Set([...m.boxes, ...m.plates, ...m.labels].map((x) => x.pick).filter(Boolean) as string[]);
const has = (m: ReturnType<typeof floorModel>, id: string) => [...picks(m)].some((p) => p.split(":")[1] === id);

describe("wh3d-layers", () => {
  it("อ่านค่าที่จำไว้ ตัดหมวดแปลกทิ้ง", () => {
    expect(parseWh3dLayers(null)).toBeNull();
    expect(parseWh3dLayers({ hide: ["wall", "x"], lock: "no" })).toEqual({ hide: ["wall"], lock: [] });
    expect(toggleLayer(toggleLayer(NO_LAYERS, "hide", "box"), "hide", "box")).toEqual(NO_LAYERS);
  });
  it("หมวดของรหัสที่กด/ลากได้", () => {
    const of = layerIndex(tree);
    expect(["r:r:1:2", "p:w", "p:d", "x:1", "box:1", "w:n", "wf:n:a", "sdoor:9", "i:i", "dc", "b:b"].map((x) => layerOfRef(x, of))).toEqual(["rack", "wall", "door", "box", "box", "wall", "wall", "wall", "furn", "decor", "building"]);
  });
  it("ล็อกแล้วแก้/ลบไม่ผ่าน · เพิ่มใหม่และแก้หมวดอื่นผ่าน", () => {
    const moved = { ...tree, racks: tree.racks.map((r) => ({ ...r, pos_x: r.pos_x + 1 })) };
    expect(lockedChange(tree, moved, ["rack"])).toBe("rack");
    expect(lockedChange(tree, moved, ["wall"])).toBeNull();
    expect(lockedChange(tree, { ...tree, racks: [] }, ["rack"])).toBe("rack");
    expect(lockedChange(tree, { ...tree, racks: [...tree.racks, { ...tree.racks[0], id: "n" }] }, ["rack"])).toBeNull();
    expect(lockedChange(tree, { ...tree, parts: tree.parts.filter((p) => p.id !== "d") }, ["wall"])).toBeNull();
    expect(lockedChange(tree, { ...tree, parts: tree.parts.filter((p) => p.id !== "d") }, ["door"])).toBe("door");
    expect(lockedChange(tree, { ...tree, sites: tree.sites.map((s) => ({ ...s, decor: [] })) }, ["decor"])).toBe("decor");
  });
  it("ซ่อน = ไม่อยู่ในภาพ · อย่างอื่นอยู่ครบ", () => {
    expect(layerTree(tree, ["rack"]).racks).toHaveLength(0);
    const all = floorModel(tree, "f", o);
    expect(["r", "z", "w", "d", "i"].filter((x) => !has(all, x))).toEqual([]);
    const m = floorModel(tree, "f", { ...o, hideLayers: ["rack", "door"] });
    expect([has(m, "r"), has(m, "d"), has(m, "w"), has(m, "i"), has(m, "z")]).toEqual([false, false, true, true, true]);
    const nw = floorModel(tree, "f", { ...o, hideLayers: ["wall"] });
    expect([has(nw, "w"), has(nw, "d")]).toEqual([false, true]);
  });
  it("ล็อก = กด/ลากไม่ได้ แต่ยังเห็น · โหมดดูไม่มีผล", () => {
    const m = floorModel(tree, "f", { ...o, lockLayers: ["rack"] });
    expect(has(m, "r")).toBe(false);
    expect(m.draggables.some((d) => d.id === "r")).toBe(false);
    expect(m.draggables.some((d) => d.id === "i")).toBe(true);
    expect(m.boxes.length).toBe(floorModel(tree, "f", o).boxes.length);
    expect(has(floorModel(tree, "f", { ...o, editable: false, lockLayers: ["rack"] }), "r")).toBe(true);
  });
  it("สลับดูของ/จัดผัง = มุมกล้องเดิม (viewKey ไม่เปลี่ยนแม้มีที่พักชั้นวาง)", () => {
    const a = floorModel(tree, "f", { ...o, editable: false }), b = floorModel(tree, "f", { ...o, park: true });
    expect(b.area.w).toBeGreaterThan(a.area.w);
    expect(b.viewKey).toBe(a.viewKey);
  });
  it("นับต่อหมวด", () => expect(layerCounts(tree, ["f"], [{ floor_id: "f" }])).toEqual({ wall: 1, door: 1, zone: 1, rack: 2, furn: 1, box: 1 }));
});
