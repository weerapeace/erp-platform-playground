import { describe, expect, test } from "vitest";
import { shopBrandIdFor, shopHostBrandsOf, withShopHostBrands, shopAccountSrc } from "@/lib/shop-host-brand";

const PIX = "11111111-1111-1111-1111-111111111111";
const LM = "22222222-2222-2222-2222-222222222222";

describe("ขายผ่านร้านของแบรนด์ (เจ้าของสั่ง 2026-12-14)", () => {
  test("ไม่ตั้ง = ร้านของตัวเอง · ตั้ง = ร้านของแบรนด์นั้น (ต่อร้าน)", () => {
    const map = shopHostBrandsOf({ brands: { [PIX]: { shopee: LM } } });
    expect(shopBrandIdFor(map, PIX, "shopee")).toBe(LM);
    expect(shopBrandIdFor(map, PIX, "lazada")).toBe(PIX);
    expect(shopBrandIdFor(map, LM, "shopee")).toBe(LM);
    expect(shopBrandIdFor(map, null, "shopee")).toBeNull();
  });
  test("ค่าผิดรูปแบบ/ชี้ตัวเอง/ไม่ใช่รหัส = ไม่นับ", () => {
    expect(shopHostBrandsOf(null)).toEqual({});
    expect(shopHostBrandsOf({ brands: { [PIX]: { shopee: PIX, lazada: "x y", tiktok: LM } } })).toEqual({ [PIX]: { tiktok: LM } });
  });
  test("บันทึก/ล้าง (ว่าง = กลับไปร้านของตัวเอง) · ไม่แตะแบรนด์อื่น", () => {
    const v1 = withShopHostBrands({ brands: { [LM]: { shopee: PIX } } }, PIX, { shopee: LM, lazada: LM, tiktok: LM });
    expect(v1.brands[PIX]).toEqual({ shopee: LM, lazada: LM, tiktok: LM });
    expect(v1.brands[LM]).toEqual({ shopee: PIX });
    const v2 = withShopHostBrands(v1, PIX, { shopee: "", lazada: null, tiktok: PIX });
    expect(v2.brands[PIX]).toBeUndefined();
  });
  test("ข้อความที่มาของบัญชีร้าน", () => {
    const base = { brand_id: LM, brand_name: "Louis Montini", product_brand_id: PIX, product_brand_name: "Pixie Dustie", shop_name: null };
    expect(shopAccountSrc({ ...base, via_host: true })).toContain("Louis Montini");
    expect(shopAccountSrc({ ...base, via_host: true })).toContain("Pixie Dustie");
    expect(shopAccountSrc({ ...base, brand_id: null, via_host: false })).toContain("ไม่มีแบรนด์");
  });
});
