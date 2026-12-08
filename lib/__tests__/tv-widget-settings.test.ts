import { describe, expect, it } from "vitest";
import {
  chartCounts, cleanLayout, goalKeysOf, goalPaceFrac, goalState, goalTargetFor, goalValue, kpiValue, rowsFor, sortRowsBy,
  type TvWidget,
} from "@/lib/tv-dashboard";
import type { DeptSummary, StatusCard, StatusRow } from "@/lib/dept-status";

const row = (p: Partial<StatusRow>): StatusRow => ({
  id: p.id ?? Math.random().toString(36), code: p.code ?? null, title: p.title ?? "x", owner: null, status: p.status ?? p.statusKey ?? "s",
  statusKey: p.statusKey ?? "s", tone: p.tone ?? "info", due: null, daysOverdue: p.daysOverdue ?? null, progress: p.progress ?? null, href: "/", brand: p.brand ?? null, qty: p.qty ?? null,
});
const card: StatusCard = {
  key: "/mo", label: "MO", href: "/mo", section: null, hasData: true,
  counts: [{ key: "a", label: "รอตัด", n: 5, tone: "info" }, { key: "b", label: "กำลังเย็บ", n: 3, tone: "warning" }, { key: "c", label: "QC", n: 0, tone: "success" }],
  rows: [
    row({ id: "1", code: "MO-3", statusKey: "a", brand: "X", daysOverdue: 2, progress: 50, qty: 10 }),
    row({ id: "2", code: "MO-1", statusKey: "b", brand: "Y", daysOverdue: 5, progress: 20, qty: 30 }),
    row({ id: "3", code: "MO-2", statusKey: "a", brand: "Y", daysOverdue: -1, progress: 80, qty: 5 }),
  ],
  totalRows: 8, overdue: 2, noDue: 0,
};
const summary = { cards: [card], totals: { withData: 1, open: 8, overdue: 2, noDue: 0 } } as unknown as DeptSummary;
const W = (p: Partial<TvWidget>): TvWidget => ({ id: "w", type: "kpi", x: 0, y: 0, w: 3, h: 3, card: "/mo", ...p });

describe("กล่องตาราง: กรองหลายสถานะ/แบรนด์ + เรียง", () => {
  it("กรองหลายสถานะ", () => expect(rowsFor(card, { statuses: ["a"] }).map((r) => r.id)).toEqual(["1", "3"]));
  it("กรองหลายแบรนด์", () => expect(rowsFor(card, { brands: ["Y"] }).map((r) => r.id)).toEqual(["2", "3"]));
  it("แบบเก่า (status/brand ตัวเดียว) ยังใช้ได้", () => expect(rowsFor(card, { status: "b", brand: "Y" }).map((r) => r.id)).toEqual(["2"]));
  it("เรียงค่าเริ่ม = เลยกำหนดนานสุดก่อน", () => expect(sortRowsBy(card.rows, undefined).map((r) => r.id)).toEqual(["2", "1", "3"]));
  it("เรียงตามรหัส (ตัวเลขเรียงถูก)", () => expect(sortRowsBy(card.rows, "code").map((r) => r.code)).toEqual(["MO-1", "MO-2", "MO-3"]));
  it("เรียงคืบหน้าน้อยสุด / จำนวนมากสุด", () => {
    expect(sortRowsBy(card.rows, "progress").map((r) => r.id)).toEqual(["2", "1", "3"]);
    expect(sortRowsBy(card.rows, "qty").map((r) => r.id)).toEqual(["2", "1", "3"]);
  });
});

describe("ตัวเลข/กราฟ: เลือกสถานะที่นับ", () => {
  it("นับหลายสถานะรวมกันจากตัวเลขการ์ด", () => expect(kpiValue(summary, W({ metric: "status", statuses: ["a", "b"] }))).toBe(8));
  it("งานที่ยังเปิด เฉพาะสถานะที่เลือก", () => expect(kpiValue(summary, W({ metric: "open", statuses: ["b"] }))).toBe(3));
  it("เลยกำหนด เฉพาะสถานะที่เลือก (นับจากแถว)", () => expect(kpiValue(summary, W({ metric: "overdue", statuses: ["a"] }))).toBe(1));
  it("ไม่เลือก = เหมือนเดิม", () => expect(kpiValue(summary, W({ metric: "open" }))).toBe(8));
  it("กราฟโชว์เฉพาะสถานะที่เลือก", () => expect(chartCounts(card, { statuses: ["b", "c"] }).map((c) => c.key)).toEqual(["b"]));
  it("กราฟกรองแบรนด์ = นับจากแถว", () => expect(chartCounts(card, { brands: ["Y"] }).map((c) => [c.key, c.n])).toEqual([["a", 1], ["b", 1]]));
});

