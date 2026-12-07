import { describe, it, expect } from "vitest";
import { binCountStatus, binBusyBy, isBigDiff, cleanDiffRule, COUNT_DIFF_DEFAULT, type WhLayoutTree, type WhRack, type WhBinItem, type WhBox } from "@/lib/warehouse-layout";
import { floorSpots, zoneFloors, goodsAt, binFill, emptySpots, nextUncounted, searchSpots } from "@/lib/warehouse-bin-picker";

const rack = (id: string, code: string, wh: string | null, levels = 2, bins = 2, x = 0): WhRack =>
  ({ id, floor_id: "f1", code, pos_x: x, pos_y: 0, width: 2, depth: 0.5, levels, bins, warehouse_id: wh, level_heights: [0.5, 0.5] });
const tree: Pick<WhLayoutTree, "buildings" | "floors" | "racks" | "items"> = {
  buildings: [{ id: "b1", site_id: "s1", code: "A", name: "A", pos_x: 0, pos_y: 0, width: 10, depth: 10, sort: 0 } as WhLayoutTree["buildings"][number]],
  floors: [{ id: "f1", building_id: "b1", name: "2F", sort: 0 }, { id: "f2", building_id: "b1", name: "3F", sort: 1 }],
  racks: [rack("r1", "R-01", "wh1"), rack("r2", "R-02", "wh2", 2, 2, 3)],
  items: [],
};
const bi = (rack_id: string, level: number, bin: number, code: string, qty: number): WhBinItem =>
  ({ id: `${rack_id}${level}${bin}${code}`, floor_id: "f1", rack_id, item_id: null, level, bin, note: "", sku_id: null, code, name: `ชื่อ ${code}`, qty });
const L = (p: string, loc: string | null, sys: number, qty: number | null, at?: string, by?: string) =>
  ({ product_id: p, product_sku: p, product_name: `ชื่อ ${p}`, system_qty: sys, counted_qty: qty, location_code: loc, counted_at: at ?? null, counted_by: by ?? null });
const NOW = Date.parse("2026-12-07T10:00:00Z");
const minsAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

describe("สถานะช่องรอบนับ 4 สี (ข้อเสนอ 1-2)", () => {
  it("ต่างนิดเดียว = นับแล้ว · ต่างเกินเกณฑ์ = ต่างมาก", () => {
    expect(isBigDiff(99, 100)).toBe(false);          // 1% และ 1 ชิ้น
    expect(isBigDiff(90, 100)).toBe(true);           // 10%
    expect(isBigDiff(995, 1000)).toBe(true);         // 5 ชิ้น
    expect(isBigDiff(1, 0)).toBe(true);              // ระบบไม่มี แต่นับเจอ
    expect(isBigDiff(4, 5, { pct: 0, qty: 0 })).toBe(true);   // ปิดเกณฑ์ทั้งคู่ = ต่างเท่าไหร่ก็มาก
    expect(isBigDiff(5, 5, { pct: 0, qty: 0 })).toBe(false);
  });
  it("กำลังนับ (บันทึกภายใน 10 นาที) มาก่อนสีอื่น + บอกชื่อคน", () => {
    const lines = [L("p1", "A-2F-R-01-1-1", 100, 50, minsAgo(3), "somchai@x.com"), L("p2", "A-2F-R-01-1-2", 100, 99, minsAgo(30)), L("p3", "A-2F-R-01-2-1", 10, 2, minsAgo(60))];
    const st = binCountStatus(lines, { now: NOW });
    expect(st.get("A-2F-R-01-1-1")).toBe("busy");
    expect(st.get("A-2F-R-01-1-2")).toBe("ok");
    expect(st.get("A-2F-R-01-2-1")).toBe("diff");
    expect(binBusyBy(lines, { now: NOW }).get("A-2F-R-01-1-1")?.by).toBe("somchai");
    expect(binBusyBy(lines, { now: NOW }).size).toBe(1);
  });
  it("cleanDiffRule กันค่าผิดรูป", () => {
    expect(cleanDiffRule({ pct: "15", qty: 2 })).toEqual({ pct: 15, qty: 2 });
    expect(cleanDiffRule({ pct: -3, qty: 2 })).toEqual({ pct: 0, qty: 2 });
    expect(cleanDiffRule({ pct: "x", qty: 2 })).toBeNull();
    expect(cleanDiffRule(null)).toBeNull();
    expect(COUNT_DIFF_DEFAULT).toEqual({ pct: 10, qty: 5 });
  });
});

