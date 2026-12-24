import { describe, expect, it } from "vitest";
import { boardLayout, connect, disconnect, dropStep, insertStep, linksOf, swapSteps, tidySteps } from "@/lib/warehouse-flow-graph";
import { cleanSteps, flowCapacity, flowRoute, newStep, seatClashes, type FlowStep } from "@/lib/warehouse-flow";
import { cleanColors, isSit, seatRects } from "@/lib/warehouse-flow-station";
import { roundOf } from "@/components/warehouse-3d/models-catalog";
import type { WhLayoutTree } from "@/lib/warehouse-layout";

type T = { id: string; next: string[] | null };
const line = (ids: string): T[] => [...ids].map((id) => ({ id, next: null }));
const L = (s: T[]) => linksOf(s).map((l) => l.from + l.to).sort().join(" "), O = (s: T[]) => s.map((x) => x.id).join("");
const fork = () => insertStep(line("abcd"), { id: "x", next: null }, { beside: "b" });

describe("ลำดับงานแยก/รวม", () => {
  it("ไม่ตั้งเส้น = ต่อกันตามลำดับ · เส้นตรงเก็บเป็น null เหมือนข้อมูลเก่า", () => {
    expect(L(line("abc"))).toBe("ab bc"); expect(tidySteps([{ id: "b", next: [] }, { id: "a", next: ["b"] }])).toEqual(line("ab"));
  });
  it("ทำพร้อมกัน = แยกแล้วกลับมารวม · ลบแล้วกลับเป็นเส้นตรง", () => {
    expect(L(fork())).toBe("ab ax bc cd xc"); expect(dropStep(fork(), "x")).toEqual(line("abcd")); expect(dropStep(line("abc"), "b")).toEqual(line("ac")); expect(L(dropStep(fork(), "a"))).toBe("bc cd xc");
  });
  it("เพิ่มต่อท้าย / แทรกบนเส้น", () => {
    expect(insertStep(line("ab"), { id: "x", next: null }, { after: "a" })).toEqual(line("axb"));
    expect(L(insertStep(fork(), { id: "y", next: null }, { between: { from: "x", to: "c" } }))).toBe("ab ax bc cd xy yc");
    expect(tidySteps(insertStep([] as T[], { id: "x", next: null }, null))).toEqual(line("x"));
  });
  it("สลับลำดับ: ติดกัน ห่างกัน และข้ามทางแยก", () => {
    expect(O(swapSteps(line("abcd"), "b", "c"))).toBe("acbd"); expect(O(swapSteps(line("abcd"), "a", "d"))).toBe("dbca"); expect(L(swapSteps(fork(), "a", "x"))).toBe("ac bc cd xa xb");
  });
  it("ห้ามต่อวนกลับ/ซ้ำ · ลบเส้นแล้วหลุดจริง · เส้นเสียในข้อมูลถูกตัด", () => {
    expect(connect(line("abc"), "c", "a")).toBeNull(); expect(connect(line("abc"), "a", "b")).toBeNull(); expect(connect(line("abc"), "a", "a")).toBeNull();
    expect(L(connect(line("abc"), "a", "c")!)).toBe("ab ac bc"); expect(L(disconnect(line("abc"), "a", "b"))).toBe("bc");
    expect(L(tidySteps([{ id: "a", next: ["b", "b", "zz", "a"] }, { id: "b", next: ["a"] }]))).toBe("ab");
  });
  it("กระดาน: กล่องไม่ทับกัน และเส้นยาวมีช่องของตัวเอง", () => {
    const s = connect(fork(), "a", "d")!, b = boardLayout(s), cells = [...b.pos.values(), ...[...b.lanes.values()].flat()].map((p) => `${p.col}:${p.row}`);
    expect(new Set(cells).size).toBe(cells.length); expect(b.lanes.get("a>d")).toHaveLength(2); expect(b.cols).toBe(4);
    for (const l of linksOf(s)) expect(b.pos.get(l.to)!.col).toBeGreaterThan(b.pos.get(l.from)!.col);
  });
});

