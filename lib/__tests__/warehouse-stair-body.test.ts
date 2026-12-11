import { describe, expect, it } from "vitest";
import {
  stairHoleRects, stairFlights, stairBlockers, structureBlockers, itemFits, canPlace, cleanStair, cleanPart, stairRoomRect, underLandingClear, stairBody, stairRail,
  upperStairClash, STOREY_H, HEADROOM, LANDING_SLAB, type WhFloorPart, type WhFloorItem, type WhLayoutTree,
} from "@/lib/warehouse-layout";
import { floorModel } from "@/components/warehouse-3d/models";

const u: WhFloorPart = { id: "s1", floor_id: "f1", kind: "stairs", label: "", pos_x: 2, pos_y: 3, width: 2.6, depth: 3, style: "landing" };
const straight: WhFloorPart = { id: "s2", floor_id: "f1", kind: "stairs", label: "", pos_x: 0, pos_y: 0, width: 1.2, depth: 3, style: "straight" };
const inside = (a: { pos_x: number; pos_y: number; width: number; depth: number }, b: typeof a) => a.pos_x < b.pos_x + b.width - 1e-6 && a.pos_x + a.width > b.pos_x + 1e-6 && a.pos_y < b.pos_y + b.depth - 1e-6 && a.pos_y + a.depth > b.pos_y + 1e-6;
const item = (x: number, y: number, h: number): WhFloorItem => ({ id: "i", floor_id: "f1", kind: "box_stack", label: "", pos_x: x, pos_y: y, width: 0.3, depth: 0.3, height: h, elev: 0, rot: 0 } as never);

describe("ช่องพื้นชั้นบน = เฉพาะตรงที่ต้องเปิด (ความหมาย ข)", () => {
  it("บันไดตรง: ช่วงต้นที่ยังเตี้ยกว่า ความสูงชั้น − ระยะเหนือหัว ไม่ต้องเจาะ", () => {
    const h = stairHoleRects(straight);
    expect(h).toHaveLength(1);
    expect(h[0].pos_y).toBeGreaterThan(0.5);
    expect(h[0].pos_y + h[0].depth).toBeCloseTo(3);
    expect(STOREY_H - HEADROOM).toBeCloseTo(0.9);
  });
  it("ตัว U: ช่วงล่างต้นบันไดไม่เจาะ · ช่วงบนกับชานพักเจาะ", () => {
    const { flights, landings } = stairFlights(u);
    const holes = stairHoleRects(u);
    const lowStart = { ...flights[0].r, depth: 0.3 };   // ขั้นแรกของช่วงล่าง
    expect(holes.some((r) => inside(lowStart, r))).toBe(false);
    expect(holes.some((r) => inside(landings[0].r, r))).toBe(true);
    expect(holes.some((r) => inside(flights[1].r, r))).toBe(true);
  });
  it("ตัว L หักซ้าย/ขวา: ช่องอยู่ในกรอบบันไดเสมอ และเล็กกว่ากรอบ", () => {
    for (const turn of ["l", "r"] as const) {
      const p = { ...u, stair: { shape: "l" as const, turn, land: 1 } };
      const hs = stairHoleRects(p), area = hs.reduce((s, r) => s + r.width * r.depth, 0);
      expect(area).toBeLessThan(p.width * p.depth);
      for (const r of hs) { expect(r.pos_x).toBeGreaterThanOrEqual(p.pos_x - 1e-6); expect(r.pos_y + r.depth).toBeLessThanOrEqual(p.pos_y + p.depth + 1e-6); }
    }
  });
  it("ห้ามวางของทับช่องชั้นบน ใช้ช่องใหม่ (ของเหนือต้นบันไดไม่เตือนแล้ว)", () => {
    const tree: WhLayoutTree = {
      sites: [], buildings: [], zones: [], items: [],
      floors: [{ id: "f1", building_id: "b", name: "1F", sort: 0 }, { id: "f2", building_id: "b", name: "2F", sort: 1 }],
      racks: [{ id: "r", floor_id: "f2", code: "R-01", pos_x: 0, pos_y: 0, width: 1.2, depth: 0.5, levels: 3, bins: 2 } as never],
      parts: [straight],
    };
    expect(upperStairClash(tree, "f1", straight)).toBeNull();
    expect(upperStairClash(tree, "f1", { ...straight, pos_y: -2 })).toBe("ชั้นวาง R-01");
  });
});

