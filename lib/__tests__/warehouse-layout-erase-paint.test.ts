import { describe, it, expect } from "vitest";
import { planWallErase, planWallRestore, clampIntoFloor, partFits, roomRectsAt, paintLegend, paintZoneColor, samePaintZone, cleanZone, cleanPart, wallSegments, structureBlockers, isOpening, PAINT_DEFAULT_COLOR, WALL_T, type WhFloorPart, type WhFloorZone } from "../warehouse-layout";

const wall = (id: string, x: number, y: number, w: number, d: number): WhFloorPart => ({ id, floor_id: "f", kind: "wall", label: "", pos_x: x, pos_y: y, width: w, depth: d });
const op = (id: string, kind: "door" | "window" | "gap", x: number, y: number, w: number, d: number): WhFloorPart => ({ id, floor_id: "f", kind, label: "", pos_x: x, pos_y: y, width: w, depth: d });
const zone = (id: string, label: string, x: number, y: number, w: number, d: number, extra: Partial<WhFloorZone> = {}): WhFloorZone => ({ id, floor_id: "f", label, kind: "paint", pos_x: x, pos_y: y, width: w, depth: d, ...extra });

describe("ยางลบผนัง (planWallErase)", () => {
  // ตึก 10×8 · ผนังภายในแนวนอน y=4 ยาวเต็ม
  const inner = wall("w1", 0, 3.9, 10, WALL_T);
  it("ลากกลางผนังภายใน = เหลือ 2 ข้าง", () => {
    const p = planWallErase([inner], 10, 8, { horiz: true, a: 4, b: 6, at: 4 });
    expect(p.kind).toBe("interior");
    if (p.kind !== "interior") return;
    expect(p.keep).toHaveLength(2);
    expect(p.keep[0]).toMatchObject({ pos_x: 0, width: 4 });
    expect(p.keep[1]).toMatchObject({ pos_x: 6, width: 4 });
  });
  it("ลากคลุมทั้งเส้น = ลบทั้งเส้น · ช่วงที่เหลือสั้นกว่า 20 ซม. ทิ้ง", () => {
    const p = planWallErase([inner], 10, 8, { horiz: true, a: 0.1, b: 9.95, at: 4 });
    expect(p.kind === "interior" && p.keep.length).toBe(0);
  });
  it("ประตูในช่วงที่ลบ = ไปด้วย · ประตูในส่วนที่เหลือ = อยู่ต่อ", () => {
    const d1 = op("d1", "door", 4.5, 3.9, 1, WALL_T), d2 = op("d2", "door", 1, 3.9, 1, WALL_T);
    const p = planWallErase([inner, d1, d2], 10, 8, { horiz: true, a: 4, b: 6, at: 4 });
    expect(p.kind === "interior" && p.drop.map((o) => o.id)).toEqual(["d1"]);
  });
  it("ผนังรอบตึก = เจาะช่องโล่ง (ลบทั้งเส้นไม่ได้)", () => {
    const p = planWallErase([], 10, 8, { horiz: true, a: 3, b: 5, at: -WALL_T / 2 });
    expect(p.kind).toBe("perimeter");
    if (p.kind !== "perimeter") return;
    expect(p.side).toBe("n");
    expect(p.gap).toMatchObject({ pos_x: 3, width: 2, depth: WALL_T });
  });
  it("ช่องโล่งเล็กสุด 50 ซม. · รวมกับช่องโล่งเดิมที่ทับ", () => {
    const g = op("g1", "gap", 4.5, 8, 2, WALL_T);
    const p = planWallErase([g], 10, 8, { horiz: true, a: 6, b: 6.1, at: 8 + WALL_T / 2 });
    expect(p.kind).toBe("perimeter");
    if (p.kind !== "perimeter") return;
    expect(p.gap.pos_x).toBe(4.5);
    expect(p.gap.width).toBeCloseTo(2, 3);   // 5.8-6.3 อยู่ในช่องเดิม 4.5-6.5 ทั้งหมด
    expect(p.drop.map((o) => o.id)).toEqual(["g1"]);
  });
  it("ไม่ตรงผนังไหน = none", () => {
    expect(planWallErase([inner], 10, 8, { horiz: true, a: 3, b: 5, at: 2 }).kind).toBe("none");
  });
  it("ช่องโล่ง = ช่องเปิด · ผนังช่วงนั้นหาย · ไม่กันการวาง", () => {
    const g = op("g1", "gap", 3, -WALL_T, 2, WALL_T);
    expect(isOpening("gap")).toBe(true);
    expect(structureBlockers([g], 10, 8)).toHaveLength(0);
    expect(wallSegments([g], 10, 8).filter((s) => s.side === "n")).toHaveLength(1);
    expect(cleanPart({ kind: "gap", pos_x: 3, pos_y: -0.2, width: 2, depth: 0.2, sill_h: 1, height: 2 })).toMatchObject({ kind: "gap", sill_h: null, height: null });
  });
});

