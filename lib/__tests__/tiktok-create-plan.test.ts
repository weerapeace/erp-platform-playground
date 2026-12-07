import { describe, expect, test } from "vitest";
import { planTiktokCreate, ttsAttrDefsOf, ttsCreateAppendDescImages, ttsCreateDescImageRefs, ttsCategoryIdOf, ttsCreateDescriptionHtml, ttsCreateImageRefs, ttsCreateResolveImages, ttsCreateResolveSkuImages, ttsCreateSkuImageRefs, type TtsCreateSku } from "@/lib/tiktok-create-plan";

const sku = (code: string, over: Partial<TtsCreateSku> = {}): TtsCreateSku => ({
  id: `id-${code}`, code, color_th: null, color: null, list_price: 690, fake_price: 1390, cover_image_r2_key: `img/${code}.jpg`,
  attribute_values: null, is_active: true, sale_ok: true, ...over,
});
const parent = {
  id: "p1", code: "BCG10", name_th: "กระเป๋าคาดอก Belt bag ผ้าไนล่อน กันน้ำ ใช้ได้ทั้งชายหญิง", name_platform: null,
  description: "กระเป๋าคาดอก\nผ้าไนล่อนกันน้ำ", platform_description: null, weight_g: 350, box: { l: 25.2, w: 15, h: 5 },
};
const base = { parent, draft: null, mappedCategory: "903560 · กระเป๋าและกระเป๋าเดินทาง > กระเป๋าผู้ชาย > กระเป๋าคาดเอว", galleryKeys: ["g/1.jpg"], attrDefs: [], brand: { id: "b1", name: "Louis Montini" }, onShop: null, warehouseId: "7198734530407614213" as string | null };

