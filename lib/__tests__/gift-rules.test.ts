import { describe, it, expect } from "vitest";
import {
  orderGiftAmounts, basisAmount, pickTiers, evaluateGifts, ruleCheck, cleanRuleInput, cleanPackGifts, summarizeSimulation,
  giftReport, giftStockLines, giftPrepList, normalizeGiftSettings, emptyConditions,
  type GiftRule, type GiftOrderCtx, type GiftAmounts,
} from "@/lib/gift-rules";

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number, qty = 1) => ({ sku_id: U(n), code: `G${n}`, name: `ของแถม ${n}`, qty });

const rule = (over: Partial<GiftRule> = {}): GiftRule => ({
  id: U(900), name: "แถมตามยอด", name_en: null, is_active: true, starts_at: null, ends_at: null,
  basis: "shop", mode: "top",
  tiers: [{ min: 599, items: [item(1)], choose_one: false }, { min: 999, items: [item(2)], choose_one: false }, { min: 1499, items: [item(3)], choose_one: false }],
  conditions: emptyConditions(), quota: null, out_of_stock: "lower", substitutes: [], sort: 0, note: null, ...over,
});
const amounts = (v: number, over: Partial<GiftAmounts> = {}): GiftAmounts => ({ items: v, shop: v, buyer: v, payout: v, estimated: {}, ...over });
const ctx = (over: Partial<GiftOrderCtx> = {}): GiftOrderCtx => ({
  platform: "shopee", brand_id: null, ordered_at: "2026-12-10T05:00:00.000Z", amounts: amounts(1100),
  lines: [{ sku_id: U(500), parent_id: U(600), qty: 1, price: 1100 }], hasPlatformGift: false, newCustomer: null, ...over,
});

describe("orderGiftAmounts — ข้อมูลจริงแต่ละร้าน", () => {
  it("Shopee: ยอดสินค้า → หักคูปองร้าน → ลูกค้าจ่าย → เงินเข้าร้าน (escrow จริง)", () => {
    const a = orderGiftAmounts({
      platform: "shopee", total: 713, items: [{ qty: 1, price: 1069 }],
      shopeeIncome: { escrow: 702, buyer_paid: 713, lines: [
        { key: "original_price", amount: 1410 }, { key: "seller_discount", amount: -341 }, { key: "seller_voucher", amount: -50 },
        { key: "shopee_discount", amount: 306 }, { key: "commission", amount: -196 }, { key: "service", amount: -87 }, { key: "transaction", amount: -33 },
      ] },
    });
    expect(a).toMatchObject({ items: 1069, shop: 1019, buyer: 713, payout: 702 });
    expect(a.estimated).toEqual({});
  });
  it("Shopee ยังไม่มีรายได้: หักคูปองไม่ได้ = ใช้ยอดสินค้า (ติดประมาณ) · เงินเข้าร้านประมาณจาก %", () => {
    const a = orderGiftAmounts({ platform: "shopee", total: 900, items: [{ qty: 2, price: 500 }] }, 36);
    expect(a).toMatchObject({ items: 1000, shop: 1000, buyer: 900, payout: 640 });
    expect(a.estimated).toEqual({ shop: true, payout: true });
  });
  it("Lazada: หักคูปองร้าน · ลูกค้าจ่าย = ราคา − คูปองทั้งหมด + ค่าส่ง · ไม่รู้ % = เงินเข้าร้านว่าง", () => {
    const a = orderGiftAmounts({ platform: "lazada", total: 490, items: [{ qty: 1, price: 490 }], lazada: { price: "490.00", voucher: 132.3, voucher_seller: 9.8, voucher_platform: 122.5, shipping_fee: 34 } });
    expect(a).toMatchObject({ items: 490, shop: 480.2, buyer: 391.7, payout: null });
    expect(basisAmount(a, "payout")).toEqual({ amount: 480.2, estimated: true, fallback: "shop" });
  });
  it("Lazada ตัดรอบแล้ว = เงินเข้าร้านจริง · ตัดรอบบางส่วน = ประมาณ", () => {
    const full = orderGiftAmounts({ platform: "lazada", total: 490, items: [{ qty: 1, price: 490 }], lazada: { price: 490 }, lazadaIncome: { escrow: 300, rows: 5, lines: [{ key: "Item Price Credit", amount: 490 }] } }, 39);
    expect(full.payout).toBe(300);
    const part = orderGiftAmounts({ platform: "lazada", total: 490, items: [{ qty: 1, price: 490 }], lazada: { price: 490 }, lazadaIncome: { escrow: 100, rows: 2, lines: [{ key: "Item Price Credit", amount: 200 }] } }, 39);
    expect(part.payout).toBe(298.9);
    expect(part.estimated.payout).toBe(true);
  });
  it("TikTok: sub_total = หลังส่วนลดร้าน · total_amount = ลูกค้าจ่าย", () => {
    const a = orderGiftAmounts({ platform: "tiktok", total: 78, items: [{ qty: 1, price: 78 }], tiktokPayment: { sub_total: 78, shipping_fee: 0, total_amount: 78, seller_discount: 162, platform_discount: 0 } }, 20);
    expect(a).toMatchObject({ items: 78, shop: 78, buyer: 78, payout: 62.4 });
  });
  it("LINE SHOPPING: หลังหักคูปอง = subtotal − discount", () => {
    const a = orderGiftAmounts({ platform: "line_shopping", total: 790, items: [{ qty: 1, price: 1290 }], lineShopping: { subtotal: 790, discount: 0, shipping: null } });
    expect(a).toMatchObject({ items: 1290, shop: 790, buyer: 790 });
  });
  it("ขายตรง (ไม่มีค่าธรรมเนียม) = เงินเข้าร้านเท่ายอดหลังคูปอง", () => {
    expect(orderGiftAmounts({ platform: "line_oa", total: 500, items: [{ qty: 1, price: 500 }] }).payout).toBe(500);
  });
});

