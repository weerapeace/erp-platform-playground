import { describe, expect, it } from "vitest";
import { arrangeSteps, cleanSteps, flowCapacity, flowRoute, routeScore, starterSteps, stepFits, stepLoad, type FlowStep } from "@/lib/warehouse-flow";
import type { WhLayoutTree } from "@/lib/warehouse-layout";

let n = 0;
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const S = id(), A = id(), B = id(), F1 = id(), F2 = id(), G1 = id();
const tree = (over: Partial<WhLayoutTree> = {}): WhLayoutTree => ({
  sites: [{ id: S, name: "S", sort: 0, grid_w: 60, grid_d: 40 }],
  buildings: [
    { id: A, site_id: S, code: "A", name: "A", pos_x: 0, pos_y: 0, width: 10, depth: 8, sort: 0 },
    { id: B, site_id: S, code: "B", name: "B", pos_x: 20, pos_y: 0, width: 10, depth: 8, sort: 1 },
  ],
  floors: [{ id: F1, building_id: A, name: "1F", sort: 0 }, { id: F2, building_id: A, name: "2F", sort: 1 }, { id: G1, building_id: B, name: "1F", sort: 0 }],
  racks: [], zones: [], parts: [], items: [], ...over,
});
const step = (x: number, y: number, o: Partial<FlowStep> = {}): FlowStep => ({ id: id(), name: "s", name_en: "", kind: "other", floor_id: F1, pos_x: x, pos_y: y, width: 1, depth: 1, minutes: null, workers: 1, department_ids: [], locked: false, machine: null, rot: null, employee_ids: [], item_id: null, next: null, sit: null, colors: null, ...o });
const part = (kind: "wall" | "door" | "stairs", x: number, y: number, w: number, d: number, floor_id = F1) => ({ id: id(), floor_id, kind, label: "", pos_x: x, pos_y: y, width: w, depth: d });

describe("คอขวด", () => {
  it("ขั้นที่ทำได้น้อยสุดต่อชั่วโมง + เพิ่มคนแล้วได้เท่าไร", () => {
    const a = step(0, 0, { minutes: 3 }), b = step(2, 0, { minutes: 15, workers: 3 }), c = step(4, 0, { minutes: 4 });
    const r = flowCapacity([a, b, c]);
    expect(r.rate).toBe(12); expect(r.bottlenecks).toEqual([b.id]); expect(r.plusOne).toBe(15);
    expect(r.tone[a.id]).toBe("ok"); expect(r.tone[c.id]).toBe("warn");
  });
  it("ยังไม่กรอกนาที = ไม่เดา", () => {
    const a = step(0, 0), b = step(2, 0, { minutes: 5 });
    expect(flowCapacity([a]).rate).toBeNull();
    const r = flowCapacity([a, b]); expect(r.missing).toEqual([a.id]); expect(r.bottlenecks).toEqual([]);
  });
  it("งานค้างรวมทุกแผนกที่ผูก + ชั่วโมงที่ต้องใช้", () => {
    const d1 = id(), d2 = id(), s = step(0, 0, { department_ids: [d1, d2], minutes: 6 });
    expect(stepLoad(s, [{ department_id: d1, pieces: 30, orders: 1 }, { department_id: d2, pieces: 10, orders: 2 }, { department_id: id(), pieces: 99, orders: 1 }])).toEqual({ pieces: 40, orders: 3, hours: 4 });
    expect(stepLoad(step(0, 0), [])).toBeNull();
  });
});