describe("สร้างฉบับร่างบน TikTok", () => {
  test("ข้อมูลครบ → ไม่มีข้อขาด · payload เป็นฉบับร่าง ไม่มีสต๊อก", () => {
    const { preview, payload } = planTiktokCreate({ ...base, skus: [sku("BCG10-01", { color_th: "น้ำเงิน" }), sku("BCG10-02", { color_th: "ชมพู" })] });
    expect(preview.missing).toEqual([]);
    expect(payload).toMatchObject({ save_mode: "AS_DRAFT", category_id: "903560", category_version: "v2", brand_id: "b1", package_weight: { value: "0.35", unit: "KILOGRAM" } });
    expect(payload.package_dimensions).toEqual({ length: "26", width: "15", height: "5", unit: "CENTIMETER" });
    const skus = payload.skus as Record<string, unknown>[];
    expect(skus[0]).toEqual({ seller_sku: "BCG10-01", price: { amount: "1390.00", currency: "THB" }, inventory: [{ warehouse_id: "7198734530407614213", quantity: 1 }], sales_attributes: [{ name: "สี", value_name: "น้ำเงิน", sku_img_ref: "r2:img/BCG10-01.jpg" }] });
    // รูปตัวเลือก: ทุกสีมีรูป → ฝากแล้วแทนเป็น sku_img{ uri } · ขาดสีใดสีหนึ่ง = ตัดทั้งชุด
    expect(ttsCreateSkuImageRefs(payload)).toEqual(["r2:img/BCG10-01.jpg", "r2:img/BCG10-02.jpg"]);
    const full = ttsCreateResolveSkuImages(payload, new Map([["r2:img/BCG10-01.jpg", "u1"], ["r2:img/BCG10-02.jpg", "u2"]]));
    expect((full.skus as { sales_attributes: unknown[] }[])[1].sales_attributes).toEqual([{ name: "สี", value_name: "ชมพู", sku_img: { uri: "u2" } }]);
    const half = ttsCreateResolveSkuImages(payload, new Map([["r2:img/BCG10-01.jpg", "u1"]]));
    expect((half.skus as { sales_attributes: unknown[] }[])[0].sales_attributes).toEqual([{ name: "สี", value_name: "น้ำเงิน" }]);
    expect(preview.stock).toEqual({ qty: 1, warehouseId: "7198734530407614213" });
    expect(preview.warnings.join(" ")).toContain("แก้เป็นจำนวนจริง");
    expect(preview.warnings.join(" ")).toContain("โปรโมชัน");   // ราคาเต็ม ≠ ราคาขาย
  });
  test("SKU เดียว = ไม่มีชั้นตัวเลือก · ไม่มีราคาเต็ม = ใช้ราคาขาย", () => {
    const { preview, payload } = planTiktokCreate({ ...base, skus: [sku("KR64-01", { fake_price: null, list_price: 159 })] });
    expect(preview.dims).toEqual([]);
    expect((payload.skus as Record<string, unknown>[])[0]).toEqual({ seller_sku: "KR64-01", price: { amount: "159.00", currency: "THB" }, inventory: [{ warehouse_id: "7198734530407614213", quantity: 1 }] });
  });
  test("ตัวสี (master) ไม่ลง · ตัวขายใช้ราคา/รูปของตัวสีถ้าไม่มี", () => {
    const { preview } = planTiktokCreate({ ...base, skus: [sku("MGN402-03", { color_th: "น้ำตาล", fake_price: 1690 }), sku("MGN402-03M", { color_th: "น้ำตาล", fake_price: null, list_price: null, cover_image_r2_key: null, attribute_values: { variant_option: { name: "ไซซ์", value: "M" } } }), sku("MGN402-03L", { color_th: "น้ำตาล", fake_price: null, list_price: null, cover_image_r2_key: null, attribute_values: { variant_option: { name: "ไซซ์", value: "L" } } })] });
    expect(preview.variants.map((v) => v.code)).toEqual(["MGN402-03M", "MGN402-03L"]);   // ตามลำดับที่ส่งมา (route เรียงตามรหัสแล้ว)
    expect(preview.variants[1]).toMatchObject({ price: 1690, image_ref: "r2:img/MGN402-03.jpg", attrs: { สี: "น้ำตาล", ไซซ์: "L" } });
  });
  test("ข้อขาด: ชื่อสั้น · ไม่มีหมวด · ไม่มีน้ำหนัก · ราคานอกช่วง · ตัวเลือกซ้ำ · รหัสมีช่องว่าง", () => {
    const { preview } = planTiktokCreate({
      ...base, mappedCategory: null,
      parent: { ...parent, name_th: "กระเป๋า", weight_g: null },
      skus: [sku("A 1", { color_th: "ดำ", fake_price: 20, list_price: null }), sku("A2", { color_th: "ดำ" })],
    });
    const m = preview.missing.join(" | ");
    expect(m).toContain("ชื่อสั้นไป");
    expect(m).toContain("หมวด TikTok");
    expect(m).toContain("น้ำหนักพัสดุ");
    expect(m).toContain("30–260,000");
    expect(m).toContain("ตัวเลือกซ้ำ");
    expect(m).toContain("ช่องว่าง");
  });
  test("ร่างที่แก้ไว้มาก่อน: ชื่อ/หมวด/รูป/น้ำหนัก", () => {
    const { preview, payload } = planTiktokCreate({
      ...base, skus: [sku("X1")],
      draft: { title: "ชื่อใหม่สำหรับ TikTok ยาวพอให้ผ่านกติกาของร้าน", description: null, category_path: "601445 · กระเป๋าถือ", image_keys: null, extra: { tiktok_images: ["r2:a.jpg", "r2:b.jpg"], tiktok_weight: 0.5 }, platform_product_id: null },
    });
    expect(preview.name.src).toBe("แก้ไว้สำหรับ TikTok");
    expect(payload.category_id).toBe("601445");
    expect(ttsCreateImageRefs(payload)).toEqual(["r2:a.jpg", "r2:b.jpg"]);
    expect((payload.package_weight as Record<string, string>).value).toBe("0.5");
    expect(ttsCreateResolveImages(payload, new Map([["r2:a.jpg", "tos/1"], ["r2:b.jpg", "tos/2"]])).main_images).toEqual([{ uri: "tos/1" }, { uri: "tos/2" }]);
  });
  test("ไม่มีแบรนด์บน TikTok = ไม่ใส่ brand_id · มีบนร้านแล้ว = เตือน", () => {
    const { preview, payload } = planTiktokCreate({ ...base, brand: null, brandNote: "ไม่พบแบรนด์", skus: [sku("X1")], onShop: "1729" });
    expect(payload.brand_id).toBeUndefined();
    expect(preview.brand.src).toBe("ไม่พบแบรนด์");
    expect(preview.on_shop).toBe("1729");
  });
  test("ช่องบังคับของหมวด = เตือน (ฉบับร่างยังไม่บังคับ)", () => {
    const defs = ttsAttrDefsOf([{ id: "1", name: "วัสดุ", type: "PRODUCT_PROPERTY", is_requried: true }, { id: "2", name: "สี", type: "SALES_PROPERTY", is_requried: true }, { id: "3", name: "รุ่น", type: "PRODUCT_PROPERTY", is_requried: false }]);
    const { preview } = planTiktokCreate({ ...base, attrDefs: defs, skus: [sku("X1")] });
    expect(preview.attrs).toMatchObject({ required: ["วัสดุ"], loaded: true });
    expect(preview.missing).toEqual([]);
    expect(preview.warnings.join(" ")).toContain("Seller Center");
  });
  test("รายละเอียด: ข้อความ → ย่อหน้า · ตัดรูปที่ไม่ใช่ของ TikTok", () => {
    const r = ttsCreateDescriptionHtml(`<p>a</p><img src="https://erp.x/api/r2-image?key=1"><img src="https://p16-oec-sg.ibyteimg.com/x.jpg" width="800" height="600">`);
    expect(r.cut).toBe(1);
    expect(r.html).toContain("ibyteimg");
    expect(r.html).not.toContain("r2-image");
    expect(ttsCategoryIdOf("903560 · x")).toBe("903560");
    expect(ttsCategoryIdOf("")).toBeNull();
  });
  test("ไม่รู้คลังของร้าน = ขาด (TikTok บังคับสต๊อกแม้เป็นร่าง — เจอจริง 2026-11-13)", () => {
    const { preview } = planTiktokCreate({ ...base, warehouseId: null, skus: [sku("X1")] });
    expect(preview.missing.join(" ")).toContain("คลังสินค้า");
    expect(planTiktokCreate({ ...base, warehouseId: undefined, skus: [sku("X1")] }).preview.missing.join(" ")).not.toContain("คลังสินค้า");
  });
  test("คุณลักษณะ / COD / ตารางขนาด จากร่าง → payload (ใช้ช่องเต็มของหมวด)", () => {
    const attrFields = [
      { id: "100107", name: "ประเภทของกระเป๋า", required: true, multiple: false, customizable: false, numeric: false, options: [{ id: "1", name: "กระเป๋าถือ" }] },
      { id: "100198", name: "วัสดุ", required: false, multiple: true, customizable: true, numeric: false, options: [] },
    ];
    const rules = { codSupported: true, sizeChartSupported: true, sizeChartRequired: false };
    const draft = { title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra: { tiktok_attrs: { "100107": [{ id: "1", name: "กระเป๋าถือ" }], "100198": [{ name: "PVC" }] }, tiktok_cod: true, tiktok_size_chart: "r2:sz.jpg" } };
    const { preview, payload } = planTiktokCreate({ ...base, draft, attrFields, rules, skus: [sku("X1")] });
    expect(payload.product_attributes).toEqual([{ id: "100107", values: [{ id: "1" }] }, { id: "100198", values: [{ name: "PVC" }] }]);
    expect(payload.is_cod_allowed).toBe(true);
    expect(payload.size_chart_ref).toBe("r2:sz.jpg");
    expect(preview.attrs.required).toEqual([]);
    expect(preview.cod).toEqual({ value: true, supported: true });
    expect(preview.sizeChart).toMatchObject({ ref: "r2:sz.jpg", supported: true });
    // หมวดไม่รองรับ COD → ขาด · ไม่รองรับตารางขนาด → ไม่ส่ง
    const no = planTiktokCreate({ ...base, draft, attrFields, rules: { codSupported: false, sizeChartSupported: false, sizeChartRequired: false }, skus: [sku("X1")] });
    expect(no.preview.missing.join(" ")).toContain("COD");
    expect(no.payload.size_chart_ref).toBeUndefined();
    // ช่องที่ห้ามพิมพ์เอง แต่ร่างมีค่ากำหนดเอง → ขาด
    const bad = planTiktokCreate({ ...base, draft: { ...draft, extra: { tiktok_attrs: { "100107": [{ name: "อื่น ๆ" }] } } }, attrFields, rules, skus: [sku("X1")] });
    expect(bad.preview.missing.join(" ")).toContain("ต้องเลือกจากรายการ");
  });
});

