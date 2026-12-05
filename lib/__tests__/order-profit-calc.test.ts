import { describe, expect, it } from "vitest";
import { aggregateProfit, buildOrderProfit, dedCatOf, incomeSales, lossReasons, missingCostSkus, orderDeductions, packFor, parsePackRules, type ProfitOrderIn } from "../order-profit-calc";

// ใบจริง Shopee LM 261126AT5JUAUV (ย่อ): ขาย 726 เงินเข้า 407
const shopeeInc = {
  escrow: 407, lines: [
    { key: "original_price", amount: 1540 }, { key: "seller_discount", amount: -814 }, { key: "shopee_discount", amount: 80 },
    { key: "commission", amount: -160 }, { key: "service", amount: -95 }, { key: "transaction", amount: -30 }, { key: "ams", amount: -20 },
    { key: "seller_voucher", amount: -10 }, { key: "buyer_shipping", amount: 30 }, { key: "shipping", amount: -32 },
  ],
};
const lazInc = {
  escrow: 92, rows: 6, lines: [
    { key: "Item Price Credit", amount: 150 }, { key: "Commission", amount: -26 }, { key: "Premium Package", amount: -12 },
    { key: "LazCoins Discount", amount: -6 }, { key: "LazCoins Discount Promotion Fee", amount: -1 }, { key: "Payment Fee", amount: -5 },
    { key: "Sponsored Affiliates", amount: -4 }, { key: "Reversal Item Price", amount: -4 },
  ],
};
const o = (p: Partial<ProfitOrderIn> = {}): ProfitOrderIn => ({
  id: "o1", platform: "shopee", shopKey: "shopee|lm", date: "2026-11-26", value: 726, qty: 1, income: shopeeInc,
  cost: { amount: 72, lines: 1, costed: 1, estLines: 0 }, ...p,
});

describe("จัดหมวดเงินที่ร้านหัก", () => {
  it("Shopee: โค้ดส่วนลดร้าน = ส่วนลด · คืนเงิน = คืนเงิน · ราคาสินค้า/ส่วนลดที่ Shopee ออก = ไม่ใช่ค่าใช้จ่าย", () => {
    expect(dedCatOf("shopee", "seller_voucher")).toBe("discount");
    expect(dedCatOf("shopee", "return")).toBe("refund");
    expect(dedCatOf("shopee", "commission")).toBe("commission");
    expect(dedCatOf("shopee", "shopee_discount")).toBeNull();
    expect(dedCatOf("shopee", "seller_discount")).toBeNull();
  });
  it("Lazada: LazCoins = ส่วนลดร้าน แต่ 'Promotion Fee' = ค่าบริการ · Item Price Credit = ยอดขาย", () => {
    expect(dedCatOf("lazada", "LazCoins Discount")).toBe("discount");
    expect(dedCatOf("lazada", "LazCoins Discount Promotion Fee")).toBe("service");
    expect(dedCatOf("lazada", "Promotional Charges Vouchers")).toBe("discount");
    expect(dedCatOf("lazada", "Reversal Item Price")).toBe("refund");
    expect(dedCatOf("lazada", "Item Price Credit")).toBeNull();
    expect(dedCatOf("lazada", "Payment Fee")).toBe("transaction");
  });
  it("ยอดรวมร้านหัก = ยอดขาย − เงินเข้าร้านเสมอ (ส่วนต่าง → อื่น ๆ)", () => {
    const r = orderDeductions("shopee", 726, shopeeInc);
    expect(r.total).toBe(319);
    expect(r.payout).toBe(407);
    expect(r.ded.commission).toBe(160);
    expect(r.ded.shipping).toBe(2);           // ผู้ซื้อจ่าย 30 ร้านโดนหัก 32 → ร้านออก 2
    expect(r.ded.discount).toBe(10);
    const sum = Object.values(r.ded).reduce((a, b) => a + b, 0);
    expect(Math.round(sum * 100) / 100).toBe(319);
  });
  it("Lazada จากเมล (ไม่มีราคาสินค้า) ใช้ Item Price Credit เป็นยอดขาย", () => {
    expect(incomeSales("lazada", lazInc)).toBe(150);
    const [row] = buildOrderProfit([o({ platform: "lazada", shopKey: "lazada|lm", value: null, income: lazInc, cost: { amount: 30, lines: 1, costed: 1, estLines: 0 } })]);
    expect(row.sales).toBe(150);
    expect(row.dedTotal).toBe(58);
    expect(row.profit).toBe(150 - 58 - 30);
    expect(row.ded?.refund).toBe(4);
  });
});

