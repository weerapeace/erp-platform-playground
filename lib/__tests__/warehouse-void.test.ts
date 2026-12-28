import { describe, it, expect } from "vitest";
import { cleanZone, itemFits, solidFloorRects, stairHoles, voidProblem, WALL_T, type WhBuilding, type WhFloor, type WhFloorItem, type WhFloorPart, type WhFloorZone, type WhLayoutTree } from "../warehouse-layout";
import { drawBuildingExterior, isOpenDeck, perimeterWalls, type ExtOut } from "../../components/warehouse-3d/exterior";
import { floorModel } from "../../components/warehouse-3d/models";

const W = 9, D = 12;
const zone = { id: "v", floor_id: "f2", kind: "void", label: "โถงโล่ง", pos_x: 0, pos_y: 3.9, width: 9, depth: 8.1 } as WhFloorZone;
const floors = [{ id: "f1", building_id: "b", name: "1F", sort: 0 }, { id: "f2", building_id: "b", name: "2F", sort: 1 }] as WhFloor[];
const part = (id: string, kind: WhFloorPart["kind"], x: number, y: number, w: number, d: number, style?: string): WhFloorPart => ({ id, floor_id: "f2", kind, label: "", pos_x: x, pos_y: y, width: w, depth: d, style });
const b = { id: "b", name: "B", pos_x: 0, pos_y: 0, width: W, depth: D } as WhBuilding;
const sides: [number, number, number, number][] = [[0, -WALL_T, W, WALL_T], [0, D, W, WALL_T], [-WALL_T, 0, WALL_T, D], [W, 0, WALL_T, D]];
const deckParts = sides.flatMap((s, i) => [part(`g${i}`, "gap", ...s), part(`w${i}`, "wall", ...s, "half")]);

describe("โถงโล่ง (ชั้นลอย)", () => {
  it("พื้นที่เหลือ: ไม่มีโถง = แผ่นเดียว · โถงหน้า = เหลือด้านหลัง · โถงกลาง = พื้นที่รวมถูก", () => {
    expect(solidFloorRects(W, D, [])).toEqual([{ x: 0, y: 0, w: 9, d: 12 }]);
    expect(solidFloorRects(W, D, [zone])).toEqual([{ x: 0, y: 0, w: 9, d: 3.9 }]);
    const mid = solidFloorRects(10, 10, [{ pos_x: 3, pos_y: 3, width: 4, depth: 4 }, { pos_x: 5, pos_y: 5, width: 4, depth: 4 }]);
    expect(mid.reduce((s, r) => s + r.w * r.d, 0)).toBeCloseTo(100 - 16 - 16 + 4);
  });
  it("วางของในโถงไม่ได้ · บนพื้นชั้นลอยได้", () => {
    const tree = { floors, parts: [], zones: [zone] };
    const holes = stairHoles(tree, "f2");
    const it0 = { id: "i", kind: "cabinet", elev: 0, width: 1, depth: 0.5, height: 1, pos_x: 1, pos_y: 1 } as WhFloorItem;
    expect(itemFits(it0, [], [], holes, W, D)).toBe(true);
    expect(itemFits({ ...it0, pos_y: 3.6 }, [], [], holes, W, D)).toBe(false);
    expect(stairHoles(tree, "f1")).toHaveLength(0);
  });
  it("ชั้นล่างสุดไม่ได้ · มีของวางอยู่ไม่ได้ · บันทึกแล้วยังเป็นโถงโล่ง", () => {
    expect(voidProblem(zone, true, [], [])).toBe("ground");
    expect(voidProblem(zone, false, [{ pos_x: 1, pos_y: 5, width: 1, depth: 1 }], [])).toBe("busy");
    expect(voidProblem(zone, false, [{ pos_x: 1, pos_y: 1, width: 1, depth: 1 }], [])).toBeNull();
    expect(cleanZone(zone).kind).toBe("void");
  });
  it("ภาพชั้น: ไม่มีแผ่นพื้นสีขาวในโถง", () => {
    const tree = { sites: [], buildings: [b], floors, racks: [], zones: [zone], parts: [], items: [] } as unknown as WhLayoutTree;
    const plates = floorModel(tree, "f2", { editable: false, stockZones: [], zoneColors: {} } as unknown as Parameters<typeof floorModel>[2]).plates.filter((p) => p.grid);
    expect(plates).toHaveLength(1);
    expect(plates[0].d).toBeCloseTo(3.9);
  });
});

describe("ดาดฟ้า + กระจกหน้าตึกจากข้างนอก", () => {
  const draw = (top: WhFloorPart[]) => {
    const out: ExtOut = { boxes: [], plates: [], labels: [], prisms: [] };
    const h = drawBuildingExterior(b, floors, (f) => (f === "f2" ? top : []), { floorH: 3, sel: false, editable: false, night: false, lit: new Set() }, out);
    return { out, h };
  };
  it("ลบผนังครบ 4 ด้าน + ขอบครึ่งตัว = ดาดฟ้า ไม่มีหลังคาคลุม", () => {
    expect(isOpenDeck(deckParts, W, D)).toBe(true);
    const { out, h } = draw(deckParts);
    expect(h).toBeCloseTo(4.1);
    expect(out.plates).toHaveLength(0);
    expect(out.boxes.filter((x) => x.pick === "bf:f2" && x.h === 1.1)).toHaveLength(4);
  });
  it("ลบผนังเฉย ๆ ไม่มีขอบ = ยังเป็นชั้นปกติมีหลังคา", () => {
    const only = deckParts.filter((p) => p.kind === "gap");
    expect(isOpenDeck(only, W, D)).toBe(false);
    expect(draw(only).h).toBeCloseTo(6.5);
  });
  it("ผนังกระจกแทนผนังหน้า = เห็นจากข้างนอก", () => {
    const ps = [part("g", "gap", 0, D, W, WALL_T), part("w", "wall", 0, D, 4.5, WALL_T, "glass")];
    expect(perimeterWalls(ps, W, D)).toEqual([{ face: "s", a: 0, len: 4.5, style: "glass" }]);
  });
});
