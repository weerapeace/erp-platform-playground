import { describe, expect, it } from "vitest";
import {
  prepareDraft, platformPrice, normalizePriceRule, duplicateVariantLabels, oddSkuCodes, variantLabel, sellableVariants, linePrice,
  type ListingVariantLite, type ListingParentLite,
} from "@/lib/platform-listing-builder";
import { requiredChecks } from "@/lib/platform-required-fields";

const v = (code: string, color: string | null, price: number | null, extra: Partial<ListingVariantLite> = {}): ListingVariantLite => ({
  code, color, option_value: null, sale_price: price, fake_price: null, has_price: false, has_image: true, is_active: true, sale_ok: true, ...extra,
});
// ข้อมูลจริงย่อจาก ERP (IG International)
const PI338: ListingParentLite = { name_th: "เครื่องมือเจาะหนัง PI338", name_platform: "IG International เครื่องมือเจาะหนังทรงเฉียง PI338", description: "รายละเอียด", brand_name: "IG International", weight_kg: 0.5, box_width: 20, box_length: 14, box_height: 6 };
const EG10: ListingParentLite = { ...PI338, name_platform: "IG International อะไหล่ตาไก่ EG10", weight_kg: 0, box_width: null, box_length: null, box_height: null };
const LAZ_CAT = "12115 · อุปกรณ์ช่างและอุปกรณ์ปรับปรุงบ้าน > เครื่องมือช่าง";
const imgs = (n: number) => Array.from({ length: n }, (_, i) => `k${i + 1}`);

describe("กฎราคา", () => {
  it("บวก % ปัดขึ้นเป็นบาทเต็ม", () => {
    expect(platformPrice(75, { mode: "pct", pct: 5 })).toBe(79);
    expect(platformPrice(9, { mode: "pct", pct: 10 })).toBe(10);
    expect(platformPrice(75, { mode: "same", pct: 0 })).toBe(75);
  });
  it("ค่าผิด → เท่ากับ ERP · จำกัด 0–100%", () => {
    expect(normalizePriceRule(null)).toEqual({ mode: "same", pct: 0 });
    expect(normalizePriceRule({ mode: "pct", pct: 0 })).toEqual({ mode: "same", pct: 0 });
    expect(normalizePriceRule({ mode: "pct", pct: 250 })).toEqual({ mode: "same", pct: 0 });   // เลิก +% แล้ว — ร้านได้ราคา ERP เสมอ
  });
});

describe("ตัวเลือก", () => {
  it("ชื่อซ้ำ (IG-EQ-016: ขาว เดี่ยว/โหล)", () => {
    const vs = [v("IG-EQ016-01", "ขาว", 9), v("IG-EQ016-01/12", "ขาว", 89), v("IG-EQ016-02", "ดำ", 9)];
    expect(duplicateVariantLabels(vs)).toEqual(["ขาว"]);
  });
  it("2 มิติไม่ซ้ำ (PI338: จำนวนรู × ขนาด)", () => {
    const vs = [v("PI2.7-2", "2 รู", 75, { option_value: "2.7 mm." }), v("PI3-2", "2 รู", 75, { option_value: "3 mm." })];
    expect(duplicateVariantLabels(vs)).toEqual([]);
    expect(variantLabel(vs[0])).toBe("2 รู · 2.7 mm.");
  });
  it("รหัสมีเครื่องหมายพิเศษ", () => {
    expect(oddSkuCodes([v("G3*39*22/39MM#AT", "แอนติก", 18), v("PI3.38-10", "10 รู", 95)])).toEqual(["G3*39*22/39MM#AT"]);
  });
  it("ไม่นับตัวที่ปิดใช้งาน/ไม่เปิดขาย", () => {
    expect(sellableVariants([v("A", "x", 1), v("B", "y", 1, { is_active: false }), v("C", "z", 1, { sale_ok: false })]).map((x) => x.code)).toEqual(["A"]);
  });
});

