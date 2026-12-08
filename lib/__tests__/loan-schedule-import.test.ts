import { describe, expect, it } from "vitest";
import { parsePastedTable } from "@/lib/paste-table";
import { checkRows, fillFromTotal, mergeRows, normalizeAiRows, parseScheduleGrid, rowsForSave, summarizeRows } from "@/lib/loan-schedule-import";

describe("loan-schedule-import", () => {
  it("วางจาก Excel มีหัว + เลขงวด + ยอดรวม + แถวรวมท้าย", () => {
    const text = "งวดที่\tวันครบกำหนด\tเงินต้น\tดอกเบี้ย\tรวม\n1\t31/01/2570\t10,000.00\t2,500.50\t12,500.50\n2\t28/02/2570\t10,100\t2,400\t12,500\nรวม\t\t20100\t4900.5\t25000.5";
    const { rows, bad } = parseScheduleGrid(parsePastedTable(text));
    expect(rows).toHaveLength(2);
    expect(bad).toBe(1);
    expect(rows[0]).toEqual({ due_date: "2027-01-31", principal: 10000, interest: 2500.5, total: 12500.5, paid_hint: false });
  });

  it("ไม่มีคอลัมน์เลขงวด", () => {
    const { rows } = parseScheduleGrid([["2026-12-09", "50000", "14444.55"]]);
    expect(rows[0].due_date).toBe("2026-12-09");
    expect(rows[0].interest).toBe(14444.55);
  });

  it("ผล AI: เรียงตามเลขงวด แปลง พ.ศ. ข้ามแถวว่าง", () => {
    const rows = normalizeAiRows([
      { no: 2, due_date: "9 ก.พ. 2570", principal: "50,500", interest: 13944, total: 64444, paid: false },
      { no: 1, due_date: "09/01/2570", principal: 50000, interest: 14444.55, total: 64444.55, paid: "จ่ายแล้ว" },
      { no: null, due_date: "", principal: 0, interest: 0, total: 0 },
    ]);
    expect(rows.map((r) => r.due_date)).toEqual(["2027-01-09", "2027-02-09"]);
    expect(rows[0].paid_hint).toBe(true);
    expect(rows[1].principal).toBe(50500);
  });

  it("ธงแถวน่าสงสัย", () => {
    const flags = checkRows([
      { due_date: "2027-01-09", principal: 100, interest: 10, total: 110, paid_hint: false },
      { due_date: "2027-01-01", principal: 100, interest: 10, total: 200, paid_hint: false },
      { due_date: "", principal: 0, interest: 0, total: 0, paid_hint: false },
    ]);
    expect(flags[0]).toEqual([]);
    expect(flags[1]).toEqual(["total_mismatch", "date_order"]);
    expect(flags[2]).toEqual(["no_date", "zero"]);
  });

  it("เติมเงินต้น/ดอกจากยอดรวม", () => {
    expect(fillFromTotal({ due_date: "x", principal: 0, interest: 2500, total: 12500, paid_hint: false }).principal).toBe(10000);
    expect(fillFromTotal({ due_date: "x", principal: 10000, interest: 0, total: 12500, paid_hint: false }).interest).toBe(2500);
  });

  it("ต่อหลายรูป ตัดแถวซ้ำ", () => {
    const a = { due_date: "2027-01-09", principal: 1, interest: 1, total: 2, paid_hint: false };
    const b = { due_date: "2027-02-09", principal: 1, interest: 1, total: 2, paid_hint: false };
    expect(mergeRows([[a, b], [b]])).toHaveLength(2);
  });

  it("สรุป + พร้อมบันทึกเมื่อทุกแถวมีวันที่", () => {
    const rows = [{ due_date: "2027-01-09", principal: 100, interest: 10, total: 0, paid_hint: true }];
    expect(summarizeRows(rows)).toMatchObject({ count: 1, principal: 100, interest: 10, flagged: 0, paidHint: 1 });
    expect(rowsForSave(rows)).toEqual([{ due_date: "2027-01-09", principal_due: 100, interest_due: 10 }]);
    expect(rowsForSave([{ ...rows[0], due_date: "" }])).toBeNull();
  });
});
