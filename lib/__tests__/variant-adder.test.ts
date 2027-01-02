import { describe, expect, it } from "vitest";
import { buildVariantDrafts, duplicateOpts, variantBody } from "../variant-adder";
import { colorCodeOf, sellBaseCode } from "../product-listing-checks";
import { splitSkus } from "../lazada-create-plan";
import { listingColorName } from "../listing-defaults";

const base = { id: "b1", code: "TTM133-01", color_th: "ดำ", color: "Black", list_price: 1190, fake_price: 1290 };
const x = { fkField: "parent_sku_id", parentValue: "p", titleField: "code", optName: "แบบพิมพ์" };

describe("เพิ่มแบบ/ไซส์", () => {
  it("ชื่อสี = สีล้วน · ชื่อแบบอยู่ในชั้นที่ 2", () => {
    const [d] = buildVariantDrafts([base], [{ code: " D/1 ", value: "พิมพ์จม/มุมขวา", value_en: "Debossed" }, { code: "", value: "x" }], new Set());
    expect(variantBody(d, x)).toMatchObject({ code: "TTM133-01D/1", color_th: "ดำ", color: "Black", name_th: "ดำ / พิมพ์จม/มุมขวา", list_price: 1190, fake_price: 1290,
      attribute_values: { variant_option: { code: "D/1", name: "แบบพิมพ์", value: "พิมพ์จม/มุมขวา", value_en: "Debossed" } } });
  });
  it("ตัวหลักไม่มีชื่อสี = ว่าง ไม่ใช้รหัสแทน · กรอกแล้วใช้ชื่อที่กรอก", () => {
    const b = { ...base, color_th: null };
    expect(buildVariantDrafts([b], [{ code: "D", value: "พิมพ์จม" }], new Set())[0].color_th).toBe("");
    expect(buildVariantDrafts([b], [{ code: "D", value: "พิมพ์จม" }], new Set(), "code", { b1: " ดำ " })[0].color_th).toBe("ดำ");
  });
  it("รหัสที่มีแล้วถูกข้าม · รายการซ้ำถูกจับ", () => {
    expect(buildVariantDrafts([base], [{ code: "D", value: "a" }, { code: "G", value: "b" }], new Set(["ttm133-01d"])).map((d) => d.exists)).toEqual([true, false]);
    expect(duplicateOpts([{ code: "D", value: "a" }, { code: "d", value: "b" }])).toEqual(["d"]);
    expect(duplicateOpts([{ code: "D", value: "a" }, { code: "G", value: "b" }])).toEqual([]);
  });
});

describe("รหัสพิมพ์ที่มีตำแหน่ง (TTM133-01D/1)", () => {
  it("หาตัวหลักได้ · ไซซ์+หัวเข็มขัด ไม่นับเป็นงานพิมพ์", () => {
    expect(["TTM133-01D/1", "WK47-01G/4", "WK42-01D", "MPU05-29M/3", "BMG15-01/1"].map(sellBaseCode)).toEqual(["TTM133-01", "WK47-01", "WK42-01", null, null]);
    expect(colorCodeOf("TTM133-01N/2")).toBe("TTM133-01");
  });
  it("ตัวหลักไม่ถูกส่งเป็นตัวขาย และได้ชื่อสีเดียวกันทุกตัว", () => {
    const rows = ["TTM133-01", "TTM133-01D/1", "TTM133-01G/2"].map((code) => ({ code, is_active: true, sale_ok: true }));
    const r = splitSkus(rows);
    expect(r.sellable.map((s) => s.code)).toEqual(["TTM133-01D/1", "TTM133-01G/2"]);
    expect(r.masterOf("TTM133-01G/2")?.code).toBe("TTM133-01");
    expect(listingColorName({ color_platform_th: "ดำ (01D/1)", attribute_values: { variant_option: { code: "D/1", value: "พิมพ์จม/มุมขวา" } } })).toBe("ดำ (01)");
  });
});