describe("prepareDraft — Lazada", () => {
  it("สินค้าพร้อม: เติมทุกช่อง ใช้รูปไม่เกิน 8 พร้อมลง", () => {
    const r = prepareDraft({ platformCode: "lazada", parent: PI338, variants: [v("PI2.7-2", "2 รู", 75, { option_value: "2.7 mm." })], imageKeys: imgs(13), platformCategory: LAZ_CAT, rule: { mode: "pct", pct: 5 }, now: "2026-10-26T00:00:00Z" });
    expect(r.ready).toBe(true);
    expect(r.fields.image_keys).toHaveLength(8);
    expect(r.fields.title).toBe("IG International เครื่องมือเจาะหนังทรงเฉียง PI338");
    expect(r.fields.category_path).toBe(LAZ_CAT);
    expect(r.fields.extra).toMatchObject({ brand: "IG International", price_rule: { mode: "pct", pct: 5 } });
    expect(r.priceRange).toEqual({ min: 79, max: 79 });
    expect(r.filled).toEqual(["ชื่อ", "รายละเอียด", "หมวด", "รูป"]);
  });
  it("ขาดน้ำหนัก/กล่อง/หมวด → ยังไม่พร้อม บอกเหตุผล", () => {
    const r = prepareDraft({ platformCode: "lazada", parent: EG10, variants: [v("EL01/10MM#G", "ทองเงา", 20)], imageKeys: imgs(4), platformCategory: "" });
    expect(r.ready).toBe(false);
    expect(r.blockers).toEqual(["หมวด Lazada", "น้ำหนักพัสดุ", "ขนาดกล่องพัสดุ"]);
    const odd = r.checks.find((c) => c.label.startsWith("รหัส SKU"))!;
    expect(odd).toMatchObject({ ok: false, required: false });
  });
  it("ตัวเลือกซ้ำ → ลงไม่ได้", () => {
    const r = prepareDraft({ platformCode: "lazada", parent: PI338, variants: [v("A-01", "ขาว", 9), v("A-01/12", "ขาว", 89)], imageKeys: imgs(3), platformCategory: LAZ_CAT });
    expect(r.blockers).toEqual(["ชื่อตัวเลือกไม่ซ้ำกัน"]);
  });
  it("มีร่างเดิม: เติมเฉพาะช่องว่าง · สั่งทับได้", () => {
    const existing = { title: "ชื่อที่แก้เอง", description: "", category_path: null, image_keys: ["mine"], status: "draft", extra: { brand: "แบรนด์เอง", note: "x" } };
    const keep = prepareDraft({ platformCode: "lazada", parent: PI338, variants: [v("P", "a", 10)], imageKeys: imgs(3), platformCategory: LAZ_CAT, existing });
    expect(keep.fields).toMatchObject({ title: "ชื่อที่แก้เอง", description: "รายละเอียด", category_path: LAZ_CAT, image_keys: ["mine"] });
    expect(keep.fields.extra).toMatchObject({ brand: "แบรนด์เอง", note: "x" });
    expect(keep.filled).toEqual(["รายละเอียด", "หมวด"]);
    const over = prepareDraft({ platformCode: "lazada", parent: PI338, variants: [v("P", "a", 10)], imageKeys: imgs(3), platformCategory: LAZ_CAT, existing, overwrite: true });
    expect(over.fields).toMatchObject({ title: "IG International เครื่องมือเจาะหนังทรงเฉียง PI338", image_keys: ["k1", "k2", "k3"] });
  });
  it("ไม่มีราคาเลย → ลงไม่ได้ · มีแค่ราคาเต็มก็ถือว่ามีราคา", () => {
    expect(prepareDraft({ platformCode: "lazada", parent: PI338, variants: [v("P", "a", null)], imageKeys: imgs(1), platformCategory: LAZ_CAT }).blockers).toEqual(["ทุกตัวเลือกมีราคา"]);
    expect(prepareDraft({ platformCode: "lazada", parent: PI338, variants: [v("P", "a", null, { fake_price: 50 })], imageKeys: imgs(1), platformCategory: LAZ_CAT }).ready).toBe(true);
  });
});

