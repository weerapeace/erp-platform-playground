import { describe, expect, it } from "vitest";
import {
  bangkokToday, billAmountMismatch, billFileKey, billYearSummary, findDuplicateBills, fmtBillMonth, missingBillMonths, windowMonths,
} from "@/lib/subscription-bills";

describe("บิล App Subscription", () => {
  it("วันนี้ตามเวลาไทย (ต้นเดือนตอนเช้ามืด UTC ยังเป็นเดือนเก่า)", () => {
    expect(bangkokToday(new Date("2026-11-30T18:30:00Z"))).toEqual({ y: 2026, m: 12, d: 1 });
  });

  it("หน้าต่างเดือนข้ามปีได้", () => {
    expect(windowMonths({ y: 2027, m: 1, d: 5 })).toEqual(["2027-01", "2026-12", "2026-11"]);
  });

  it("เดือนที่ขาด: เดือนนี้นับเมื่อเลยวันตัดบัตร · มีบิล/ข้ามแล้วไม่นับ", () => {
    const today = { y: 2026, m: 12, d: 1 };
    // ตัดวันที่ 8 → ธ.ค. ยังไม่ถึงรอบ · พ.ย. ขาด · ต.ค. มีแล้ว
    expect(missingBillMonths("2026-06-08", ["2026-10"], [], today)).toEqual(["2026-11"]);
    // ตัดวันที่ 1 → ธ.ค. ถึงรอบแล้ว
    expect(missingBillMonths("2026-07-01", ["2026-10"], ["2026-11"], today)).toEqual(["2026-12"]);
    // ไม่มีวันตัดบัตร → ไม่นับเดือนปัจจุบัน
    expect(missingBillMonths(null, [], [], today)).toEqual(["2026-11", "2026-10"]);
  });

  it("บิลซ้ำ: ชื่อไฟล์เดียวกันหลังตัด (1) / นามสกุล / ตัวพิมพ์", () => {
    expect(billFileKey("G175726594_85e (1).PDF")).toBe("g175726594_85e");
    const dup = findDuplicateBills([
      { id: "a", month: "2026-08", file_name: "G175726594_85e.pdf" },
      { id: "b", month: "2026-07", file_name: "G175726594_85e (1).pdf" },
      { id: "c", month: "2026-06", file_name: "G162883717_255.pdf" },
    ]);
    expect(dup.get("a")).toBe("2026-07");
    expect(dup.get("b")).toBe("2026-08");
    expect(dup.has("c")).toBe(false);
  });

  it("ชื่อกลาง ๆ (Adobe: invoice (91).pdf) ไม่นับว่าซ้ำกัน", () => {
    expect(billFileKey("invoice (91).pdf")).toBe("invoice (91)");
    const dup = findDuplicateBills([
      { id: "a", month: "2026-10", file_name: "invoice (91).pdf" },
      { id: "b", month: "2026-09", file_name: "invoice (89).pdf" },
      { id: "c", month: "2026-08", file_name: "invoice (91).pdf" },
    ]);
    expect(dup.has("b")).toBe(false);
    expect(dup.get("a")).toBe("2026-08"); // ชื่อเดียวกันเป๊ะ = ซ้ำจริง
  });

  it("ยอดไม่ตรงราคา: เทียบเฉพาะสกุลเดียวกัน · สกุลว่าง = สกุลของรายการ", () => {
    const sub = { cost: 100, currency: "USD" as const };
    expect(billAmountMismatch({ amount: 20, currency: "USD" }, sub)).toBe(true);
    expect(billAmountMismatch({ amount: 100, currency: "" }, sub)).toBe(false);
    expect(billAmountMismatch({ amount: 3200, currency: "THB" }, sub)).toBe(false);
    expect(billAmountMismatch({ amount: null, currency: "USD" }, sub)).toBe(false);
  });

  it("สรุปยอดรายปี: นับบิลซ้ำครั้งเดียว · แปลงบาท · บิลไม่มียอดนับแยก", () => {
    const s = billYearSummary([
      { id: "1", month: "2026-10", file_name: "a.pdf", amount: 9.45, currency: "USD" },
      { id: "2", month: "2026-09", file_name: "b.pdf", amount: 9.45, currency: "" },
      { id: "3", month: "2026-08", file_name: "inv-0003.pdf", amount: 9.45, currency: "USD" },
      { id: "4", month: "2026-07", file_name: "inv-0003 (1).pdf", amount: 9.45, currency: "USD" },
      { id: "5", month: "2026-06", file_name: "d.png", amount: null, currency: null },
      { id: "6", month: "2025-12", file_name: "e.pdf", amount: 9.45, currency: "USD" },
    ], { currency: "USD" }, 2026, { exchange_rate: 32, eur_rate: 39 });
    expect(s.count).toBe(5);
    expect(s.totals).toEqual([{ currency: "USD", amount: 28.35 }]);
    expect(s.thb).toBe(907);
    expect(s.missingAmount).toBe(1);
  });

  it("ชื่อเดือนไทย", () => {
    expect(fmtBillMonth("2026-11")).toBe("พ.ย. 2569");
    expect(fmtBillMonth("2026-11", true)).toBe("พ.ย. 69");
  });
});
