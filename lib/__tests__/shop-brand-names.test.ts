import { describe, expect, it } from "vitest";
import { stripBrandBrackets, shopBrandNamesOf, learnedShopBrand, resolveShopBrand, isNoBrandName, withShopBrandNames } from "@/lib/shop-brand-names";
import { planLazadaCreate, isLazadaBrandRejected, type LazCreateParent, type LazCreateSku } from "@/lib/lazada-create-plan";

describe("ชื่อแบรนด์ต่อร้าน (lib/shop-brand-names)", () => {
  it("ตัดข้อความในวงเล็บ (ทั้ง () และ （）)", () => {
    expect(stripBrandBrackets("Louis Montini(หลุยส์ มอนตินี่)")).toBe("Louis Montini");
    expect(stripBrandBrackets("Pixie Dustie( พิกซี่ ดัสตี้)")).toBe("Pixie Dustie");
    expect(stripBrandBrackets("Nekomeow（เนโกะเหมียว）")).toBe("Nekomeow");
    expect(stripBrandBrackets("IG International")).toBe("IG International");
  });
  it("ชื่อแบบไม่มีแบรนด์", () => {
    expect(["No Brand", "NoBrand", "none", "ไม่มีแบรนด์"].every(isNoBrandName)).toBe(true);
    expect(isNoBrandName("Louis Montini")).toBe(false);
  });
  it("อ่านค่าตั้งต่อแบรนด์ (รูปแบบผิด = ว่าง)", () => {
    expect(shopBrandNamesOf({ brands: { b1: { lazada: " Louis Montini ", shopee: "", foo: "x" } } })).toEqual({ b1: { lazada: "Louis Montini" } });
    expect(shopBrandNamesOf(null)).toEqual({});
    expect(shopBrandNamesOf({ brands: [] })).toEqual({});
  });
  it("ใส่/ล้างชื่อของแบรนด์เดียว (ว่าง = กลับไปอัตโนมัติ · แบรนด์อื่นไม่แตะ)", () => {
    const v0 = { brands: { b2: { tiktok: "IG" } } };
    const v1 = withShopBrandNames(v0, "b1", { lazada: " Louis Montini ", shopee: "" });
    expect(v1).toEqual({ brands: { b2: { tiktok: "IG" }, b1: { lazada: "Louis Montini" } } });
    expect(v0).toEqual({ brands: { b2: { tiktok: "IG" } } });
    expect(withShopBrandNames(v1, "b1", { lazada: null })).toEqual({ brands: { b2: { tiktok: "IG" } } });
    expect(withShopBrandNames(v1, "b1", { tiktok: "LM" }).brands.b1).toEqual({ lazada: "Louis Montini", tiktok: "LM" });
  });
  it("เรียนชื่อจากสินค้าเดิมบนร้าน = ชื่อที่ใช้มากที่สุด", () => {
    expect(learnedShopBrand(["Louis Montini", null, "louis montini", "No Brand"])).toBe("Louis Montini");
    expect(learnedShopBrand(["No Brand", "NoBrand", "IG"])).toBe("No Brand");
    expect(learnedShopBrand([null, ""])).toBeNull();
  });
  it("ลำดับ: ร่าง → ตั้งค่า → สินค้าเดิม → ชื่อ ERP ตัดวงเล็บ", () => {
    const erpName = "Louis Montini(หลุยส์ มอนตินี่)";
    expect(resolveShopBrand({ shop: "lazada", erpName })).toMatchObject({ name: "Louis Montini", noBrand: false, from: "erp" });
    expect(resolveShopBrand({ shop: "lazada", erpName, learned: "No Brand" })).toMatchObject({ name: null, noBrand: true, from: "shop" });
    expect(resolveShopBrand({ shop: "lazada", erpName, learned: "No Brand", setting: "LM Official" })).toMatchObject({ name: "LM Official", from: "setting" });
    expect(resolveShopBrand({ shop: "lazada", erpName, setting: "LM Official", draft: "none" })).toMatchObject({ name: null, noBrand: true, from: "draft" });
    expect(resolveShopBrand({ shop: "lazada", erpName, draft: "Louis Montini" })).toMatchObject({ name: "Louis Montini", from: "draft" });
    expect(resolveShopBrand({ shop: "lazada", erpName: null })).toMatchObject({ name: null, noBrand: true, from: "none" });
  });
});

describe("Lazada ส่งแบรนด์ตามที่ร้านใช้ (KCPB018 · E500 brandProp C025)", () => {
  const parent: LazCreateParent = { id: "p1", code: "KCPB018", name_th: "สายคล้องโทรศัพท์", name_platform: null, description: "x", platform_description: null, weight_g: 100, box: { l: 10, w: 10, h: 2 } };
  const skus: LazCreateSku[] = [{ id: "s1", code: "KCPB018-01", color_th: "ดำ", color: null, list_price: 390, fake_price: null, cover_image_r2_key: "a.jpg", attribute_values: null, is_active: true, sale_ok: true }];
  const base = { parent, skus, mappedCategory: "123 · สาย", galleryKeys: [], attrDefs: [], onShop: null };
  const draft = (extra: Record<string, unknown>) => ({ title: null, description: null, category_path: null, image_keys: null, extra, platform_product_id: null });
  const brandOf = (r: ReturnType<typeof planLazadaCreate>) => ((r.payload.Request as { Product: { Attributes: { brand: string } } }).Product.Attributes.brand);

  it("ร้าน LazMall ของ Louis Montini → ส่ง Louis Montini (ไม่ใช่ No Brand)", () => {
    const r = planLazadaCreate({ ...base, draft: null, brandInfo: { erpName: "Louis Montini", learned: "Louis Montini", learnedCount: 1218 } });
    expect(brandOf(r)).toBe("Louis Montini");
    expect(r.preview.brand).toMatchObject({ value: "Louis Montini", from: "shop", noBrand: false });
  });
  it("ร้าน IG (สินค้าเดิมใช้ No Brand) → ยังส่ง No Brand เหมือนเดิม", () => {
    const r = planLazadaCreate({ ...base, draft: null, brandInfo: { erpName: "IG International", learned: "No Brand" } });
    expect(brandOf(r)).toBe("No Brand");
  });
  it("ร่างตั้ง none = No Brand · ร่างตั้งชื่อ = ชื่อนั้น", () => {
    const info = { erpName: "Louis Montini", learned: "Louis Montini" };
    expect(brandOf(planLazadaCreate({ ...base, draft: draft({ lazada_brand: "none" }), brandInfo: info }))).toBe("No Brand");
    expect(brandOf(planLazadaCreate({ ...base, draft: draft({ lazada_brand: "Risara Ja Kissa" }), brandInfo: info }))).toBe("Risara Ja Kissa");
  });
  it("ไม่ส่งข้อมูลแบรนด์ = No Brand (แบบเดิม)", () => {
    expect(brandOf(planLazadaCreate({ ...base, draft: null }))).toBe("No Brand");
  });
  it("จับข้อความ Lazada ปัดเพราะแบรนด์", () => {
    expect(isLazadaBrandRejected("E500: Create product failed — brandProp: C025:แบรนด์ของร้านค้ายังไม่ถูกลงทะเบียน")).toBe(true);
    expect(isLazadaBrandRejected("E500: images invalid")).toBe(false);
  });
});