let n = 0; const id = () => `00000000-0000-4000-9000-${String(++n).padStart(12, "0")}`, S = id(), A = id(), F = id();
const tree = (parts: unknown[] = []) => ({ sites: [{ id: S, name: "S", sort: 0, grid_w: 60, grid_d: 40 }], buildings: [{ id: A, site_id: S, code: "A", name: "A", pos_x: 0, pos_y: 0, width: 20, depth: 12, sort: 0 }], floors: [{ id: F, building_id: A, name: "1F", sort: 0 }], racks: [], zones: [], items: [], parts }) as unknown as WhLayoutTree;
const st = (o: Partial<FlowStep> = {}): FlowStep => ({ ...newStep(id(), F, "sew"), machine: "desk-sewing", width: 1.2, depth: 0.6, rot: 0, ...o });

describe("เส้นทางเดินแบบแยก", () => {
  it("เดินตามเส้น ไม่ใช่ตามลำดับในรายการ · ทางที่ออกจากจุดเดียวกันไม่นับว่าตัดกัน", () => {
    const a = st({ pos_x: 1, pos_y: 5 }), b = st({ pos_x: 8, pos_y: 1 }), c = st({ pos_x: 8, pos_y: 9 }), d = st({ pos_x: 16, pos_y: 5 });
    const s = cleanSteps([{ ...a, next: [b.id, c.id] }, { ...b, next: [d.id] }, { ...c, next: [d.id] }, { ...d, next: [] }]), r = flowRoute(tree(), s);
    expect(r.legs.map((l) => `${l.from}>${l.to}`).sort()).toEqual([`${a.id}>${b.id}`, `${a.id}>${c.id}`, `${b.id}>${d.id}`, `${c.id}>${d.id}`].sort()); expect(r.crossings).toHaveLength(0);
    expect(flowCapacity(s.map((x, i) => ({ ...x, minutes: i === 1 ? 10 : 2, workers: 1 }))).rate).toBeCloseTo(6);
  });
});

describe("เก้าอี้ · นั่ง/ยืน · สี", () => {
  it("ค่าเริ่ม: จักรนั่ง ตัดยืน · ตั้งเองได้", () => { expect(isSit(st())).toBe(true); expect(isSit(st({ machine: "desk-cut" }))).toBe(false); expect(isSit(st({ sit: false }))).toBe(false); });
  it("ที่เผื่อหน้าโต๊ะหมุนตาม · ยืนไม่มีเก้าอี้", () => {
    const f = seatRects(st({ pos_x: 5, pos_y: 5 }), null, "zone")[0]; expect([f.pos_x, f.width]).toEqual([5, 1.2]); expect(f.pos_y).toBeCloseTo(5.6); expect(f.depth).toBeCloseTo(0.75);
    const r = seatRects(st({ pos_x: 5, pos_y: 5, rot: 2 }), null, "zone")[0]; expect(r.pos_y).toBeCloseTo(4.25);
    expect(seatRects(st({ sit: false }), null, "seat")).toEqual([]);
  });
  it("เตือนเมื่อถอยเก้าอี้แล้วชน: ขอบตึก · ผนัง · จุดงานข้าง ๆ — มีที่พอ = ไม่เตือน", () => {
    const a = st({ pos_x: 5, pos_y: 5 }); expect(seatClashes(tree(), [a])).toEqual({});
    expect(seatClashes(tree(), [{ ...a, pos_y: 11 }])[a.id]).toEqual(["edge"]);
    const b = st({ pos_x: 5, pos_y: 6 }); expect(seatClashes(tree(), [a, b])[a.id]).toEqual(["step"]);
    const wall = { id: id(), floor_id: F, kind: "wall", pos_x: 4, pos_y: 6, width: 4, depth: 0.1, rot: 0 }; expect(seatClashes(tree([wall]), [a])[a.id]).toEqual(["wall"]);
  });
  it("สี: รับเฉพาะรหัสสี", () => { expect(cleanColors({ top: "#AABBCC", chair: "red", x: "#000000" })).toEqual({ top: "#aabbcc" }); expect(cleanColors({})).toBeNull(); });
  it("ทรงกระบอกนอนหมุนตามโต๊ะ", () => { const b = { x: 0, y: 0, z: 0, w: 1, d: 0.2, h: 0.2 }; expect(roundOf(b, "x", false)).toMatchObject({ axis: "x", len: 1, r: 0.1 }); expect(roundOf({ ...b, w: 0.2, d: 1 }, "x", true)).toMatchObject({ axis: "y", len: 1, r: 0.1 }); });
});
