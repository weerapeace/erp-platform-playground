import { describe, expect, it } from "vitest";
import {
  countByPeriod, idleDays, idleLabel, isDeadIn, looksLikeMaterial, monthRange, prevMonth, promoPrice, shopStockQty, summarizeDead, unitCostOf,
  type DeadStockRow,
} from "@/lib/dead-stock";
import { shapeDeadStock } from "@/lib/email-report/source-dead-stock";
import { normalizeReportOptions } from "@/lib/email-report/shared";
import { isDue } from "@/lib/email-report/send";
import type { DeadStockResult } from "@/lib/dead-stock-server";

const row = (p: Partial<DeadStockRow>): DeadStockRow => ({
  sku_id: p.sku_id ?? "s1", code: "A-01", name: "กระเป๋า", color: null, parent_id: "p1", parent_code: "A", brand_id: null, image_key: null,
  qty: 10, qty_from: "shopee", last_sale_at: null, idle_days: null, sold_total: 0, list_price: 100, value: 1000, material: false, ...p,
});

describe("shopStockQty — เลือกยอดตามลำดับร้าน", () => {
  it("Shopee มาก่อน", () => expect(shopStockQty({ shopee: { stock: 5, listings: 1 }, lazada: { stock: 40, listings: 1 } })).toEqual({ qty: 5, from: "shopee" }));
  it("ไม่มี Shopee ใช้ TikTok", () => expect(shopStockQty({ tiktok: { stock: 7, listings: 1 }, lazada: { stock: 9, listings: 1 } })).toEqual({ qty: 7, from: "tiktok" }));
  it("Lazada 100 พอดี + มีร้านอื่นที่ไม่ส่งตัวเลข = ใช้ Lazada (ไม่มีทางเลือก)", () => expect(shopStockQty({ lazada: { stock: 100, listings: 1 } })).toEqual({ qty: 100, from: "lazada" }));
  it("ร้านแรกไม่ส่งตัวเลข → ข้ามไปร้านถัดไป", () => expect(shopStockQty({ shopee: { stock: null, listings: 1 }, line_shopping: { stock: 3, listings: 1 } })).toEqual({ qty: 3, from: "line_shopping" }));
  it("ติดลบ = 0", () => expect(shopStockQty({ shopee: { stock: -2, listings: 1 } })?.qty).toBe(0));
  it("ไม่มีตัวเลขเลย = null", () => expect(shopStockQty({ shopee: { stock: null, listings: 1 } })).toBeNull());
});

describe("idleDays / isDeadIn", () => {
  const now = Date.parse("2026-11-30T05:00:00Z");   // 30 พ.ย. เวลาไทยเที่ยง
  it("นับตามวันไทย (ตีครึ่งไทย = วันใหม่แล้ว)", () => {
    expect(idleDays("2026-11-29T17:30:00Z", now)).toBe(0);   // 29 พ.ย. 17:30 UTC = 30 พ.ย. 00:30 ไทย
    expect(idleDays("2026-11-29T16:30:00Z", now)).toBe(1);   // 29 พ.ย. 23:30 ไทย
    expect(idleDays("2026-11-20T05:00:00Z", now)).toBe(10);
    expect(idleDays(null, now)).toBeNull();
  });
  it("ช่วง 30 วัน: ขายเมื่อ 30 วันก่อน = จม · 29 วัน = ไม่จม · ไม่เคยขาย = จม", () => {
    expect(isDeadIn("30", { qty: 5, idle_days: 30 })).toBe(true);
    expect(isDeadIn("30", { qty: 5, idle_days: 29 })).toBe(false);
    expect(isDeadIn("30", { qty: 5, idle_days: null })).toBe(true);
  });
  it("ของหมดแล้วไม่นับว่าจม", () => expect(isDeadIn("7", { qty: 0, idle_days: null })).toBe(false));
  it("ไม่เคยขาย = เฉพาะ idle null", () => {
    expect(isDeadIn("never", { qty: 1, idle_days: 400 })).toBe(false);
    expect(isDeadIn("never", { qty: 1, idle_days: null })).toBe(true);
  });
  it("นับทุกช่วง", () => {
    const c = countByPeriod([row({ idle_days: 8 }), row({ idle_days: 45 }), row({ idle_days: null }), row({ idle_days: 2 })]);
    expect(c).toEqual({ "7": 3, "30": 2, "90": 1, "365": 1, never: 1 });
  });
  it("ข้อความขายล่าสุด", () => {
    expect(idleLabel(null)).toBe("ไม่เคยขาย");
    expect(idleLabel(0)).toBe("วันนี้");
    expect(idleLabel(12)).toBe("12 วันก่อน");
    expect(idleLabel(95)).toBe("3 เดือนก่อน");
  });
});

