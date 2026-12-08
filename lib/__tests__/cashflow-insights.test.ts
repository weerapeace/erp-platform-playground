import { describe, expect, it } from "vitest";
import { buildDailySeries, type CashflowEvent } from "@/lib/cashflow";
import { bridgeSteps, cashflowTrust, payableAging, shiftIncoming, splitMustMovable, topParties, totalsBySource } from "@/lib/cashflow-insights";

let n = 0;
const ev = (p: Partial<CashflowEvent>): CashflowEvent => ({
  id: `e${n++}`, date: "2026-12-10", direction: "out", source: "purchase_order", certainty: "expected",
  ref: "X", party: "ร้าน A", amount: 100, dateConfident: true, ...p,
});

describe("shiftIncoming", () => {
  it("เลื่อนเฉพาะเงินเข้า เงินออกอยู่ที่เดิม", () => {
    const evs = [ev({ direction: "in", date: "2026-12-30" }), ev({ direction: "out", date: "2026-12-30" })];
    const s = shiftIncoming(evs, 15);
    expect(s[0].date).toBe("2027-01-14");
    expect(s[1].date).toBe("2026-12-30");
    expect(shiftIncoming(evs, 0)).toBe(evs);
  });
});

describe("cashflowTrust", () => {
  it("เปอร์เซ็นต์ตามยอดเงิน รวมได้ 100", () => {
    const t = cashflowTrust([ev({ certainty: "actual", amount: 1 }), ev({ certainty: "expected", amount: 1 }), ev({ certainty: "estimate", amount: 1 })]);
    expect(t.pct.actual + t.pct.expected + t.pct.estimate).toBe(100);
    expect(t.total).toBe(3);
  });
  it("ไม่มีข้อมูล = 0 ทั้งหมด", () => {
    expect(cashflowTrust([]).pct).toEqual({ actual: 0, expected: 0, estimate: 0 });
  });
});

describe("splitMustMovable / totalsBySource", () => {
  const evs = [
    ev({ source: "purchase_order", amount: 300 }),
    ev({ source: "china", amount: 50 }),
    ev({ source: "loan", amount: 200 }),
    ev({ source: "payroll", amount: 500 }),
    ev({ source: "sales_order", direction: "in", amount: 999 }),
  ];
  it("PO/บิลจีน = เลื่อนได้ · เงินกู้/เงินเดือน = ต้องจ่ายแน่ · ไม่นับเงินเข้า", () => {
    expect(splitMustMovable(evs)).toEqual({ must: 700, movable: 350 });
  });
  it("เรียงใหญ่ไปเล็ก", () => {
    expect(totalsBySource(evs).map((t) => t.source)).toEqual(["payroll", "purchase_order", "loan", "china"]);
  });
});

describe("payableAging", () => {
  it("แบ่งตามจำนวนวันที่เลยกำหนด", () => {
    const today = "2026-12-08";
    const rows = payableAging([
      ev({ date: "2026-12-08", amount: 1 }),   // วันนี้ = ยังไม่เลย
      ev({ date: "2026-12-07", amount: 2 }),   // 1 วัน
      ev({ date: "2026-10-09", amount: 4 }),   // 60 วัน
      ev({ date: "2026-09-09", amount: 8 }),   // 90 วัน
      ev({ date: "2026-09-08", amount: 16 }),  // 91 วัน
    ], today);
    expect(rows.map((r) => r.amount)).toEqual([1, 2, 4, 8, 16]);
  });
});

describe("topParties", () => {
  it("รวมตามชื่อ เรียงใหญ่ไปเล็ก ตัดตามจำนวน", () => {
    const rows = topParties([ev({ party: "A", amount: 1 }), ev({ party: "B", amount: 5 }), ev({ party: "A", amount: 9, date: "2026-11-01" })], 1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ party: "A", amount: 10, count: 2, oldest: "2026-11-01" });
  });
});

describe("bridgeSteps", () => {
  it("เงินต้นช่วง + รับ − จ่าย = ปลายช่วง (ตรงกับเส้นคงเหลือ)", () => {
    const series = buildDailySeries([
      ev({ direction: "in", source: "sales_order", amount: 1000, date: "2026-12-10" }),
      ev({ source: "payroll", amount: 300, date: "2026-12-12" }),
      ev({ source: "purchase_order", amount: 200, date: "2026-12-15" }),
    ], 500, "2026-12-08", "2026-12-31");
    const steps = bridgeSteps(series);
    const sum = steps.filter((s) => s.kind !== "end").reduce((a, s) => a + s.amount, 0);
    expect(steps[steps.length - 1].amount).toBe(sum);
    expect(steps.find((s) => s.source === "purchase_order")?.movable).toBe(true);
  });
});
