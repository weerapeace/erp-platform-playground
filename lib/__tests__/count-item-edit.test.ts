import { describe, expect, it } from "vitest";
import {
  compactDraft, draftChanges, draftPending, formatNote, guessParentPrefix, masterValues, newItemMissingData, parentWarnings,
  parseNote, skuMissingData, sortFillRows, type CountDraft, type SkuMaster,
} from "../count-item-edit";

const M: SkuMaster = {
  id: "s1", code: "BK-0412", name_th: "หัวเข็มขัด 4 ซม. ทอง", color: "ทอง", hardware: null, uom_id: "u1", list_price: 120, description: null,
  standard_price: null, rmb_cost: 7.8, seller_partner_id: "p1", seller_name: "Yiwu", parent_sku_id: null, parent_code: null, parent_name: null,
  size_length_cm: null, size_height_cm: null, size_thickness_cm: null, cover_image_r2_key: null, image_count: 0, families: ["หัวเข็มขัด"],
};

describe("ร่างที่แก้ในรอบ", () => {
  it("ราคาซื้อของ SKU หลัก = rmb_cost เป็น CNY ถ้ามี", () => {
    expect(masterValues(M)).toMatchObject({ buy_price: 7.8, buy_currency: "CNY", buy_partner_id: "p1" });
    expect(masterValues({ ...M, rmb_cost: null, standard_price: 50 })).toMatchObject({ buy_price: 50, buy_currency: "THB" });
    expect(masterValues({ ...M, rmb_cost: null, standard_price: null }).buy_currency).toBeNull();
  });
  it("เก็บเฉพาะช่องที่ต่างจาก SKU หลัก · แก้กลับเป็นค่าเดิม = หายจากร่าง", () => {
    const d = compactDraft(M, { name_th: "หัวเข็มขัด 4 ซม. ทอง", color: "ทองเงา", list_price: "120", hardware: "" });
    expect(d).toEqual({ color: "ทองเงา" });
    expect(compactDraft(M, { color: "ทอง" })).toEqual({});
  });
  it("แก้ราคาซื้อ = ส่งร้าน+สกุลเงินไปด้วยทั้งชุด", () => {
    const d = compactDraft(M, { buy_price: "8.5", buy_partner_id: "p1", buy_currency: "CNY" });
    expect(d).toEqual({ buy_price: 8.5, buy_partner_id: "p1", buy_currency: "CNY" });
    expect(draftChanges(M, d).map((c) => c.key)).toEqual(["buy_price"]);
  });
  it("ของเดิมไม่มีสกุลเงิน → ใส่ราคา = THB", () => {
    const m = { ...M, rmb_cost: null, seller_partner_id: null };
    expect(compactDraft(m, { buy_price: "30", buy_currency: "" })).toMatchObject({ buy_price: 30, buy_currency: "THB", buy_partner_id: null });
  });
  it("draftPending: ส่งแล้ว = ไม่ค้าง · มีรูปใหม่ = ค้าง", () => {
    const d: CountDraft = { id: "d", count_id: "c", product_id: "s1", data: { color: "ทองเงา" }, synced_at: null, synced_by: null, updated_by: null, updated_at: "" };
    expect(draftPending(M, d)).toBe(true);
    expect(draftPending(M, { ...d, synced_at: "x" })).toBe(false);
    expect(draftPending(M, { ...d, data: { images_add: [{ key: "stock-count/a.jpg" }] } })).toBe(true);
    expect(draftPending(M, { ...d, data: { color: "ทอง" } })).toBe(false);
  });
  it("ตัวเลข 120 กับ '120.00' = ค่าเดียวกัน", () => {
    expect(draftChanges(M, { list_price: "120.00" })).toEqual([]);
  });
});

