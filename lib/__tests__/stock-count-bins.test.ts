import { describe, it, expect } from "vitest";
import { binSyncPlan, binSyncOf, holderKey, type BinSpot } from "../stock-count-bins";

const SPOTS: Record<string, BinSpot> = {
  "A-1F-R1-1-1": { floor_id: "F", rack_id: "R1", item_id: null, level: 1, bin: 1 },
  "A-1F-C1-2-3": { floor_id: "F", rack_id: null, item_id: "C1", level: 2, bin: 3 },
};
const spotOf = (c: string) => SPOTS[c] ?? null;

describe("แผนอัปเดตของในช่องตอนปิดรอบ", () => {
  it("รวมจำนวนต่อ SKU ต่อช่อง · รหัสช่องตัวเล็ก/เว้นวรรคก็ตรง", () => {
    const r = binSyncPlan([
      { product_id: "S1", location_code: "a-1f-r1-1-1 ", counted_qty: 3 },
      { product_id: "S1", location_code: "A-1F-R1-1-1", counted_qty: 2 },
      { product_id: "S2", location_code: "A-1F-C1-2-3", counted_qty: 4 },
    ], spotOf);
    expect(r.bins).toHaveLength(2);
    expect(r.bins.find((b) => b.rack_id === "R1")?.items).toEqual([{ sku_id: "S1", qty: 5 }]);
    expect(r.bins.find((b) => b.item_id === "C1")?.items).toEqual([{ sku_id: "S2", qty: 4 }]);
  });
  it("นับได้ 0 = ช่องอยู่ในแผนแต่ไม่มีของ (ฐานข้อมูลเอาของเดิมออก)", () => {
    const r = binSyncPlan([{ product_id: "S1", location_code: "A-1F-R1-1-1", counted_qty: 0 }], spotOf);
    expect(r.bins).toEqual([{ ...SPOTS["A-1F-R1-1-1"], code: "A-1F-R1-1-1", items: [] }]);
  });
  it("ยังไม่นับ / ไม่มีรหัสช่อง = ไม่แตะ", () => {
    const r = binSyncPlan([
      { product_id: "S1", location_code: "A-1F-R1-1-1", counted_qty: null },
      { product_id: "S1", location_code: null, counted_qty: 5 },
    ], spotOf);
    expect(r.bins).toEqual([]);
  });
  it("รหัสช่องไม่อยู่บนผัง = ข้าม + รายงาน", () => {
    const r = binSyncPlan([{ product_id: "S1", location_code: "Z-9F-X-1-1", counted_qty: 2 }], spotOf);
    expect(r.bins).toEqual([]);
    expect(r.unmapped).toEqual(["Z-9F-X-1-1"]);
  });
  it("สินค้าใหม่ไม่มี SKU = ช่องนับแล้วแต่ไม่ใส่ของ", () => {
    const r = binSyncPlan([{ product_id: null, new_item_id: "N1", location_code: "A-1F-R1-1-1", counted_qty: 2 }], spotOf);
    expect(r.bins[0].items).toEqual([]);
  });
  it("หักของที่อยู่ในกล่องในช่องเดียวกัน (กล่องไม่แตะ)", () => {
    const box = new Map([[`${holderKey(SPOTS["A-1F-R1-1-1"])}|S1`, 4]]);
    const r = binSyncPlan([
      { product_id: "S1", location_code: "A-1F-R1-1-1", counted_qty: 10 },
      { product_id: "S2", location_code: "A-1F-R1-1-1", counted_qty: 1 },
    ], spotOf, box);
    expect(r.bins[0].items).toEqual([{ sku_id: "S1", qty: 6 }, { sku_id: "S2", qty: 1 }]);
    expect(r.boxed).toBe(1);
    // ทั้งหมดอยู่ในกล่อง = ไม่ต้องวางตรง
    expect(binSyncPlan([{ product_id: "S1", location_code: "A-1F-R1-1-1", counted_qty: 3 }], spotOf, box).bins[0].items).toEqual([]);
  });
  it("อ่านสรุปจากฐานข้อมูล", () => {
    expect(binSyncOf(null)).toBeNull();
    expect(binSyncOf({ bins: 2, inserted: 1, updated: 1, removed: 0, reverted_at: "x" })).toMatchObject({ bins: 2, inserted: 1, reverted_at: "x" });
  });
});
