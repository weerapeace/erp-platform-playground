import { describe, expect, test } from "vitest";
import {
  shopeeCreateDescImageRefs,
  planShopeeCreate, shopeeAttrFieldsOf, shopeeAttrPayload, shopeeAttrStateOf, shopeeBrandMatches, shopeeCategoryIdOf, shopeeCreateImageRefs,
  shopeeCreateLimitsOf, shopeePickCategory, shopeeTemplateOf, shopeeUniqueCategories, SHOPEE_CREATE_STOCK,
  shopeeCreateMainImageRefs, shopeeCreateOptionImageRefs, shopeeCreateResolve,
  shopeeChannelsOf, shopeeLogisticOptions, isBulkyChannel, SHOPEE_BRAND_NONE, isShopeeBrandInvalid, withShopeeBrandReject, shopeeBrandRejectsOf,
  type ShopeeCategoryPick, type ShopeeCreateParent, type ShopeeCreateSku, type ShopeeTemplate,
} from "@/lib/shopee-create-plan";

const PARENT: ShopeeCreateParent = {
  id: "p1", code: "BCG09", name_th: "กระเป๋าคาดอก หนังวัวแท้ Louis Montini", name_platform: null,
  description: "กระเป๋าหนังวัวแท้ 100% กันน้ำ ขนาดกำลังดี", platform_description: null, weight_g: 350,
  box: null, brand_name: "Louis Montini",
};
const sku = (code: string, patch: Partial<ShopeeCreateSku> = {}): ShopeeCreateSku => ({
  id: `s-${code}`, code, color_th: null, color: null, list_price: 990, fake_price: 1590, cover_image_r2_key: `img/${code}.jpg`, attribute_values: null, is_active: true, sale_ok: true, ...patch,
});
const CAT: ShopeeCategoryPick = { id: "100095", label: "100095 · กระเป๋าผู้หญิง > กระเป๋าสะพายข้าง", kind: "central", src: "หมวดกลาง → หมวด Shopee" };
const TEMPLATE: ShopeeTemplate = {
  itemId: "467297004", categoryId: "100095", brand: { id: 1125513, name: "Louis Montini(หลุยส์ มอนตินี่)" },
  logistics: [{ logistic_id: 70016, name: "Standard Delivery", enabled: true }, { logistic_id: 70020, name: "Bulky", enabled: false }],
  daysToShip: 2, attrs: { "100134": [{ id: "1165", name: "หนังวัว" }], "100999": [{ name: "ไทย" }] },
};
const FIELDS = [
  { id: "100134", name: "วัสดุ", required: true, multiple: false, customizable: false, numeric: false, options: [{ id: "1165", name: "หนังวัว" }] },
  { id: "100999", name: "ประเทศผู้ผลิต", required: false, multiple: false, customizable: true, numeric: false, options: [] },
];
const plan = (patch: Partial<Parameters<typeof planShopeeCreate>[0]> = {}) => planShopeeCreate({
  parent: PARENT, skus: [sku("BCG09-01", { color_th: "ดำ" }), sku("BCG09-02", { color_th: "น้ำตาล" })], draft: null,
  category: CAT, candidates: [CAT], galleryKeys: ["gal/1.jpg"], attrFields: FIELDS, limits: null, template: TEMPLATE, onShop: null, ...patch,
});