describe("pickTiers", () => {
  const tiers = rule().tiers;
  it("top = ขั้นสูงสุดที่ถึงขั้นเดียว", () => {
    expect(pickTiers(tiers, 1100, "top").map((t) => t.min)).toEqual([999]);
    expect(pickTiers(tiers, 599, "top").map((t) => t.min)).toEqual([599]);
    expect(pickTiers(tiers, 598.99, "top")).toEqual([]);
    expect(pickTiers(tiers, null, "top")).toEqual([]);
  });
  it("stack = ทุกขั้นที่ถึง", () => {
    expect(pickTiers(tiers, 1600, "stack").map((t) => t.min)).toEqual([599, 999, 1499]);
  });
});

describe("ruleCheck — เงื่อนไข", () => {
  it("ช่องทาง / แบรนด์ / ช่วงวันที่", () => {
    expect(ruleCheck(rule({ conditions: { ...emptyConditions(), platforms: ["lazada"] } }), ctx()).ok).toBe(false);
    expect(ruleCheck(rule({ conditions: { ...emptyConditions(), brand_ids: [U(1)] } }), ctx({ brand_id: U(1) })).ok).toBe(true);
    expect(ruleCheck(rule({ starts_at: "2026-12-11T00:00:00Z" }), ctx()).ok).toBe(false);
    expect(ruleCheck(rule({ ends_at: "2026-12-09T00:00:00Z" }), ctx()).ok).toBe(false);
  });
  it("ยังไม่เปิดใช้ = ไม่แถม (ยกเว้นตอนทดลอง)", () => {
    expect(ruleCheck(rule({ is_active: false }), ctx()).ok).toBe(false);
    expect(ruleCheck(rule({ is_active: false }), ctx(), { ignoreActive: true }).ok).toBe(true);
  });
  it("มีของแถมจากโปรร้านแล้ว = ไม่แถมซ้ำ (ค่าเริ่ม)", () => {
    expect(ruleCheck(rule(), ctx({ hasPlatformGift: true })).ok).toBe(false);
    expect(ruleCheck(rule({ conditions: { ...emptyConditions(), skip_if_platform_gift: false } }), ctx({ hasPlatformGift: true })).ok).toBe(true);
  });
  it("ต้องมีสินค้า (SKU / รุ่น) + จำนวนขั้นต่ำ", () => {
    const need = { ...emptyConditions(), need: [{ kind: "parent" as const, id: U(600), code: "P1", name: "รุ่น 1" }], need_qty: 2 };
    expect(ruleCheck(rule({ conditions: need }), ctx()).ok).toBe(false);
    expect(ruleCheck(rule({ conditions: need }), ctx({ lines: [{ sku_id: U(500), parent_id: U(600), qty: 2, price: 550 }] })).ok).toBe(true);
  });
  it("ลูกค้าใหม่: เช็กไม่ได้ (ร้านปิดชื่อ) = ไม่แถม", () => {
    const c = { ...emptyConditions(), new_customer: true };
    expect(ruleCheck(rule({ conditions: c }), ctx({ newCustomer: null })).ok).toBe(false);
    expect(ruleCheck(rule({ conditions: c }), ctx({ newCustomer: false })).ok).toBe(false);
    expect(ruleCheck(rule({ conditions: c }), ctx({ newCustomer: true })).ok).toBe(true);
  });
});