describe("ชานพักบนเสา + ที่ว่างใต้บันได (ความหมาย ก · ข้อเสนอ 2)", () => {
  it("ใต้ชานพักวางของเตี้ยได้ · ของสูงกว่าชาน = ชน · ทับเสา = ชน", () => {
    const land = stairFlights(u).landings[0];
    const clear = underLandingClear(u)!;
    expect(clear).toBeCloseTo(land.z - LANDING_SLAB);
    const cx = land.r.pos_x + land.r.width / 2 - 0.15, cy = land.r.pos_y + land.r.depth / 2 - 0.15;
    expect(itemFits(item(cx, cy, clear - 0.1), [], [], [u], 20, 20)).toBe(true);
    expect(itemFits(item(cx, cy, clear + 0.2), [], [], [u], 20, 20)).toBe(false);
    expect(itemFits(item(land.r.pos_x, land.r.pos_y, 0.3), [], [], [u], 20, 20)).toBe(false);   // มุมชาน = เสา
  });
  it("บันไดทึบ (ค่าเริ่มต้น) ใต้ช่วงบันไดวางไม่ได้ · โปร่ง = ของเตี้ยลอดใต้ขั้นสูงได้", () => {
    const top = { pos_x: straight.pos_x + 0.4, pos_y: 2.4, width: 0.3, depth: 0.3, h: 1 };
    expect(canPlace(top, structureBlockers([straight], 20, 20), 20, 20)).toBe(false);
    const open = { ...straight, stair: { body: "open" as const } };
    expect(canPlace(top, structureBlockers([open], 20, 20), 20, 20)).toBe(true);
    expect(canPlace({ ...top, pos_y: 0.1 }, structureBlockers([open], 20, 20), 20, 20)).toBe(false);   // ต้นบันไดเตี้ยเกิน
    expect(canPlace({ ...top, h: undefined }, structureBlockers([open], 20, 20), 20, 20)).toBe(false);   // ไม่รู้ความสูง = ชน
  });
  it("ชั้นวางเตี้ยใต้ชานพักได้ (คิดความสูงชั้นวางเอง)", () => {
    const land = stairFlights(u).landings[0];
    const rack = { id: "r", pos_x: land.r.pos_x + 0.3, pos_y: land.r.pos_y + 0.3, width: 0.6, depth: 0.4, levels: 1, level_heights: [0.5] };
    expect(canPlace(rack, stairBlockers(u), 20, 20)).toBe(true);
    expect(canPlace({ ...rack, levels: 6, level_heights: null }, stairBlockers(u), 20, 20)).toBe(false);
  });
});

describe("ตัวบันได / ห้องใต้บันได / ราว (ข้อเสนอ 1, 3, 4)", () => {
  it("ค่าเริ่มต้น = ทึบ + ราวเหล็ก · ค่าแปลก ๆ ถูกตัดทิ้ง · ใช้ได้ทั้งบันไดตรงและหักกลาง", () => {
    expect(stairBody(u)).toBe("solid");
    expect(stairRail(u)).toBe("steel");
    expect(cleanStair("stairs", "straight", { body: "open", rail: "glass", shape: "l" })).toEqual({ body: "open", rail: "glass" });
    expect(cleanStair("stairs", "landing", { body: "x", rail: "none" })).toEqual({ rail: "none" });
    expect(cleanStair("stairs", "ramp", { body: "open" })).toBeNull();
    expect(cleanPart({ ...straight, stair: { body: "room" } }).stair).toEqual({ body: "room" });
  });
  it("ห้องใต้บันได = ใต้ช่วงสุดท้าย · มีประตูในภาพ 3D", () => {
    expect(stairRoomRect(u)).toBeNull();
    const room = { ...u, stair: { body: "room" as const } };
    expect(stairRoomRect(room)).toEqual(stairFlights(room).flights[1].r);
    const tree: WhLayoutTree = { sites: [{ id: "s", name: "S", sort: 0, grid_w: 40, grid_d: 28 }], buildings: [{ id: "b", site_id: "s", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 12, depth: 8, sort: 0 } as never],
      floors: [{ id: "f1", building_id: "b", name: "1F", sort: 0 }], racks: [], zones: [], items: [], parts: [{ ...straight, stair: { body: "room" } }] };
    const m = floorModel(tree, "f1", { editable: false, stockZones: [], zoneFilter: null });
    expect(m.boxes.some((b) => b.color === "#BA7517")).toBe(true);
    const glass = floorModel({ ...tree, parts: [{ ...straight, stair: { rail: "glass" } }] }, "f1", { editable: false, stockZones: [], zoneFilter: null });
    expect(glass.boxes.some((b) => b.opacity === 0.25)).toBe(true);
  });
});

