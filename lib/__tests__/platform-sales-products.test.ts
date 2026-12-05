import { describe, it, expect } from "vitest";
import {
  attachPrev, cleanTagSettings, DEFAULT_TAG_SETTINGS, groupByParent, pctChange, prevMonthCompare, productKey, salesTags, shiftMonthDate, type ProductRow,
} from "@/lib/platform-sales/products";
import { cleanOrderLineRef } from "@/lib/order-line-match";

const row = (o: Partial<ProductRow>): ProductRow => ({
  key: "sku:A", match: "sku", code: "A", title: "A", color: null, sku_id: "s1", parent: null, image: null,
  qty: 0, amt: 0, orders: 0, by_platform: {}, by_shop: [], ret_qty: 0, ret_amt: 0, prev_qty: null, prev_amt: null, ref: null, set_items: null, ...o,
});

describe("shiftMonthDate", () => {
  it("เลื่อนเดือนปกติ", () => expect(shiftMonthDate("2026-12-05", -1)).toBe("2026-11-05"));
  it("ข้ามปี", () => expect(shiftMonthDate("2026-01-15", -1)).toBe("2025-12-15"));
  it("วันเกินสิ้นเดือน → วันสุดท้าย", () => { expect(shiftMonthDate("2026-12-31", -1)).toBe("2026-11-30"); expect(shiftMonthDate("2026-03-31", -1)).toBe("2026-02-28"); });
});

describe("prevMonthCompare (เทียบช่วงวันเดียวกัน)", () => {
  it("เดือนที่กำลังเดิน = 1..วันนี้ เทียบ 1..วันเดียวกันเดือนก่อน", () => {
    const c = prevMonthCompare({ month: "2026-12" }, "2026-12-05")!;
    expect(c.cur).toEqual({ from: "2026-12-01", to: "2026-12-05" });
    expect(c.prev).toEqual({ from: "2026-11-01", to: "2026-11-05" });
    expect(c.label).toBe("1 พ.ย.–5 พ.ย.");
  });
  it("เดือนที่ผ่านแล้ว = ทั้งเดือน", () => {
    const c = prevMonthCompare({ month: "2026-03" }, "2026-12-05")!;
    expect(c.cur).toEqual({ from: "2026-03-01", to: "2026-03-31" });
    expect(c.prev).toEqual({ from: "2026-02-01", to: "2026-02-28" });
  });
  it("เดือนอนาคต = null", () => expect(prevMonthCompare({ month: "2027-01" }, "2026-12-05")).toBeNull());
  it("วันเดียว = วันเดียวกันเดือนก่อน", () => expect(prevMonthCompare({ date: "2026-12-04" }, "2026-12-05")!.prev).toEqual({ from: "2026-11-04", to: "2026-11-04" }));
});

describe("pctChange / attachPrev / productKey", () => {
  it("pctChange", () => { expect(pctChange(150, 100)).toBe(50); expect(pctChange(50, 100)).toBe(-50); expect(pctChange(5, 0)).toBeNull(); expect(pctChange(5, null)).toBeNull(); });
  it("attachPrev จับคู่ด้วย key · ไม่มีในเดือนก่อน = 0 · ไม่เทียบ = null", () => {
    const rows = [row({ key: "sku:A" }), row({ key: "sku:B" })];
    const out = attachPrev(rows, [row({ key: "sku:A", qty: 3, amt: 300 })]);
    expect(out.map((r) => [r.prev_qty, r.prev_amt])).toEqual([[3, 300], [0, 0]]);
    expect(attachPrev(rows, null)[0].prev_qty).toBeNull();
  });
  it("productKey", () => {
    expect(productKey({ match: "sku", code: "A1", title: "x", color: null })).toBe("sku:A1");
    expect(productKey({ match: "none", code: null, title: "เสื้อ", color: "ดำ" })).toBe("none:เสื้อ|ดำ");
  });
});

describe("groupByParent", () => {
  it("รวม SKU ในรุ่นเดียวกัน · ยังไม่จับคู่คงแถวเดิม", () => {
    const p = { id: "p1", code: "KR45", name: "รุ่น KR45" };
    const out = groupByParent([
      row({ key: "sku:KR45-01", code: "KR45-01", parent: p, qty: 2, amt: 200, by_platform: { shopee: { qty: 2, amt: 200 } } }),
      row({ key: "sku:KR45-02", code: "KR45-02", parent: p, qty: 3, amt: 300, by_platform: { shopee: { qty: 1, amt: 100 }, tiktok: { qty: 2, amt: 200 } } }),
      row({ key: "none:x|", match: "none", code: null, sku_id: null, qty: 1, amt: 50 }),
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ key: "parent:KR45", code: "KR45", qty: 5, amt: 500 });
    expect(out[0].children).toHaveLength(2);
    expect(out[0].by_platform).toEqual({ shopee: { qty: 3, amt: 300 }, tiktok: { qty: 2, amt: 200 } });
    expect(out[1].match).toBe("none");
  });
});

describe("salesTags (ป้ายแนะนำ)", () => {
  const s = DEFAULT_TAG_SETTINGS;
  it("ขายดีขึ้นเร็ว", () => expect(salesTags(row({ qty: 20, prev_qty: 10 }), 30, null, s)).toContain("rising"));
  it("ขายตก", () => expect(salesTags(row({ qty: 2, prev_qty: 10 }), 30, null, s)).toContain("falling"));
  it("ขายดีแต่ใกล้หมด แทน ขายดีขึ้น", () => { const t = salesTags(row({ qty: 30, prev_qty: 10 }), 30, 5, s); expect(t).toContain("low_stock"); expect(t).not.toContain("rising"); });
  it("สต๊อกเยอะขายช้า", () => expect(salesTags(row({ qty: 1, prev_qty: 1 }), 30, 500, s)).toContain("slow"));
  it("คืนบ่อย", () => expect(salesTags(row({ qty: 10, ret_qty: 2 }), 30, null, s)).toContain("returns"));
  it("ปิดป้าย / ยังไม่จับคู่ = ไม่มีป้าย", () => {
    expect(salesTags(row({ qty: 20, prev_qty: 10 }), 30, null, { ...s, enabled: false })).toEqual([]);
    expect(salesTags(row({ match: "none", qty: 20, prev_qty: 10 }), 30, null, s)).toEqual([]);
  });
  it("cleanTagSettings ตัดค่าเพี้ยน", () => {
    const c = cleanTagSettings({ enabled: false, rising_pct: -5, low_days: "abc", return_pct: 999 });
    expect(c.enabled).toBe(false); expect(c.rising_pct).toBe(1); expect(c.low_days).toBe(DEFAULT_TAG_SETTINGS.low_days); expect(c.return_pct).toBe(100);
    expect(cleanTagSettings(null)).toEqual(DEFAULT_TAG_SETTINGS);
  });
});

describe("cleanOrderLineRef", () => {
  it("รับแบบร้าน/เมล · ทิ้งค่าเพี้ยน", () => {
    expect(cleanOrderLineRef({ kind: "api", shop: "shopee", code: "KR45-01", brand_id: null })).toMatchObject({ kind: "api", shop: "shopee", code: "KR45-01" });
    expect(cleanOrderLineRef({ kind: "email", platform_code: "lazada", item_key: "k1" })).toMatchObject({ kind: "email", item_key: "k1" });
    expect(cleanOrderLineRef({ kind: "api", shop: "", code: "x" })).toBeNull();
    expect(cleanOrderLineRef({ kind: "hack" })).toBeNull();
    expect(cleanOrderLineRef(null)).toBeNull();
  });
});