describe("กฎของ LINE", () => {
  it("LINE ยังเช็ก 7 ข้อเดิม", () => {
    const base = { title: "a", description: "b", category: "60 · x", imagesToSend: 1, variantCount: 1, allHavePrice: true, allHaveImage: true };
    expect(requiredChecks("line_shopping", base).map((c) => c.label)).toEqual(["ชื่อสินค้า", "หมวดหมู่ปลายทาง", "รูปสินค้า ≥ 1 (ภาพปก)", "มีตัวเลือก/SKU ≥ 1", "ทุก SKU มีราคา", "รายละเอียดสินค้า", "ทุก SKU มีรูป"]);
  });
  it("ไม่มีราคาเต็ม แต่มีราคาขาย = มีราคา (เจ้าของตัดสิน 2026-11-08: ใช้ราคาขายแทน)", () => {
    const r = prepareDraft({ platformCode: "line_shopping", parent: PI338, variants: [v("P", "a", 10)], imageKeys: imgs(1), platformCategory: "60 · x" });
    expect(r.blockers).toEqual([]);
    expect(r.fields.image_keys).toHaveLength(1);
  });
  it("ไม่มีทั้งราคาเต็มและราคาขาย = ลงไม่ได้", () => {
    expect(prepareDraft({ platformCode: "line_shopping", parent: PI338, variants: [v("P", "a", null)], imageKeys: imgs(1), platformCategory: "60 · x" }).blockers).toEqual(["ทุก SKU มีราคา"]);
  });
});

describe("linePrice — ราคาที่ส่งขึ้น LINE", () => {
  it("มีราคาเต็ม = ราคาหลัก + ส่วนลด = เต็ม − ขาย", () => expect(linePrice(690, 430)).toEqual({ price: 690, discount: 260 }));
  it("ราคาขายไม่ต่ำกว่าเต็ม = ไม่มีส่วนลด", () => {
    expect(linePrice(500, 500)).toEqual({ price: 500, discount: 0 });
    expect(linePrice(500, 600)).toEqual({ price: 500, discount: 0 });
  });
  it("ไม่มีราคาเต็ม = ใช้ราคาขาย ไม่มีส่วนลด", () => {
    expect(linePrice(null, 150)).toEqual({ price: 150, discount: 0 });
    expect(linePrice(0, 150)).toEqual({ price: 150, discount: 0 });
  });
  it("ไม่มีทั้งสอง / ติดลบ = null (ห้ามส่งราคา 0)", () => {
    expect(linePrice(null, null)).toBeNull();
    expect(linePrice(0, 0)).toBeNull();
    expect(linePrice(-5, undefined)).toBeNull();
  });
});

describe("draftImageCount — นับรูปแบบเดียวกับตัวสร้างสินค้า", () => {
  it("LINE: รูปที่เลือกไว้ (line_images · รวมลิงก์จากร้านต้นทาง) มาก่อน image_keys · ไม่เกิน 7", async () => {
    const { draftImageCount } = await import("@/lib/platform-listing-builder");
    expect(draftImageCount("line_shopping", { image_keys: [], extra: { line_images: ["https://x.slatic.net/1.jpg", "https://x.slatic.net/1.jpg", "k2"] } })).toBe(2);
    expect(draftImageCount("line_shopping", { image_keys: ["a", "b", "c"], extra: {} })).toBe(3);
    expect(draftImageCount("line_shopping", { image_keys: [], extra: { line_images: Array.from({ length: 9 }, (_, i) => `k${i}`) } })).toBe(7);
  });
  it("ร้านอื่นนับ image_keys เท่านั้น", async () => {
    const { draftImageCount } = await import("@/lib/platform-listing-builder");
    expect(draftImageCount("lazada", { image_keys: ["a"], extra: { line_images: ["x", "y"] } })).toBe(1);
    expect(draftImageCount("lazada", null)).toBe(0);
  });
  it("Shopee: รูปที่เลือกไว้ (shopee_images) มาก่อน image_keys · ไม่เกิน 9", async () => {
    const { draftImageCount } = await import("@/lib/platform-listing-builder");
    expect(draftImageCount("shopee", { image_keys: ["a"], extra: { shopee_images: ["r2:x", "r2:y", "r2:x"] } })).toBe(2);
    expect(draftImageCount("shopee", { image_keys: ["a", "b"], extra: {} })).toBe(2);
    expect(draftImageCount("shopee", { image_keys: [], extra: { shopee_images: Array.from({ length: 12 }, (_, i) => `r2:k${i}`) } })).toBe(9);
  });
});
