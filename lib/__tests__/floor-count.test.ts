import { describe, expect, it } from "vitest";
import { floorProgress, floorRoundNo, movedAfterCount, splitAssignments, zoneFloorSplit, type HolderBins } from "../floor-count";
import type { RoundLine } from "../stock-count-round";

const line = (code: string, over: Partial<RoundLine> = {}): RoundLine => ({
  product_id: "p1", product_sku: "SKU1", product_name: "x", system_qty: 5, counted_qty: 5, location_code: code, counted_by: "a@x", counted_at: "2026-12-16T03:00:00Z", ...over,
});
const holders: HolderBins[] = [
  { id: "h1", code: "R-01", bins: ["A-2F-R-01-1-1", "A-2F-R-01-1-2"] },
  { id: "h2", code: "R-02", bins: ["A-2F-R-02-1-1"] },
  { id: "h3", code: "R-03", bins: ["A-2F-R-03-1-1"] },
];

describe("splitAssignments", () => {
  it("ไม่มีคนนับ = กลุ่มเดียว ใครก็ได้", () => {
    expect(splitAssignments(["a", "b"], [])).toEqual([{ by: null, by_name: null, holders: ["a", "b"] }]);
  });
  it("แบ่งเป็นช่วงติดกัน จำนวนใกล้เคียง", () => {
    const r = splitAssignments(["a", "b", "c", "d", "e"], [{ by: "x", by_name: "X" }, { by: "y", by_name: "Y" }]);
    expect(r.map((g) => g.holders)).toEqual([["a", "b", "c"], ["d", "e"]]);
  });
  it("คนมากกว่าที่เก็บ = ใช้เท่าที่มีที่เก็บ", () => {
    expect(splitAssignments(["a"], [{ by: "x", by_name: null }, { by: "y", by_name: null }])).toHaveLength(1);
  });
  it("ไม่มีที่เก็บ = ว่าง", () => { expect(splitAssignments([], [])).toEqual([]); });
});

describe("floorProgress", () => {
  it("นับบางส่วน + ข้ามช่อง + ต่อคนนับ", () => {
    const lines = [line("A-2F-R-01-1-1"), line("a-2f-r-01-1-2")];
    const p = floorProgress(holders, lines, [{ code: "A-2F-R-02-1-1", reason: "ว่าง", by: null, at: "" }],
      [{ by: "a@x", by_name: "A", holders: ["h1", "h2"] }, { by: "b@x", by_name: "B", holders: ["h3"] }]);
    expect(p.bins_total).toBe(4); expect(p.bins_counted).toBe(2); expect(p.bins_skipped).toBe(1);
    expect(p.complete).toBe(false); expect(p.holders_done).toBe(2); expect(p.pct).toBe(75);
    expect(p.people[0]).toMatchObject({ done: 2, total: 2, next: null });
    expect(p.people[1]).toMatchObject({ done: 0, total: 1, next: "R-03" });
  });
  it("นับครบทุกช่อง = complete", () => {
    const lines = holders.flatMap((h) => h.bins.map((b) => line(b)));
    expect(floorProgress(holders, lines, []).complete).toBe(true);
  });
  it("ชั้นไม่มีช่อง = ไม่ถือว่าครบ", () => { expect(floorProgress([], [], []).complete).toBe(false); });
});

describe("zoneFloorSplit", () => {
  it("แยกช่องชั้นนี้กับชั้นอื่น (ไม่สนตัวพิมพ์)", () => {
    expect(zoneFloorSplit(["A-2F-R-01-1-1", "A-3F-R-01-1-1"], "a-2f-")).toEqual({ onFloor: ["A-2F-R-01-1-1"], elsewhere: ["A-3F-R-01-1-1"] });
  });
});

describe("movedAfterCount", () => {
  it("เตือนเฉพาะการเคลื่อนไหวหลังเวลานับ และไม่นับรายการจากรอบนับเอง", () => {
    const lines = [line("A-2F-R-01-1-1")];
    const r = movedAfterCount(lines, [
      { product_id: "p1", product_sku: "SKU1", movement_type: "out", qty: 2, created_at: "2026-12-16T02:00:00Z" },
      { product_id: "p1", product_sku: "SKU1", movement_type: "out", qty: 1, created_at: "2026-12-16T04:00:00Z" },
      { product_id: "p1", product_sku: "SKU1", movement_type: "adjust", qty: 1, created_at: "2026-12-16T05:00:00Z", reference_type: "stock_count" },
      { product_id: "p2", product_sku: "SKU2", movement_type: "out", qty: 1, created_at: "2026-12-16T05:00:00Z" },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ product_id: "p1", moves: 1, qty: 1, codes: ["A-2F-R-01-1-1"] });
  });
});

describe("floorRoundNo", () => {
  it("FC-ชั้น-ลำดับ", () => { expect(floorRoundNo("2F", 2)).toBe("FC-2F-003"); });
});