describe("บันไดไม่พลิกเองตอนปรับขนาด (แก้ 2026-12-11)", () => {
  it("ตัว L แนวนอน ย่อจนกว้าง = ลึก → ยังแนวเดิม · หมุน = สลับแนว", async () => {
    const { pinStairAxis, stairVertical, stairGeom } = await import("@/lib/warehouse-layout");
    const wide: WhFloorPart = { ...u, width: 4, depth: 3, stair: { shape: "l" } };
    expect(stairVertical(wide)).toBe(false);
    const sq = pinStairAxis(wide, { ...wide, width: 3 });
    expect(sq.stair?.axis).toBe("x");
    expect(stairGeom(sq).vertical).toBe(false);
    const tall = pinStairAxis(sq, { ...sq, width: 2.5 });   // ย่อต่อจนลึกกว่ากว้าง ก็ยังแนวเดิม
    expect(stairVertical(tall)).toBe(false);
    const back = pinStairAxis(tall, { ...tall, width: 4 });   // กลับมาด้านยาวตรงกับแนว = ไม่ต้องตรึงแล้ว
    expect(back.stair).toEqual({ shape: "l" });
    const rot = pinStairAxis(sq, { ...sq, width: sq.depth, depth: sq.width }, true);
    expect(stairVertical(rot)).toBe(true);
    expect(cleanStair("stairs", "landing", { axis: "y", shape: "l" })).toEqual({ shape: "l", axis: "y" });
  });
});

describe("จำนวนชั้น/ลิ้นชักของเฟอร์นิเจอร์จากคลัง ไม่เด้งกลับ (แก้ 2026-12-11)", () => {
  it("ชั้นเหล็กโล่ง 4 ชั้น บันทึกแล้วยังเป็น 4 · เกินช่วง = ตัดให้อยู่ในช่วง", async () => {
    const { cleanItem, ITEM_DEF, ITEM_KINDS } = await import("@/lib/warehouse-layout");
    const kind = ITEM_KINDS.find((k) => ITEM_DEF[k]?.ref && !ITEM_DEF[k]?.storage)!;
    expect(cleanItem({ kind, ref: "shelf-steel", levels: 4 } as never).levels).toBe(4);
    expect(cleanItem({ kind, ref: "shelf-steel", levels: 99 } as never).levels).toBe(8);
    expect(cleanItem({ kind, ref: "shelf-steel" } as never).levels).toBe(5);
    expect(cleanItem({ kind: "pallet" } as never).levels).toBe(1);
  });
});

describe("ห้องใต้บันได: ผนังกระจก · ด้านประตู · เลื่อน/ลากประตู (2026-12-11 ข้อ 5-7)", () => {
  const room: WhFloorPart = { ...straight, width: 1.2, depth: 4, stair: { body: "room" } };
  it("ค่าเริ่ม = ประตูด้านปลายสูง · ด้านข้างทำได้เมื่อบันไดยาวพอ · ค่าแปลกถูกตัด", async () => {
    const { stairRoomDoor } = await import("@/lib/warehouse-layout");
    const g = stairRoomDoor(room)!;
    expect(g.side).toBe("end");
    expect(g.sides).toEqual(["end", "l", "r"]);
    expect(cleanStair("stairs", "straight", { body: "room", roomWall: "glass", doorSide: "l", doorPos: 3, doorType: "slide" }))
      .toEqual({ body: "room", roomWall: "glass", doorSide: "l", doorPos: 1, doorType: "slide" });
    expect(cleanStair("stairs", "straight", { roomWall: "x", doorSide: "up", doorType: "y" })).toBeNull();
  });
  it("ประตูข้าง อยู่เฉพาะช่วงที่สูงพอ · เลื่อน 0 → 1 = จากกลางไปปลายสูง", async () => {
    const { stairRoomDoor } = await import("@/lib/warehouse-layout");
    const a = stairRoomDoor({ ...room, stair: { body: "room", doorSide: "r", doorPos: 0 } })!;
    const b = stairRoomDoor({ ...room, stair: { body: "room", doorSide: "r", doorPos: 1 } })!;
    expect(a.door.pos_y).toBeLessThan(b.door.pos_y);   // ขึ้นไปทาง y+ = ปลายสูงอยู่ y มาก
    expect(a.door.pos_y).toBeGreaterThan(room.pos_y + 1);   // ต้นบันไดเตี้ยเกิน ไม่มีประตู
    expect(b.door.pos_y + b.door.depth).toBeLessThanOrEqual(room.pos_y + room.depth);
    // ซ้าย/ขวา มองจากคนเดินขึ้น (ขึ้นไปทาง y+): ขวา = x น้อย
    const l = stairRoomDoor({ ...room, stair: { body: "room", doorSide: "l" } })!;
    expect(a.door.pos_x).toBeLessThan(l.door.pos_x);
  });
  it("ลากประตูไปใกล้ผนังไหน = ไปด้านนั้น ตำแหน่งตามจุดที่ปล่อย", async () => {
    const { stairRoomDoor, stairRoomDoorAt } = await import("@/lib/warehouse-layout");
    const g = stairRoomDoor({ ...room, stair: { body: "room", doorSide: "l", doorPos: 0.3 } })!;
    const at = stairRoomDoorAt(room, g.door.pos_x + g.door.width / 2, g.door.pos_y + g.door.depth / 2)!;
    expect(at.doorSide).toBe("l");
    expect(at.doorPos).toBeCloseTo(0.3, 2);
    const end = stairRoomDoorAt(room, room.pos_x + 0.6, room.pos_y + room.depth);
    expect(end?.doorSide).toBe("end");
  });
  it("ภาพ 3D: ผนังกระจก + มีที่จับลากประตูในโหมดจัดผัง", () => {
    const tree: WhLayoutTree = { sites: [{ id: "s", name: "S", sort: 0, grid_w: 40, grid_d: 28 }], buildings: [{ id: "b", site_id: "s", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 12, depth: 8, sort: 0 } as never],
      floors: [{ id: "f1", building_id: "b", name: "1F", sort: 0 }], racks: [], zones: [], items: [], parts: [{ ...room, stair: { body: "room", roomWall: "glass", doorType: "slide" } }] };
    const m = floorModel(tree, "f1", { editable: true, stockZones: [], zoneFilter: null });
    expect(m.boxes.some((b) => b.opacity === 0.3)).toBe(true);
    expect(m.draggables.some((d) => d.id === "sdoor:s2")).toBe(true);
    expect(m.boxes.some((b) => b.dragId === "sdoor:s2" && b.color === "#BA7517")).toBe(true);
  });
});

