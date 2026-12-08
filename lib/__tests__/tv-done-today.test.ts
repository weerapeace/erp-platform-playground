import { describe, expect, it } from "vitest";
import { bkkDayStart, doneForDept, summarizeDone, type TvDoneEvent } from "@/lib/tv-done-today";

const E = (o: Partial<TvDoneEvent>): TvDoneEvent => ({
  id: Math.random().toString(36), dept: "production", team: null, people: [], code: null, title: "x", sku: null, qty: null,
  at: "2026-12-08T03:00:00.000Z", image: null, ...o,
});

describe("bkkDayStart (เวลาไทย UTC+7)", () => {
  it("ตี 1 ไทย (= 18:00 UTC เมื่อวาน) ยังเป็นวันนี้ของไทย", () => {
    expect(bkkDayStart(new Date("2026-12-07T18:00:00Z"))).toEqual({ day: "2026-12-08", startIso: "2026-12-07T17:00:00.000Z" });
  });
  it("23:59 ไทย ยังไม่ข้ามวัน", () => {
    expect(bkkDayStart(new Date("2026-12-08T16:59:00Z")).day).toBe("2026-12-08");
  });
  it("วันสุดท้ายของเดือนไม่ร่น", () => {
    expect(bkkDayStart(new Date("2026-11-30T20:00:00Z")).day).toBe("2026-12-01");
  });
});

describe("summarizeDone", () => {
  const events = [
    E({ dept: "production", people: ["สมชาย"], qty: 50, at: "2026-12-08T02:00:00Z" }),
    E({ dept: "production", people: ["สมชาย"], qty: 20, at: "2026-12-08T05:00:00Z" }),
    E({ dept: "production", people: ["มาลี"], qty: 100, at: "2026-12-08T04:00:00Z" }),
    E({ dept: "production-wip", people: ["Mint", "NUT"], at: "2026-12-08T06:00:00Z" }),
  ];
  const s = summarizeDone(events, "2026-12-08");
  it("ยอดต่อแผนก", () => {
    expect(s.byDept.find((d) => d.dept === "production")).toEqual({ dept: "production", docs: 3, qty: 170 });
    expect(s.byDept.find((d) => d.dept === "production-wip")).toEqual({ dept: "production-wip", docs: 1, qty: 0 });
  });
  it("อันดับ: ใบมากสุดก่อน แล้วชิ้นมากกว่า", () => {
    expect(s.leaders[0]).toMatchObject({ name: "สมชาย", docs: 2, qty: 70 });
    expect(s.leaders.map((p) => p.name)).toContain("NUT");
  });
  it("ล่าสุดเรียงเวลาใหม่สุดก่อน + จำกัดจำนวน", () => {
    expect(s.recent[0].dept).toBe("production-wip");
    expect(summarizeDone(events, "d", { recent: 2 }).recent).toHaveLength(2);
  });
  it("ชื่อซ้ำ/ว่างในงานเดียว นับครั้งเดียว", () => {
    const r = summarizeDone([E({ people: ["A", " A ", ""] })], "d");
    expect(r.leaders).toEqual([{ name: "A", docs: 1, qty: 0, depts: ["production"] }]);
  });
  it("แผนกที่ยังไม่มีที่เก็บ = null (ไม่โชว์ 0) · มีที่เก็บแต่ไม่มีงาน = 0", () => {
    expect(doneForDept(s, "sales")).toBeNull();
    expect(doneForDept(summarizeDone([], "d"), "production")).toEqual({ dept: "production", docs: 0, qty: 0 });
  });
});
