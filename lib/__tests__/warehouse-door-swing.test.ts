import { describe, expect, it } from "vitest";
import { cleanPart, DOOR_SLIDE_CLEAR, WALL_T, doorClearance, flipDoorSwing, snapshotKey, wallSegments, type WhFloorPart } from "@/lib/warehouse-layout";
import { mirrorPart } from "@/lib/warehouse-mirror";

const W = 10, D = 8;
const part = (o: Partial<WhFloorPart>): WhFloorPart => ({ id: "x", floor_id: "f", kind: "door", label: "", pos_x: 0, pos_y: 0, width: 1, depth: 0.15, ...o });
const wall = part({ id: "w", kind: "wall", pos_x: 0, pos_y: 4, width: 10, depth: 0.1 });
const inner = part({ id: "d", pos_x: 3, pos_y: 4, width: 1, depth: 0.1 });
const south = part({ id: "s", pos_x: 3, pos_y: D, width: 1, depth: WALL_T });
const segs = wallSegments([wall], W, D);

describe("ทิศเปิดประตู", () => {
  it("ไม่เลือกทิศ = กันทั้งสองฝั่งเหมือนเดิม", () => {
    const c = doorClearance(inner, segs, W, D)!;
    expect(c.pos_y).toBeCloseTo(3); expect(c.depth).toBeCloseTo(2.1);
  });
  it("เลือกทิศ = กันฝั่งเดียว", () => {
    const a = doorClearance({ ...inner, swing: "in1" }, segs, W, D)!, b = doorClearance({ ...inner, swing: "out2" }, segs, W, D)!;
    expect(a.pos_y).toBeCloseTo(4.1); expect(a.depth).toBeCloseTo(1);
    expect(b.pos_y).toBeCloseTo(3); expect(b.depth).toBeCloseTo(1);
  });
  it("ผนังรอบตึก: เข้าใน = กันในตึก · ออกนอก = ไม่กินที่", () => {
    expect(doorClearance({ ...south, swing: "in1" }, segs, W, D)).toEqual(doorClearance(south, segs, W, D));
    expect(doorClearance({ ...south, swing: "out1" }, segs, W, D)).toBeNull();
  });
  it("ประตูม้วน/เลื่อน = เว้นแค่ 60 ซม. ไม่ว่าจะมีทิศไหม", () => {
    for (const swing of [null, "out1"] as const) {
      const c = doorClearance({ ...south, width: 3, style: "roller", swing }, segs, W, D)!;
      expect(c.depth).toBeCloseTo(DOOR_SLIDE_CLEAR);
    }
  });
  it("พลิกให้เปิดอีกฝั่ง: เลือกฝั่งที่ว่าง คงบานพับ · อีกฝั่งติดของ/ประตูเลื่อน = null", () => {
    const want = { pos_x: 3, pos_y: 4.2, width: 1, depth: 0.5 };
    expect(flipDoorSwing({ ...inner, swing: "in2" }, want, [wall, inner], [], W, D)).toBe("out2");
    expect(flipDoorSwing(inner, want, [wall, inner], [], W, D)).toBe("out1");
    expect(flipDoorSwing(inner, want, [wall, inner], [{ pos_x: 3, pos_y: 3.2, width: 1, depth: 0.5 }], W, D)).toBeNull();
    expect(flipDoorSwing({ ...inner, style: "sliding" }, want, [wall, inner], [], W, D)).toBeNull();
    expect(flipDoorSwing(south, { pos_x: 3, pos_y: 7.3, width: 1, depth: 0.5 }, [south], [], W, D)).toBe("out1");
  });
  it("บันทึก: รับเฉพาะประตู + ค่าที่รู้จัก · ประวัติผังนับว่าเปลี่ยน", () => {
    expect(cleanPart({ kind: "door", swing: "out2" }).swing).toBe("out2");
    expect(cleanPart({ kind: "door", swing: "zz" as never }).swing).toBeNull();
    expect(cleanPart({ kind: "window", swing: "in1" }).swing).toBeNull();
    const snap = (p: WhFloorPart) => snapshotKey({ racks: [], zones: [], items: [], parts: [p] });
    expect(snap(inner)).not.toBe(snap({ ...inner, swing: "in1" }));
    expect(snap(inner)).toBe(snap({ ...inner, swing: null }));
  });
  it("พลิกผัง: พื้นที่หน้าประตูพลิกตาม และพลิกสองครั้ง = เดิม", () => {
    for (const base of [inner, south]) for (const swing of ["in1", "in2", "out1", "out2"] as const) for (const ax of ["x", "y"] as const) {
      const p = { ...base, swing }, m = mirrorPart(p, { width: W, depth: D }, ax);
      expect(mirrorPart(m, { width: W, depth: D }, ax).swing).toBe(swing);
      const ms = wallSegments([mirrorPart(wall, { width: W, depth: D }, ax)], W, D);
      const a = doorClearance(p, segs, W, D), b = doorClearance(m, ms, W, D);
      if (!a) { expect(b).toBeNull(); continue; }
      expect(b!.pos_x).toBeCloseTo(ax === "x" ? W - a.pos_x - a.width : a.pos_x);
      expect(b!.pos_y).toBeCloseTo(ax === "y" ? D - a.pos_y - a.depth : a.pos_y);
    }
  });
});
