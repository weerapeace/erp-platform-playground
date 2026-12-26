import { describe, expect, it } from "vitest";
import { cleanPart, stairArrival, stairFlights, stairRoomDoor, upperStairClash, type WhFloorPart, type WhLayoutTree } from "@/lib/warehouse-layout";
import { floorClashes, mirrorPart, mirrorSteps, mirrorTree, type MirrorAxis } from "@/lib/warehouse-mirror";
import type { FlowStep } from "@/lib/warehouse-flow";

const S = { width: 20, depth: 12 };
const part = (o: Partial<WhFloorPart>): WhFloorPart => ({ id: "p", floor_id: "f1", kind: "wall", label: "", pos_x: 2, pos_y: 3, width: 4, depth: 0.1, ...o });
const tree = (o: Partial<WhLayoutTree> = {}): WhLayoutTree => ({
  sites: [{ id: "s", name: "s", sort: 0, grid_w: 40, grid_d: 40 }],
  buildings: [{ id: "b", site_id: "s", code: "A", name: "ตึก A", pos_x: 0, pos_y: 0, ...S, sort: 0 }],
  floors: [{ id: "f1", building_id: "b", name: "1F", sort: 0, wall_paint: { e: { i: { c: "#111111" } }, n: { o: { c: "#222222" } } } }, { id: "f2", building_id: "b", name: "2F", sort: 1 }],
  racks: [{ id: "r", floor_id: "f1", code: "R1", pos_x: 1, pos_y: 1, width: 3, depth: 1, levels: 3, bins: 2, warehouse_id: null },
    { id: "pk", floor_id: "f1", code: "PK", pos_x: 0, pos_y: 0, width: 3, depth: 1, levels: 3, bins: 2, warehouse_id: null, parked: true },
    { id: "w", floor_id: "f1", code: "W", pos_x: 10, pos_y: 5, width: 3, depth: 1, levels: 1, bins: 1, warehouse_id: null, wheels: { ang: 30, home: { x: 10, y: 5, w: 3, d: 1 } } }],
  zones: [{ id: "z", floor_id: "f1", label: "", kind: "aisle", pos_x: 0, pos_y: 6, width: 8, depth: 1, style: "fwd" }],
  parts: [], items: [{ id: "i", floor_id: "f1", kind: "chair", label: "", pos_x: 5, pos_y: 9, width: 2, depth: 1, height: 1, elev: 0, rot: 1, color: null, levels: 1, bins: 1 }], ...o,
} as WhLayoutTree);
const AX: MirrorAxis[] = ["x", "y"];
const mir = (r: { pos_x: number; pos_y: number; width: number; depth: number }, ax: MirrorAxis) => (ax === "x" ? { ...r, pos_x: S.width - r.pos_x - r.width } : { ...r, pos_y: S.depth - r.pos_y - r.depth });
const round = (v: unknown) => JSON.parse(JSON.stringify(v), (_, x) => (typeof x === "number" ? Math.round(x * 1000) / 1000 || 0 : x));

