import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { assignPeople, FLOW_LOOKS, FLOW_MACHINES, KIND_MACHINE, lookFor, naturalSize, resolveSteps, sizeForWorkers, stationDir, stationLayout, stationPoint, stepRot } from "@/lib/warehouse-flow-station";
import { arrangeSteps, cleanSteps, newStep, withSpot, type FlowStep } from "@/lib/warehouse-flow";
import { WH_CAT_BY_KEY } from "@/lib/warehouse-catalog";
import type { WhFloorItem, WhLayoutResponse, WhLayoutTree } from "@/lib/warehouse-layout";
import { buildFlowPrint } from "@/lib/warehouse-flow-print";

let n = 0;
const id = () => `00000000-0000-4000-9000-${String(++n).padStart(12, "0")}`;
const S = id(), A = id(), F = id();
const tree = (items: Partial<WhFloorItem>[] = []): WhLayoutTree => ({
  sites: [{ id: S, name: "S", sort: 0, grid_w: 60, grid_d: 40 }], buildings: [{ id: A, site_id: S, code: "A", name: "A", pos_x: 0, pos_y: 0, width: 12, depth: 10, sort: 0 }],
  floors: [{ id: F, building_id: A, name: "1F", sort: 0 }], racks: [], zones: [], parts: [], items: items as WhFloorItem[],
});
const step = (o: Partial<FlowStep> = {}): FlowStep => ({ ...newStep(id(), F, "sew"), ...o });

describe("เครื่องและที่ประจำ", () => {
  it("เครื่องทุกแบบมีในคลังวัตถุ และภาพตัวละคร 3D ครบ", () => {
    for (const k of [...FLOW_MACHINES.map((m) => m.key), ...Object.values(KIND_MACHINE)]) expect(WH_CAT_BY_KEY[k], k).toBeTruthy();
    for (const l of FLOW_LOOKS) expect(existsSync(`public/flow-people/${l}.webp`), l).toBe(true);
    expect(FLOW_LOOKS).toContain(lookFor(id()));
  });
  it("1 คน = 1 เครื่อง เรียงแถว · โต๊ะตัดใช้ร่วมกัน", () => {
    const s = step({ machine: "desk-sewing", workers: 4, ...naturalSize("desk-sewing", 4, 0) }), l = stationLayout(s, 0);
    expect(s.width).toBeCloseTo(4.8); expect(l.units).toHaveLength(4); expect(l.seats).toHaveLength(4);
    expect(new Set(l.units.map((u) => u.x)).size).toBe(4);
    const c = stationLayout(step({ machine: "desk-cut", workers: 4, width: 3, depth: 1.5 }), 0); expect(c.units).toHaveLength(1); expect(c.seats).toHaveLength(4);
  });
  it("เกิน 4 คน = ขึ้นแถวใหม่ มีทางเดินระหว่างแถว และไม่ล้นกรอบ", () => {
    const s = step({ machine: "desk-sewing", workers: 7, ...naturalSize("desk-sewing", 7, 0) }), l = stationLayout(s, 0);
    expect(l.units).toHaveLength(7); expect(new Set(l.units.map((u) => u.y.toFixed(2))).size).toBe(2);
    for (const u of l.units) { expect(u.x + u.w).toBeLessThanOrEqual(l.W + 0.01); expect(u.y + u.d).toBeLessThanOrEqual(l.D + 0.01); }
  });
  it("กรอบเก่าเล็กเกิน = วาดเท่าที่วางได้ แต่คนครบ", () => { const l = stationLayout(step({ workers: 4, width: 1.8, depth: 1 }), 0); expect(l.units.length).toBeLessThan(4); expect(l.seats).toHaveLength(4); });
  it("เพิ่มคน = เพิ่มเครื่อง โดยคงขนาดเครื่องที่ยืดไว้", () => {
    const s = step({ machine: "desk-sewing", workers: 2, width: 3, depth: 0.6 }); expect(sizeForWorkers(s, 3, 0)).toEqual({ width: 4.5, depth: 0.6 });
    expect(sizeForWorkers({ ...s, width: 0.6, depth: 3 }, 3, 1)).toEqual({ width: 0.6, depth: 4.5 });
    expect(sizeForWorkers(step({ machine: "desk-cut", workers: 2 }), 3, 0)).toBeNull(); expect(sizeForWorkers(step({ workers: 2 }), 3, 0)).toBeNull();
  });
  it("หมุนครบ 4 ด้าน: จุดหน้าโต๊ะอยู่ฝั่งที่คนยืน และคนหันเข้าเครื่อง", () => {
    const front = [[1, 2], [0, 1], [1, 0], [2, 1]];   // กลางขอบหน้าของกรอบ 2 × 2
    for (let r = 0; r < 4; r++) { const p = stationPoint(2, 2, r, 1, 2), f = stationDir(r, -1); expect([p.x, p.y]).toEqual(front[r]); expect(Math.hypot(p.x + f.x - 1, p.y + f.y - 1)).toBeCloseTo(0); }
  });
  it("ขั้นเก่าที่ไม่เคยหมุน: เลือกด้านที่ไม่ชนขอบตึก · สลับกรอบ = หมุนเครื่องตาม", () => {
    expect(stepRot(step({ pos_y: 1 }), { width: 12, depth: 10 })).toBe(0); expect(stepRot(step({ pos_y: 9 }), { width: 12, depth: 10 })).toBe(2);
    expect(withSpot(step({ rot: 0, width: 2, depth: 1 }), { pos_x: 0, pos_y: 0, width: 1, depth: 2 }).rot).toBe(1);
    expect(withSpot(step({ rot: 3, width: 2, depth: 1 }), { pos_x: 0, pos_y: 0, width: 2, depth: 1 }).rot).toBe(3);
  });
});