describe("evaluateGifts", () => {
  it("ได้ขั้น 999 ตามฐานยอดที่ตั้ง", () => {
    const r = evaluateGifts([rule()], ctx());
    expect(r.applied).toHaveLength(1);
    expect(r.applied[0].picks.map((p) => p.code)).toEqual(["G2"]);
    expect(r.applied[0].amount).toBe(1100);
  });
  it("ฐานยอดต่างกัน = ขั้นต่างกัน (ลูกค้าจ่าย 713 ได้แค่ขั้น 599)", () => {
    const c = ctx({ amounts: amounts(1069, { shop: 1019, buyer: 713, payout: 702 }) });
    expect(evaluateGifts([rule({ basis: "shop" })], c).applied[0].tier_mins).toEqual([999]);
    expect(evaluateGifts([rule({ basis: "buyer" })], c).applied[0].tier_mins).toEqual([599]);
  });
  it("ยอดไม่ถึง = บอกเหตุผล + ยอด", () => {
    const r = evaluateGifts([rule()], ctx({ amounts: amounts(400) }));
    expect(r.applied).toEqual([]);
    expect(r.skipped[0]).toMatchObject({ amount: 400 });
    expect(r.skipped[0].th).toContain("ยังไม่ถึง");
  });
  it("ครบโควตา = ไม่แถม", () => {
    const r = evaluateGifts([rule({ quota: 10 })], ctx(), { used: new Map([[U(900), 10]]) });
    expect(r.applied).toEqual([]);
    expect(r.skipped[0].th).toContain("โควตา");
  });
  it("ไม่รวมกับกติกาอื่น = ใช้กติกาแรก (เรียงตาม sort) · รวมได้ = ได้ทั้งคู่", () => {
    const a = rule({ id: U(901), name: "A", sort: 1 });
    const b = rule({ id: U(902), name: "B", sort: 2, tiers: [{ min: 100, items: [item(9)], choose_one: false }] });
    expect(evaluateGifts([b, a], ctx()).applied.map((x) => x.rule_name)).toEqual(["A"]);
    const both = evaluateGifts([a, { ...b, conditions: { ...emptyConditions(), combine: true } }], ctx());
    expect(both.applied.map((x) => x.rule_name)).toEqual(["A", "B"]);
  });
  it("นับเฉพาะสินค้าที่เข้าเงื่อนไข = ตัดยอดตามสัดส่วน", () => {
    const c = { ...emptyConditions(), need: [{ kind: "sku" as const, id: U(500), code: "S", name: "S" }], count_only_matching: true };
    const r = evaluateGifts([rule({ conditions: c })], ctx({ amounts: amounts(1000), lines: [{ sku_id: U(500), parent_id: null, qty: 1, price: 700 }, { sku_id: U(501), parent_id: null, qty: 1, price: 300 }] }));
    expect(r.applied[0].amount).toBe(700);
    expect(r.applied[0].tier_mins).toEqual([599]);
  });
  it("เลือกได้ 1 อย่าง = รายการเดียวมีตัวเลือก (ยังไม่รู้ SKU)", () => {
    const r = evaluateGifts([rule({ tiers: [{ min: 500, items: [item(1), item(2)], choose_one: true }] })], ctx());
    expect(r.applied[0].picks).toHaveLength(1);
    expect(r.applied[0].picks[0]).toMatchObject({ sku_id: null, code: "G1 / G2" });
    expect(r.applied[0].picks[0].options).toHaveLength(2);
  });
  describe("ของหมด (เปิดเช็กสต๊อก)", () => {
    it("lower: ลดเป็นขั้นที่มีของ", () => {
      const r = evaluateGifts([rule()], ctx(), { stock: new Map([[U(1), 5], [U(2), 0]]) });
      expect(r.applied[0].tier_mins).toEqual([599]);
      expect(r.applied[0].notes[0].th).toContain("ลดเป็นขั้น");
    });
    it("substitute: ใช้ของแทน", () => {
      const r = evaluateGifts([rule({ out_of_stock: "substitute", substitutes: [item(7)] })], ctx(), { stock: new Map([[U(2), 0], [U(7), 3]]) });
      expect(r.applied[0].picks).toMatchObject([{ code: "G7", substitute: true }]);
    });
    it("show: แสดงตามเดิม + ป้ายของหมด", () => {
      const r = evaluateGifts([rule({ out_of_stock: "show" })], ctx(), { stock: new Map() });
      expect(r.applied[0].picks).toMatchObject([{ code: "G2", out_of_stock: true }]);
    });
    it("ไม่ส่งสต๊อก = ไม่สนสต๊อก", () => {
      expect(evaluateGifts([rule()], ctx()).applied[0].picks[0].out_of_stock).toBe(false);
    });
  });
});

