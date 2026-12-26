import { describe, expect, it, vi } from "vitest";
vi.hoisted(() => { process.env.NEXT_PUBLIC_SUPABASE_URL ??= "http://localhost"; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= "x"; });
import { MACHINES, rowPieces, rowSize, seatBlocked, seatRect, swapMachine } from "@/lib/warehouse-machines";
import { catOver } from "@/lib/warehouse-library";
import { WH_CAT_BY_KEY } from "@/lib/warehouse-catalog";
import { cleanBinCfg, type WhFloorItem } from "@/lib/warehouse-layout";
import { floorModel } from "@/components/warehouse-3d/models";
import { isSit, resolveSteps } from "@/lib/warehouse-flow-station";
import { flowStageModel } from "@/app/inventory/layout/flow/flow-model";
import { cleanSteps, flowCapacity, flowRoute, newStep } from "@/lib/warehouse-flow";

const uid = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, "0")}`, F = uid(1);
const mc = (o: Partial<WhFloorItem> = {}): WhFloorItem => ({ id: uid(10), floor_id: F, kind: "obj", label: "", pos_x: 4, pos_y: 4, width: 1.2, depth: 0.6, height: 0.78, elev: 0, rot: 0, color: "#D9D2C4", levels: 1, bins: 1, ref: "mc-walk", bin_cfg: { seat: "back" }, ...o }) as WhFloorItem;

describe("เครื่องจักร + เก้าอี้", () => {
  it("หยิบจากคลัง: จักรมีเก้าอี้ โต๊ะทากาว/เครื่องทากาวยืนทำ", () => {
    for (const k of ["mc-walk", "mc-cylinder", "desk-sewing", "mc-cloth", "mc-post", "mc-over"]) expect(catOver(WH_CAT_BY_KEY[k]).seat, k).toBe("back");
    for (const k of ["mc-glue", "mc-gluer"]) expect(catOver(WH_CAT_BY_KEY[k]).seat, k).toBe("none");
    expect(catOver(WH_CAT_BY_KEY["desk-pack"]).seat).toBeUndefined();
  });
  it("ค่าเก้าอี้ผ่านตัวล้างข้อมูล เฉพาะเครื่องจักร", () => {
    expect(cleanBinCfg("obj", { seat: "round" }, "mc-post")).toEqual({ seat: "round" });
    expect(cleanBinCfg("obj", { seat: "x" }, "mc-post")).toBeNull(); expect(cleanBinCfg("obj", { seat: "back" }, "desk-pack")).toBeNull();
  });
  it("เก้าอี้อยู่หน้าเครื่องทุกทิศ ตรงกับที่ภาพ 3D วาด", () => {
    for (const rot of [0, 1, 2, 3]) {
      const it = mc({ rot, width: rot % 2 ? 0.6 : 1.2, depth: rot % 2 ? 1.2 : 0.6 }), r = seatRect(it)!;
      const tree = { sites: [{ id: "S", name: "S", sort: 0, grid_w: 60, grid_d: 40 }], buildings: [{ id: "A", site_id: "S", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 12, depth: 10, sort: 0 }], floors: [{ id: F, building_id: "A", name: "1F", sort: 0 }], racks: [], zones: [], parts: [], boxes: [], items: [it], stock_zones: [], stacks: [], decors: [] } as unknown as Parameters<typeof floorModel>[0];
      const seat = (floorModel(tree, F, { editable: false, stockZones: [], zoneColors: {} } as Parameters<typeof floorModel>[2]).rolls ?? []).filter((q) => q.axis === "z" && q.r > 0.15 && q.z < 0.6);
      expect(seat.length, `rot ${rot}`).toBeGreaterThan(0);
      for (const q of seat) { expect(q.x).toBeGreaterThan(r.pos_x); expect(q.x).toBeLessThan(r.pos_x + r.width); expect(q.y).toBeGreaterThan(r.pos_y); expect(q.y).toBeLessThan(r.pos_y + r.depth); }
    }
    expect(seatRect(mc({ bin_cfg: { seat: "none" } }))).toBeNull(); expect(seatRect(mc({ bin_cfg: null }))).toBeNull();
  });
  it("เตือนเมื่อเก้าอี้ชนของอื่น/ออกนอกพื้น", () => {
    const a = mc(), b = mc({ id: uid(11), pos_y: 4.8 });
    expect(seatBlocked(a, [a], [], [], 12, 10)).toBe(false); expect(seatBlocked(a, [a, b], [], [], 12, 10)).toBe(true);
    expect(seatBlocked(mc({ pos_y: 9.4 }), [], [], [], 12, 10)).toBe(true);
  });
  it("วางเป็นแถว: ครบจำนวน ไม่ทับกัน อยู่ในกรอบ ทุกทิศ", () => {
    for (const rot of [0, 1, 2, 3]) {
      const s = rowSize(1.2, 0.6, { n: 5, rows: 2 }, "back"), W = rot % 2 ? s.d : s.w, D = rot % 2 ? s.w : s.d, l = rowPieces(1.2, 0.6, { n: 5, rows: 2 }, rot, "back");
      expect(l).toHaveLength(10);
      for (const p of l) { expect(p.rot).toBe(rot); expect(p.pos_x).toBeGreaterThan(-0.001); expect(p.pos_y).toBeGreaterThan(-0.001); expect(p.pos_x + p.width).toBeLessThan(W + 0.002); expect(p.pos_y + p.depth).toBeLessThan(D + 0.002); }
      for (const p of l) for (const q of l) if (p !== q) expect(p.pos_x + p.width > q.pos_x + 0.01 && q.pos_x + q.width > p.pos_x + 0.01 && p.pos_y + p.depth > q.pos_y + 0.01 && q.pos_y + q.depth > p.pos_y + 0.01).toBe(false);
      const its = l.map((p, i) => mc({ ...p, id: uid(20 + i), pos_x: p.pos_x + 1, pos_y: p.pos_y + 1 }));
      expect(its.some((x) => seatBlocked(x, its, [], [], 20, 20))).toBe(false);
    }
  });
  it("เปลี่ยนชนิด: อยู่ที่เดิม หันทางเดิม เก้าอี้เดิม · ที่ไม่พอ = null", () => {
    const a = mc({ rot: 1, width: 0.6, depth: 1.2, bin_cfg: { seat: "round" } }), n = swapMachine(a, "desk-sewing", [a], [], [], 12, 10)!;
    expect(n).toMatchObject({ id: a.id, ref: "desk-sewing", kind: "obj_table", rot: 1, width: 0.6, depth: 1.2, pos_x: 4, pos_y: 4, bin_cfg: { seat: "round" }, color: "#E7E5E4" });
    expect(swapMachine(mc({ color: "#FF0000" }), "mc-over", [], [], [], 12, 10)!.color).toBe("#FF0000");
    expect(swapMachine(mc({ bin_cfg: null }), "mc-gluer", [], [], [], 12, 10)!.bin_cfg).toEqual({ seat: "none" });
    expect(swapMachine(mc({ pos_x: 0, pos_y: 0 }), "mc-press", [], [], [], 1.2, 0.6)).toBeNull();
    for (const m of MACHINES) expect(swapMachine(mc(), m.key, [], [], [], 12, 10), m.key).toBeTruthy();
  });
  it("Workflow: ผูกกับเครื่องจริง = นั่ง/ยืนตามเครื่อง · ไม่ผูก = ตามที่ตั้ง", () => {
    const s = { ...newStep(uid(2), F, "sew"), item_id: uid(10), sit: true }, tree = { items: [mc({ bin_cfg: { seat: "none" } })] } as Parameters<typeof resolveSteps>[0];
    expect(isSit(resolveSteps(tree, [s])[0])).toBe(false);
    expect(isSit(resolveSteps({ items: [mc({ bin_cfg: null })] } as typeof tree, [s])[0])).toBe(true);
    expect(cleanSteps([{ ...s, item_id: null, seat: "round" }])[0].seat).toBe("round");
    expect(isSit({ ...newStep(uid(3), F, "sew"), machine: "mc-gluer" })).toBe(false);
  });
  it("Workflow: เครื่องที่ผูกแล้ววาดเก้าอี้ตัวเดียว ไม่ซ้อนสองตัว", () => {
    const tree = { sites: [{ id: "S", name: "S", sort: 0, grid_w: 60, grid_d: 40 }], buildings: [{ id: "A", site_id: "S", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 12, depth: 10, sort: 0 }], floors: [{ id: F, building_id: "A", name: "1F", sort: 0 }], racks: [], zones: [], parts: [], boxes: [], stock_zones: [], decors: [], items: [mc()] } as unknown as Parameters<typeof resolveSteps>[0];
    const steps = resolveSteps(tree, [{ ...newStep(uid(2), F, "sew"), item_id: uid(10) }]);
    const m = flowStageModel({ tree, siteId: "S", view: F, steps, capacity: flowCapacity(steps), loads: [], route: flowRoute(tree, steps), oldRoute: null, oldSteps: null, people: new Map(), look: "none", names: false, clash: {}, selected: null, run: false, editable: false, stockZones: [], zoneColors: {}, flags: { fullWalls: false, solidWalls: false, tinyWalls: false, hideLabels: true } });
    expect(new Set(m.rolls!.filter((q) => q.axis === "z" && q.r > 0.15 && q.z < 0.6 && q.z > 0.3).map((q) => `${q.x.toFixed(3)},${q.y.toFixed(3)}`)).size).toBe(1);
  });
});