describe("รูปในรายละเอียด (รูป Description ของ Parent SKU · 2026-12-07)", () => {
  test("อัตโนมัติ = รูป Description ของ Parent · เลือกในร่างมาก่อน · [] = ไม่ใส่", () => {
    const auto = planTiktokCreate({ ...base, parent: { ...parent, desc_image_keys: ["d/1.jpg", "d/2.jpg", "d/1.jpg"] }, skus: [sku("X1")] });
    expect(auto.preview.descImages).toMatchObject({ refs: ["r2:d/1.jpg", "r2:d/2.jpg"], custom: false });
    expect(auto.preview.descImages.src).toContain("Parent SKU (2 รูป)");
    expect(ttsCreateDescImageRefs(auto.payload)).toEqual(["r2:d/1.jpg", "r2:d/2.jpg"]);
    const picked = planTiktokCreate({ ...base, parent: { ...parent, desc_image_keys: ["d/1.jpg"] }, draft: { title: null, description: null, category_path: null, image_keys: null, extra: { tiktok_desc_images: ["r2:x.jpg"] }, platform_product_id: null }, skus: [sku("X1")] });
    expect(picked.preview.descImages).toMatchObject({ refs: ["r2:x.jpg"], custom: true });
    const none = planTiktokCreate({ ...base, parent: { ...parent, desc_image_keys: ["d/1.jpg"] }, draft: { title: null, description: null, category_path: null, image_keys: null, extra: { tiktok_desc_images: [] }, platform_product_id: null }, skus: [sku("X1")] });
    expect(none.preview.descImages.refs).toEqual([]);
    expect(none.preview.descImages.src).toBe("เลือกไม่ใส่รูป");
    expect(planTiktokCreate({ ...base, skus: [sku("X1")] }).preview.descImages.src).toContain("ยังไม่มีรูป Description");
  });
  test("ต่อรูปที่ฝากแล้วท้ายรายละเอียด (ลิงก์ TikTok + width/height) · เอาช่องภายในออก · ข้ามรูปที่ไม่มีขนาด", () => {
    const out = ttsCreateAppendDescImages({ description: "<p>กระเป๋า</p>", desc_image_refs: ["r2:a"] }, [
      { url: "https://p16-oec-sg.ibyteimg.com/a.jpeg?x=1&y=2", width: 1500, height: 2000 },
      { url: "https://p16-oec-sg.ibyteimg.com/b.jpeg", width: 0, height: 0 },
    ]);
    expect(out.added).toBe(1);
    expect(out.payload.desc_image_refs).toBeUndefined();
    expect(out.payload.description).toBe("<p>กระเป๋า</p><p><img src=\"https://p16-oec-sg.ibyteimg.com/a.jpeg?x=1&amp;y=2\" width=\"1500\" height=\"2000\" /></p>");
  });
});