describe("กล่องเป้า", () => {
  // 2026-12-08 = วันอังคาร · 12:30 เวลาไทย
  const noon = new Date("2026-12-08T05:30:00Z");
  it("แบบเก่า: ตัวเดียว · เปิดใบสั่งผลิตนับเป็นใบ", () => {
    expect(goalKeysOf({ goalSource: "mo_finished" })).toEqual(["mo_finished"]);
    expect(goalKeysOf({ goalSource: "mo_new" })).toEqual(["mo_new_docs"]);
  });
  it("หลายยอดรวมกัน + นับเป็นใบ", () => {
    const w = W({ type: "goal", goalSources: ["mo_finished", "qc_in"], goalUnit: "docs" });
    expect(goalValue({ mo_finished: 100, mo_finished_docs: 4, qc_in_docs: 3 }, w)).toBe(7);
  });
  it("ยังไม่มีข้อมูล = null", () => expect(goalValue({}, W({ type: "goal" }))).toBeNull());
  it("เป้าแยกวัน (อังคาร = index 2)", () => {
    expect(goalTargetFor({ goalByDow: [0, 100, 200, 100, 100, 100, 0] }, noon)).toBe(200);
    expect(goalTargetFor({ goalTarget: 50 }, noon)).toBe(50);
  });
  it("ช่วงเวลาทำงาน 08:00-17:00 → 12:30 = 50%", () => {
    expect(goalPaceFrac({}, noon)).toBeCloseTo(0.5, 2);
    expect(goalPaceFrac({ goalFrom: "13:00", goalTo: "17:00" }, noon)).toBe(0);
  });
  it("ช้ากว่าแผนเกิน % → behind", () => {
    const w = W({ type: "goal", goalTarget: 100, goalBehindPct: 20 });
    expect(goalState({ mo_finished: 20 }, w, noon).behind).toBe(true);   // ควรได้ 50 ได้ 20 = ช้า 30%
    expect(goalState({ mo_finished: 40 }, w, noon).behind).toBe(false);  // ช้า 10%
    expect(goalState({ mo_finished: 120 }, w, noon).done).toBe(true);
  });
  it("วันหยุด (เป้า 0) ไม่เตือน", () => {
    const s = goalState({ mo_finished: 0 }, W({ type: "goal", goalByDow: [0, 0, 0, 0, 0, 0, 0], goalBehindPct: 10 }), noon);
    expect(s.holiday).toBe(true);
    expect(s.behind).toBe(false);
  });
});

describe("cleanLayout เก็บค่าตั้งใหม่", () => {
  it("เก็บค่าที่ถูก ทิ้งค่าแปลก", () => {
    const [w] = cleanLayout({ widgets: [{
      id: "a", type: "list", x: 0, y: 0, w: 6, h: 5,
      cols: ["code", "owner", "bogus", "code"], statuses: ["a", 1, ""], brands: ["X"], sort: "qty", font: "l",
      goalByDow: [1, 2, 3], goalFrom: "8:00", goalTo: "17:30", goalStyle: "ring", goalPace: false, goalBehindPct: 500,
    }] }).widgets;
    expect(w.cols).toEqual(["code", "owner"]);
    expect(w.statuses).toEqual(["a"]);
    expect(w.brands).toEqual(["X"]);
    expect(w.sort).toBe("qty");
    expect(w.font).toBe("l");
    expect(w.goalByDow).toBeUndefined();
    expect(w.goalFrom).toBeUndefined();
    expect(w.goalTo).toBe("17:30");
    expect(w.goalStyle).toBe("ring");
    expect(w.goalPace).toBe(false);
    expect(w.goalBehindPct).toBe(100);
  });
});