describe("cleanRuleInput — ตรวจก่อนบันทึก", () => {
  const base = { name: "แถมปลายปี", tiers: [{ min: 999, items: [item(2)] }, { min: 599, items: [item(1)] }] };
  it("เรียงขั้น + ค่าเริ่ม", () => {
    const { value, error } = cleanRuleInput(base);
    expect(error).toBeNull();
    expect(value.tiers.map((t) => t.min)).toEqual([599, 999]);
    expect(value).toMatchObject({ basis: "shop", mode: "top", is_active: false, out_of_stock: "lower", quota: null });
    expect(value.conditions.skip_if_platform_gift).toBe(true);
  });
  it("ไม่มีชื่อ / ขั้นซ้ำ / เปิดใช้แต่ไม่มีขั้น / วันที่กลับหัว / ใช้ของแทนแต่ไม่มีของแทน", () => {
    expect(cleanRuleInput({ ...base, name: " " }).error?.th).toContain("ชื่อ");
    expect(cleanRuleInput({ ...base, tiers: [{ min: 500, items: [item(1)] }, { min: 500, items: [item(2)] }] }).error).not.toBeNull();
    expect(cleanRuleInput({ name: "x", is_active: true, tiers: [] }).error).not.toBeNull();
    expect(cleanRuleInput({ ...base, starts_at: "2026-12-20", ends_at: "2026-12-01" }).error).not.toBeNull();
    expect(cleanRuleInput({ ...base, out_of_stock: "substitute" }).error).not.toBeNull();
  });
  it("ตัดขั้นที่ไม่มีของแถม + ค่าแปลก ๆ", () => {
    const { value } = cleanRuleInput({ ...base, basis: "hack", mode: "x", quota: -5, tiers: [{ min: 300, items: [{ sku_id: "not-a-uuid" }] }, { min: 700, items: [item(1, 500)] }] });
    expect(value.tiers).toEqual([{ min: 700, items: [{ ...item(1), qty: 99 }], choose_one: false }]);
    expect(value).toMatchObject({ basis: "shop", mode: "top", quota: null });
  });
});

