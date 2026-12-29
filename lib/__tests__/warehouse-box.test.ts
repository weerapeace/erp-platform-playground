import { describe, expect, it } from "vitest";
import { boxDoor, planBox, cellAt, cellBoxPoint, cellLine, trimCorners } from "../warehouse-box";
import { WALL_T, cleanPart, doorClearance, partFits, rectsOverlap, wallSegments, type WhFloorPart } from "../warehouse-layout";

const W = 10, D = 8;
const plan = (x0: number, y0: number, x1: number, y1: number, lines: { pos_x: number; pos_y: number; width: number; depth: number }[] = [], t = WALL_T) =>
  planBox({ x: x0, y: y0 }, { x: x1, y: y1 }, { W, D, t, lines, tol: 0.15 });
const part = (id: string, v: Partial<WhFloorPart>): WhFloorPart => ({ id, floor_id: "f", ...cleanPart(v) }) as WhFloorPart;

describe("วาดผนังเป็นกล่อง", () => {
  it("กลางห้อง = 4 ด้าน ไม่ทับกัน ลากกลับทางได้ผลเดียวกัน", () => {
    const p = plan(2, 2, 6, 5)!;
    expect(p.pieces.map((x) => x.side)).toEqual(["n", "s", "w", "e"]);
    expect([p.w, p.d, p.area]).toEqual([4, 3, 12]);
    for (const a of p.pieces) for (const b of p.pieces) if (a !== b) expect(rectsOverlap(a.rect, b.rect)).toBe(false);
    expect(plan(6, 5, 2, 2)).toEqual(p);
    expect(p.pieces[0].rect).toEqual({ pos_x: 1.9, pos_y: 1.9, width: 4.2, depth: 0.2 });
  });
  it("แคบเกิน = ไม่ใช่กล่อง (วาดเป็นเส้น)", () => { expect(plan(2, 2, 6, 2)).toBeNull(); expect(plan(2, 2, 6, 2.25)).toBeNull(); });
  it("มุมห้อง ใช้ผนังรอบตึก 2 ด้าน และผนังใหม่ไม่เลยพื้น", () => {
    const p = plan(-0.5, 0, 3, 3)!;
    expect(p.shared).toEqual(["n", "w"]); expect(p.pieces).toHaveLength(2);
    for (const x of p.pieces) { expect(x.rect.pos_x).toBeGreaterThanOrEqual(0); expect(x.rect.pos_y).toBeGreaterThanOrEqual(0); }
    expect(plan(0, 0, W, D)!.pieces).toHaveLength(0);
  });
  it("ห้องติดกัน ใช้ผนังเดิมร่วม · ยาวกว่าผนังเดิม = สร้างเฉพาะส่วนที่ขาด", () => {
    const old = plan(2, 2, 5, 5)!.pieces.map((x) => x.rect);
    const same = plan(5, 2, 8, 5, old)!;
    expect(same.shared).toEqual(["w"]);
    for (const x of same.pieces) for (const o of old) expect(rectsOverlap(x.rect, o)).toBe(false);
    const more = plan(5, 2, 8, 7, old)!;
    const w = more.pieces.filter((x) => x.side === "w");
    expect(w).toHaveLength(1); expect(w[0].rect.pos_y).toBeCloseTo(5.1); for (const x of more.pieces) for (const o of old) expect(rectsOverlap(x.rect, o)).toBe(false); expect(w[0].rect.pos_y + w[0].rect.depth).toBeCloseTo(6.9);
  });
  it("ผนังเดิมเหลื่อมนิดเดียว = ขยับไปแนวเดียวกัน · ผนังที่แค่แตะมุมไม่นับ", () => {
    const p = plan(2, 2, 5, 5, [{ pos_x: 2, pos_y: 2.02, width: 3, depth: 0.2 }])!;
    expect(p.y0).toBeCloseTo(2.12); expect(p.shared).toContain("n");
    expect(plan(2, 2, 5, 5, [{ pos_x: 5, pos_y: 1.9, width: 3, depth: 0.2 }])!.shared).toEqual([]);
  });
  it("ประตูอยู่บนผนังใหม่ทุกด้าน เปิดเข้าห้องก่อน และผ่านกติกาเดิม", () => {
    const p = plan(2, 2, 6, 6)!, walls = p.pieces.map((x, i) => part(`w${i}`, { kind: "wall", ...x.rect }));
    for (const s of ["n", "s", "w", "e"] as const) {
      const d = boxDoor(p, s)!, door = part("d", { kind: "door", ...d.rect, swing: d.swings[0] });
      expect(partFits(door, walls, [], W, D)).toBe(true);
      const c = doorClearance(door, wallSegments(walls, W, D), W, D)!;
      expect(c.pos_x >= 2 && c.pos_y >= 2 && c.pos_x + c.width <= 6 && c.pos_y + c.depth <= 6).toBe(true);
    }
  });
  it("ด้านที่ใช้ผนังเดิม หรือสั้นเกิน = ไม่ใส่ประตู", () => { expect(boxDoor(plan(0, 0, 3, 3)!, "n")).toBeNull(); expect(boxDoor(plan(2, 2, 2.5, 5)!, "n")).toBeNull(); });
  it("ราวกั้น: หยุดที่ผิวผนังเดิม ไม่ทับ", () => {
    const wall = { pos_x: 1, pos_y: 1.9, width: 7, depth: 0.2 }, p = plan(2, 2, 5, 5, [wall], 0.08)!;
    expect(p.shared).toEqual(["n"]);
    for (const x of p.pieces) expect(rectsOverlap(x.rect, wall)).toBe(false);
  });
});