describe("Shopee ลงสินค้าใหม่ — ตัวช่วยย่อย", () => {
  test("หมวด: แยกรหัส · เลือกตัวแรกที่มีรหัส · ตัดซ้ำ", () => {
    expect(shopeeCategoryIdOf("100095 · กระเป๋า")).toBe("100095");
    expect(shopeeCategoryIdOf("100094")).toBe("100094");
    expect(shopeeCategoryIdOf("")).toBeNull();
    const a: ShopeeCategoryPick = { id: "", label: "", kind: "draft", src: "" };
    const b: ShopeeCategoryPick = { id: "1", label: "1 · x", kind: "recommend", src: "r" };
    expect(shopeePickCategory([a, b])).toBe(b);
    expect(shopeeUniqueCategories([b, { ...b, kind: "same_type" }, a]).map((c) => c.kind)).toEqual(["recommend"]);
  });
  test("ช่วงตามหมวด (get_item_limit) อ่านชั้น/ตัวเลือก/วันส่ง/กล่องบังคับ", () => {
    const L = shopeeCreateLimitsOf({ response: {
      item_name_length_limit: { min_limit: 20, max_limit: 120 }, item_image_count_limit: { min_limit: 1, max_limit: 9 },
      tier_variation_name_length_limit: { min_limit: 1, max_limit: 14 }, tier_variation_option_length_limit: { min_limit: 1, max_limit: 20 },
      dts_limit: { non_pre_order_days_to_ship: 3 }, dimension_limit: { dimension_mandatory: false }, weight_limit: { weight_mandatory: true },
    } })!;
    expect(L).toMatchObject({ nameMin: 20, nameMax: 120, imagesMax: 9, tierNameMax: 14, tierOptionMax: 20, dtsNonPreOrder: 3, dimensionMandatory: false, weightMandatory: true });
    expect(shopeeCreateLimitsOf(null)).toBeNull();
    expect(shopeeCreateLimitsOf({ response: {} })).toBeNull();
  });
  test("ช่องคุณลักษณะ: ชื่อไทยก่อน · ชนิดช่อง → เลือก/พิมพ์เอง/หลายค่า/ตัวเลข", () => {
    const f = shopeeAttrFieldsOf([
      { attribute_id: 1, mandatory: true, name: "Material", multi_lang: [{ language: "th", value: "วัสดุ" }], attribute_info: { input_type: 1 }, attribute_value_list: [{ value_id: 11, name: "Leather", multi_lang: [{ language: "th", value: "หนัง" }] }] },
      { attribute_id: 2, mandatory: false, name: "Weight", attribute_info: { input_type: 3, input_validation_type: 3 }, attribute_value_list: [] },
      { attribute_id: 3, mandatory: false, name: "Style", attribute_info: { input_type: 5 }, attribute_value_list: [{ value_id: 31, name: "Casual" }] },
    ]);
    expect(f[0]).toEqual({ id: "1", name: "วัสดุ", required: true, multiple: false, customizable: false, numeric: false, options: [{ id: "11", name: "หนัง" }] });
    expect(f[1]).toMatchObject({ id: "2", customizable: true, numeric: true, options: [] });
    expect(f[2]).toMatchObject({ multiple: true, customizable: true });
  });
  test("ค่าที่กรอก → attribute_list (ในรายการ = value_id · พิมพ์เอง = 0 + ชื่อ)", () => {
    expect(shopeeAttrPayload({ "1": [{ id: "11", name: "หนัง" }], "2": [{ name: "0.5" }], "3": [], x: [{ id: "1" }] })).toEqual([
      { attribute_id: 1, attribute_value_list: [{ value_id: 11 }] },
      { attribute_id: 2, attribute_value_list: [{ value_id: 0, original_value_name: "0.5" }] },
    ]);
    expect(shopeeAttrStateOf({ a: [{ id: "1" }, { foo: 1 }], b: "x" })).toEqual({ a: [{ id: "1" }] });
  });
  test("สินค้าแบบ: แบรนด์ / ขนส่ง / วันส่ง / ค่าคุณลักษณะ จาก get_item_base_info", () => {
    const t = shopeeTemplateOf({
      item_id: 467297004, category_id: 100569, brand: { brand_id: 1125513, original_brand_name: "Louis Montini(หลุยส์ มอนตินี่)" },
      logistic_info: [{ logistic_id: 70016, logistic_name: "Standard", enabled: true, is_free: false }, { logistic_id: 0, enabled: true }],
      pre_order: { is_pre_order: false, days_to_ship: 2 },
      attribute_list: [{ attribute_id: 100134, attribute_value_list: [{ value_id: 1165, original_value_name: "หนังวัว" }] }, { attribute_id: 7, attribute_value_list: [{ value_id: 0, original_value_name: "ไทย" }] }],
    })!;
    expect(t).toMatchObject({ itemId: "467297004", categoryId: "100569", brand: { id: 1125513 }, daysToShip: 2 });
    expect(t.logistics).toEqual([{ logistic_id: 70016, name: "Standard", enabled: true }]);
    expect(t.attrs).toEqual({ "100134": [{ id: "1165", name: "หนังวัว" }], "7": [{ name: "ไทย" }] });
  });
  test("แบรนด์ในระบบ ↔ แบรนด์บน Shopee (ตัดวงเล็บ/ช่องว่าง)", () => {
    expect(shopeeBrandMatches("Louis Montini", "Louis Montini(หลุยส์ มอนตินี่)")).toBe(true);
    expect(shopeeBrandMatches("Pixie Dustie", "Louis Montini(หลุยส์ มอนตินี่)")).toBe(false);
    expect(shopeeBrandMatches(null, "NoBrand")).toBe(false);
  });
});