describe("บันทึก/สรุป", () => {
  const g = (o: Record<string, unknown>) => ({ rule_id: U(900), rule_name: "R", tier_min: 599, basis: "shop", amount: 700, estimated: false, sku_id: U(1), code: "G1", name: "ของแถม 1", qty: 1, given: true, reason: null, ...o });
  it("cleanPackGifts: ตัดแถวผิดรูป · ว่าง = null", () => {
    expect(cleanPackGifts([])).toBeNull();
    expect(cleanPackGifts("x")).toBeNull();
    expect(cleanPackGifts([g({}), { rule_id: "bad" }])).toHaveLength(1);
  });
  it("giftStockLines: ตัดเฉพาะของที่ใส่จริงและรู้ SKU", () => {
    const rows = cleanPackGifts([g({ qty: 2 }), g({ given: false }), g({ sku_id: null }), g({ qty: 1 })]);
    expect(giftStockLines(rows)).toEqual([{ sku_id: U(1), qty: 3 }]);
  });
  it("giftReport: ต่อกติกา/ขั้น/วัน · ข้าม = นับแยก", () => {
    const rows = giftReport([
      { order_id: "o1", day: "2026-12-10", gifts: cleanPackGifts([g({})]) },
      { order_id: "o2", day: "2026-12-11", gifts: cleanPackGifts([g({ tier_min: 999, given: false, reason: "ของหมด" })]) },
    ]);
    expect(rows[0]).toMatchObject({ orders: 2, given: 1, skipped: 1 });
    expect(rows[0].tiers).toEqual([{ min: 599, orders: 1 }, { min: 999, orders: 1 }]);
    expect(rows[0].days.map((d) => d.day)).toEqual(["2026-12-10", "2026-12-11"]);
  });
  it("summarizeSimulation: ต่อขั้น + เกือบได้ + เหตุผล", () => {
    const r = rule();
    const evals = [evaluateGifts([r], ctx()), evaluateGifts([r], ctx({ amounts: amounts(560) })), evaluateGifts([r], ctx({ amounts: amounts(200) })), evaluateGifts([r], ctx({ platform: "x", hasPlatformGift: true }))];
    const s = summarizeSimulation(r, evals);
    expect(s).toMatchObject({ orders: 4, matched: 1, near: 1 });
    expect(s.tiers.find((t) => t.min === 999)?.orders).toBe(1);
    expect(s.reasons[0]).toMatchObject({ orders: 2 });
  });
  it("giftPrepList: รวมของที่ต้องเตรียม", () => {
    const r = rule();
    const p = giftPrepList([evaluateGifts([r], ctx()).applied, evaluateGifts([r], ctx()).applied, []]);
    expect(p).toEqual({ orders: 2, items: [{ sku_id: U(2), code: "G2", name: "ของแถม 2", qty: 2 }] });
  });
  it("normalizeGiftSettings: ค่าเริ่มปิดตัดสต๊อก · % แปลก ๆ ทิ้ง", () => {
    expect(normalizeGiftSettings(null)).toEqual({ check_stock: false, stock_deduct: false, warehouse_id: null, fee_pct: {} });
    expect(normalizeGiftSettings({ stock_deduct: true, warehouse_id: U(3), fee_pct: { lazada: 39, tiktok: 150, "Bad Key": 5 } })).toEqual({ check_stock: false, stock_deduct: true, warehouse_id: U(3), fee_pct: { lazada: 39 } });
  });
});
