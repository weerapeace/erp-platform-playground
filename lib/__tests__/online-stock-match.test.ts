import { describe, it, expect } from "vitest";
import { normalizeShopCode, suggestSku, resolveSku, mapKey, type MatchSku, type StoredMapping , slashlessKey } from "@/lib/online-stock-match";

const sku = (code: string, color: string | null = null, parent = "p1"): MatchSku => ({ id: `id-${code}`, code, color, parent_id: parent });

describe("normalizeShopCode", () => {
  it("ตัดตัวเลขจำนวนนำหน้าที่ร้านใส่ + ช่องว่าง", () => {
    expect(normalizeShopCode("6   THREAD-60#929")).toBe("THREAD-60#929");
    expect(normalizeShopCode("  BELTA001-01 ")).toBe("BELTA001-01");
    expect(normalizeShopCode("60 THREAD")).toBe("60 THREAD");   // ช่องว่างเดียว = ส่วนของรหัส ไม่ตัด
  });
});

describe("suggestSku", () => {
  const byCode = new Map([["THREAD-60#929", sku("THREAD-60#929")], ["MGN150-03", sku("MGN150-03", "น้ำตาล")]]);
  it("รหัสตรงหลังตัดตัวเลขนำหน้า = มั่นใจ", () => {
    expect(suggestSku("6   THREAD-60#929", null, byCode, [])).toMatchObject({ confidence: "high", sku: { code: "THREAD-60#929" } });
  });
  it("ตัวพิมพ์ต่าง (ในรุ่นเดียวกัน) = มั่นใจ", () => {
    expect(suggestSku("belta001-01", null, new Map(), [sku("BELTA001-01")])).toMatchObject({ confidence: "high" });
  });
  it("ตัดไซซ์ท้ายรหัส = น่าจะใช่", () => {
    expect(suggestSku("MGN150-03M", null, byCode, [])).toMatchObject({ confidence: "medium", sku: { code: "MGN150-03" } });
  });
  it("ชื่อสีในตัวเลือกตรง SKU เดียวในรุ่น = น่าจะใช่", () => {
    const parent = [sku("SEA01-01", "ดำ"), sku("SEA01-02", "น้ำตาล")];
    expect(suggestSku("SEA-011-1000", "สี: น้ำตาล", new Map(), parent)).toMatchObject({ confidence: "medium", sku: { code: "SEA01-02" } });
  });
  it("สีตรงหลายตัว = ไม่เดาจากสี", () => {
    const parent = [sku("A-01", "ดำ"), sku("A-02", "ดำ")];
    expect(suggestSku("X-1", "ดำ", new Map(), parent)).toBeNull();
  });
  it("รุ่นมี SKU เดียว = เดา", () => {
    expect(suggestSku("ZZZ", "ไม่รู้", new Map(), [sku("ONLY-01")])).toMatchObject({ confidence: "low" });
  });
  it("ไม่มีอะไรเลย = null", () => {
    expect(suggestSku("IG-P001-S09", null, new Map(), [])).toBeNull();
    expect(suggestSku(null, null, new Map(), [])).toBeNull();
  });
});

describe("resolveSku", () => {
  const maps = new Map<string, StoredMapping>([
    [mapKey("shopee", "SEA-011-1000"), { platform: "shopee", marketplace_sku: "SEA-011-1000", sku_id: "s-sea", is_active: true }],
    [mapKey("shopee", "IG-P001"), { platform: "shopee", marketplace_sku: "IG-P001", sku_id: null, is_active: false }],
    [mapKey("shopee", "BELTA001-01"), { platform: "shopee", marketplace_sku: "BELTA001-01", sku_id: null, is_active: true }],
  ]);
  const byCode = new Map([["BELTA001-01", { id: "s-belt" }]]);
  it("คู่ที่ยืนยันแล้วชนะรหัสตรง", () => expect(resolveSku("shopee", "SEA-011-1000", maps, byCode)).toEqual({ skuId: "s-sea", via: "mapping" }));
  it("ไม่ต้องจับคู่ = ignored", () => expect(resolveSku("shopee", "IG-P001", maps, byCode)).toEqual({ skuId: null, via: "ignored" }));
  it("ยกเลิกคู่แล้ว (sku_id ว่าง) = กลับไปใช้รหัสตรง", () => expect(resolveSku("shopee", "BELTA001-01", maps, byCode)).toEqual({ skuId: "s-belt", via: "code" }));
  it("คู่ของร้านหนึ่งไม่ใช้กับอีกร้าน", () => expect(resolveSku("lazada", "SEA-011-1000", maps, byCode)).toEqual({ skuId: null, via: "none" }));
});

describe("เดาแบบตัด /เลข", () => {
  const sku = (code: string) => ({ id: code, code, color: null, parent_id: "p" });
  const bySlash = new Map([[slashlessKey("MGN236-02/1L"), sku("MGN236-02/1L")], [slashlessKey("MGN236-02/1"), sku("MGN236-02/1")]]);
  it("รหัสร้านไม่มี /1 → เดาเป็น SKU ที่มี /1 (มั่นใจ)", () => {
    const s = suggestSku("MGN236-02L", null, new Map(), [], bySlash);
    expect(s?.sku.code).toBe("MGN236-02/1L"); expect(s?.confidence).toBe("high");
  });
  it("ไซซ์ที่ยังไม่มี → เดาเป็นสีที่มี /1 (น่าจะใช่)", () => {
    const s = suggestSku("MGN236-02XXXL", null, new Map(), [], new Map([[slashlessKey("MGN236-02/1"), sku("MGN236-02/1")]]));
    expect(s?.sku.code).toBe("MGN236-02/1"); expect(s?.confidence).toBe("medium");
  });
});
