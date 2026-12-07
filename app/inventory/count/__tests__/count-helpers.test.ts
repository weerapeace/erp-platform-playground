import { describe, it, expect } from "vitest";
import { itemSummary, lineAt, normBin, savedRows, changedFields, numOrNull, skuMissing } from "../count-helpers";
import type { CountLine } from "@/app/api/inventory/count/route";

const L = (p: Partial<CountLine>): CountLine => ({ id: Math.random().toString(36), product_id: "A", product_sku: "A-1", product_name: "a", system_qty: -2, counted_qty: null, location_code: null, ...p });

describe("count-helpers", () => {
  it("normBin ตัวใหญ่ ตัดเว้นวรรค · ว่าง = null", () => {
    expect(normBin(" a-2f-a-03 ")).toBe("A-2F-A-03");
    expect(normBin("")).toBeNull();
    expect(normBin(null)).toBeNull();
  });

  it("ผลต่างรวมทุกช่อง · ยอดระบบติดลบได้", () => {
    const lines = [L({ location_code: "X1", counted_qty: 3 }), L({ location_code: "X2", counted_qty: 4 }), L({ location_code: null, counted_qty: null })];
    const s = itemSummary(lines, { product_id: "A" }, "X1");
    expect(s.systemQty).toBe(-2);
    expect(s.otherTotal).toBe(4);
    expect(s.others.map((o) => o.location_code)).toEqual(["X2"]);
    expect(lineAt(lines, { product_id: "A" }, "X2")?.counted_qty).toBe(4);
    expect(lineAt(lines, { product_id: "A" }, null)?.counted_qty).toBeNull();
  });

  it("สินค้าใหม่ไม่ปนกับ SKU ที่เชื่อมแล้ว", () => {
    const lines = [L({ product_id: null, new_item_id: "N", location_code: "B", counted_qty: 2 }), L({ product_id: "Z", new_item_id: "N", location_code: "B", counted_qty: 9 })];
    expect(lineAt(lines, { new_item_id: "N" }, "B")?.counted_qty).toBe(2);
  });

  it("รายการที่บันทึกแล้ว = เฉพาะที่นับ · สถานะข้อมูลขาย/ฉลาก", () => {
    const lines = [L({ counted_qty: 0, location_code: "X1" }), L({ counted_qty: null }), L({ product_id: null, new_item_id: "N", product_sku: "NEW-0001", counted_qty: 5 })];
    const rows = savedRows(lines, [{ id: "A", code: "A-1", barcode: null, name_th: "a", list_price: null, cover_image_r2_key: null, color: null, hardware: null, description: null }],
      [{ id: "N", count_id: "c", temp_code: "NEW-0001", name: null, data: {}, images: [], status: "pending", linked_sku_id: null, linked_at: null, created_by: null, created_at: "", updated_at: "", deleted_at: null }]);
    expect(rows).toHaveLength(2);
    const sku = rows.find((r) => r.kind === "sku")!;
    expect(sku.labelReady).toBe(true);
    expect(sku.missing).toEqual(["ราคา", "รูป"]);
    const nw = rows.find((r) => r.kind === "new")!;
    expect(nw.labelReady).toBe(false);
    expect(nw.missing).toEqual(["ชื่อ", "ราคา", "รูป"]);
  });

  it("changedFields ส่งเฉพาะช่องที่เปลี่ยน (ว่าง = null)", () => {
    expect(changedFields({ a: "1", b: "", c: "x" }, { a: "1", b: "", c: "y" })).toEqual({ c: "y" });
    expect(changedFields({ a: "1" }, { a: "" })).toEqual({ a: null });
  });

  it("numOrNull", () => {
    expect(numOrNull("")).toBeNull();
    expect(numOrNull("1,250.5")).toBe(1250.5);
    expect(Number.isNaN(numOrNull("abc"))).toBe(true);
    expect(skuMissing(undefined)).toEqual([]);
  });
});