describe("คุณลักษณะ: ร่าง → ย้ายค่าตามชื่อช่อง → ค่าเริ่มต้นของร้าน (2026-12-07 ข้อ 3 · 6)", () => {
  const attrFields = [
    { id: "200001", name: "Contains batteries or cells?", required: true, multiple: false, customizable: false, numeric: false, options: [{ id: "y", name: "Yes" }, { id: "n", name: "No" }] },
    { id: "200002", name: "ประเทศต้นกำเนิด", required: false, multiple: false, customizable: false, numeric: false, options: [{ id: "th", name: "ไทย" }, { id: "cn", name: "จีน" }] },
    { id: "200003", name: "วัสดุ", required: false, multiple: true, customizable: true, numeric: false, options: [] },
    { id: "200004", name: "สไตล์", required: false, multiple: false, customizable: false, numeric: false, options: [{ id: "s1", name: "ลำลอง" }] },
  ];
  const rules = { codSupported: true, sizeChartSupported: false, sizeChartRequired: false };
  // ร่างเดิมอยู่หมวดเก่า: id ช่องเก่า (100198) ไม่มีในหมวดใหม่ · คู่ชื่อ→ค่า มี "วัสดุ" (ชื่อตรง) + "ความจุ" (หมวดใหม่ไม่มี)
  const draft = { title: null, description: null, category_path: null, image_keys: null, platform_product_id: null, extra: { tiktok_attrs: { "100198": [{ name: "PU" }], "200004": [{ id: "s1", name: "ลำลอง" }] }, tiktok_attrs_by_name: { "วัสดุ": "PU", "ความจุ": "10L", "สไตล์": "ลำลอง" } } };

  test("ค่าในร่างก่อน · ช่องชื่อเดียวกันย้ายตาม · ช่องที่หายแจ้งเตือน · ที่เหลือเติมค่าเริ่มต้น", () => {
    const { preview, payload } = planTiktokCreate({ ...base, draft, attrFields, rules, skus: [sku("X1")] });
    expect(preview.attrs.sources).toEqual({ "200004": "draft", "200003": "carried", "200001": "default", "200002": "default" });
    expect(preview.attrs.values["200001"]).toEqual([{ id: "n", name: "No" }]);
    expect(preview.attrs.values["200002"]).toEqual([{ id: "th", name: "ไทย" }]);
    expect(preview.attrs.lost).toEqual(["ความจุ"]);
    expect(preview.warnings.join(" ")).toContain("หมวดใหม่ไม่มีช่อง ความจุ");
    expect(preview.attrs.required).toEqual([]);
    // id ช่องของหมวดเก่าไม่ถูกส่ง
    const sent = (payload.product_attributes as { id: string }[]).map((a) => a.id).sort();
    expect(sent).toEqual(["200001", "200002", "200003", "200004"]);
  });
  test("ร้านตั้งค่าเริ่มต้นเป็นว่าง = ไม่เติมอะไร · ช่องบังคับยังขาด", () => {
    const { preview } = planTiktokCreate({ ...base, draft: { ...draft, extra: {} }, attrFields, rules, attrRules: [], skus: [sku("X1")] });
    expect(preview.attrs.sources).toEqual({});
    expect(preview.attrs.rulesCustom).toBe(true);
    expect(preview.attrs.required).toEqual(["Contains batteries or cells?"]);
  });
});

test("ค่าเริ่มต้น No ใช้กับตัวเลือกภาษาไทย ใช่ / ไม่ ได้ (TikTok ไทย · PK40 2026-12-07)", () => {
  const attrFields = [{ id: "300001", name: "Contains Dangerous Goods?", required: false, multiple: false, customizable: false, numeric: false, options: [{ id: "a", name: "ใช่" }, { id: "b", name: "ไม่" }] }];
  const { preview } = planTiktokCreate({ ...base, attrFields, rules: { codSupported: true, sizeChartSupported: false, sizeChartRequired: false }, skus: [sku("X1")] });
  expect(preview.attrs.values["300001"]).toEqual([{ id: "b", name: "ไม่" }]);
  expect(preview.attrs.sources["300001"]).toBe("default");
});