describe("โน้ต/แท็ก", () => {
  it("แยกแท็กหน้าโน้ต", () => {
    expect(parseNote("[ชำรุด] [รอตรวจ QC] มุมถลอก")).toEqual({ tags: ["ชำรุด", "รอตรวจ QC"], text: "มุมถลอก" });
    expect(parseNote(null)).toEqual({ tags: [], text: "" });
    expect(parseNote("ข้อความเฉย ๆ [x]")).toEqual({ tags: [], text: "ข้อความเฉย ๆ [x]" });
  });
  it("ประกอบกลับ + กันซ้ำ + ว่าง = null", () => {
    expect(formatNote(["ชำรุด", "ชำรุด"], " มุมถลอก ")).toBe("[ชำรุด] มุมถลอก");
    expect(formatNote([], "")).toBeNull();
    expect(parseNote(formatNote(["ตัวอย่าง"], "a"))).toEqual({ tags: ["ตัวอย่าง"], text: "a" });
  });
});

describe("ต้องเติม", () => {
  it("SKU: ขาดรูป/ขนาด · มีร้าน+ราคา", () => {
    expect(skuMissingData(M)).toEqual(["photo", "size"]);
  });
  it("กรอกในรอบแล้ว (ร่าง) = นับว่าเติมแล้ว", () => {
    expect(skuMissingData(M, { size_length_cm: 4, images_add: [{ key: "k" }] })).toEqual([]);
  });
  it("ลบรูปหมดในร่าง = กลับมาขาดรูป", () => {
    expect(skuMissingData({ ...M, image_count: 1 }, { images_remove: ["a"] })).toContain("photo");
  });
  it("สินค้าใหม่อ่าน key ได้หลายชื่อ", () => {
    expect(newItemMissingData({ data: { price_buy: 5, supplier_id: "p", inner_w: 3 }, images: [{ key: "k" }] })).toEqual([]);
    expect(newItemMissingData({ data: {}, images: [] })).toEqual(["photo", "buy_price", "supplier", "size"]);
  });
  it("เรียง: ขาดสำคัญสุดก่อน แล้วนับได้มากก่อน", () => {
    const rows = [
      { key: "a", code: "A", counted: 50, missing: ["size" as const] },
      { key: "b", code: "B", counted: 1, missing: ["buy_price" as const] },
      { key: "c", code: "C", counted: 9, missing: ["buy_price" as const] },
    ];
    expect(sortFillRows(rows).map((r) => r.key)).toEqual(["c", "b", "a"]);
    expect(sortFillRows(rows, "qty").map((r) => r.key)).toEqual(["a", "c", "b"]);
  });
});

describe("Parent จากรายการนับ", () => {
  const base = { kind: "sku" as const, uom_id: "u1", partner_id: "p1", parent_sku_id: null, parent_code: null };
  it("เตือนมีแม่อยู่แล้ว + ประเภทต่างกัน", () => {
    const w = parentWarnings([
      { ...base, key: "1", code: "A-1", families: ["หัวเข็มขัด"] },
      { ...base, key: "2", code: "A-2", families: ["สายหนัง"], parent_sku_id: "P9", parent_code: "P9" },
    ]);
    expect(w.hasParent.map((x) => x.key)).toEqual(["2"]);
    expect(w.mixedFamilies).toEqual(["สายหนัง", "หัวเข็มขัด"]);
    expect(w.mixedUom).toBe(false);
  });
  it("ใส่เข้าแม่ตัวเดิมของมัน = ไม่ต้องเตือน", () => {
    const w = parentWarnings([{ ...base, key: "2", code: "A-2", families: [], parent_sku_id: "P9", parent_code: "P9" }], "P9");
    expect(w.hasParent).toEqual([]);
  });
  it("เดารหัสแม่จากรหัสลูก", () => {
    expect(guessParentPrefix(["BK-0412", "BK-0413"])).toBe("BK");
    expect(guessParentPrefix(["CVB17-01", "CVB17-02"])).toBe("CVB17");
    expect(guessParentPrefix([])).toBe("");
  });
});