describe("ถังสี (roomRectsAt)", () => {
  it("ไม่มีผนังภายใน = ทั้งพื้น", () => {
    const r = roomRectsAt([], 10, 8, 5, 4)!;
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ pos_x: 0, pos_y: 0, width: 10, depth: 8 });
  });
  it("ผนังแบ่งครึ่ง = เติมแค่ห้องที่แตะ", () => {
    const r = roomRectsAt([wall("w", 0, 3.9, 10, WALL_T)], 10, 8, 5, 6)!;
    const area = r.reduce((s, x) => s + x.width * x.depth, 0);
    expect(area).toBeGreaterThan(38); expect(area).toBeLessThan(41);
    expect(Math.min(...r.map((x) => x.pos_y))).toBeGreaterThanOrEqual(4);
  });
  it("ห้องรูปตัว L = หลายสี่เหลี่ยม ไม่ทับกัน", () => {
    // ห้องล่างขวา 5×4 ถูกกั้น → ที่เหลือเป็นรูปตัว L
    const r = roomRectsAt([wall("a", 5, 4, WALL_T, 4), wall("b", 5, 3.9, 5, WALL_T)], 10, 8, 1, 1)!;
    expect(r.length).toBeGreaterThanOrEqual(2);
    const area = r.reduce((s, x) => s + x.width * x.depth, 0);
    expect(area).toBeGreaterThan(58); expect(area).toBeLessThan(61);
  });
  it("แตะบนผนัง / นอกพื้น = null", () => {
    expect(roomRectsAt([wall("w", 0, 3.9, 10, WALL_T)], 10, 8, 5, 4)).toBeNull();
    expect(roomRectsAt([], 10, 8, 11, 4)).toBeNull();
  });
});

describe("โซนสี + คำอธิบายสี", () => {
  const sz = [{ id: "z-fg", code: "FG", name: "สินค้าสำเร็จรูป", kind: "fg" }];
  it("สี: ตั้งเอง > ตามโซนสต๊อก > ค่าเริ่ม", () => {
    expect(paintZoneColor({ color: "#112233", warehouse_id: "z-fg" }, sz)).toBe("#112233");
    expect(paintZoneColor({ color: null, warehouse_id: "z-fg" }, sz, { "z-fg": "#ABCDEF" })).toBe("#ABCDEF");
    expect(paintZoneColor({ color: null, warehouse_id: null })).toBe(PAINT_DEFAULT_COLOR);
  });
  it("รวมชิ้นชื่อ+สีเดียวกัน · พื้นที่รวม · เรียงใหญ่ก่อน", () => {
    const zs = [zone("1", "รับของ", 0, 0, 2, 2, { color: "#FAC775" }), zone("2", "รับของ", 3, 0, 1, 2, { color: "#FAC775" }), zone("3", "แพ็ก", 0, 3, 5, 3, { color: "#5DCAA5" }),
      { ...zone("4", "ลิฟต์", 0, 0, 1, 1), kind: "lift" as const }];
    const rows = paintLegend(zs);
    expect(rows.map((r) => [r.label, r.area])).toEqual([["แพ็ก", 15], ["รับของ", 6]]);
    expect(samePaintZone(zs[0], zs).map((z) => z.id)).toEqual(["1", "2"]);
  });
  it("cleanZone เก็บสี/โซนสต๊อกเฉพาะโซนสี", () => {
    const uuid = "123e4567-e89b-12d3-a456-426614174000";
    expect(cleanZone({ kind: "paint", label: "A", color: "#5dcaa5", warehouse_id: uuid, pos_x: 0, pos_y: 0, width: 2, depth: 2 })).toMatchObject({ kind: "paint", color: "#5DCAA5", warehouse_id: uuid });
    expect(cleanZone({ kind: "pack", color: "#5dcaa5", warehouse_id: uuid })).toMatchObject({ color: null, warehouse_id: null });
    expect(cleanZone({ kind: "paint", color: "red", warehouse_id: "x" })).toMatchObject({ color: null, warehouse_id: null });
  });
});