describe("ตัวเลือกช่องจากผัง 3D", () => {
  it("ชั้นของโซน: โซนมีบนผัง = เฉพาะชั้นนั้น · ไม่มี = ทุกชั้นที่มีที่เก็บ", () => {
    expect(zoneFloors(tree, "wh1").map((x) => x.floor.id)).toEqual(["f1"]);
    expect(zoneFloors(tree, "wh1")[0].zoneMatch).toBe(true);
    expect(zoneFloors(tree, "nope")[0].zoneMatch).toBe(false);
  });
  it("ช่องเรียงตามเดินนับ + กรองโซน", () => {
    const all = floorSpots(tree, tree.buildings[0], tree.floors[0]);
    expect(all.length).toBe(8);
    const z = floorSpots(tree, tree.buildings[0], tree.floors[0], "wh1");
    expect(z.map((s) => s.code)).toEqual(["A-2F-R-01-1-1", "A-2F-R-01-1-2", "A-2F-R-01-2-1", "A-2F-R-01-2-2"]);
  });
  it("ของในช่อง = วางตรง + กล่อง + ผลนับรอบนี้", () => {
    const s = floorSpots(tree, tree.buildings[0], tree.floors[0], "wh1")[0];
    const box = { id: "x1", code: "BX1", floor_id: "f1", stack_id: null, rack_id: "r1", level: 1, bin: 1, layer: 1, w_cm: 40, d_cm: 40, h_cm: 40, size_name: "", color: null, contents: [{ sku_id: null, code: "K2", name: "กระเป๋า", qty: 3 }], note: "" } as WhBox;
    const g = goodsAt(s, [bi("r1", 1, 1, "K1", 5)], [box], [L("K9", "a-2f-r-01-1-1", 1, 2)]);
    expect(g.map((x) => [x.code, x.source])).toEqual([["K1", "bin"], ["K2", "box"], ["K9", "count"]]);
  });
  it("ช่องเต็ม: สินค้าเกิน 3 ชนิด = เต็ม · 3 ชนิด = ใกล้เต็ม · กล่องกินที่ ≥ 90% = เต็ม", () => {
    const s = floorSpots(tree, tree.buildings[0], tree.floors[0], "wh1")[0];
    const items = ["A", "B", "C"].map((c) => bi("r1", 1, 1, c, 1));
    expect(binFill(s, tree, items, []).state).toBe("near");
    expect(binFill(s, tree, [...items, bi("r1", 1, 1, "D", 1)], []).state).toBe("full");
    // ช่อง 1 ม. × 0.5 × 0.5 = 0.25 ลบ.ม. · กล่อง 100×50×46 ซม. = 0.23 = 92%
    const big = { id: "x", code: "B", floor_id: "f1", stack_id: null, rack_id: "r1", level: 1, bin: 1, layer: 1, w_cm: 100, d_cm: 50, h_cm: 46, size_name: "", color: null, contents: [], note: "" } as WhBox;
    expect(binFill(s, tree, [], [big])).toMatchObject({ state: "full", volPct: 92 });
    expect(binFill(s, tree, [], []).state).toBe("ok");
  });
  it("ช่องว่าง: ไม่มีของ/กล่อง/ผลนับ > 0 · เรียงใกล้ช่องปัจจุบันก่อน", () => {
    const z = floorSpots(tree, tree.buildings[0], tree.floors[0]);
    const e = emptySpots(z, [bi("r1", 1, 1, "K", 1)], [], [L("p", "A-2F-R-01-1-2", 0, 3), L("q", "A-2F-R-01-2-1", 0, 0)], "A-2F-R-02-1-1");
    expect(e.map((s) => s.code)).not.toContain("A-2F-R-01-1-1");
    expect(e.map((s) => s.code)).not.toContain("A-2F-R-01-1-2");
    expect(e.map((s) => s.code)).toContain("A-2F-R-01-2-1");     // นับได้ 0 = ยังว่าง
    expect(e[0].holder.code).toBe("R-02");                        // ชั้นวางเดียวกับช่องปัจจุบันก่อน
  });
  it("ช่องถัดไปที่ยังไม่นับ: ข้ามช่องที่นับ/กำลังนับ · วนกลับต้น · ครบ = null", () => {
    const z = floorSpots(tree, tree.buildings[0], tree.floors[0], "wh1");
    const st = binCountStatus([L("p", "A-2F-R-01-1-2", 1, 1, minsAgo(60)), L("q", "A-2F-R-01-2-1", 1, 1, minsAgo(2))], { now: NOW });
    expect(nextUncounted(z, st, "A-2F-R-01-1-1")?.code).toBe("A-2F-R-01-2-2");
    expect(nextUncounted(z, st, "A-2F-R-01-2-2")?.code).toBe("A-2F-R-01-1-1");
    expect(nextUncounted(z, st, null)?.code).toBe("A-2F-R-01-1-1");
    const full = new Map(z.map((s) => [s.code, "ok" as const]));
    expect(nextUncounted(z, full, null)).toBeNull();
  });
  it("ค้นสินค้า → ช่องที่มีสินค้านั้น (ทุกคำต้องเจอ)", () => {
    const z = floorSpots(tree, tree.buildings[0], tree.floors[0]);
    const hits = searchSpots(z, "ชื่อ k1", [bi("r1", 1, 1, "K1", 5), bi("r2", 2, 2, "K1", 1), bi("r2", 1, 1, "Z", 1)], []);
    expect(hits.map((s) => s.code)).toEqual(["A-2F-R-01-1-1", "A-2F-R-02-2-2"]);
    expect(searchSpots(z, "  ", [], [])).toEqual([]);
  });
});
