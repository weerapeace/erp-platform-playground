import { describe, expect, it } from "vitest";
import { monthRange, shiftMonth, summarizeQcMonth, type QcMonthInput } from "@/lib/qc-monthly-summary";
import { buildQcMonthlyPrint, buildQcWorkerSheets } from "@/lib/qc-monthly-print";

const base = (): QcMonthInput => ({
  month: "2026-11",
  receives: [
    { at: "2026-11-02T03:00:00Z", wo_id: "w1", worker: "A", inspector: "Q1", sku: "S1", sku_name: "Bag", good: 90, bad: 10 },
    { at: "2026-11-02T05:00:00Z", wo_id: "w2", worker: "B", inspector: "Q1", sku: "S2", sku_name: "Tote", good: 50, bad: 0 },
    { at: "2026-11-05T05:00:00Z", wo_id: "w3", worker: "A", inspector: "Q2", sku: "S1", sku_name: "Bag", good: 40, bad: 10 },
  ],
  defects: [
    { at: "2026-11-02T03:00:00Z", worker: "A", sku: "S1", qty: 15, reason: "เย็บเบี้ยว" },
    { at: "2026-11-05T05:00:00Z", worker: "B", sku: "S2", qty: 5, reason: "เปื้อน" },
  ],
  repairs: [
    { at: "2026-11-03T03:00:00Z", sub: "send", qty: 8, good: 0, scrap: 0, repair_by: "R" },
    { at: "2026-11-04T03:00:00Z", sub: "receive", qty: 0, good: 6, scrap: 2, repair_by: "R" },
  ],
  ships: [
    { at: "2026-11-04T03:00:00Z", wo_id: "w1", qty: 90, mode: "sales_wh", worker: "A", sku: "S1", mo_no: "MO-1", due: "2026-11-10" },
    { at: "2026-11-20T03:00:00Z", wo_id: "w2", qty: 50, mode: "sell", worker: "B", sku: "S2", mo_no: "MO-2", due: "2026-11-15" },
  ],
  firstRecvAt: { w1: "2026-11-02T03:00:00Z", w2: "2026-11-02T05:00:00Z" },
  prev: { inspected: 100, bad: 10 },
  trend: [
    { month: "2026-10", worker: "A", inspected: 100, bad: 5 },
    { month: "2026-11", worker: "A", inspected: 150, bad: 20 },
  ],
  staleNow: 3,
});

describe("summarizeQcMonth", () => {
  it("totals, compare last month, workers sorted by defect %", () => {
    const s = summarizeQcMonth(base());
    expect(s.totals).toMatchObject({ inspected: 200, good: 180, bad: 20, pct: 10, prevPct: 10, changePct: 0 });
    expect(s.workers.map((w) => w.name)).toEqual(["A", "B"]);
    expect(s.workers[0]).toMatchObject({ inspected: 150, bad: 20, pct: 13.3 });
  });
  it("reasons with top worker, products, repair, speed, shipping on time", () => {
    const s = summarizeQcMonth(base());
    expect(s.reasons[0]).toEqual({ reason: "เย็บเบี้ยว", qty: 15, topWorker: "A" });
    expect(s.skus.map((x) => x.sku)).toEqual(["S1"]);
    expect(s.repair).toMatchObject({ sent: 8, fixed: 6, scrapped: 2 });
    expect(s.speed.inspectors[0]).toMatchObject({ name: "Q1", pieces: 150, days: 1, perDay: 150 });
    expect(s.speed.avgWaitDays).toBe(10);   // (2 + 17.9) / 2
    expect(s.ship).toMatchObject({ toSalesWh: 90, toSell: 50, withDue: 2, onTime: 1, late: 1, onTimePct: 50 });
    expect(s.ship.lateList[0]).toMatchObject({ mo_no: "MO-2", daysLate: 5 });
  });
  it("daily buckets and 6-month trend", () => {
    const s = summarizeQcMonth(base());
    expect(s.daily).toHaveLength(30);
    expect(s.daily[1]).toEqual({ day: "2026-11-02", good: 140, bad: 10 });
    expect(s.trend.months).toEqual(["2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11"]);
    expect(s.trend.workers[0].pcts.slice(-2)).toEqual([5, 13.3]);
  });
  it("worker filter keeps only that worker", () => {
    const s = summarizeQcMonth(base(), { worker: "B" });
    expect(s.totals.inspected).toBe(50);
    expect(s.reasons.map((r) => r.reason)).toEqual(["เปื้อน"]);
    expect(s.ship.total).toBe(50);
  });
  it("month helpers use Thai time", () => {
    expect(monthRange("2026-11")).toEqual({ start: "2026-10-31T17:00:00.000Z", end: "2026-11-30T17:00:00.000Z" });
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("print builders escape text and make one page per worker", () => {
    const s = summarizeQcMonth({ ...base(), receives: [{ ...base().receives[0], worker: "<b>x</b>" }] });
    const l = (th: string) => th;
    expect(buildQcMonthlyPrint(s, { monthLabel: "พ.ย.", worker: null, printedAt: "1", l })).toContain("&lt;b&gt;x&lt;/b&gt;");
    const html = buildQcWorkerSheets([
      { worker: "A", summary: s, jobs: [], defects: [] },
      { worker: "B", summary: s, jobs: [], defects: [] },
    ], { monthLabel: "พ.ย.", printedAt: "1", l });
    expect(html.match(/class="doc-page"/g)).toHaveLength(2);
  });
});