describe("วัตถุดิบ / ต้นทุน / โปร", () => {
  it("หมวด Materials หรือผูกกลุ่มวัตถุดิบ = วัตถุดิบ", () => {
    expect(looksLikeMaterial({ category_path: "Materials / ซิป / ซิปฟันเหล็ก", material_group: false, material_family: false })).toBe(true);
    expect(looksLikeMaterial({ category_path: "Louis Montini / กระเป๋า", material_group: false, material_family: false })).toBe(false);
    expect(looksLikeMaterial({ category_path: null, material_group: true, material_family: false })).toBe(true);
    expect(looksLikeMaterial({ category_path: "สินค้า IG", material_group: false, material_family: false })).toBe(false);
  });
  it("ต้นทุน: ราคาซื้อ SKU ก่อน → ต้นทุนรุ่น → ไม่เดา", () => {
    expect(unitCostOf(120, 300)).toBe(120);
    expect(unitCostOf(0, 300)).toBe(300);
    expect(unitCostOf(null, null)).toBeNull();
  });
  it("ราคาโปรปัดลง + จำกัด 1-90%", () => {
    expect(promoPrice(1590, 20)).toBe(1272);
    expect(promoPrice(999, 33)).toBe(669);
    expect(promoPrice(100, 200)).toBe(10);
    expect(promoPrice(null, 20)).toBeNull();
    expect(promoPrice(0, 20)).toBeNull();
  });
  it("สรุปตัวเลข: นับรุ่นไม่ซ้ำ + มูลค่าทุนเฉพาะที่มีต้นทุน", () => {
    const s = summarizeDead([row({ cost_value: 300 }), row({ sku_id: "s2", parent_id: "p1", cost_value: null }), row({ sku_id: "s3", parent_id: null, value: null })], true);
    expect(s).toEqual({ skus: 3, models: 2, qty: 30, value: 2000, costValue: 300, costKnown: 1 });
    expect(summarizeDead([row({})], false).costValue).toBeNull();
  });
  it("เดือน", () => {
    expect(prevMonth("2026-01")).toBe("2025-12");
    expect(monthRange("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
});

describe("รายงานอัตโนมัติ dead_stock_monthly", () => {
  const data: DeadStockResult = {
    rows: [
      row({ sku_id: "d1", code: "LY18-01", qty: 58, list_price: 1590, value: 92220, idle_days: 87, last_sale_at: "2026-09-04T05:00:00Z", unit_cost: 500, cost_value: 29000 }),
      row({ sku_id: "d2", code: "ZIP-1", material: true, idle_days: null }),
      row({ sku_id: "d3", code: "TTM061-01", qty: 12, idle_days: 1 }),
    ],
    best: [{ key: "x", sku_id: "x", code: "TTM061-01", name: "NEVILLE", parent_code: "TTM061", image_key: null, qty: 52, sales: 41927, prev_qty: 50, stock: 2 }],
    month: { ym: "2026-11", sales: 1238345, qty: 3244, orders: 2700, prev: { ym: "2026-10", sales: 1100000, qty: 3000, orders: 2500 } },
    months: ["2026-11"], data_since: "2026-09-01", unmatched_items: 0, with_cost: true, fresh: {}, generated_at: "",
  };
  const built = shapeDeadStock(data, normalizeReportOptions("dead_stock_monthly", {}));
  it("ไม่รวมวัตถุดิบ + ไม่รวมตัวที่เพิ่งขาย", () => {
    const dead = built.table!.sections.find((s) => s.key === "dead")!;
    expect(dead.rows.map((r) => r.cells.code)).toEqual(["LY18-01"]);
  });
  it("ไม่มีตัวเลขต้นทุนหลุดไปในรายงาน", () => {
    expect(JSON.stringify(built)).not.toContain("29000");
    expect(JSON.stringify(built)).not.toContain("29,000");
  });
  it("ขายดีใกล้หมด = เตือน", () => expect(built.alerts?.some((a) => a.text.includes("TTM061-01 เหลือ 2"))).toBe(true));
  it("ส่งวันที่ 1 ของเดือนเท่านั้น (ไม่ดูวันในสัปดาห์)", () => {
    const r = { is_enabled: true, days: [3], send_time: "09:00", last_sent_on: null, filters: null, source_key: "dead_stock_monthly" };
    expect(isDue(r, new Date("2026-12-01T02:30:00Z"))).toBe(true);    // 1 ธ.ค. 09:30 น.
    expect(isDue(r, new Date("2026-11-04T02:30:00Z"))).toBe(false);   // วันพุธ แต่ไม่ใช่วันที่ 1
  });
});