describe("Shopee ลงสินค้าใหม่ — แผน", () => {
  test("ครบ: ปิดขาย + สต๊อก 0 · 2 สี = 1 ชั้นพร้อมรูปตัวเลือก · ราคาตั้ง = ราคาเต็ม", () => {
    const { preview: pv, payload } = plan();
    expect(pv.missing).toEqual([]);
    expect(pv.dims).toEqual([{ key: "color", label: "สี", name: "สี", values: ["ดำ", "น้ำตาล"] }]);
    expect(pv.variants.map((v) => v.price)).toEqual([1590, 1590]);
    expect(payload.add_item).toMatchObject({
      item_name: PARENT.name_th, item_status: "UNLIST", seller_stock: [{ stock: SHOPEE_CREATE_STOCK }], category_id: 100095, weight: 0.35,
      brand: { brand_id: 1125513 }, logistic_info: [{ logistic_id: 70016, enabled: true }], item_sku: "BCG09", pre_order: { is_pre_order: false, days_to_ship: 2 },
      attribute_list: [
        { attribute_id: 100134, attribute_value_list: [{ value_id: 1165 }] },
        { attribute_id: 100999, attribute_value_list: [{ value_id: 0, original_value_name: "ไทย" }] },   // ค่าเริ่มต้นของระบบ ประเทศ* = ไทย
      ],
    });
    const tier = payload.tier as { standardise_tier_variation: { variation_option_list: { image_ref?: string }[] }[]; model: { tier_index: number[]; model_sku: string; original_price: number; seller_stock: { stock: number }[] }[] };
    expect(tier.standardise_tier_variation[0].variation_option_list.map((o) => o.image_ref)).toEqual(["r2:img/BCG09-01.jpg", "r2:img/BCG09-02.jpg"]);
    expect(tier.model).toEqual([
      { tier_index: [0], original_price: 1590, model_sku: "BCG09-01", seller_stock: [{ stock: 0 }] },
      { tier_index: [1], original_price: 1590, model_sku: "BCG09-02", seller_stock: [{ stock: 0 }] },
    ]);
    expect(pv.attrs.fromTemplate).toBe("467297004");
    expect(shopeeCreateImageRefs(payload)).toEqual(["r2:gal/1.jpg", "r2:img/BCG09-01.jpg", "r2:img/BCG09-02.jpg"]); // ลำดับเดียวกับหน้า Parent SKU: รูปของสินค้า (แกลเลอรี) ก่อน แล้วปกตัวสี (เจ้าของบอก 2026-11-21 · lib/listing-defaults)
  });
  test("ลงจริง (5B): แทนรูปเป็น image_id · รูปตัวเลือกฝากไม่ครบ = ตัดทั้งชุด", () => {
    const { payload } = plan();
    expect(shopeeCreateMainImageRefs(payload)).toEqual(["r2:gal/1.jpg", "r2:img/BCG09-01.jpg", "r2:img/BCG09-02.jpg"]);
    expect(shopeeCreateOptionImageRefs(payload)).toEqual(["r2:img/BCG09-01.jpg", "r2:img/BCG09-02.jpg"]);
    const all = new Map([["r2:img/BCG09-01.jpg", "id1"], ["r2:img/BCG09-02.jpg", "id2"], ["r2:gal/1.jpg", "id3"]]);
    const ok = shopeeCreateResolve(payload, all);
    expect(ok.add_item.image).toEqual({ image_id_list: ["id3", "id1", "id2"] });
    expect(ok.optionImages).toBe(true);
    const opts = (ok.tier!.standardise_tier_variation as { variation_option_list: Record<string, unknown>[] }[])[0].variation_option_list;
    expect(opts).toEqual([{ variation_option_id: 0, variation_option_name: "ดำ", image_id: "id1" }, { variation_option_id: 0, variation_option_name: "น้ำตาล", image_id: "id2" }]);
    const part = shopeeCreateResolve(payload, new Map([["r2:img/BCG09-01.jpg", "id1"], ["r2:gal/1.jpg", "id3"]]));
    expect(part.optionImages).toBe(false);
    expect((part.tier!.standardise_tier_variation as { variation_option_list: Record<string, unknown>[] }[])[0].variation_option_list.some((o) => "image_id" in o || "image_ref" in o)).toBe(false);
    expect(payload.add_item.image).toEqual({ image_ref_list: ["r2:gal/1.jpg", "r2:img/BCG09-01.jpg", "r2:img/BCG09-02.jpg"] }); // ต้นฉบับไม่ถูกแก้
  });
  test("รูป: ร่างมีแค่ปก 2 รูป → เติมจากรูปสินค้าในระบบ · น้อยกว่า 3 = ขาด (ลองจริง MGW318)", () => {
    const draft = { title: null, description: null, category_path: null, platform_product_id: null, extra: {}, image_keys: ["cover.jpg", "img/BCG09-01.jpg"] };
    const { preview: pv } = plan({ draft, galleryKeys: ["gal/1.jpg", "gal/2.jpg"] });
    expect(pv.images.refs).toEqual(["r2:cover.jpg", "r2:img/BCG09-01.jpg", "r2:gal/1.jpg", "r2:gal/2.jpg", "r2:img/BCG09-02.jpg"]); // ลำดับเดียวกับหน้า Parent SKU: รูปของสินค้า (แกลเลอรี) ก่อน แล้วปกตัวสี (เจ้าของบอก 2026-11-21 · lib/listing-defaults)
    expect(pv.images.min).toBe(3);
    const few = plan({ skus: [sku("A1", { cover_image_r2_key: null })], galleryKeys: ["g1.jpg"] });
    expect(few.preview.missing.join(" ")).toContain("อย่างน้อย 3 รูป");
    const picked = plan({ draft: { ...draft, extra: { shopee_images: ["r2:a", "r2:b"] } } });
    expect(picked.preview.images.refs).toEqual(["r2:a", "r2:b"]);                 // เลือกเอง = ใช้ตามนั้น (ไม่เติม)
    expect(picked.preview.missing.join(" ")).toContain("อย่างน้อย 3 รูป");
  });
  test("ขนส่ง: ค่าเริ่มจากสินค้าแบบ · ของใหญ่ปิดไว้ · ร้านปิด = ไม่โชว์ · ต้องเลือกขนาด = เปิดไม่ได้ · เลือกเองในร่าง = ตามนั้น", () => {
    const ch = shopeeChannelsOf({ response: { logistics_channel_list: [
      { logistics_channel_id: 70016, logistics_channel_name: "Standard Delivery", enabled: true, fee_type: "SIZE_INPUT", mask_channel_id: 0 },
      { logistics_channel_id: 70020, logistics_channel_name: "Standard Delivery Bulky", enabled: true, fee_type: "SIZE_INPUT", mask_channel_id: 0 },
      { logistics_channel_id: 70066, logistics_channel_name: "SPX Express", enabled: true, fee_type: "SIZE_INPUT", mask_channel_id: 0 },
      { logistics_channel_id: 70099, logistics_channel_name: "Express Delivery", enabled: true, fee_type: "SIZE_SELECTION", mask_channel_id: 0, size_list: [{ size_id: 1, name: "S", default_price: 29 }] },
      { logistics_channel_id: 79999, logistics_channel_name: "Closed", enabled: false, mask_channel_id: 0 },
      { logistics_channel_id: 70100, logistics_channel_name: "Flash (child)", enabled: true, mask_channel_id: 70016 },
    ] } });
    expect(ch).toHaveLength(6);
    expect(isBulkyChannel("Standard Delivery Bulky")).toBe(true);
    const tpl: typeof TEMPLATE = { ...TEMPLATE, logistics: [
      { logistic_id: 70016, name: "Standard Delivery", enabled: true, estimated_fee: 29 },
      { logistic_id: 70020, name: "Standard Delivery Bulky", enabled: true, estimated_fee: 100 },
      { logistic_id: 70066, name: "SPX Express", enabled: true, is_free: true },
      { logistic_id: 79999, name: "Closed", enabled: true },
    ] };
    const opts = shopeeLogisticOptions(tpl, ch, null, 0.35);
    const byId = Object.fromEntries(opts.map((o) => [o.id, o]));
    expect(byId[70016]).toMatchObject({ on: true, fee: 29 });
    expect(byId[70020]).toMatchObject({ on: false, fee: 100 });            // ของใหญ่ปิดไว้ก่อน แม้แบบเปิด
    expect(byId[70066]).toMatchObject({ on: true, fee: 0 });
    expect(byId[79999]).toBeUndefined();                                    // ร้านปิด = ไม่โชว์
    expect(byId[70100]).toBeUndefined();                                    // ช่องลูก = ไม่โชว์
    expect(byId[70099]).toMatchObject({ on: false, blocked: expect.stringContaining("ขนาดพัสดุ") });
    const picked = shopeeLogisticOptions(tpl, ch, [70020], 0.35);
    expect(picked.filter((o) => o.on).map((o) => o.id)).toEqual([70020]);
    // แผน: เลือกเองในร่าง → logistic_info ตามนั้น · ปิดหมด = ขาด
    const { payload } = plan({ template: tpl, channels: ch, draft: { title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra: { shopee_logistics: [70016, 70020] } } });
    expect((payload.add_item.logistic_info as { logistic_id: number }[]).map((l) => l.logistic_id).sort()).toEqual([70016, 70020]);
    const none = plan({ template: tpl, channels: ch, draft: { title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra: { shopee_logistics: [79999] } } });
    expect(none.preview.missing.join(" ")).toContain("เปิดอย่างน้อย 1 ขนส่ง");
  });
  test("ช่องของหมวด: บอกที่มาแต่ละช่อง (ร่าง / สินค้าบนร้าน)", () => {
    const fields = [...FIELDS, { id: "200", name: "ลาย", required: true, multiple: false, customizable: true, numeric: false, options: [] }];
    const t2 = { ...TEMPLATE, attrs: { ...TEMPLATE.attrs, "200": [{ name: "เรียบ" }] } };
    const { preview: pv } = plan({ attrFields: fields, template: t2, draft: { title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra: { shopee_attrs: { "100134": [{ id: "1165" }] } } } });
    expect(pv.attrs.sources).toEqual({ "100134": "draft", "200": "template", "100999": "default" });
    expect(pv.attrs.values["200"]).toEqual([{ name: "เรียบ" }]);
    expect(pv.attrs.fromTemplate).toBe("467297004");
  });
  test("ชื่อสี = Color Platform [TH] ก่อน · แก้ชื่อ/ราคา/รูปตัวเลือกในร่างได้ (ไม่แก้ระบบ)", () => {
    const skus = [sku("LY22-01", { color_th: "ดำ", color_platform_th: "ดำ (01)" }), sku("LY22-02", { color_th: "ขาว", color_platform_th: "ขาว (02)", cover_image_r2_key: null })];
    const base = plan({ skus });
    expect(base.preview.dims[0].values).toEqual(["ดำ (01)", "ขาว (02)"]);
    expect(base.preview.colorChoices).toEqual(["ดำ (01)", "ดำ", "ขาว (02)", "ขาว"]);
    expect(base.preview.variants[1]).toMatchObject({ price: 1590, price_base: 1590, price_custom: false, color_base: "ขาว (02)", image_ref: null, image_base: null });
    const extra = { shopee_prices: { "s-LY22-02": 1490 }, shopee_option_names: { "s-LY22-01": "ดำเงา" }, shopee_option_images: { "ขาว (02)": "r2:pick/white.jpg" } };
    const ed = plan({ skus, draft: { title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra } });
    expect(ed.preview.dims[0].values).toEqual(["ดำเงา", "ขาว (02)"]);
    expect(ed.preview.variants[0]).toMatchObject({ color_custom: true, color_base: "ดำ (01)" });
    expect(ed.preview.variants[1]).toMatchObject({ price: 1490, price_custom: true, image_ref: "r2:pick/white.jpg", image_custom: true, image_base: null });
    expect(ed.preview.variants[0]).toMatchObject({ image_ref: "r2:img/LY22-01.jpg", image_base: "r2:img/LY22-01.jpg", image_custom: false });
    const tier = ed.payload.tier as { standardise_tier_variation: { variation_option_list: { variation_option_name: string; image_ref?: string }[] }[]; model: { original_price: number }[] };
    expect(tier.standardise_tier_variation[0].variation_option_list.map((o) => o.image_ref)).toEqual(["r2:img/LY22-01.jpg", "r2:pick/white.jpg"]);   // ครบทุกสี = ใส่รูปตัวเลือก
    expect(tier.model.map((m) => m.original_price)).toEqual([1590, 1490]);
  });
  test("ค่าเริ่มต้นของร้าน + ข้อมูลสินค้า: เติมช่องว่าง · ร่างมาก่อน · ร้านตั้งเองแทนของระบบ · ขนาด/รับประกันจากสินค้า", () => {
    const fields = [
      { id: "1", name: "ประเทศผู้ผลิต", required: false, multiple: false, customizable: true, numeric: false, options: [{ id: "11", name: "ไทย" }] },
      { id: "2", name: "สภาพ", required: true, multiple: false, customizable: false, numeric: false, options: [{ id: "21", name: "ใหม่" }] },
      { id: "3", name: "ขนาด (ยาว x กว้าง x สูง)", required: false, multiple: false, customizable: true, numeric: false, options: [] },
      { id: "4", name: "ระยะเวลารับประกัน", required: false, multiple: false, customizable: true, numeric: false, options: [] },
      { id: "5", name: "ขนาดกระเป๋า", required: false, multiple: false, customizable: false, numeric: false, options: [{ id: "51", name: "เล็ก" }] },
    ];
    const parent = { ...PARENT, warranty: "ไม่มีรับประกัน", size: { l: 20, w: 9, h: 16.5 } };
    const { preview: pv } = plan({ parent, attrFields: fields, template: null });
    expect(pv.attrs.values).toMatchObject({ "1": [{ id: "11" }], "2": [{ id: "21" }], "3": [{ name: "20 x 9 x 16.5 ซม." }], "4": [{ name: "ไม่มีรับประกัน" }] });
    expect(pv.attrs.values["5"]).toBeUndefined();
    expect(pv.attrs.sources).toEqual({ "1": "default", "2": "default", "3": "product", "4": "product" });
    expect(pv.attrs.rulesCustom).toBe(false);
    const custom = plan({ parent, attrFields: fields, template: null, attrRules: [{ field: "ประเทศผู้ผลิต", source: "fixed", value: "จีน" }] });
    expect(custom.preview.attrs.values["1"]).toEqual([{ name: "จีน" }]);
    expect(custom.preview.attrs.values["2"]).toBeUndefined();          // ร้านตั้งเอง = ใช้ชุดของร้านแทนของระบบ
    expect(custom.preview.attrs.rulesCustom).toBe(true);
    const withDraft = plan({ parent, attrFields: fields, template: null, draft: { title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra: { shopee_attrs: { "1": [{ name: "ญี่ปุ่น" }] } } } });
    expect(withDraft.preview.attrs.values["1"]).toEqual([{ name: "ญี่ปุ่น" }]);
    expect(withDraft.preview.attrs.sources["1"]).toBe("draft");
  });
  test("รูปในรายละเอียด: ร้านได้สิทธิ์เมื่อสินค้าแบบเป็นแบบมีรูป (extended) · ไม่รู้ = null", () => {
    expect(plan().preview.description.imagesAllowed).toBeNull();
    expect(plan({ template: { ...TEMPLATE, descType: "extended" } }).preview.description.imagesAllowed).toBe(true);
    expect(plan({ template: { ...TEMPLATE, descType: "normal" } }).preview.description.imagesAllowed).toBe(false);
  });
  test("SKU เดียว = ไม่มีชั้น · item_sku = รหัส SKU · ราคา = ของ SKU", () => {
    const { preview: pv, payload } = plan({ skus: [sku("BCG10", { fake_price: null, list_price: 1290 })] });
    expect(pv.dims).toEqual([]);
    expect(payload.tier).toBeNull();
    expect(payload.add_item).toMatchObject({ original_price: 1290, item_sku: "BCG10" });
  });
  test("ขาด: น้ำหนัก · หมวด · ราคาไม่เต็มบาท · ช่องบังคับ · ไม่มีสินค้าแบบ (ไม่รู้ขนส่ง)", () => {
    const { preview: pv } = plan({ parent: { ...PARENT, weight_g: null }, category: null, template: null, skus: [sku("A1", { fake_price: 99.5 })] });
    const m = pv.missing.join(" | ");
    expect(m).toContain("น้ำหนักพัสดุ");
    expect(m).toContain("หมวด Shopee");
    expect(m).toContain("จำนวนเต็มบาท");
    expect(m).toContain("ขนส่ง");
    expect(pv.brand).toMatchObject({ id: 0, name: "NoBrand" });
  });
  test("ช่องบังคับ: หมวดไม่ตรงสินค้าแบบ = ไม่เติมให้ → ขาด · ร่างกรอกไว้ = ใช้ของร่าง", () => {
    const other = plan({ category: { ...CAT, id: "100094", label: "100094 · กระเป๋าถือ" } });
    expect(other.preview.attrs.fromTemplate).toBeNull();
    expect(other.preview.missing.join(" ")).toContain("ช่องบังคับของหมวดยังว่าง 1 ช่อง (วัสดุ)");
    const withDraft = plan({ draft: { title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra: { shopee_attrs: { "100134": [{ id: "1165" }] } } } });
    expect(withDraft.preview.attrs.fromTemplate).toBeNull();
    expect(withDraft.preview.missing).toEqual([]);
  });
  test("หมวดที่ระบบเดา = ต้องยืนยันก่อนลง · ชื่อตามช่วงของร้าน · ตัวเลือกยาวเกิน = ขาด", () => {
    const L = shopeeCreateLimitsOf({ response: { item_name_length_limit: { min_limit: 50, max_limit: 120 }, tier_variation_option_length_limit: { max_limit: 3 } } });
    const { preview: pv } = plan({ category: { ...CAT, kind: "recommend", src: "Shopee แนะนำจากชื่อสินค้า" }, limits: L });
    expect(pv.missing.join(" ")).toContain("ยืนยันหมวด Shopee");
    expect(plan({ category: { ...CAT, kind: "draft" } }).preview.missing).toEqual([]);
    expect(pv.missing.join(" ")).toContain("ชื่อสั้นไป");
    expect(pv.missing.join(" ")).toContain("ยาวเกิน 3 ตัวอักษร");
  });
  test("กันซ้ำ: มีบนร้านแล้ว = เตือน · แบรนด์ไม่ตรงสินค้าแบบ = ไม่มีแบรนด์", () => {
    const { preview: pv } = plan({ onShop: "999", parent: { ...PARENT, brand_name: "Pixie Dustie" } });
    expect(pv.on_shop).toBe("999");
    expect(pv.brand.id).toBe(0);
  });
});