describe("พลิกตึก/ชั้น", () => {
  it("พลิกซ้ำแกนเดิม = กลับที่เดิม", () => { for (const ax of AX) expect(mirrorTree(mirrorTree(tree(), "b", null, ax), "b", null, ax)).toEqual(tree()); });
  it("ตำแหน่ง ทิศ สีผนัง ลูกศรทางเดิน · ที่พักไม่ขยับ · รหัสเดิม", () => {
    const t = mirrorTree(tree(), "b", null, "x");
    expect(t.racks[0]).toMatchObject({ id: "r", code: "R1", pos_x: 16, pos_y: 1 });
    expect(t.racks[1]).toEqual(tree().racks[1]);
    expect(t.items[0]).toMatchObject({ pos_x: 13, rot: 3 });
    expect(t.zones[0].style).toBe("back");
    expect(t.floors[0].wall_paint).toEqual({ w: { i: { c: "#111111" } }, n: { o: { c: "#222222" } } });
    // เอียง 30° → -30° = สลับกว้าง/ลึก + 60° รอบจุดกลางเดิม
    expect(t.racks[2]).toMatchObject({ width: 1, depth: 3, pos_x: 8, pos_y: 4, wheels: { ang: 60 } });
  });
  it("ผนังภายในสลับสีเฉพาะด้านที่กลับ · ประตูผนังรอบตึกไปอีกฝั่งพอดี", () => {
    const p = part({ paint: { a: { c: "#111111" } } });
    expect(mirrorPart(p, S, "y").paint).toEqual({ b: { c: "#111111" } });
    expect(mirrorPart(p, S, "x").paint).toEqual(p.paint);
    expect(mirrorPart(part({ kind: "door", pos_x: -0.1, width: 0.1, depth: 1 }), S, "x").pos_x).toBe(20);
  });
  it("บันไดทุกแบบ: ทุกช่วง ชานพัก ปลายทาง และประตูใต้บันไดเป็นภาพกระจก และผ่านการบันทึก", () => {
    const styles = ["straight", "landing", "ramp"] as const;
    for (const style of styles) for (const [width, depth] of [[2.6, 4], [4, 2.6]]) for (const shape of ["u", "l"] as const) for (const turn of [undefined, "l", "r"] as const)
      for (const rev of [undefined, true]) for (const doorSide of [undefined, "l", "r", "end"] as const) for (const ax of AX) {
        const p = part({ kind: "stairs", style, width, depth, stair: { ...(style === "landing" ? { shape, ...(turn ? { turn } : {}) } : {}), ...(rev ? { rev } : {}), ...(style !== "ramp" ? { body: "room", doorPos: 0.2, ...(doorSide ? { doorSide } : {}) } : {}) } });
        const m = mirrorPart(p, S, ax), a = stairFlights(p), b = stairFlights(m);
        expect(round(b.flights.map((f) => f.r))).toEqual(round(a.flights.map((f) => mir(f.r, ax))));
        expect(b.flights.map((f) => f.dir)).toEqual(a.flights.map((f) => (f.dir[0] === ax ? `${ax}${f.dir[1] === "+" ? "-" : "+"}` : f.dir)));
        expect(round(b.landings)).toEqual(round(a.landings.map((l) => ({ ...l, r: mir(l.r, ax) }))));
        const da = stairRoomDoor(p), db = stairRoomDoor(m);
        if (da) expect(round(db?.door)).toEqual(round(mir(da.door, ax)));
        expect(cleanPart(m).stair).toEqual(m.stair);
        expect(stairArrival(m)).not.toBeNull();
      }
  });
  it("พลิกเฉพาะชั้น: ชั้นอื่นและเสาทะลุชั้นอยู่ที่เดิม · บอกของที่ทับช่องบันได/เสา", () => {
    const parts = [part({ id: "st", kind: "stairs", style: "straight", pos_x: 1, pos_y: 1, width: 1.2, depth: 4 }), part({ id: "c", kind: "column", pos_x: 16.5, pos_y: 1.2, width: 0.3, depth: 0.3, span: "all" })];
    const racks = [...tree().racks, { ...tree().racks[0], id: "up", floor_id: "f2", code: "UP", pos_x: 17.5, pos_y: 3 }];
    const t0 = tree({ parts, racks }), t = mirrorTree(t0, "b", "f1", "x");
    expect(t.parts[1]).toEqual(parts[1]); expect(t.racks[3]).toEqual(racks[3]);
    expect(upperStairClash(t0, "f1", parts[0])).toBeNull();
    expect(floorClashes(t0, "f1")).toEqual([]);
    expect(floorClashes(t, "f1")).toEqual([expect.objectContaining({ floor: "2F", what: "stairs" }), { floor: "1F", what: "column", name: "R1" }]);
  });
  it("จุดงาน Workflow พลิกเฉพาะชั้นที่อยู่ในตึก", () => {
    const s = { id: "a", floor_id: "f1", pos_x: 1, pos_y: 2, width: 2, depth: 1, rot: 1 } as FlowStep, o = { ...s, id: "o", floor_id: "x" };
    const m = mirrorSteps([s, o], new Map([["f1", S]]), "x");
    expect(m[0]).toMatchObject({ pos_x: 17, pos_y: 2, rot: 3 }); expect(m[1]).toBe(o);
    expect(mirrorSteps(m, new Map([["f1", S]]), "x")[0]).toEqual(s);
  });
});
