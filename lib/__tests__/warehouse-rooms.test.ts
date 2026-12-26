import { describe, expect, it } from "vitest";
import { applyRoom, roomOverHole, roomsFor, WH_ROOMS } from "@/lib/warehouse-rooms";
import { cleanItem, itemFits, type WhFloorItem, type WhFloorSnapshot, type WhRack } from "@/lib/warehouse-layout";
import { seatBlocked } from "@/lib/warehouse-machines";
import { drawCatShape, drawSeat } from "@/components/warehouse-3d/models-catalog";
import { SEAT_KINDS, WH_CATALOG } from "@/lib/warehouse-catalog";

let n = 0; const id = () => `id-${++n}`, room = WH_ROOMS[0], th = (a: string) => a;
const rack = (i: number) => ({ id: `r${i}`, floor_id: "F", code: `R${i}`, pos_x: 0, pos_y: i * 2, width: 2, depth: 0.6, rot: 0, levels: 4, bins: 3 }) as unknown as WhRack;
const item = (o: Partial<WhFloorItem>): WhFloorItem => ({ ...cleanItem(o), id: id(), floor_id: "F" });
const col = (y: number) => ({ id: `c${y}`, floor_id: "F", kind: "column", label: "", pos_x: 7.5, pos_y: y, width: 0.4, depth: 0.4 });
const real = { racks: [rack(0), rack(1)], zones: [], parts: [col(5.5), col(10.5), { id: "w", floor_id: "F", kind: "window", label: "", pos_x: 8, pos_y: 2.1, width: 0.2, depth: 1.2 }],
  items: [item({ kind: "worktable", pos_x: 1, pos_y: 5 }), item({ kind: "lamp_tube", pos_x: 2, pos_y: 6 })] } as unknown as WhFloorSnapshot;

describe("ห้องตัวอย่าง", () => {
  it("ห้องเย็บวางครบทุกชิ้น ไม่ชนกัน/เสา/ขอบ และเก้าอี้ไม่ชน", () => {
    const r = applyRoom(real, room, 8, 24, "F", id, th), put = r.snapshot.items!.filter((x) => !x.parked);
    expect(r.skipped).toBe(0); expect(put.length).toBe(room.pieces.length);
    for (const x of put) expect(itemFits(x, put, [], r.snapshot.parts, 8, 24), `${x.ref ?? x.kind} ${x.pos_x},${x.pos_y}`).toBe(true);
    expect(put.filter((x) => seatBlocked(x, put, [], r.snapshot.parts, 8, 24)).map((x) => `${x.ref} ${x.pos_x},${x.pos_y}`)).toEqual([]);
    expect(put.filter((x) => ["mc-walk", "desk-sewing", "mc-cylinder"].includes(x.ref ?? "")).length).toBe(21);
  });
  it("ชั้นที่ยังไม่มีเสา: ใส่เสาตามรูป 3 ต้น และยังวางครบ เก้าอี้ไม่ชน", () => {
    const r = applyRoom({ ...real, parts: [] }, room, 8, 24, "F", id, th), put = r.snapshot.items!.filter((x) => !x.parked);
    expect(r.skipped).toBe(0); expect(r.snapshot.parts.filter((p) => p.kind === "column").length).toBe(3);
    expect(put.filter((x) => seatBlocked(x, put, [], r.snapshot.parts, 8, 24)).map((x) => `${x.ref} ${x.pos_x},${x.pos_y}`)).toEqual([]);
  });
  it("ของเดิมไม่หาย: ชั้นวาง/โต๊ะไปที่พัก id เดิม · โคมไม่อยู่ในร่าง · ของจริงไม่ถูกแก้", () => {
    const before = JSON.stringify(real), r = applyRoom(real, room, 8, 24, "F", id, th);
    expect(r.snapshot.racks.map((x) => [x.id, x.parked])).toEqual([["r0", true], ["r1", true]]);
    expect(r).toMatchObject({ parked: 3, left: 1 }); expect(r.snapshot.parts.filter((p) => p.kind === "column").length).toBe(2);
    expect(JSON.stringify(real)).toBe(before);
  });
  it("ชั้นเล็กกว่าห้อง = ไม่ให้เลือก · นับของที่อยู่บนช่องบันได", () => {
    expect(roomsFor(8, 24).length).toBe(1); expect(roomsFor(7, 24)).toEqual([]);
    const put = applyRoom(real, room, 8, 24, "F", id, th).snapshot.items!;
    expect(roomOverHole(put, [])).toBe(0); expect(roomOverHole(put, [{ pos_x: 3.5, pos_y: 0, width: 4, depth: 4.5 }])).toBeGreaterThan(0);
  });
  it("โมเดลใหม่และเก้าอี้ทุกแบบวาดออกมา ขนาดไม่ติดลบ", () => {
    for (const c of WH_CATALOG) { let k = 0; drawCatShape(c.shape, c.w, c.d, c.h, c.color, c.lv?.[2] ?? 1, (...a) => { k++; for (const v of a.slice(3, 6)) expect(v as number, c.key).toBeGreaterThan(0); }); expect(k, c.key).toBeGreaterThan(0); }
    for (const s of SEAT_KINDS) { let k = 0; drawSeat(0, 0, 1, "#D9482F", () => { k++; }, s); expect(k).toBeGreaterThan(0); }
  });
});