describe("แบรนด์ในร่าง Shopee (เจ้าของเลือก 2026-12-03 ข้อ ข)", () => {
  const d = (extra: Record<string, unknown>) => ({ title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra });
  test("ร่างตั้ง none = ส่งไม่มีแบรนด์ แม้สินค้าแบบแบรนด์ตรง · ไม่เตือน", () => {
    const auto = plan();
    expect(auto.preview.brand.id).toBe(1125513);
    const none = plan({ draft: d({ shopee_brand: SHOPEE_BRAND_NONE }) });
    expect(none.preview.brand).toMatchObject({ id: 0, name: "NoBrand" });
    expect(none.payload.add_item).toMatchObject({ brand: { brand_id: 0, original_brand_name: "NoBrand" } });
    expect(none.preview.warnings.join(" ")).not.toContain("แบรนด์:");
  });
  test("ร่างคืนเป็น auto (null) = กลับไปใช้แบรนด์สินค้าแบบ", () => {
    expect(plan({ draft: d({ shopee_brand: null }) }).preview.brand.id).toBe(1125513);
  });
  test("รู้จักคำตอบ Shopee ว่าแบรนด์ใช้ไม่ได้", () => {
    expect(isShopeeBrandInvalid("The brand is invalid. Please verify and update it.")).toBe(true);
    expect(isShopeeBrandInvalid("Item name too long")).toBe(false);
    expect(isShopeeBrandInvalid(null)).toBe(false);
  });
});

