import { describe, expect, it } from "vitest";
import { coverDays, groupBySize, readyOf, shopMismatch, splitSize, stockSummary, type ParentStockRow } from "@/lib/parent-stock";

const row = (code: string, p: Partial<ParentStockRow> = {}): ParentStockRow => ({
  sku_id: code, code, color: null, image_key: null, is_active: true, wh: {}, reserved: 0, shops: {}, sold30: 0, pending: 0, ...p,
});

describe("parent-stock", () => {
  it("แยกไซซ์ท้ายรหัส", () => {
    expect(splitSize("MGN188-03L")).toEqual({ base: "MGN188-03", size: "L" });
    expect(splitSize("CTL098-01xl")).toEqual({ base: "CTL098-01", size: "XL" });
    expect(splitSize("MGN188-03")).toBeNull();
    expect(splitSize("WL36-17")).toBeNull();
  });
  it("รวมไซซ์ใต้สี + แถวรวม", () => {
    const g = groupBySize([
      row("MGN188-02", { wh: { "WH-MAIN": 5 } }),
      row("MGN188-03S", { wh: { "WH-MAIN": 3 }, sold30: 2 }), row("MGN188-03", { wh: { "WH-MAIN": 1 } }),
      row("MGN188-03M", { wh: { "WH-MAIN": 4 }, shops: { shopee: 2 } }), row("MGN188-03L", { shops: { shopee: 1 } }),
    ]);
    expect(g.map((x) => x.key)).toEqual(["MGN188-02", "MGN188-03"]);
    expect(g[1].sizes.map((x) => x.code)).toEqual(["MGN188-03S", "MGN188-03M", "MGN188-03L"]);
    expect(g[1].total.wh["WH-MAIN"]).toBe(8);
    expect(g[1].total.shops.shopee).toBe(3);
    expect(g[1].total.sold30).toBe(2);
    expect(g[0].sizes).toEqual([]);
  });
  it("ไซซ์ไม่มีรหัสแม่ = ยังรวมกลุ่ม (≥2 ไซซ์)", () => {
    const g = groupBySize([row("A-01S"), row("A-01M")]);
    expect(g).toHaveLength(1);
    expect(g[0].head).toBeNull();
    expect(groupBySize([row("A-01S")])[0].sizes).toEqual([]);
  });
  it("พอขาย/ไม่ตรง/สรุป", () => {
    expect(coverDays(30, 30)).toBe(30);
    expect(coverDays(10, 0)).toBeNull();
    const r = row("X", { wh: { A: 20 }, reserved: 5, shops: { shopee: 15, lazada: 3 } });
    expect(readyOf(r)).toBe(15);
    expect(shopMismatch(r, "shopee")).toBe(false);
    expect(shopMismatch(r, "lazada")).toBe(true);
    expect(shopMismatch(row("Y", { shops: { shopee: 99 } }), "shopee")).toBe(false);
    const s = stockSummary([r, row("Z", { wh: { A: 5 }, sold30: 15 })]);
    expect(s).toMatchObject({ onHand: 25, reserved: 5, ready: 20, sold: 15, value: null, hasSystemStock: true });
    expect(s.cover).toBe(40);
  });
});
