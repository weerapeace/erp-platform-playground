import { describe, expect, test } from "vitest";
import { planShopeeConvert, shopeeConvertImageRefs, shopeeConvertResolve } from "@/lib/shopee-convert-plan";
import type { ShopeeCreateDim, ShopeeCreateVariantRow } from "@/lib/shopee-create-plan";

const row = (id: string, code: string, attrs: Record<string, string>, price: number | null, img: string | null = `r2:${code}`): ShopeeCreateVariantRow => ({
  sku_id: id, code, attrs, price, fake: price, sale: price, image_ref: img, price_base: price, price_custom: false, color_base: null, color_custom: false, image_custom: false, image_base: img,
});
const view = { hasModel: false, status: "UNLIST", itemSku: "PIX51", limits: null };
const oneTier: ShopeeCreateDim[] = [{ key: "color", label: "สี", name: "สี", values: ["แดง", "เขียว", "ขาว"] }];
const oneRows = [row("a", "PIX51-01", { สี: "แดง" }, 490), row("b", "PIX51-02", { สี: "เขียว" }, 490), row("c", "PIX51-03", { สี: "ขาว" }, 490)];

describe("planShopeeConvert", () => {
  test("ชั้นเดียว: เฉพาะที่ติ๊ก เรียงตามระบบ + รูปครบ = ใส่รูป", () => {
    const p = planShopeeConvert({ view, dims: oneTier, variants: oneRows, want: { picked: ["c", "a"] } });
    expect(p.errors).toEqual([]);
    expect(p.tiers).toEqual([{ name: "สี", values: ["แดง", "ขาว"] }]);
    expect(p.body?.model).toEqual([
      { tier_index: [0], original_price: 490, model_sku: "PIX51-01", seller_stock: [{ stock: 0 }] },
      { tier_index: [1], original_price: 490, model_sku: "PIX51-03", seller_stock: [{ stock: 0 }] },
    ]);
    expect(p.optionImages).toBe(true);
    expect(p.newSkus).toEqual(["PIX51-01", "PIX51-03"]);
    expect(p.warnings.some((w) => w.includes("PIX51"))).toBe(true);
  });

  test("แก้ชื่อสี/ราคา/ชื่อชั้น", () => {
    const p = planShopeeConvert({ view, dims: oneTier, variants: oneRows, want: { picked: ["a"], tierNames: { 0: "ลาย" }, valueNames: { "0|แดง": "แดงสด" }, prices: { a: 450 } } });
    expect(p.body?.standardise_tier_variation[0]).toMatchObject({ variation_name: "ลาย", variation_option_list: [{ variation_option_name: "แดงสด", image_ref: "r2:PIX51-01" }] });
    expect(p.body?.model[0]).toMatchObject({ original_price: 450 });
  });

  test("สองชั้น สี × ไซซ์", () => {
    const dims: ShopeeCreateDim[] = [oneTier[0], { key: "option", label: "ไซซ์", name: "ไซซ์", values: ["S", "M"] }];
    const rows = [row("a", "X-01S", { สี: "แดง", ไซซ์: "S" }, 100), row("b", "X-01M", { สี: "แดง", ไซซ์: "M" }, 120), row("c", "X-02S", { สี: "เขียว", ไซซ์: "S" }, 100)];
    const p = planShopeeConvert({ view, dims, variants: rows, want: { picked: ["a", "b", "c"] } });
    expect(p.errors).toEqual([]);
    expect(p.tiers.map((t) => t.values)).toEqual([["แดง", "เขียว"], ["S", "M"]]);
    expect(p.body?.model.map((m) => m.tier_index)).toEqual([[0, 0], [0, 1], [1, 0]]);
    expect(p.body?.standardise_tier_variation[1].variation_option_list).toEqual([{ variation_option_id: 0, variation_option_name: "S" }, { variation_option_id: 0, variation_option_name: "M" }]);
  });

  test("ติดโปร / มีตัวเลือกแล้ว / ราคาไม่เต็มบาท / ชื่อซ้ำ = ส่งไม่ได้", () => {
    expect(planShopeeConvert({ view, dims: oneTier, variants: oneRows, want: { picked: ["a"] }, promoBlocked: true }).body).toBeNull();
    expect(planShopeeConvert({ view: { ...view, hasModel: true }, dims: oneTier, variants: oneRows, want: { picked: ["a"] } }).body).toBeNull();
    expect(planShopeeConvert({ view, dims: oneTier, variants: oneRows, want: { picked: ["a"], prices: { a: 10.5 } } }).errors.length).toBeGreaterThan(0);
    const dup = planShopeeConvert({ view, dims: oneTier, variants: oneRows, want: { picked: ["a", "b"], valueNames: { "0|เขียว": "แดง" } } });
    expect(dup.body).toBeNull();
    expect(planShopeeConvert({ view, dims: oneTier, variants: oneRows, want: { picked: [] } }).body).toBeNull();
  });

  test("ชื่อสียาวเกิน 20 ตัวอักษร = ส่งไม่ได้", () => {
    const p = planShopeeConvert({ view, dims: oneTier, variants: oneRows, want: { picked: ["a"], valueNames: { "0|แดง": "ก".repeat(21) } } });
    expect(p.body).toBeNull();
  });

  test("บางสีไม่มีรูป = ไม่ใส่รูปทั้งชุด + เตือน", () => {
    const rows = [oneRows[0], row("b", "PIX51-02", { สี: "เขียว" }, 490, null)];
    const p = planShopeeConvert({ view, dims: oneTier, variants: rows, want: { picked: ["a", "b"] } });
    expect(p.optionImages).toBe(false);
    expect(shopeeConvertImageRefs(p.body!)).toEqual([]);
    expect(p.warnings.length).toBeGreaterThan(0);
  });

  test("resolve: ฝากครบ = image_id · ไม่ครบ = ตัดทั้งชุด", () => {
    const p = planShopeeConvert({ view, dims: oneTier, variants: oneRows, want: { picked: ["a", "b"] } });
    const ok = shopeeConvertResolve(p.body!, new Map([["r2:PIX51-01", "i1"], ["r2:PIX51-02", "i2"]]));
    expect(ok.optionImages).toBe(true);
    expect(ok.body.standardise_tier_variation[0].variation_option_list).toEqual([{ variation_option_id: 0, variation_option_name: "แดง", image_id: "i1" }, { variation_option_id: 0, variation_option_name: "เขียว", image_id: "i2" }]);
    const half = shopeeConvertResolve(p.body!, new Map([["r2:PIX51-01", "i1"]]));
    expect(half.optionImages).toBe(false);
    expect(JSON.stringify(half.body)).not.toContain("image_");
  });
});