describe("เล็งเป็นช่อง", () => {
  const F = { W: 6, D: 4.5, t: 0.2, lines: [] as { pos_x: number; pos_y: number; width: number; depth: number }[], onEdge: true };
  it("กดตรงไหนในช่องก็ได้ช่องเดิม · เศษท้ายพื้นรวมกับช่องสุดท้าย", () => {
    for (const v of [1.01, 1.12, 1.24]) expect(cellAt(v, 0.25, 6)).toEqual({ lo: 1, hi: 1.25, c: 1.125 });
    expect(cellAt(6.02, 0.25, 6.05)).toEqual({ lo: 5.75, hi: 6.05, c: 5.9 });
    expect(cellAt(6.2, 0.5, 6.3)).toEqual({ lo: 6, hi: 6.3, c: 6.15 });
    expect(cellAt(-3, 0.5, 6).lo).toBe(0); expect(cellAt(99, 0.5, 6).hi).toBe(6);
  });
  it("เส้นอยู่กลางแถวช่องที่เริ่มกด กินเต็มช่อง ทั้งแนวนอนและแนวตั้ง", () => {
    expect(cellLine({ x: 1.1, y: 2.2 }, { x: 2.6, y: 2.45 }, { ...F, step: 0.5 })).toEqual({ pos_x: 1, pos_y: 2.15, width: 2, depth: 0.2 });
    expect(cellLine({ x: 1.1, y: 3.2 }, { x: 1.4, y: 1.6 }, { ...F, step: 0.5 })).toEqual({ pos_x: 1.15, pos_y: 1.5, width: 0.2, depth: 2 });
    expect(cellLine({ x: 1.05, y: 2.1 }, { x: 1.2, y: 2.1 }, { ...F, step: 0.25 })).toMatchObject({ pos_x: 1, width: 0.25 });
  });
  it("ช่องริมสุด = แนวผนังรอบตึก (เฉพาะผนัง และช่องไม่ใหญ่)", () => {
    expect(cellLine({ x: 1, y: 0.1 }, { x: 3, y: 0.1 }, { ...F, step: 0.25 }).pos_y).toBeCloseTo(-0.1);
    expect(cellLine({ x: 1, y: 0.1 }, { x: 3, y: 0.1 }, { ...F, step: 0.25, onEdge: false }).pos_y).toBeCloseTo(0.025);
    expect(cellLine({ x: 1, y: 0.1 }, { x: 3, y: 0.1 }, { ...F, step: 1 }).pos_y).toBeCloseTo(0.4);
  });
  it("ปลายชนผิวผนังขวาง ทั้งขาดและเกิน · ไกลกว่าครึ่งช่องไม่ดูด", () => {
    const wall = { pos_x: 3.15, pos_y: 1, width: 0.2, depth: 3 }, o = { ...F, step: 0.5, lines: [wall] };
    const end = (x: number) => { const r = cellLine({ x: 1.1, y: 2.2 }, { x: x, y: 2.2 }, o); return r.pos_x + r.width; };
    expect(end(2.9)).toBeCloseTo(3.15); expect(end(3.2)).toBeCloseTo(3.15); expect(end(2.2)).toBeCloseTo(2.5);
    expect(cellLine({ x: 5, y: 2.2 }, { x: 3.6, y: 2.2 }, o).pos_x).toBeCloseTo(3.35);
  });
  it("ต่อผนังแนวเดียวกันที่เยื้อง = แนวเดียวกัน ปลายชนปลาย", () => {
    const old = { pos_x: 1, pos_y: 1.9, width: 1, depth: 0.2 };
    expect(cellLine({ x: 2.1, y: 2.2 }, { x: 3.2, y: 2.2 }, { ...F, step: 0.5, lines: [old] })).toEqual({ pos_x: 2, pos_y: 1.9, width: 1.5, depth: 0.2 });
  });
  it("กล่อง: มุม = กลางช่อง · ช่องริม = ใช้ผนังรอบตึก แม้ช่อง 1 ม.", () => {
    expect(cellBoxPoint({ x: 1.1, y: 1.4 }, 0.5, 6, 4.5)).toEqual({ x: 1.25, y: 1.25 });
    const a = cellBoxPoint({ x: 0.3, y: 1.4 }, 1, 6, 4.5), b = cellBoxPoint({ x: 3.4, y: 3.2 }, 1, 6, 4.5);
    const p = planBox(a, b, { W: 6, D: 4.5, t: 0.2, lines: [], tol: 0.55, maxTol: 1.05 })!;
    expect(p.shared).toEqual(["w"]); expect([p.w, p.d]).toEqual([3.5, 2]);
  });
  it("มุมที่สองเส้นชนกัน = ไม่มีติ่ง · เลยมายาวกว่าติ่ง = ไม่แตะ", () => {
    const old = { id: "a", ...cellLine({ x: 1.1, y: 2.2 }, { x: 3.2, y: 2.2 }, { ...F, step: 0.5 }) };
    const ln = cellLine({ x: 1.2, y: 0.8 }, { x: 1.2, y: 2.3 }, { ...F, step: 0.5, lines: [old] });
    expect(ln.pos_y + ln.depth).toBeCloseTo(2.15);
    expect(trimCorners(ln, [old], 0.5)).toEqual([{ ...old, pos_x: 1.15, width: 2.35 }]);
    const far = cellLine({ x: 2.2, y: 0.8 }, { x: 2.2, y: 2.3 }, { ...F, step: 0.5, lines: [old] });
    expect(trimCorners(far, [old], 0.5)).toEqual([]);
  });
});
