import { describe, it, expect } from "vitest";
import { shopFillOf, shopFillLines, ownShopStock, publishNeedsStockFill } from "@/lib/online-stock-fill";

const row = (o: Partial<Parameters<typeof shopFillOf>[0]> = {}) => ({ erp: null, pending: 0, shops: {}, ...o });

describe("shopFillOf", () => {
  it("ร้านมียอด แต่คลังว่าง (null) = เข้าเงื่อนไข", () => {
    const f = shopFillOf(row({ shops: { shopee: { stock: 4, listings: 1 }, lazada: { stock: 4, listings: 1 } } }));
    expect(f.eligible).toBe(true); expect(f.shopMin).toBe(4); expect(f.target).toBe(4); expect(f.disagree).toBe(false);
  });
  it("คลัง = 0 ก็นับว่าว่าง · คลังมียอดแล้ว = ไม่เข้า", () => {
    expect(shopFillOf(row({ erp: 0, shops: { tiktok: { stock: 2, listings: 1 } } })).eligible).toBe(true);
    expect(shopFillOf(row({ erp: 3, shops: { tiktok: { stock: 2, listings: 1 } } })).eligible).toBe(false);
    expect(shopFillOf(row({ erp: -1, shops: { tiktok: { stock: 2, listings: 1 } } })).eligible).toBe(false);
  });
  it("ร้านโชว์ไม่เท่ากัน = ใช้ค่าน้อยสุด (ไม่นับร้านที่โชว์ 0)", () => {
    const f = shopFillOf(row({ shops: { shopee: { stock: 6, listings: 1 }, lazada: { stock: 2, listings: 1 }, tiktok: { stock: 0, listings: 1 }, line_shopping: { stock: null, listings: 1 } } }));
    expect(f.shopMin).toBe(2); expect(f.disagree).toBe(true); expect(f.perShop).toEqual({ shopee: 6, lazada: 2, tiktok: 0 });
  });
  it("ทุกร้าน 0 / ไม่มีตัวเลข = ไม่เข้า", () => {
    expect(shopFillOf(row({ shops: { shopee: { stock: 0, listings: 1 }, lazada: { stock: null, listings: 1 } } })).eligible).toBe(false);
    expect(shopFillOf(row()).eligible).toBe(false);
  });
  it("ชุดสินค้า = ไม่เติม", () => {
    expect(shopFillOf(row({ is_set: true, shops: { shopee: { stock: 5, listings: 1 } } })).eligible).toBe(false);
  });
  it("หักยอดคลัง Shopee ออกจากยอด Shopee", () => {
    const f = shopFillOf(row({ pwh: 5, shops: { shopee: { stock: 8, listings: 1 }, lazada: { stock: 6, listings: 1 } } }));
    expect(f.perShop.shopee).toBe(3); expect(f.shopMin).toBe(3);
    expect(shopFillOf(row({ pwh: 8, shops: { shopee: { stock: 8, listings: 1 } } })).eligible).toBe(false);
  });
  it("ยอดที่ตั้ง = ค่าน้อยสุด + รอส่ง (สต๊อกกลางหลังตั้ง = ค่าน้อยสุด)", () => {
    expect(shopFillOf(row({ pending: 2, shops: { shopee: { stock: 4, listings: 1 } } })).target).toBe(6);
  });
});

describe("ownShopStock", () => {
  it("ไม่ใช่ Shopee ไม่หัก · ไม่ต่ำกว่า 0", () => {
    expect(ownShopStock("lazada", 4, 10)).toBe(4);
    expect(ownShopStock("shopee", 4, 10)).toBe(0);
    expect(ownShopStock("shopee", null, 1)).toBeNull();
  });
});

describe("shopFillLines", () => {
  it("เฉพาะตัวที่เข้าเงื่อนไข · ไม่ซ้ำ · ตั้งคลัง WH-ONLINE แบบ set", () => {
    const lines = shopFillLines([
      { sku_id: "a", ...row({ shops: { shopee: { stock: 3, listings: 1 } } }) },
      { sku_id: "a", ...row({ shops: { shopee: { stock: 3, listings: 1 } } }) },
      { sku_id: "b", ...row({ erp: 2, shops: { shopee: { stock: 3, listings: 1 } } }) },
    ]);
    expect(lines).toEqual([{ sku_id: "a", warehouse: "WH-ONLINE", mode: "set", qty: 3 }]);
  });
});

describe("publishNeedsStockFill", () => {
  it("ลงสำเร็จ + ยอดไม่ได้มาจากระบบ = เสนอปุ่ม", () => {
    expect(publishNeedsStockFill({ ok: true, code: "shopee" })).toBe(true);
    expect(publishNeedsStockFill({ ok: true, code: "shopee", stock_from_erp: true })).toBe(false);
    expect(publishNeedsStockFill({ ok: false, code: "shopee" })).toBe(false);
    expect(publishNeedsStockFill({ ok: true, code: "website" })).toBe(false);
  });
});
