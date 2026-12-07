import { describe, expect, test } from "vitest";
import { applyLazadaOpenStock, applyShopeeOpenStock, erpStockMark, isErpStockManaged, openStockResult, openStockSummary, planOpenStock, type OpenStockRow, afterDisplayLabels, openStockFallbackLabel } from "@/lib/listing-open-stock";
import { erpListingUrl } from "@/lib/platform-links";

const row = (code: string, on_hand: number | null, send: number, is_set = false): OpenStockRow => ({ code, sku_id: `id-${code}`, label: null, avail: { on_hand, pending: 0, buffer: 0, send, is_set } });

describe("ยอดตอนลงแบบเปิดขาย (เจ้าของเลือก 2026-12-07 ข้อ 2)", () => {
  test("มียอดบางตัว = เปิดขายได้ · ตัวที่ 0 ขึ้นหมด · ยังไม่ตั้งแยกบอก", () => {
    const p = planOpenStock([row("A", 12, 10), row("B", 0, 0), row("C", null, 0)], ["A", "B", "C"]);
    expect(p.canOpen).toBe(true);
    expect(p.bySku).toEqual({ A: 10, B: 0, C: 0 });
    expect(p.zero).toEqual(["B"]);
    expect(p.unset).toEqual(["C"]);
    expect(p.total).toBe(10);
    expect(openStockSummary(p)).toBe("3 ตัวเลือก · รวม 10 ชิ้น · หมด 1 · ยังไม่ตั้ง 1");
  });
  test("ทุกตัว 0 / ยังไม่ตั้ง = เปิดขายไม่ได้ พร้อมเหตุผล", () => {
    expect(planOpenStock([row("A", null, 0)], ["A"]).reason).toContain("ยังไม่ได้ตั้งยอด");
    expect(planOpenStock([row("A", 0, 0), row("B", null, 0)], ["A", "B"]).reason).toContain("ยอดเป็น 0");
    expect(planOpenStock([], []).canOpen).toBe(false);
  });
  test("TikTok (requireAll): ขาดตัวไหน = เปิดขายไม่ได้ · ไม่พบ SKU = ยังไม่ตั้ง", () => {
    const p = planOpenStock([row("A", 5, 5)], ["A", "Z"], { requireAll: true });
    expect(p.canOpen).toBe(false);
    expect(p.reason).toContain("Z");
    expect(planOpenStock([row("A", 5, 5), row("B", 2, 1)], ["A", "B"], { requireAll: true }).canOpen).toBe(true);
  });
  test("ยอดติดลบ/ทศนิยม → ปัดเป็นจำนวนเต็มไม่ติดลบ · ชุดสินค้าแยกบอก", () => {
    const p = planOpenStock([row("A", 3, 2.7), row("S", 4, -1, true)], ["A", "S"]);
    expect(p.bySku).toEqual({ A: 2, S: 0 });
    expect(p.sets).toEqual(["S"]);
  });
});

describe("ใส่ยอดลง payload ของร้าน (ไม่แตะของเดิม)", () => {
  test("Shopee มีตัวเลือก = ต่อ model · สินค้าหลักคงเดิม", () => {
    const payload = { add_item: { item_sku: "P1", seller_stock: [{ stock: 0 }] }, tier: { model: [{ model_sku: "P1-01", seller_stock: [{ stock: 0 }] }, { model_sku: "P1-02", seller_stock: [{ stock: 0 }] }] } };
    const out = applyShopeeOpenStock(payload, { "P1-01": 4, "P1-02": 0 });
    expect((out.tier!.model as { seller_stock: unknown }[]).map((m) => m.seller_stock)).toEqual([[{ stock: 4 }], [{ stock: 0 }]]);
    expect(out.add_item.seller_stock).toEqual([{ stock: 0 }]);
    expect(payload.tier.model[0].seller_stock).toEqual([{ stock: 0 }]);   // ของเดิมไม่เปลี่ยน
  });
  test("Shopee สินค้าเดี่ยว = seller_stock ของสินค้า (item_sku)", () => {
    expect(applyShopeeOpenStock({ add_item: { item_sku: "K1-01", seller_stock: [{ stock: 0 }] }, tier: null }, { "K1-01": 7 }).add_item.seller_stock).toEqual([{ stock: 7 }]);
  });
  test("Lazada = quantity ต่อ SellerSku (ข้อความ)", () => {
    const out = applyLazadaOpenStock({ Request: { Product: { Skus: { Sku: [{ SellerSku: "A", quantity: "0" }, { SellerSku: "B", quantity: "0" }] } } } }, { A: 3 });
    expect(((out.Request as { Product: { Skus: { Sku: { quantity: string }[] } } }).Product.Skus.Sku).map((s) => s.quantity)).toEqual(["3", "0"]);
  });
});

test("เครื่องหมายสต๊อกดูแลโดยระบบ + ผลตอบกลับ", () => {
  const m = erpStockMark({ A: 2 }, "a@b", "2026-12-07T00:00:00Z");
  expect(isErpStockManaged({ erp_stock: m })).toBe(true);
  expect(isErpStockManaged({ shopee: {} })).toBe(false);
  expect(openStockResult(null)).toBeNull();
  expect(openStockResult(planOpenStock([row("A", 1, 1)], ["A"]))).toMatchObject({ used: true, by_sku: { A: 1 } });
});

test("ป้ายหลังลงร้าน + ลงแบบไหนแทน (TikTok = ร่าง)", () => {
  expect(afterDisplayLabels("tiktok")).toEqual({ hide: "ร่างใน Seller Center", onsale: "เปิดขายเลย" });
  expect(afterDisplayLabels("shopee").hide).toBe("ปิดไว้ก่อน");
  expect(openStockFallbackLabel("tiktok")).toContain("ร่าง");
  expect(openStockFallbackLabel("lazada")).toContain("ปิดขาย");
});

test("ลิงก์จัดการในระบบ = หน้าสินค้าบนร้าน + เปิดลิ้นชักตามรหัสบนร้าน", () => {
  expect(erpListingUrl("shopee", "12345", "b1")).toBe("/master/platform-catalog?platform=shopee&brand=b1&pid=12345");
  expect(erpListingUrl("tiktok", null)).toBe("/master/platform-catalog?platform=tiktok&brand=all");
});
