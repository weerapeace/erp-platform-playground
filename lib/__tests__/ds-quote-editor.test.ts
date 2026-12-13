import { describe, it, expect } from "vitest";
import { roundLines, roundWriteBack, variantColor, quickTotals } from "@/lib/ds-quote-editor";
import type { DesignSheetQuote } from "@/app/api/design-sheets/[id]/quotes/route";

const cell = (p: Partial<DesignSheetQuote>): DesignSheetQuote => ({
  id: "c1", sheet_id: "s", round: 1, quote_date: null, price: 50, offered_price: 80, status: "pending", note: null,
  parent_code: "M", qty: 300, colors: null, batch: 1, ...p,
});
const label = (c: string | null) => (c ? `ไซส์ ${c}` : "ทั่วไป");

describe("roundLines", () => {
  it("1 ช่อง = 1 บรรทัด ผูก ds_quote_id · เรียงตามไซส์แล้วจำนวน", () => {
    const ls = roundLines([cell({ id: "b", parent_code: "L", qty: 100 }), cell({ id: "a", parent_code: "M", qty: 500 }), cell({ id: "c", parent_code: "M", qty: 100 })],
      { sheetName: "Tote", sizeLabel: label, sizeOrder: ["M", "L"], image: "img.jpg" });
    expect(ls.map((l) => l.ds_quote_id)).toEqual(["c", "a", "b"]);
    expect(ls[0]).toMatchObject({ product_name: "Tote", note: "ไซส์ M", qty: 100, unit_price: 80, image_key: "img.jpg" });
  });
  it("ช่องแยกสี = 1 สี 1 บรรทัด ราคา ± ราคาต่างของสี", () => {
    const ls = roundLines([cell({ colors: [{ name: "ครีม", hex: null, qty: 200, delta: null }, { name: "ดำ", hex: null, qty: 100, delta: 5 }] })], { sheetName: "Tote", sizeLabel: label });
    expect(ls).toHaveLength(2);
    expect(ls[1]).toMatchObject({ note: "ไซส์ M · ดำ", qty: 100, unit_price: 85 });
  });
  it("ไซส์ทั่วไป ('') ไม่ใส่ในตัวเลือก", () => {
    expect(roundLines([cell({ parent_code: "" })], { sheetName: "X", sizeLabel: label })[0].note).toBe("");
  });
});

describe("roundWriteBack", () => {
  it("แก้ราคา+จำนวน ช่องไม่แยกสี", () => {
    expect(roundWriteBack({ note: "ไซส์ M", qty: 250, unit_price: 82 }, cell({}), [cell({})]).patch).toEqual({ offered_price: 82, qty: 250 });
  });
  it("ไม่เปลี่ยน = null", () => {
    expect(roundWriteBack({ note: "", qty: 300, unit_price: 80 }, cell({}), []).patch).toBeNull();
  });
  it("จำนวนใหม่ชนช่องอื่นไซส์เดียวกันในครั้งเดียวกัน = แก้แค่ราคา", () => {
    const other = cell({ id: "c2", qty: 500 });
    const r = roundWriteBack({ note: "", qty: 500, unit_price: 90 }, cell({}), [cell({}), other]);
    expect(r).toEqual({ patch: { offered_price: 90 }, qtyClash: true });
  });
  it("ช่องแยกสี: ราคาช่อง = ราคาบรรทัด − ราคาต่าง · จำนวนเข้าสีนั้น", () => {
    const c = cell({ colors: [{ name: "ครีม", hex: null, qty: 200, delta: null }, { name: "ดำ", hex: null, qty: 100, delta: 5 }] });
    const r = roundWriteBack({ note: "ไซส์ M · ดำ", qty: 150, unit_price: 90 }, c, [c]);
    expect(r.patch?.offered_price).toBe(85);
    expect(r.patch?.colors?.find((x) => x.name === "ดำ")?.qty).toBe(150);
    expect(r.patch?.colors?.find((x) => x.name === "ครีม")?.qty).toBe(200);
  });
  it("ช่องแยกสีแต่ตัวเลือกไม่ตรงสีไหน = ไม่แก้", () => {
    const c = cell({ colors: [{ name: "ครีม", hex: null, qty: 200, delta: null }] });
    expect(roundWriteBack({ note: "แดง", qty: 1, unit_price: 1 }, c, [c]).patch).toBeNull();
  });
});

describe("variantColor / quickTotals", () => {
  it("ตรงทั้งข้อความหรือท่อน", () => {
    const cs = [{ name: "ครีม", hex: null, qty: 1, delta: null }];
    expect(variantColor(cs, "ครีม")?.name).toBe("ครีม");
    expect(variantColor(cs, "L · ครีม")?.name).toBe("ครีม");
    expect(variantColor(cs, "")).toBeNull();
  });
  it("VAT แยก / รวม", () => {
    expect(quickTotals([{ qty: 2, unit_price: 50 }])).toEqual({ subtotal: 100, vat: 7, grand: 107 });
    expect(quickTotals([{ qty: 1, unit_price: 107 }], 7, true)).toEqual({ subtotal: 107, vat: 7, grand: 107 });
  });
});
