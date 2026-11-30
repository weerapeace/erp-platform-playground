import { describe, it, expect } from "vitest";
import { addPosLine, cashChange, cleanOrderLines, dealerUnitPrice, posTotal, stockBadge, validatePosSale, type PosLine } from "@/lib/dealer-portal";

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";

describe("ราคาตัวแทน", () => {
  it("ลดตาม % ของระดับจากราคากลาง", () => expect(dealerUnitPrice(1290, 35)).toBe(838.5));
  it("ราคาพิเศษชนะส่วนลด (แม้ราคากลางว่าง)", () => {
    expect(dealerUnitPrice(1290, 35, 700)).toBe(700);
    expect(dealerUnitPrice(null, 35, 500)).toBe(500);
  });
  it("ไม่มีราคากลางและไม่ตั้งพิเศษ = ขายไม่ได้", () => {
    expect(dealerUnitPrice(0, 10)).toBeNull();
    expect(dealerUnitPrice(null, 10)).toBeNull();
  });
  it("ส่วนลดเพี้ยน (ติดลบ/เกิน) ถูกบีบ", () => {
    expect(dealerUnitPrice(100, -5)).toBe(100);
    expect(dealerUnitPrice(100, 150)).toBe(0.01);
  });
});

describe("ป้ายสต็อก", () => {
  it("ไม่มีข้อมูล ≠ หมด", () => expect(stockBadge(null, 5)).toBe("unknown"));
  it("หมด / เหลือน้อย / พร้อมส่ง", () => {
    expect(stockBadge(0, 5)).toBe("out");
    expect(stockBadge(-3, 5)).toBe("out");
    expect(stockBadge(4, 5)).toBe("low");
    expect(stockBadge(5, 5)).toBe("ok");
  });
});

describe("ล้างตะกร้าตัวแทน", () => {
  it("รวมตัวซ้ำ + ปัดเศษลง", () => {
    expect(cleanOrderLines([{ sku_id: A, qty: 2 }, { sku_id: A, qty: 3.7 }, { sku_id: B, qty: 1 }])).toEqual({ lines: [{ sku_id: A, qty: 5 }, { sku_id: B, qty: 1 }], error: null });
  });
  it("ตะกร้าว่าง / จำนวน 0 / รหัสแปลก = error", () => {
    expect(cleanOrderLines([]).error).toBeTruthy();
    expect(cleanOrderLines([{ sku_id: A, qty: 0 }]).error).toBeTruthy();
    expect(cleanOrderLines([{ sku_id: "x", qty: 1 }]).error).toBeTruthy();
    expect(cleanOrderLines([{ sku_id: A, qty: 10000 }]).error).toBeTruthy();
  });
});

describe("POS", () => {
  const l = (p: Partial<PosLine>): PosLine => ({ sku_id: A, code: "LM-1", name: "กระเป๋า", qty: 1, unit_price: 100, ...p });
  it("ยิงซ้ำ = บวกบรรทัดเดิม", () => {
    const one = addPosLine([], { sku_id: A, code: "LM-1", name: "x", unit_price: 100 });
    expect(addPosLine(one, { sku_id: A, code: "LM-1", name: "x", unit_price: 100 })).toEqual([{ sku_id: A, code: "LM-1", name: "x", unit_price: 100, qty: 2 }]);
  });
  it("ยอดรวม − ส่วนลดท้ายบิล ไม่ติดลบ", () => {
    expect(posTotal([l({ qty: 2, unit_price: 1290 }), l({ sku_id: B, unit_price: 590 })], 170)).toEqual({ gross: 3170, discount: 170, total: 3000, items: 3 });
    expect(posTotal([l({})], 500).total).toBe(0);
  });
  it("เงินทอน", () => {
    expect(cashChange(3360, 3500)).toBe(140);
    expect(cashChange(3360, 3000)).toBeNull();
    expect(cashChange(3360, "")).toBeNull();
  });
  it("ตรวจก่อนปิดบิล", () => {
    const base = { lines: [l({})], payment: "cash", total: 100, received: 100, warehouseId: "w", companyId: "c" };
    expect(validatePosSale(base)).toBeNull();
    expect(validatePosSale({ ...base, received: 50 })).toMatch("ไม่พอ");
    expect(validatePosSale({ ...base, payment: "promptpay", received: undefined })).toBeNull();
    expect(validatePosSale({ ...base, warehouseId: null })).toMatch("คลัง");
    expect(validatePosSale({ ...base, lines: [] })).toMatch("ยังไม่มีสินค้า");
    expect(validatePosSale({ ...base, payment: "bitcoin" })).toMatch("วิธีรับเงิน");
  });
});