describe("เส้นทางเดิน", () => {
  it("ที่โล่ง = เส้นตรง", () => { const r = flowRoute(tree(), [step(1, 3), step(7, 3)]); expect(r.meters).toBeCloseTo(6, 0); expect(r.legs[0].warn).toEqual([]); });
  it("มีผนังขวาง = ลอดประตู ไม่ทะลุผนัง", () => {
    const parts = [part("wall", 5, 0, 0.2, 8), part("door", 5, 6.5, 0.2, 1)];
    const r = flowRoute(tree({ parts }), [step(1, 1), step(8, 1)]);
    expect(r.legs[0].warn).toEqual([]); expect(r.meters).toBeGreaterThan(11);
    const y = r.legs[0].segs[0].pts.filter((p) => Math.abs(p.x - 5.1) < 1).map((p) => p.y); expect(Math.max(...y)).toBeGreaterThan(6.4);
  });
  it("ผนังไม่มีประตู = แจ้งว่าทางถูกขวาง", () => { expect(flowRoute(tree({ parts: [part("wall", 5, 0, 0.2, 8)] }), [step(1, 1), step(8, 1)]).legs[0].warn).toContain("blocked"); });
  it("ข้ามชั้น: ผ่านบันได และแจ้งเมื่อไม่มีบันได", () => {
    const up = step(1, 1, { floor_id: F2 });
    const r = flowRoute(tree({ parts: [part("stairs", 8, 4, 1.2, 3)] }), [step(1, 1), up]);
    expect(r.legs[0].floors).toBe(1); expect(r.legs[0].warn).toEqual([]); expect(r.legs[0].segs.map((s) => s.floor_id)).toEqual([F1, F2]); expect(r.seconds).toBeGreaterThan(r.meters);
    expect(flowRoute(tree(), [step(1, 1), up]).legs[0].warn).toContain("no_stairs");
  });
  it("ข้ามตึก: ออกประตู เดินนอกตึก เข้าประตู", () => {
    const parts = [part("door", 10, 3, 0.2, 1), part("door", -0.2, 3, 0.2, 1, G1)];
    const r = flowRoute(tree({ parts }), [step(7, 3), step(2, 3, { floor_id: G1 })]);
    expect(r.legs[0].warn).toEqual([]); expect(r.legs[0].segs.map((s) => s.floor_id)).toEqual([F1, null, G1]); expect(r.meters).toBeGreaterThan(14); expect(r.meters).toBeLessThan(17);
    expect(flowRoute(tree(), [step(7, 3), step(2, 3, { floor_id: G1 })]).legs[0].warn).toContain("no_exit");
  });
  it("นับจุดที่เส้นทางตัดกัน", () => {
    expect(flowRoute(tree(), [step(0, 0), step(8, 6), step(8, 0), step(0, 6)]).crossings).toHaveLength(1);
    expect(flowRoute(tree(), [step(0, 0), step(8, 0), step(8, 6), step(0, 6)]).crossings).toHaveLength(0);
  });
});

it("วางจุดงานทับบันได/ผนัง/จุดงานอื่นไม่ได้", () => {
  const t = tree({ parts: [part("stairs", 6, 2, 1.2, 3), part("wall", 3, 0, 0.2, 8)] }), a = step(0, 0);
  expect(stepFits(t, [a], step(6, 3))).toBe(false); expect(stepFits(t, [a], step(2.5, 3))).toBe(false); expect(stepFits(t, [a], step(0.5, 0.5))).toBe(false); expect(stepFits(t, [a], step(0, 5))).toBe(true);
});

describe("ช่วยจัดผัง", () => {
  const messy = () => [step(0, 0), step(8, 6), step(1, 6), step(8, 0), step(4, 3)];
  it("ได้ผังที่ดีขึ้น ไม่ทับกัน ไม่ทับผนัง", () => {
    const t = tree({ parts: [part("wall", 5, 0, 0.2, 5)] }), a = messy(), b = arrangeSteps(t, a)!;
    expect(b).not.toBeNull(); expect(routeScore(flowRoute(t, b))).toBeLessThan(routeScore(flowRoute(t, a)));
    for (const s of b) expect(stepFits(t, b, s)).toBe(true);
    expect(b.map((s) => s.id)).toEqual(a.map((s) => s.id));
  });
  it("ขั้นที่ล็อกไม่ขยับ", () => { const a = messy(); a[1].locked = true; const b = arrangeSteps(tree(), a)!; expect([b[1].pos_x, b[1].pos_y]).toEqual([8, 6]); });
  it("จัดซ้ำบนผังที่ดีแล้ว = บอกว่าไม่มีดีกว่า", () => { const b = arrangeSteps(tree(), messy())!; const c = arrangeSteps(tree(), b); if (c) expect(arrangeSteps(tree(), c)).toBeNull(); });
  it("ชุดตั้งต้นวางได้จริง และไม่ใส่นาทีให้เอง", () => { const t = tree(), s = starterSteps(t, F1, id); expect(s.length).toBeGreaterThan(5); expect(s.every((x) => x.minutes === null && stepFits(t, s, x))).toBe(true); });
});

it("ทำความสะอาดข้อมูล: ตัดแถวเสีย/ซ้ำ จำกัดค่า", () => {
  const s = step(1, 1);
  const r = cleanSteps([s, s, { id: "x" }, { ...step(2, 2), minutes: -3, workers: 0, kind: "zzz", name: "" }]);
  expect(r).toHaveLength(2); expect(r[1]).toMatchObject({ minutes: null, workers: 1, kind: "other", name: "อื่น ๆ" });
});
