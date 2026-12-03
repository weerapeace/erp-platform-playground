import { describe, it, expect } from "vitest";
import { splitColourCode, modelOfColour, groupNewColours } from "@/lib/sku-new-colour";

describe("splitColourCode", () => {
  it("แยกสี + ไซซ์", () => {
    expect(splitColourCode("MGN377-03L", "สี: น้ำตาล | MGN377-03 · ไซส์: L")).toEqual({ colour: "MGN377-03", size: "L" });
    expect(splitColourCode("MGN377-03XXL", null)).toEqual({ colour: "MGN377-03", size: "XXL" });
    expect(splitColourCode("mct26-06m", "ไซส์: M")).toEqual({ colour: "MCT26-06", size: "M" });
    expect(splitColourCode("MGW226-01S", "size: Int:S")).toEqual({ colour: "MGW226-01", size: "S" });
  });
  it("ไม่มีไซซ์ = รหัสสีทั้งตัว", () => {
    expect(splitColourCode("MCT26-06", "สี: Lilac")).toEqual({ colour: "MCT26-06", size: null });
  });
  it("รหัส /เลข หรือไม่มีขีด = ไม่แยก", () => {
    expect(splitColourCode("MGN236-02/1L", null)).toBeNull();
    expect(splitColourCode("IGBM0", null)).toBeNull();
  });
});

describe("modelOfColour", () => {
  it("ตัดท่อนสุดท้าย", () => {
    expect(modelOfColour("MGN377-03")).toBe("MGN377");
    expect(modelOfColour("MGN377")).toBeNull();
  });
});

describe("groupNewColours", () => {
  const parents = new Map([["MGN377", { id: "p1", code: "MGN377" }], ["MGN161", { id: "p2", code: "MGN161" }]]);
  const it_ = (shop: string, code: string, label: string) => ({ key: `${shop}|${code}`, shop, code, brand_id: "b", label, listing_id: "l" });
  it("รวมกลุ่มต่อสี · ชื่อสีพบบ่อยสุด · เรียงไซซ์ · ข้ามสีที่มีแล้ว/ไม่มีรุ่น", () => {
    const g = groupNewColours([
      it_("shopee", "MGN377-03L", "สี: น้ำตาล | MGN377-03 · ไซส์: L"),
      it_("lazada", "MGN377-03S", "สี: น้ำตาล · ไซส์: S"),
      it_("tiktok", "MGN377-03M", "สี: Brown · ไซส์: M"),
      it_("shopee", "MGN161-01L", "สี: ดำ · ไซส์: L"),    // สี 01 มีแล้ว
      it_("shopee", "ABC-01L", "สี: ดำ · ไซส์: L"),       // ไม่มีรุ่น ABC
    ], parents, new Set(["MGN161-01"]));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ colour_code: "MGN377-03", model_id: "p1", name: "น้ำตาล", sizes: ["S", "M", "L"] });
    expect(g[0].items.map((x) => x.sku_code).sort()).toEqual(["MGN377-03L", "MGN377-03M", "MGN377-03S"]);
    expect(g[0].shops.sort()).toEqual(["lazada", "shopee", "tiktok"]);
  });
});

describe("ชื่อสีที่เป็นรหัส = ไม่ใช่ชื่อสี", () => {
  it("สี: MCT13-15 → ว่าง (ให้กรอก)", () => {
    const g = groupNewColours([{ key: "s|MCT13-15S", shop: "shopee", code: "MCT13-15S", brand_id: null, label: "สี: MCT13-15 · ไซส์: S", listing_id: "l" }], new Map([["MCT13", { id: "p", code: "MCT13" }]]), new Set());
    expect(g[0].name).toBe("");
  });
});