describe("กำไรต่อออเดอร์", () => {
  it("รู้ครบ = กำไรจริง · หักค่าแพ็กตามวัน", () => {
    const [r] = buildOrderProfit([o()], { packRules: [{ from: "2026-11-01", amount: 8 }] });
    expect(r.feeSrc).toBe("real");
    expect(r.costSrc).toBe("real");
    expect(r.pack).toBe(8);
    expect(r.profit).toBe(726 - 319 - 72 - 8);
  });
  it("ไม่มีต้นทุนครบทุกบรรทัด = ไม่คิดกำไร (ไม่เดา)", () => {
    const [a, b] = buildOrderProfit([o({ id: "a", cost: { amount: 0, lines: 2, costed: 0, estLines: 0 } }), o({ id: "b", cost: { amount: 72, lines: 2, costed: 1, estLines: 0 } })]);
    expect(a.costSrc).toBe("none"); expect(a.profit).toBeNull();
    expect(b.costSrc).toBe("partial"); expect(b.profit).toBeNull();
  });
  it("ต้นทุนจากสูตรผลิต = ประมาณ แต่คิดกำไรได้", () => {
    const [r] = buildOrderProfit([o({ cost: { amount: 100, lines: 2, costed: 2, estLines: 1 } })]);
    expect(r.costSrc).toBe("estimate");
    expect(r.profit).toBe(726 - 319 - 100);
  });
  it("ยังไม่รู้ค่าธรรมเนียม → ใช้ % จริงของร้านเดียวกัน (ต้องมีตัวอย่างพอ)", () => {
    const known = Array.from({ length: 10 }, (_, i) => o({ id: `k${i}` }));
    const rows = buildOrderProfit([...known, o({ id: "new", income: null, value: 1000 })]);
    const n = rows.find((r) => r.id === "new")!;
    expect(n.feeSrc).toBe("estimate");
    expect(n.dedTotal).toBeCloseTo(1000 * 319 / 726, 1);
  });
  it("ตัวอย่างไม่พอ + ไม่ได้ตั้ง % = ยังไม่รู้ · ตั้ง % เองแล้ว = ประมาณด้วย % นั้น", () => {
    const tt = o({ id: "t", platform: "tiktok", shopKey: "tiktok|lm", income: null, value: 1000, qty: 2 });
    expect(buildOrderProfit([tt])[0].feeSrc).toBe("none");
    const [r] = buildOrderProfit([tt], { rates: { tiktok: { pct: 10, fixed: 5 } } });
    expect(r.feeSrc).toBe("estimate");
    expect(r.dedTotal).toBe(110);
  });
  it("ขายตรง (LINE OA) = ไม่มีค่าธรรมเนียม", () => {
    const [r] = buildOrderProfit([o({ platform: "line_oa", shopKey: "line_oa|ig", income: null, value: 690 })]);
    expect(r.feeSrc).toBe("zero"); expect(r.dedTotal).toBe(0); expect(r.profit).toBe(690 - 72);
  });
});

describe("ค่าแพ็ก", () => {
  it("ใช้กฎล่าสุดที่เริ่มก่อนหรือวันนั้น", () => {
    const rules = parsePackRules({ pack: [{ from: "2026-12-01", amount: 10 }, { from: "2026-11-01", amount: 8 }, { from: "bad", amount: 5 }] });
    expect(rules).toHaveLength(2);
    expect(packFor("2026-10-31", rules)).toBe(0);
    expect(packFor("2026-11-15", rules)).toBe(8);
    expect(packFor("2026-12-01", rules)).toBe(10);
  });
});

