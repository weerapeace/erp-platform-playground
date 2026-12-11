import { describe, it, expect } from "vitest";
import { cleanWheels, turnWheeled, wheelBox, homeOf, atHome, homePatch, normAng, cleanRack, cleanItem } from "@/lib/warehouse-layout";

const rack = { pos_x: 2, pos_y: 3, width: 2, depth: 0.6, wheels: {} };

describe("ชั้นวาง/ของติดล้อ", () => {
  it("cleanWheels: null = ไม่ติดล้อ · {} = ติดล้อ · มุม/จุดจอดถูกจัดรูป", () => {
    expect(cleanWheels(null)).toBeNull();
    expect(cleanWheels("x")).toBeNull();
    expect(cleanWheels({})).toEqual({});
    expect(cleanWheels({ ang: 105, home: { x: 1, y: 2, w: 3, d: 1, rot: 5 } })).toEqual({ ang: 15, home: { x: 1, y: 2, w: 3, d: 1, rot: 1 } });
    expect(cleanWheels({ home: { x: 1, y: 2, w: 0, d: 1 } })).toEqual({});
  });
  it("normAng ปัดให้อยู่ 0–89.9", () => {
    expect(normAng(-15)).toBe(75);
    expect(normAng(90)).toBe(0);
    expect(normAng(NaN)).toBe(0);
  });
  it("หมุน 15° หกครั้ง = 90° → สลับกว้าง/ลึก รอบจุดกลางเดิม ไม่เหลือมุมเอียง", () => {
    let r: typeof rack & { wheels: { ang?: number } } = rack;
    for (let i = 0; i < 6; i++) r = { ...r, ...turnWheeled(r, 15) };
    expect(r.wheels.ang).toBeUndefined();
    expect(r.width).toBe(0.6); expect(r.depth).toBe(2);
    expect(r.pos_x + r.width / 2).toBeCloseTo(3); expect(r.pos_y + r.depth / 2).toBeCloseTo(3.3);
  });
  it("หมุนซ้ายจากตรง = มุม 75 ของท่าหมุน 90° · ของมี rot ก็หันตาม", () => {
    const it0 = { ...rack, rot: 0 };
    const p = turnWheeled(it0, -15);
    expect(p.wheels.ang).toBe(75);
    expect(p.rot).toBe(3);
    expect(p.width).toBe(0.6);
  });
  it("wheelBox: เอียง = กรอบกันชนใหญ่ขึ้น จุดกลางเดิม", () => {
    const b = wheelBox({ ...rack, wheels: { ang: 45 } });
    expect(b.width).toBeGreaterThan(rack.width * 0.7);
    expect(b.depth).toBeGreaterThan(rack.depth);
    expect(b.pos_x + b.width / 2).toBeCloseTo(3);
    expect(wheelBox(rack)).toBe(rack);
  });
  it("จุดจอด: ตั้ง → ย้าย → นอกจุดจอด → กลับ", () => {
    const home = homeOf(rack);
    const moved = { ...rack, pos_x: 5, wheels: { home } };
    expect(atHome({ ...rack, wheels: { home } })).toBe(true);
    expect(atHome(moved)).toBe(false);
    const back = { ...moved, ...homePatch(moved)! };
    expect(atHome(back)).toBe(true);
    expect(homePatch(rack)).toBeNull();
  });
  it("บันทึกผ่าน cleanRack/cleanItem เก็บ wheels ไว้", () => {
    expect(cleanRack({ code: "R1", wheels: { ang: 30 } }).wheels).toEqual({ ang: 30 });
    expect(cleanRack({ code: "R1" }).wheels).toBeNull();
    expect(cleanItem({ kind: "table", wheels: {} } as never).wheels).toEqual({});
  });
});

describe("ป้ายมุมเทียบจุดจอด", () => {
  it("หมุนซ้าย 15 จากจุดจอด = -15 · หมุนขวา 30 = 30 · ของมี rot นับ ±180", async () => {
    const { wheelTilt } = await import("@/lib/warehouse-layout");
    const r0 = { ...rack, wheels: { home: homeOf(rack) } };
    expect(wheelTilt(r0)).toBe(0);
    expect(wheelTilt({ ...r0, ...turnWheeled(r0, -15) })).toBe(-15);
    let r: typeof r0 = r0; r = { ...r, ...turnWheeled(r, 15) }; r = { ...r, ...turnWheeled(r, 15) };
    expect(wheelTilt(r)).toBe(30);
    const it0 = { ...rack, rot: 0, wheels: { home: homeOf({ ...rack, rot: 0 }) } };
    let i: typeof it0 = it0; for (let k = 0; k < 10; k++) i = { ...i, ...turnWheeled(i, 15) } as typeof it0;
    expect(wheelTilt(i)).toBe(150);
  });
});
