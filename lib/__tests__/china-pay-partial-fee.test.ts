import { describe, it, expect } from "vitest";
import { feeFor, lineBillCreditRmb, lineFeeRmb, partialPayWithFee } from "@/lib/china-pay";

describe("partialPayWithFee — แก้ยอดบิลจีนบางส่วน บวกค่าโอนตามชั้นของยอดที่พิมพ์", () => {
  it("พิมพ์ 2,000 จากบิล ¥9,983 → ค่าโอน ¥3 (ไม่ใช่ ¥5 ของยอดเต็ม)", () => {
    expect(partialPayWithFee(2000, 9983, 5)).toEqual({ fee: 3, total: 2003 });
  });
  it("ยอดที่พิมพ์อยู่ชั้น ¥5,000+ → ค่าโอน ¥5", () => {
    expect(partialPayWithFee(6000, 20010, 10)).toEqual({ fee: 5, total: 6005 });
  });
  it("บิลไม่มีค่าโอน → ใช้ยอดที่พิมพ์ตรง ๆ", () => {
    expect(partialPayWithFee(2000, 9983, 0)).toEqual({ fee: 0, total: 2000 });
  });
  it("พิมพ์เท่ายอดคงเหลือ = จ่ายเต็ม ไม่บวกเพิ่ม", () => {
    expect(partialPayWithFee(9983, 9983, 5)).toEqual({ fee: 0, total: 9983 });
  });
  it("บวกค่าโอนแล้วถึงยอดคงเหลือ → จ่ายเต็มบิล (ไม่นับค่าโอนแยก)", () => {
    expect(partialPayWithFee(9981, 9983, 5)).toEqual({ fee: 0, total: 9983 });
  });
  it("เกินยอดคงเหลือ → คืนยอดที่พิมพ์ (ให้หน้าเตือนเกินยอด)", () => {
    expect(partialPayWithFee(10000, 9983, 5)).toEqual({ fee: 0, total: 10000 });
  });
  it("ว่าง/ศูนย์ → 0", () => {
    expect(partialPayWithFee(0, 9983, 5)).toEqual({ fee: 0, total: 0 });
  });
  it("feeFor ชั้นค่าโอน", () => {
    expect([feeFor(1), feeFor(4999), feeFor(5000), feeFor(10000), feeFor(30000), feeFor(50000)]).toEqual([3, 3, 5, 10, 30, 50]);
  });
});

describe("บรรทัดโอน: ค่าโอนตัดบางส่วนไม่นับเป็นยอดจ่ายบิล", () => {
  it("ตัด 1,500 + ค่าโอน 3 → บิลจ่ายแล้ว 1,500", () => {
    expect(lineBillCreditRmb({ paid_rmb: 1503, transfer_fee_rmb: 3 })).toBe(1500);
  });
  it("บรรทัดเก่า (ไม่มี transfer_fee_rmb) → นับเต็ม", () => {
    expect(lineBillCreditRmb({ paid_rmb: 5283 })).toBe(5283);
  });
  it("ค่าโอนในใบสรุป: บรรทัดตัดบางส่วนใช้ของบรรทัด · ไม่งั้นใช้ของบิล", () => {
    expect(lineFeeRmb({ paid_rmb: 1503, transfer_fee_rmb: 3 }, 5)).toBe(3);
    expect(lineFeeRmb({ paid_rmb: 8395 }, 5)).toBe(5);
  });
});