describe("เสาต่อหลายชั้น (2026-12-11)", () => {
  it("ทุกชั้น / ช่วงชั้น / ชั้นเดียว · ตึกอื่นไม่โผล่ · ค่าแปลกถูกตัด", async () => {
    const { partsOnFloor, spanFloorIds, cleanPartSpan, cleanPart } = await import("@/lib/warehouse-layout");
    const floors = [{ id: "f1", building_id: "b", name: "1F", sort: 0 }, { id: "f2", building_id: "b", name: "2F", sort: 1 }, { id: "f3", building_id: "b", name: "3F", sort: 2 }, { id: "g1", building_id: "c", name: "1F", sort: 0 }];
    const col = (id: string, span: unknown) => ({ id, floor_id: "f1", kind: "column" as const, label: "", pos_x: 1, pos_y: 1, width: 0.4, depth: 0.4, span: span as never });
    const parts = [col("a", "all"), col("r", { from: "f1", to: "f2" }), col("o", null)];
    const tree = { floors, parts };
    expect(partsOnFloor(tree, "f3").map((p) => p.id)).toEqual(["a"]);
    expect(partsOnFloor(tree, "f2").map((p) => p.id).sort()).toEqual(["a", "r"]);
    expect(partsOnFloor(tree, "f1").map((p) => p.id).sort()).toEqual(["a", "o", "r"]);
    expect(partsOnFloor(tree, "g1")).toEqual([]);
    expect(spanFloorIds(tree, parts[1])).toEqual(["f1", "f2"]);
    expect(cleanPartSpan("x")).toBeNull();
    expect(cleanPart({ kind: "wall", span: "all" }).span).toBeNull();
    expect(cleanPart({ kind: "column", span: "all" }).span).toBe("all");
  });
  it("คัดลอกผังชั้น: เสาต่อทุกชั้นไม่ซ้ำ · เสาช่วงชั้นกลายเป็นชั้นเดียว", async () => {
    const { copyFloorLayout } = await import("@/lib/warehouse-layout");
    let n = 0;
    const p = (id: string, span: unknown) => ({ id, floor_id: "f1", kind: "column" as const, label: "", pos_x: 1, pos_y: 1, width: 0.4, depth: 0.4, span: span as never });
    const c = copyFloorLayout([], [], "fN", () => `n${n++}`, [p("a", "all"), p("r", { from: "f1", to: "f2" })], []);
    expect(c.parts.length).toBe(1);
    expect(c.parts[0].span).toBeNull();
  });
});