describe("สาเหตุขาดทุน", () => {
  it("บอกก้อนที่เกินเกณฑ์ เรียงก้อนใหญ่ก่อน", () => {
    const ded = { commission: 30, service: 10, transaction: 5, shipping: 40, ads: 0, discount: 60, refund: 0, other: 0 };
    expect(lossReasons({ sales: 200, ded, dedTotal: 145, cost: 100, pack: 0, profit: -45 })).toEqual(["ส่วนลดร้านเยอะ", "ค่าส่งที่ร้านออกสูง"]);
    expect(lossReasons({ sales: 200, ded, dedTotal: 145, cost: 100, pack: 0, profit: 10 })).toEqual([]);
  });
});

describe("รวมตามวัน/ร้าน", () => {
  it("นับใบจริง/ประมาณ/ไม่รู้ และกำไรเฉพาะใบที่คิดได้", () => {
    const rows = buildOrderProfit([o({ id: "a" }), o({ id: "b", cost: { amount: 0, lines: 1, costed: 0, estLines: 0 } }), o({ id: "c", platform: "tiktok", shopKey: "tt", income: null })]);
    const [all] = aggregateProfit(rows, () => "all");
    expect(all.orders).toBe(3);
    expect(all.feeReal).toBe(2);
    expect(all.feeUnknown).toBe(1);
    expect(all.costMissing).toBe(1);
    expect(all.profitOrders).toBe(1);
    expect(all.profit).toBe(726 - 319 - 72);
  });
  it("ขายดีแต่ยังไม่มีต้นทุน เรียงตามยอด", () => {
    const m = missingCostSkus([
      { skuId: "a", sales: 100, qty: 1, hasCost: false }, { skuId: "b", sales: 500, qty: 2, hasCost: false },
      { skuId: "a", sales: 300, qty: 1, hasCost: false }, { skuId: "c", sales: 900, qty: 1, hasCost: true }, { skuId: null, sales: 999, qty: 1, hasCost: false },
    ]);
    expect(m.map((x) => x.skuId)).toEqual(["b", "a"]);
    expect(m[1].sales).toBe(400);
  });
});

describe("สถานะค่าธรรมเนียม (รอตัดรอบ / ตัดรอบบางส่วน) + แยก 'อื่น ๆ'", () => {
  it("Lazada ตัดรอบมาบางส่วน = ไม่ใช้เป็นค่าจริง · ไม่เอาไปคิด % ของร้าน", () => {
    const known = Array.from({ length: 10 }, (_, i) => o({ id: `k${i}`, platform: "lazada", shopKey: "lazada|lm", value: 150, income: lazInc }));
    const part = o({ id: "p", platform: "lazada", shopKey: "lazada|lm", value: 600, income: lazInc });   // ยอดสินค้าในรายได้ 150 < 600
    const rows = buildOrderProfit([...known, part]);
    const p = rows.find((r) => r.id === "p")!;
    expect(p.feeState).toBe("partial");
    expect(p.feeSrc).toBe("estimate");
    expect(p.dedTotal).toBeCloseTo(600 * 58 / 150, 1);       // ใช้ % ของใบที่ครบแล้ว ไม่ใช่ (600−92)/600
    const agg = aggregateProfit(rows, () => "all")[0];
    expect(agg.feePartial).toBe(1);
    expect(agg.feeReal).toBe(10);
  });
  it("ถามร้านแล้วแต่ยังไม่ตัดรอบ (rows 0) = รอตัดรอบ", () => {
    const [r] = buildOrderProfit([o({ platform: "lazada", shopKey: "lazada|lm", value: 300, income: { escrow: null, lines: [], rows: 0 } })]);
    expect(r.feeState).toBe("pending");
    expect(aggregateProfit([r], () => "all")[0].feePending).toBe(1);
  });
  it("ราคาในรายการสูงกว่าที่ร้านคิด → ส่วนต่างแยกจาก 'อื่น ๆ ที่ร้านไม่บอก'", () => {
    const [r] = buildOrderProfit([o({ value: 800 })]);      // Shopee คิดยอดสินค้า 726
    expect(r.feeState).toBe("real");
    expect(r.otherSplit?.priceDiff).toBe(74);
    expect(r.otherSplit?.unexplained).toBeCloseTo((r.ded?.other ?? 0) - 74, 2);
    const agg = aggregateProfit([r], () => "all")[0];
    expect(agg.otherPrice).toBe(74);
    expect(agg.salesReal).toBe(800);
  });
});
