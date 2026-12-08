import { describe, expect, it } from "vitest";
import { computeDueDate, formatCreditTerm, parseCreditTerm, salesCreditTermOf, stringifyCreditTerm } from "@/lib/credit-term";

describe("credit-term — เครดิตฝั่งขายของลูกค้า (ใบวางบิล)", () => {
  it("ใช้ช่องใหม่ sales_credit_term ก่อน · ว่าง → แปลงจำนวนวันแบบเก่า · ไม่มีทั้งคู่ = null", () => {
    expect(salesCreditTermOf({ sales_credit_term: "days:45", payment_terms_days: 30 })).toBe("days:45");
    expect(salesCreditTermOf({ sales_credit_term: null, payment_terms_days: 30 })).toBe("days:30");
    expect(salesCreditTermOf({ sales_credit_term: "ขยะ", payment_terms_days: 0 })).toBeNull();
    expect(salesCreditTermOf(null)).toBeNull();
  });
  it("วันครบกำหนดนับจากวันที่วางบิล", () => {
    expect(computeDueDate("2026-11-03", "days:45")).toBe("2026-12-18");
    expect(computeDueDate("2026-11-03", "eom")).toBe("2026-11-30");
    expect(computeDueDate("2026-11-03", null)).toBeNull();
    expect(formatCreditTerm("days:45")).toBe("45 วัน");
  });
});

describe("credit-term — ตัวเลข X กำหนดเอง (หน้าตั้งเครดิต 2026-11-04)", () => {
  it("ทุกวันที่ X (เดือนที่สั่ง): ยังไม่เลยวัน = เดือนนี้ · เลยแล้ว = เดือนถัดไป · X เกินวันของเดือน = วันสุดท้าย", () => {
    expect(computeDueDate("2026-11-10", "monthday:25")).toBe("2026-11-25");
    expect(computeDueDate("2026-11-25", "monthday:25")).toBe("2026-11-25");
    expect(computeDueDate("2026-11-28", "monthday:25")).toBe("2026-12-25");
    expect(computeDueDate("2027-02-10", "monthday:31")).toBe("2027-02-28");
    expect(computeDueDate("2026-12-28", "monthday:20")).toBe("2027-01-20");
  });
  it("วันที่ X เดือนถัดไป: เดือนถัดไปเสมอ ไม่สนวันสั่ง", () => {
    expect(computeDueDate("2026-11-01", "monthday_next:25")).toBe("2026-12-25");
    expect(computeDueDate("2026-11-28", "monthday_next:25")).toBe("2026-12-25");
    expect(computeDueDate("2027-01-31", "monthday_next:30")).toBe("2027-02-28");
  });
  it("X วัน ใส่เองได้ เช่น 21 / 90", () => {
    expect(computeDueDate("2026-11-04", "days:21")).toBe("2026-11-25");
    expect(computeDueDate("2026-11-04", "days:90")).toBe("2027-02-02");
  });
  it("ชื่อที่โชว์ตรงกับตัวเลือกในช่องกรอก", () => {
    expect(formatCreditTerm("monthday:12")).toBe("ทุกวันที่ 12 (เดือนที่สั่ง)");
    expect(formatCreditTerm("monthday_next:7")).toBe("วันที่ 7 เดือนถัดไป");
    expect(formatCreditTerm("eom")).toBe("สิ้นเดือน (เดือนที่สั่ง)");
    expect(formatCreditTerm("days:21")).toBe("21 วัน");
  });
});

describe("credit-term — กติกา 6 ชนิด + เลื่อนเดือน (สเปกการเงิน ข้อ 4 · ตัวอย่าง 5/10/28 ธ.ค. 69)", () => {
  const due = (term: string) => ["2026-12-05", "2026-12-10", "2026-12-28"].map((d) => computeDueDate(d, term));
  it("now ต้องชำระเลย = วันที่ส่ง", () => {
    expect(due("immediate")).toEqual(["2026-12-05", "2026-12-10", "2026-12-28"]);
  });
  it("days กี่วัน = ส่ง + n วัน", () => {
    expect(due("days:30")).toEqual(["2027-01-04", "2027-01-09", "2027-01-27"]);
  });
  it("mon กี่เดือน วันที่เดียวกัน (สั่งวันที่ 5 → วันที่ 5 เดือนถัดไป · ไม่มีวันนั้นใช้วันสุดท้าย)", () => {
    expect(due("months:1")).toEqual(["2027-01-05", "2027-01-10", "2027-01-28"]);
    expect(computeDueDate("2027-01-31", "months:1")).toBe("2027-02-28");
    expect(computeDueDate("2026-12-05", "months:2")).toBe("2027-02-05");
  });
  it("dom ทุกวันที่ X: ส่งหลังวัน X → เดือนถัดไป · เลื่อน +1/+2", () => {
    expect(due("monthday:7")).toEqual(["2026-12-07", "2027-01-07", "2027-01-07"]);
    expect(due("monthday:7:1")).toEqual(["2027-01-07", "2027-02-07", "2027-02-07"]);
    expect(due("monthday:7:2")).toEqual(["2027-02-07", "2027-03-07", "2027-03-07"]);
    expect(computeDueDate("2027-01-20", "monthday:31:0")).toBe("2027-01-31");
    expect(computeDueDate("2027-01-20", "monthday:31:1")).toBe("2027-02-28");
  });
  it("pool รวบยอดจ่ายวันที่ X: ทั้งเดือนจ่ายวันเดียวกัน (+เลื่อน)", () => {
    expect(due("pool:25")).toEqual(["2026-12-25", "2026-12-25", "2026-12-25"]);
    expect(due("pool:25:1")).toEqual(["2027-01-25", "2027-01-25", "2027-01-25"]);
    expect(computeDueDate("2027-01-10", "pool:30:1")).toBe("2027-02-28");
  });
  it("eom สิ้นเดือน (+เลื่อน)", () => {
    expect(due("eom")).toEqual(["2026-12-31", "2026-12-31", "2026-12-31"]);
    expect(due("eom:1")).toEqual(["2027-01-31", "2027-01-31", "2027-01-31"]);
    expect(due("eom:2")).toEqual(["2027-02-28", "2027-02-28", "2027-02-28"]);
  });
  it("ค่าเก่าในฐานข้อมูลอ่านได้เหมือนเดิม · ค่าผิดรูปแบบ = null", () => {
    expect(computeDueDate("2026-11-28", "monthday_next:25")).toBe("2026-12-25");
    expect(parseCreditTerm("monthday:7:3")).toBeNull();
    expect(parseCreditTerm("pool:0")).toBeNull();
    expect(parseCreditTerm("eom:x")).toBeNull();
  });
  it("แปลงกลับเป็นข้อความ + ชื่อที่โชว์", () => {
    for (const s of ["immediate", "days:30", "months:2", "monthday:7", "monthday:7:2", "pool:25", "pool:25:1", "eom", "eom:1", "monthday_next:5"]) {
      expect(stringifyCreditTerm(parseCreditTerm(s)!)).toBe(s);
    }
    expect(formatCreditTerm("pool:25:1")).toBe("รวบยอดจ่ายวันที่ 25 +1 เดือน");
    expect(formatCreditTerm("eom:2")).toBe("สิ้นเดือน +2 เดือน");
    expect(formatCreditTerm("monthday:7:1")).toBe("ทุกวันที่ 7 +1 เดือน");
  });
});