describe("แบรนด์ Shopee: รายชื่อของหมวด + เลือกเอง + หมวดที่เคยปัด (เจ้าของเลือก 2026-12-14 ข้อ B/E/F)", () => {
  const d = (extra: Record<string, unknown>) => ({ title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra });
  const PIXIE = { id: 777, name: "Pixie Dustie( พิกซี่ ดัสตี้)" };
  const LM = { id: 1125513, name: "Louis Montini(หลุยส์ มอนตินี่)" };
  test("รายชื่อของหมวดมีแบรนด์ตรงชื่อ = ใช้ตัวนั้น (ไม่ต้องมีสินค้าแบบแบรนด์เดียวกัน)", () => {
    const r = plan({ parent: { ...PARENT, brand_name: "Pixie Dustie" }, brandList: { brands: [LM, PIXIE, { id: 5, name: "Other" }], complete: true } });
    expect(r.preview.brand).toMatchObject({ id: 777, mode: "auto" });
    expect(r.preview.brand.options?.map((o) => o.id)).toEqual([LM.id, 777]);   // ตัวเลือก = ชื่อเกี่ยวข้อง + แบรนด์สินค้าแบบ
  });
  test("รายชื่อครบแต่ไม่มีแบรนด์นี้ = ไม่มีแบรนด์ (แม้สินค้าแบบแบรนด์ตรง) + เตือน", () => {
    const r = plan({ brandList: { brands: [{ id: 5, name: "Other" }], complete: true } });
    expect(r.preview.brand.id).toBe(0);
    expect(r.preview.warnings.join(" ")).toContain("แบรนด์:");
  });
  test("รายชื่อไม่ครบ / ดึงไม่ได้ = ใช้แบรนด์สินค้าแบบเหมือนเดิม", () => {
    expect(plan({ brandList: { brands: [], complete: false } }).preview.brand.id).toBe(LM.id);
    expect(plan({ brandList: null }).preview.brand.id).toBe(LM.id);
  });
  test("ข้อ F: หมวดนี้เคยปัดแบรนด์นี้ = อัตโนมัติใส่ไม่มีแบรนด์ · เลือกเองยังส่งได้", () => {
    const r = plan({ rejectedBrandIds: [LM.id] });
    expect(r.preview.brand).toMatchObject({ id: 0, rejected: LM.name });
    const pick = plan({ rejectedBrandIds: [LM.id], draft: d({ shopee_brand: { id: LM.id, name: LM.name } }) });
    expect(pick.preview.brand).toMatchObject({ id: LM.id, mode: "pick" });
    expect(pick.payload.add_item).toMatchObject({ brand: { brand_id: LM.id } });
  });
  test("เลือกเองแต่ไม่อยู่ในรายชื่อครบของหมวด = เตือน", () => {
    const r = plan({ brandList: { brands: [PIXIE], complete: true }, draft: d({ shopee_brand: { id: 42, name: "X" } }) });
    expect(r.preview.brand.id).toBe(42);
    expect(r.preview.brand.warning).toBeTruthy();
  });
  test("ชื่อแบรนด์อื่น (brandNames) ใช้หาได้ด้วย", () => {
    const r = plan({ parent: { ...PARENT, brand_name: "ชื่อบนร้าน" }, brandNames: ["Pixie Dustie"], brandList: { brands: [PIXIE], complete: true } });
    expect(r.preview.brand.id).toBe(777);
  });
  test("จดหมวดที่ปัด: เพิ่ม/ลบ · ค่าผิดรูปแบบไม่พัง", () => {
    const v1 = withShopeeBrandReject(null, "101723", 1125513, true, "2026-12-14");
    expect(v1).toEqual({ "101723": { "1125513": "2026-12-14" } });
    expect(withShopeeBrandReject(v1, "101723", 1125513, false)).toEqual({});
    expect(shopeeBrandRejectsOf({ x: { 1: "a" }, "5": "bad", "7": { "0": "a", "9": "b" } })).toEqual({ "7": { "9": "b" } });
    expect(withShopeeBrandReject(v1, "101723", 0, true)).toEqual(v1);
  });
});