describe("วาดผนังทับตรงที่ลบไป (บั๊ก 2026-12-10)", () => {
  // ข้อมูลจริงของเจ้าของ: ตึก 10.5×20 · ผนังรอบตึกด้านตะวันตกถูกเจาะช่องโล่ง y 1.5→13
  const gap = op("g", "gap", -WALL_T, 1.5, WALL_T, 11.5);
  it("วาดตรงแนวขอบตึกทับช่องโล่ง = ปิดช่องกลับ (เหลือส่วนที่ไม่ได้วาด)", () => {
    const p = planWallRestore([gap], 10.5, 20, { pos_x: -0.1, pos_y: 4, width: WALL_T, depth: 5 })!;
    expect(p.side).toBe("w");
    expect(p.drop.map((g) => g.id)).toEqual(["g"]);
    expect(p.keep).toEqual([{ pos_x: -WALL_T, pos_y: 1.5, width: WALL_T, depth: 2.5 }, { pos_x: -WALL_T, pos_y: 9, width: WALL_T, depth: 4 }]);
  });
  it("วาดคลุมทั้งช่อง = ผนังกลับมาเต็ม", () => {
    expect(planWallRestore([gap], 10.5, 20, { pos_x: -0.1, pos_y: 1, width: WALL_T, depth: 13 })!.keep).toEqual([]);
  });
  it("วาดเข้ามาในพื้น / ไม่มีช่องโล่ง = ไม่ใช่การปิดช่อง", () => {
    expect(planWallRestore([gap], 10.5, 20, { pos_x: 0.9, pos_y: 4, width: WALL_T, depth: 5 })).toBeNull();
    expect(planWallRestore([], 10.5, 20, { pos_x: -0.1, pos_y: 4, width: WALL_T, depth: 5 })).toBeNull();
  });
  it("ผนังเลยขอบพื้น = ตัดส่วนเกิน + ดันเข้ามา · เลยมาก = ไม่รับ", () => {
    expect(clampIntoFloor({ pos_x: -0.1, pos_y: 2, width: WALL_T, depth: 5 }, 10.5, 20)).toEqual({ pos_x: 0, pos_y: 2, width: WALL_T, depth: 5 });
    expect(clampIntoFloor({ pos_x: 8, pos_y: 5, width: 4, depth: WALL_T }, 10.5, 20)).toEqual({ pos_x: 8, pos_y: 5, width: 2.5, depth: WALL_T });
    expect(clampIntoFloor({ pos_x: -2, pos_y: 2, width: WALL_T, depth: 5 }, 10.5, 20)).toBeNull();
  });
  it("ผนังใหม่ต่อปลาย/ทับผนังเดิม · ทับโซนสี = วางได้ (กันแค่ชั้นวาง/วัตถุ)", () => {
    const old = wall("w1", 0, 3.9, 5, WALL_T);
    const nw = wall("w2", 5, 3.9, 3, WALL_T), over = wall("w3", 2, 3.9, 2, WALL_T);
    expect(partFits(nw, [old], [], 10, 8)).toBe(true);
    expect(partFits(over, [old], [], 10, 8)).toBe(true);
    expect(partFits(nw, [old], [{ pos_x: 6, pos_y: 3, width: 1, depth: 2 }], 10, 8)).toBe(false);
  });
});
