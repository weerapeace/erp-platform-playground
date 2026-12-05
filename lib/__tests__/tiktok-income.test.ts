import { describe, expect, it } from "vitest";
import { ttsIncomeOf } from "../tiktok-income";
import { orderDeductions, tiktokDedCat } from "../order-profit-calc";

// รูปคำตอบสมมติ (ยังไม่เคยเห็นของจริง — แอปยังไม่มีสิทธิ์การเงิน) · ยอดรวม fee_tax_amount ต้องไม่ถูกนับซ้ำกับรายย่อย
const tx = (fees: Record<string, string>, extra: Record<string, unknown> = {}) => ({
  settlement_amount: "820", revenue_amount: "1000", fee_tax_amount: "-180",
  fee_tax_breakdown: { fee: fees },
  sku_transactions: [{ sku_id: "1", settlement_amount: "820", fee_tax_amount: "-180" }],
  ...extra,
});

describe("รายได้ TikTok ต่อออเดอร์", () => {
  it("เก็บเฉพาะช่องรายย่อย · ข้ามยอดรวมและรายการต่อ SKU · เงินเข้าร้าน = settlement", () => {
    const inc = ttsIncomeOf({ statement_transactions: [tx({ platform_commission_amount: "-100", transaction_fee_amount: "-30", affiliate_commission_amount: "-50" })] }, tiktokDedCat);
    expect(inc.escrow).toBe(820);
    expect(inc.rows).toBe(1);
    expect(inc.lines.map((l) => l.amount).reduce((a, b) => a + b, 0)).toBe(-180);
    const r = orderDeductions("tiktok", 1000, inc);
    expect(r.total).toBe(180);
    expect(r.ded.commission).toBe(100);
    expect(r.ded.transaction).toBe(30);
    expect(r.ded.ads).toBe(50);       // ค่าคอมฯ นายหน้า (affiliate) = ค่าโฆษณา ไม่ใช่ค่าคอมฯ แพลตฟอร์ม
    expect(r.ded.other).toBe(0);
  });
  it("ยังไม่ตัดรอบ (ไม่มีรายการ) = rows 0 · ไม่มีเงินเข้า", () => {
    const inc = ttsIncomeOf({ statement_transactions: [] }, tiktokDedCat);
    expect(inc.rows).toBe(0);
    expect(inc.escrow).toBeNull();
    expect(inc.paid).toBe(false);
  });
  it("TikTok ส่งค่าธรรมเนียมเป็นบวก → กลับเป็นค่าใช้จ่าย", () => {
    const inc = ttsIncomeOf({ statement_transactions: [tx({ platform_commission_amount: "100", transaction_fee_amount: "80" })] }, tiktokDedCat);
    expect(inc.lines.every((l) => l.amount < 0)).toBe(true);
    expect(orderDeductions("tiktok", 1000, inc).ded.commission).toBe(100);
  });
  it("จัดหมวดช่องเงิน TikTok", () => {
    expect(tiktokDedCat("fee.platform_commission_amount")).toBe("commission");
    expect(tiktokDedCat("fee.affiliate_commission_amount")).toBe("ads");
    expect(tiktokDedCat("shipping.actual_shipping_fee_amount")).toBe("shipping");
    expect(tiktokDedCat("revenue.subtotal_before_discount_amount")).toBeNull();
    expect(tiktokDedCat("revenue.refund_subtotal_after_seller_discounts_amount")).toBeNull();
    expect(tiktokDedCat("fee.sfp_service_fee_amount")).toBe("service");
  });
});
