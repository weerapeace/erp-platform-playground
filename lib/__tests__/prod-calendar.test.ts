import { describe, it, expect } from "vitest";
import { buildProdEvents, countByDay, monthCells, eventKind, CAL_KINDS } from "@/lib/prod-calendar";

const today = "2026-12-10";
describe("prod-calendar", () => {
  const ev = buildProdEvents({
    today,
    orders: [{ id: "o1", order_no: "SO1", status: "confirmed", customer_name: "A", due_date: "2026-12-20" }, { id: "o2", order_no: "SO2", status: "draft", due_date: "2026-12-01" }],
    lines: [{ id: "l1", order_id: "o1", sku: "S1", qty: 5, due_date: null }, { id: "l2", order_id: "o1", sku: "S2", qty: 5, due_date: "2026-12-05" }, { id: "l3", order_id: "o2", sku: "S3", qty: 1 }],
    shippedByLine: new Map([["l1", 0]]),
    mos: [{ id: "m1", mo_no: "MO1", status: "draft", internal_due_date: null, due_date: "2026-12-15", qty: 3 }, { id: "m2", mo_no: "MO2", status: "done" }, { id: "m3", mo_no: "MO3", status: "draft" }],
    wos: [{ id: "w1", wo_no: "WO1", status: "dispatched", due_date: "2026-12-01" }, { id: "w2", status: "received" }],
  });
  it("เลือกเฉพาะงานเปิด + วันตกทอดถูก", () => {
    expect(ev.map((e) => e.key).sort()).toEqual(["mo:m1", "mo:m3", "so:l1", "so:l2", "wo:w1"]);
    expect(ev.find((e) => e.key === "so:l1")!.date).toBe("2026-12-20");
    expect(ev.find((e) => e.key === "so:l1")!.own_date).toBeNull();
    expect(ev.find((e) => e.key === "mo:m1")!.date).toBe("2026-12-15");
    expect(ev.find((e) => e.key === "mo:m3")!.date).toBeNull();
  });
  it("เลยกำหนด = วันผ่านแล้ว", () => {
    expect(eventKind(ev.find((e) => e.key === "wo:w1")!)).toBe("overdue");
    expect(eventKind(ev.find((e) => e.key === "so:l2")!)).toBe("overdue");
    expect(eventKind(ev.find((e) => e.key === "mo:m1")!)).toBe("mo");
  });
  it("นับต่อวัน + กรองชนิด", () => {
    const all = countByDay(ev, new Set(CAL_KINDS));
    expect(all.get("2026-12-01")).toMatchObject({ n: 1, overdue: true });
    expect(countByDay(ev, new Set(["mo"])).size).toBe(1);
  });
  it("ตารางเดือนเริ่มจันทร์ 42 ช่อง", () => {
    const c = monthCells("2026-12", 1);
    expect(c).toHaveLength(42);
    expect(c[0]).toBe("2026-11-30");
    expect(c).toContain("2026-12-31");
  });
});
