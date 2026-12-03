import { describe, expect, it } from "vitest";
import {
  addMonths, bangkokMonth, cartTotal, cleanCartLines, cleanCustomerCode, customerCanEdit, customerCanRestore, isNewItem,
  monthChoices, monthEnd, monthLabel, parseCodePaste, parseWantDate, parseWantMonth, sortCatalog, stepQty, typedQty,
} from "@/lib/customer-portal/order-rules";
import { findForbiddenKey } from "@/lib/customer-portal";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";

describe("พอร์ทัลสั่งของ — เดือน", () => {
  it("เดือนไทย: 30 พ.ย. 23:00 UTC = 1 ธ.ค. เวลาไทย", () => {
    expect(bangkokMonth(new Date("2026-11-30T18:00:00Z"))).toBe("2026-12");
    expect(bangkokMonth(new Date("2026-11-30T16:00:00Z"))).toBe("2026-11");
  });
  it("เลือกได้เดือนนี้ + 5 เดือน ข้ามปีได้", () => {
    expect(monthChoices(new Date("2026-12-03T03:00:00Z"))).toEqual(["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]);
    expect(addMonths("2026-11", 14)).toBe("2028-01");
  });
  it("ตรวจเดือน: นอกช่วง = null · เดือนเดิมของใบยังใช้ได้", () => {
    const now = new Date("2026-12-03T03:00:00Z");
    expect(parseWantMonth("2027-01", now)).toBe("2027-01");
    expect(parseWantMonth("2026-11", now)).toBeNull();
    expect(parseWantMonth("2027-06", now)).toBeNull();
    expect(parseWantMonth("2026-11", now, "2026-11-01")).toBe("2026-11");
    expect(parseWantMonth("junk", now)).toBeNull();
  });
  it("ชื่อเดือน + วันสิ้นเดือน (กุมภา/ปีอธิกสุรทิน)", () => {
    expect(monthLabel("2026-12")).toBe("ธันวาคม 2026");
    expect(monthLabel("2027-02", true)).toBe("ก.พ. 2027");
    expect(monthEnd("2027-02")).toBe("2027-02-28");
    expect(monthEnd("2028-02")).toBe("2028-02-29");
    expect(monthEnd("2026-12")).toBe("2026-12-31");
  });
  it("วันที่ระบุเพิ่ม", () => {
    expect(parseWantDate("")).toBeNull();
    expect(parseWantDate("2026-12-31")).toBe("2026-12-31");
    expect(parseWantDate("2026-02-31")).toBe("bad");
    expect(parseWantDate("31/12/2026")).toBe("bad");
  });
});

describe("พอร์ทัลสั่งของ — จำนวน/ตะกร้า", () => {
  it("+20 / −10 ไม่ติดลบ · พิมพ์เอง", () => {
    expect(stepQty(0, 1)).toBe(20);
    expect(stepQty(20, -1)).toBe(10);
    expect(stepQty(5, -1)).toBe(0);
    expect(typedQty("35")).toBe(35);
    expect(typedQty("-4")).toBe(0);
    expect(typedQty("abc")).toBe(0);
  });
  it("รวม SKU ซ้ำ · ตัด 0/รหัสเสีย · ว่าง = แจ้ง", () => {
    const r = cleanCartLines([{ sku_id: U1, qty: 20 }, { sku_id: U1, qty: 10 }, { sku_id: U2, qty: 0 }, { sku_id: "x", qty: 5 }]);
    expect(r.lines).toEqual([{ sku_id: U1, qty: 30 }]);
    expect(cleanCartLines([]).error).toBeTruthy();
  });
  it("ยอดรวมไม่นับตัวที่ไม่มีราคา", () => {
    expect(cartTotal([{ qty: 12, unit_price: 189 }, { qty: 6, unit_price: null }])).toBe(2268);
  });
});

describe("พอร์ทัลสั่งของ — สิทธิ์ลูกค้า/อื่น ๆ", () => {
  it("แก้/ยกเลิกได้เฉพาะรอยืนยัน · ย้อนได้เฉพาะลูกค้ายกเลิกเอง", () => {
    expect(customerCanEdit("pending")).toBe(true);
    expect(customerCanEdit("confirmed")).toBe(false);
    expect(customerCanRestore({ status: "cancelled", decided_at: null })).toBe(true);
    expect(customerCanRestore({ status: "cancelled", decided_at: "2026-12-01" })).toBe(false);
    expect(customerCanRestore({ status: "rejected", decided_at: null })).toBe(false);
  });
  it("สินค้าใหม่ 30 วัน", () => {
    const now = new Date("2026-12-03T00:00:00Z");
    expect(isNewItem("2026-11-20T00:00:00Z", now)).toBe(true);
    expect(isNewItem("2026-10-01T00:00:00Z", now)).toBe(false);
    expect(isNewItem(null, now)).toBe(false);
  });
  it("รหัสลูกค้า + วางจาก Excel", () => {
    expect(cleanCustomerCode("  C-1001  ")).toBe("C-1001");
    expect(parseCodePaste("SKU\tรหัส\nGG-A\tC-1\nGG-B, C-2\n\nGG-C\t")).toEqual([{ sku: "GG-A", code: "C-1" }, { sku: "GG-B", code: "C-2" }, { sku: "GG-C", code: "" }]);
  });
  it("เรียงตาราง: ราคาว่างไปท้ายเสมอ", () => {
    const rows = [{ code: "B", name: "b", price: null, is_new: false }, { code: "A", name: "a", price: 50, is_new: true }, { code: "C", name: "c", price: 10, is_new: false }];
    expect(sortCatalog(rows, "price", 1).map((r) => r.code)).toEqual(["C", "A", "B"]);
    expect(sortCatalog(rows, "price", -1).map((r) => r.code)).toEqual(["A", "C", "B"]);
    expect(sortCatalog(rows, "new", 1)[0].code).toBe("A");
    expect(sortCatalog(rows, "code", -1).map((r) => r.code)).toEqual(["C", "B", "A"]);
  });
  it("ช่องที่ส่งให้ลูกค้าไม่ชนตัวกันข้อมูลหลุด", () => {
    const sample = {
      ready: true, no_brand: false, months: [{ value: "2026-12", label: "ธันวาคม 2026", short: "ธ.ค. 2026" }], this_month: "2026-12", has_price: true,
      catalog: [{ id: U1, code: "C-1", sku: "GG-A", my_code: "C-1", name: "x", color: null, unit: "ชิ้น", price: 189, image_url: null, is_new: false, brand_id: U2 }],
      orders: [{ id: U1, order_no: "CO-1", status: "pending", status_text: "", want_month: "2026-12", want_month_label: "", want_date: null, note: null, total: 1, reject_reason: null, so_order_no: null, created_at: "", can_edit: true, can_restore: false, lines: [{ sku_id: U1, sku: "GG-A", code: "C-1", name: "x", qty: 1, unit_price: 1 }] }],
      history: [{ order_no: "SO-1", order_date: "2026-11-01", lines: [{ sku_id: U1, code: "C-1", name: "x", qty: 1 }] }],
      undo: { id: U1, month: "2026-12", date: null, note: null, lines: [] }, before: null, after: "C-1",
    };
    expect(findForbiddenKey(sample)).toBeNull();
  });
});
