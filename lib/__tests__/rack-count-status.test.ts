import { describe, it, expect } from "vitest";
import { rackCountStatus, rackCountSummary, rackTintOf, type RackCountLine, type RackCountSession } from "../rack-count-status";

const NOW = Date.parse("2026-12-16T10:00:00Z");
const holders = [{ id: "r1", bins: ["A-2F-R1-1-1", "A-2F-R1-1-2"] }, { id: "r2", bins: ["A-2F-R2-1-1"] }];
const ses = (id: string, status: string, created: string, extra: Partial<RackCountSession> = {}): RackCountSession =>
  ({ id, count_no: id.toUpperCase(), status, warehouse_id: "w", created_at: created, ...extra });
const line = (count_id: string, loc: string, qty: number | null, at: string, sys = 5, sku = "S1", by = "somchai@x.com"): RackCountLine =>
  ({ count_id, product_id: sku, product_sku: sku, system_qty: sys, counted_qty: qty, location_code: loc, counted_at: at, counted_by: by });

describe("rackCountStatus", () => {
  it("ไม่เคยนับ = none · ช่องถัดไป = ช่องแรก", () => {
    const m = rackCountStatus({ holders, sessions: [], lines: [], resets: [], now: NOW });
    expect(m.get("r1")).toMatchObject({ state: "none", counted: 0, total: 2, next_bin: "A-2F-R1-1-1" });
  });

  it("นับครบทุกช่อง = done + เวลานับเสร็จ = บันทึกช่องสุดท้าย", () => {
    const m = rackCountStatus({ holders, now: NOW, resets: [], sessions: [ses("c1", "applied", "2026-12-10T00:00:00Z")],
      lines: [line("c1", "A-2F-R1-1-1", 5, "2026-12-12T07:00:00Z"), line("c1", "a-2f-r1-1-2", 0, "2026-12-12T07:20:00Z", 0, "S2")] });
    expect(m.get("r1")).toMatchObject({ state: "done", diff: false, counted: 2, done_at: "2026-12-12T07:20:00Z", counters: ["somchai"] });
    expect(m.get("r1")!.round?.applied).toBe(true);
  });

  it("ช่องที่ข้ามพร้อมเหตุผลนับว่าครบ", () => {
    const m = rackCountStatus({ holders, now: NOW, resets: [],
      sessions: [ses("c1", "counting", "2026-12-10T00:00:00Z", { skipped_locations: [{ code: "A-2F-R1-1-2", reason: "ของสูง", by: null, at: "2026-12-12T08:00:00Z" }] })],
      lines: [line("c1", "A-2F-R1-1-1", 5, "2026-12-12T07:00:00Z")] });
    expect(m.get("r1")).toMatchObject({ state: "done", counted: 1, skipped: 1 });
  });

  it("รอบกำลังนับ นับไม่ครบ = counting + ช่องถัดไปที่ยังไม่นับ + คนที่กำลังนับ (ภายใน 10 นาที)", () => {
    const m = rackCountStatus({ holders, now: NOW, resets: [], sessions: [ses("c1", "counting", "2026-12-10T00:00:00Z")],
      lines: [line("c1", "A-2F-R1-1-1", 5, "2026-12-16T09:55:00Z", 5, "S1", "wichai@x.com")] });
    expect(m.get("r1")).toMatchObject({ state: "counting", counted: 1, next_bin: "A-2F-R1-1-2", busy: { by: "wichai" } });
  });

  it("ต่างจากระบบมาก = done + diff", () => {
    const m = rackCountStatus({ holders, now: NOW, resets: [], sessions: [ses("c1", "applied", "2026-12-10T00:00:00Z")],
      lines: [line("c1", "A-2F-R2-1-1", 50, "2026-12-12T07:00:00Z", 5)] });
    expect(m.get("r2")).toMatchObject({ state: "done", diff: true });
    expect(rackTintOf(m.get("r2")!)).toBe("diff");
  });

  it("เปิดให้นับใหม่ → ผลก่อนหน้าไม่นับ (none) · ย้อนแล้วกลับเป็น done · ประวัติยังอยู่", () => {
    const base = { holders, now: NOW, sessions: [ses("c1", "applied", "2026-12-10T00:00:00Z")], lines: [line("c1", "A-2F-R2-1-1", 5, "2026-12-12T07:00:00Z")] };
    const reset = { id: "x", holder_id: "r2", reopened_at: "2026-12-14T00:00:00Z", reopened_by: "boss", reason: null, undone_at: null };
    const a = rackCountStatus({ ...base, resets: [reset] }).get("r2")!;
    expect(a.state).toBe("none");
    expect(a.reset?.id).toBe("x");
    expect(a.history).toHaveLength(1);
    expect(rackCountStatus({ ...base, resets: [{ ...reset, undone_at: "2026-12-15T00:00:00Z" }] }).get("r2")!.state).toBe("done");
  });

  it("จองไว้ในส่วนนับของรอบใหม่ แต่ยังไม่เริ่ม = counting 0 ช่อง พร้อมชื่อคนนับ", () => {
    const m = rackCountStatus({ holders, now: NOW, resets: [], lines: [line("c1", "A-2F-R2-1-1", 5, "2026-12-01T07:00:00Z")],
      sessions: [ses("c1", "applied", "2026-11-30T00:00:00Z"), ses("c2", "counting", "2026-12-15T00:00:00Z", { parts: [{ id: "p", label: "R2", holders: ["r2"], by: "mana@x.com", by_name: "มานี" }] })] });
    expect(m.get("r2")).toMatchObject({ state: "counting", counted: 0, part: { count_id: "c2", by: "มานี" } });
  });

  it("รอบยกเลิกไม่นับ · สรุปทั้งชั้น", () => {
    const m = rackCountStatus({ holders, now: NOW, resets: [], sessions: [ses("c1", "cancelled", "2026-12-10T00:00:00Z")], lines: [line("c1", "A-2F-R2-1-1", 5, "2026-12-12T07:00:00Z")] });
    expect(m.get("r2")!.state).toBe("none");
    expect(rackCountSummary([...m.values()])).toMatchObject({ total: 2, none: 2, done: 0 });
  });
});
