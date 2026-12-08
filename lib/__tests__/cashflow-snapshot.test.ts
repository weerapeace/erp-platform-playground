import { describe, expect, it } from "vitest";
import { buildSnapshot, mondayOf, planVsActualWeeks, type SnapshotRow } from "@/lib/cashflow-snapshot";
import type { CashflowEvent } from "@/lib/cashflow";

const ev = (id: string, date: string, direction: "in" | "out", amount: number, extra: Partial<CashflowEvent> = {}): CashflowEvent => ({
  id, date, direction, amount, source: direction === "in" ? "sales_order" : "purchase_order", certainty: "expected",
  ref: id, party: "x", dateConfident: true, companyId: null, ...extra,
});

describe("buildSnapshot", () => {
  it("แผนแยกวัน + ก้อนเลยกำหนด + บริษัท", () => {
    const s = buildSnapshot([ev("a", "2026-12-01", "out", 100), ev("b", "2026-12-09", "in", 50, { companyId: "c1" }), ev("c", "2027-06-01", "out", 999)], "2026-12-08", null);
    expect(s.planned.all.overdue).toEqual([0, 100]);
    expect(s.planned.all["2026-12-09"]).toEqual([50, 0]);
    expect(s.planned.c1["2026-12-09"]).toEqual([50, 0]);
    expect(s.planned.all["2027-06-01"]).toBeUndefined();   // เกินช่วงแผน
    expect(s.openKeys.c).toEqual([-999, "none"]);           // แต่ยังอยู่ในชุดค้าง
    expect(s.settled).toBeNull();
  });
  it("ยอดที่หายไป/ลดลง = ปิดไปจริง · ประมาณการไม่นับ · ยอดเพิ่มไม่นับ", () => {
    const prev = buildSnapshot([ev("a", "2026-12-07", "out", 100), ev("b", "2026-12-07", "in", 80), ev("c", "2026-12-09", "out", 30), ev("e", "2026-12-20", "out", 500, { certainty: "estimate" })], "2026-12-07", null).openKeys;
    const s = buildSnapshot([ev("b", "2026-12-07", "in", 20), ev("c", "2026-12-09", "out", 45)], "2026-12-08", prev);
    expect(s.settled?.all).toEqual([60, 100]);
    expect(s.openKeys.e).toBeUndefined();
  });
});

describe("planVsActualWeeks", () => {
  it("แผนจากแถวแรกของสัปดาห์ · จริงจากแถววันถัดไป", () => {
    expect(mondayOf("2026-12-13")).toBe("2026-12-07");
    const rows: SnapshotRow[] = [
      { snap_date: "2026-12-07", prev_snap_date: null, planned: { all: { "2026-12-08": [0, 100], "2026-12-15": [0, 999] } }, settled: null },
      { snap_date: "2026-12-08", prev_snap_date: "2026-12-07", planned: { all: {} }, settled: { all: [10, 70] } },
      { snap_date: "2026-12-14", prev_snap_date: "2026-12-08", planned: { all: {} }, settled: { all: [0, 5] } },
    ];
    const w = planVsActualWeeks(rows, "all", "2026-12-14", 2);
    expect(w[0]).toMatchObject({ weekStart: "2026-12-07", plannedOut: 100, actualOut: 75, actualIn: 10, partial: false });
    expect(w[1]).toMatchObject({ weekStart: "2026-12-14", planAsOf: "2026-12-14", plannedOut: 0, actualOut: null, partial: true });
  });
});
