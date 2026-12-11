import { describe, expect, it } from "vitest";
import { stairGeom, stairFootprint, stairHoleRails, cleanStair, cleanPart, structureBlockers, partFits, type WhFloorPart } from "@/lib/warehouse-layout";

const base: WhFloorPart = { id: "s1", floor_id: "f1", kind: "stairs", label: "", pos_x: 2, pos_y: 3, width: 2.6, depth: 3, style: "landing" };

describe("บันไดหักกลาง — ฝั่ง / ตัว U-L / ชานพัก / ขั้น", () => {
  it("ไม่ตั้งค่า = แบบเดิมทุกอย่าง (ตัว U · ชานพัก 35% ไม่เกิน 1.2 · ขั้นเท่ากันสองช่วง)", () => {
    const g = stairGeom(base);
    expect(g.shape).toBe("u");
    expect(g.hi).toBe(true);
    expect(g.land).toBeCloseTo(1.05);
    expect(g.n1).toBe(g.n2);
    expect(g.n1).toBe(Math.max(3, Math.min(10, Math.round((3 - 1.05) / 0.28))));
    expect(stairFootprint(base)).toEqual([{ pos_x: 2, pos_y: 3, width: 2.6, depth: 3 }]);
  });
  it("สลับฝั่ง = กลับด้านบันได (ช่วงล่างย้ายไปอีกฝั่ง)", () => {
    const a = stairGeom(base).rect(0, 0, 1, 1.3);
    const flip = stairGeom({ ...base, stair: { turn: stairGeom(base).turn === "l" ? "r" : "l" } }).rect(0, 0, 1, 1.3);
    expect(a.pos_x).toBeCloseTo(2);
    expect(flip.pos_x).toBeCloseTo(2 + 2.6 - 1.3);
  });
  it("ตัว L = 2 สี่เหลี่ยม เว้นมุมว่าง · พื้นที่น้อยกว่ากรอบ", () => {
    const p = { ...base, stair: { shape: "l" as const, land: 1 } };
    const fp = stairFootprint(p);
    expect(fp).toHaveLength(2);
    const area = fp.reduce((s, r) => s + r.width * r.depth, 0);
    expect(area).toBeCloseTo(2.6 * 3 - (3 - 1) * (2.6 - 1));
    // ช่องชั้นบน (2026-12-11): เจาะเฉพาะช่วงที่สูงเกินระยะเหนือหัว → ราวรอบรูปช่องจริง เว้นขอบที่บันไดขึ้นมาถึง
    expect(stairHoleRails(p).length).toBeGreaterThanOrEqual(3);
    expect(stairHoleRails(base)).toHaveLength(5);
  });
  it("ตัว L: วางชั้นวางในมุมว่างได้ · ทับตัวบันไดไม่ได้", () => {
    const p = { ...base, stair: { shape: "l" as const, land: 1 } };
    const fp = stairFootprint(p);
    const inCorner = { pos_x: 0, pos_y: 0, width: 0.3, depth: 0.3 };
    // หามุมว่าง: จุดในกรอบที่ไม่อยู่ในรูปตัว L
    let corner: typeof inCorner | null = null;
    for (const [x, y] of [[2.05, 3.05], [4.25, 3.05], [2.05, 5.65], [4.25, 5.65]]) {
      const r = { pos_x: x, pos_y: y, width: 0.3, depth: 0.3 };
      if (!fp.some((f) => r.pos_x < f.pos_x + f.width && r.pos_x + r.width > f.pos_x && r.pos_y < f.pos_y + f.depth && r.pos_y + r.depth > f.pos_y)) corner = r;
    }
    expect(corner).not.toBeNull();
    expect(partFits(p, [p], [corner!], 20, 20)).toBe(true);
    expect(partFits(p, [p], [{ ...fp[0], width: 0.3, depth: 0.3 }], 20, 20)).toBe(false);
    // ช่วงล่าง + ช่วงบน (ทึบ) + ชานพัก (ใต้โล่ง) + เสา 4 ต้น
    expect(structureBlockers([p], 20, 20)).toHaveLength(7);
  });
  it("ปรับชานพัก/จำนวนขั้นได้ · ค่าถูกจำกัดช่วง", () => {
    expect(cleanStair("stairs", "landing", { turn: "x", shape: "l", land: 9, n1: 1, n2: 40 })).toEqual({ shape: "l", land: 3, n1: 2, n2: 20 });
    expect(cleanStair("stairs", "straight", { shape: "l" })).toBeNull();
    expect(cleanStair("stairs", "landing", {})).toBeNull();
    expect(cleanPart({ ...base, stair: { turn: "r" } }).stair).toEqual({ turn: "r" });
    expect(cleanPart({ ...base, style: "straight", stair: { turn: "r" } }).stair).toBeNull();
    const g = stairGeom({ ...base, stair: { n1: 4, n2: 8 } });
    expect([g.n1, g.n2]).toEqual([4, 8]);
  });
});