describe("พนักงานและการผูกของในผัง", () => {
  it("1 คนอยู่ได้ขั้นเดียว · ชื่อเกินจำนวนคน = เพิ่มคน · เอาชื่อออก ที่นั่งยังอยู่", () => {
    const p = id(), q = id(), a = step({ employee_ids: [p], workers: 1 }), b = step();
    const r = assignPeople([a, b], b.id, [p, q]); expect(r.moved).toEqual([p]); expect(r.steps[0]).toMatchObject({ employee_ids: [], workers: 1 }); expect(r.steps[1]).toMatchObject({ employee_ids: [p, q], workers: 2 });
    expect(assignPeople(r.steps, b.id, []).steps[1]).toMatchObject({ employee_ids: [], workers: 2 });
  });
  it("ทำความสะอาด: คนซ้ำข้ามขั้น / เครื่องแปลก / ข้อมูลเก่าที่ไม่มีช่องใหม่", () => {
    const p = id(), it1 = id(), old = { id: id(), floor_id: F, kind: "sew", name: "x", pos_x: 1, pos_y: 1, width: 1, depth: 1, workers: 1 };
    const r = cleanSteps([{ ...step(), employee_ids: [p, p, "x"], item_id: it1, machine: "hack", rot: 9 }, { ...step(), employee_ids: [p], item_id: it1 }, old]);
    expect(r[0]).toMatchObject({ employee_ids: [p], item_id: it1, machine: null, rot: null }); expect(r[1]).toMatchObject({ employee_ids: [], item_id: null }); expect(r[2]).toMatchObject({ employee_ids: [], item_id: null, machine: null, rot: null });
  });
  it("ผูกแล้วใช้ที่/ขนาดของชิ้นจริง · ชิ้นถูกลบ = ปลดเอง · ช่วยจัดผังไม่ย้าย", () => {
    const x = id(), items = [{ id: x, floor_id: F, kind: "obj_table" as const, ref: "desk-cut", pos_x: 8, pos_y: 8, width: 3, depth: 1.5, height: 0.9, elev: 0, rot: 2, parked: false }];
    const s = step({ item_id: x }), r = resolveSteps(tree(items), [s])[0]; expect(r).toMatchObject({ pos_x: 8, pos_y: 8, width: 3, rot: 2, machine: "desk-cut", item_id: x });
    expect(resolveSteps(tree(), [s])[0].item_id).toBeNull();
    const all = arrangeSteps(tree(items), [r, step({ pos_x: 0, pos_y: 0 }), step({ pos_x: 8, pos_y: 3 })]); if (all) expect(all[0]).toMatchObject({ pos_x: 8, pos_y: 8 });
  });
  it("ใบพิมพ์มีชื่อเครื่องและชื่อคน (คนที่ไม่พบ = ข้าม)", () => {
    const p = id(), data = { ...tree(), stockZones: [], zoneColors: {}, boxes: [] } as unknown as WhLayoutResponse;
    const flow = { id: id(), site_id: S, kind: "live" as const, live_id: null, name: "ทดสอบ", name_en: "", sort: 0, updated_at: "", updated_by_name: null, steps: [step({ pos_x: 2, pos_y: 2, machine: "mc-cylinder", employee_ids: [p, id()], workers: 2 })] };
    const html = buildFlowPrint({ data, flow, loads: [], deptName: () => "", personName: (x) => (x === p ? "แต๋ว" : ""), printedAt: "", t: (th) => th });
    expect(html).toContain("จักรกระบอก"); expect(html).toContain('2<div class="s">แต๋ว</div>');
  });
});