describe("รูปในรายละเอียด (เจ้าของเลือก 2026-11-21 แบบ A + ข้อ 1-3)", () => {
  const descRefsOf = (add: Record<string, unknown>) => (((add.description_info as any)?.extended_description?.field_list ?? []) as any[]);
  test("อัตโนมัติ = รูป Description ของ Parent SKU ต่อท้ายข้อความ (extended) · ใช้ชุด Lazada ได้ · เตือนรูปไม่คม", () => {
    const { preview: pv, payload } = plan({ parent: { ...PARENT, desc_image_keys: ["library/d1.jpeg", "library/d2.jpeg"] }, lazadaDescImages: ["r2:library/d2.jpeg"], imageWidths: { "library/d1.jpeg": 640, "library/d2.jpeg": 1200 } });
    expect(pv.descImages).toMatchObject({ refs: ["r2:library/d1.jpeg", "r2:library/d2.jpeg"], custom: false, src: "รูป Description ของ Parent SKU (2 รูป)", lazadaRefs: ["r2:library/d2.jpeg"], lowRes: ["r2:library/d1.jpeg"] });
    expect(payload.add_item.description_type).toBe("extended");
    const fl = descRefsOf(payload.add_item);
    expect(fl[0]).toEqual({ field_type: "text", text: payload.add_item.description });
    expect(fl.slice(1)).toEqual([{ field_type: "image", image_info: { image_ref: "r2:library/d1.jpeg" } }, { field_type: "image", image_info: { image_ref: "r2:library/d2.jpeg" } }]);
    expect(shopeeCreateDescImageRefs(payload)).toEqual(["r2:library/d1.jpeg", "r2:library/d2.jpeg"]);
    expect(pv.warnings.some((w) => w.includes("กว้างไม่ถึง 800px"))).toBe(true);
  });
  test("ข้อ 1: ไม่มีรูป Description = รูปสินค้า · เลือกไม่ใส่รูป = ข้อความอย่างเดียว", () => {
    const auto = plan().preview;
    expect(auto.descImages.src).toBe("รูปสินค้าทั้งหมด (สินค้านี้ยังไม่มีรูป Description)");
    expect(auto.descImages.refs).toEqual(auto.images.refs);
    const none = plan({ draft: { title: null, description: null, category_path: null, platform_product_id: null, image_keys: null, extra: { shopee_desc_images: [] } } });
    expect(none.preview.descImages).toMatchObject({ refs: [], custom: true, src: "เลือกไม่ใส่รูป" });
    expect(none.payload.add_item.description_type).toBeUndefined();
    expect(none.payload.add_item.description_info).toBeUndefined();
  });
  test("ฝากรูปแล้ว: แทนเป็น image_id · ฝากไม่ได้ = ตัดรูปนั้น · ไม่เหลือสักรูป = กลับเป็นข้อความ", () => {
    const { payload } = plan({ parent: { ...PARENT, desc_image_keys: ["library/d1.jpeg", "library/d2.jpeg"] } });
    const part = shopeeCreateResolve(payload, new Map([["r2:library/d2.jpeg", "D2"]]));
    expect(descRefsOf(part.add_item).filter((f) => f.field_type === "image")).toEqual([{ field_type: "image", image_info: { image_id: "D2" } }]);
    const none = shopeeCreateResolve(payload, new Map());
    expect(none.add_item.description_type).toBeUndefined();
    expect(none.add_item.description_info).toBeUndefined();
    expect(payload.add_item.description_type).toBe("extended");   // ต้นฉบับไม่ถูกแก้
  });
});
