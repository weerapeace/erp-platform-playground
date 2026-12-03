import { describe, expect, it } from "vitest";
import { bucketOf, countBuckets, groupByDueMonth, isLate, matchSearch, stageTextOf } from "@/lib/customer-portal/status-rules";
import { summarizeMoWait } from "@/lib/customer-portal/status-materials";

describe("customer portal status — bucket", () => {
  it("shipped / ready come from stage only", () => {
    expect(bucketOf(4, true)).toBe("shipped");
    expect(bucketOf(3, true)).toBe("ready");
  });
  it("waiting material only before production starts", () => {
    expect(bucketOf(0, true)).toBe("waiting_mat");
    expect(bucketOf(1, true)).toBe("waiting_mat");
    expect(bucketOf(2, true)).toBe("producing");
    expect(bucketOf(1, false)).toBe("producing");
  });
  it("stage text says รอวัตถุดิบ only for waiting", () => {
    expect(stageTextOf("เตรียมผลิต", "waiting_mat")).toBe("รอวัตถุดิบ");
    expect(stageTextOf("เตรียมผลิต", "producing")).toBe("เตรียมผลิต");
  });
});

describe("customer portal status — material wait summary", () => {
  it("no open lines = not waiting", () => {
    expect(summarizeMoWait([{ stage: "have", etas: [] }, { stage: "closed", etas: [] }])).toEqual({ waiting: false, eta: null });
    expect(summarizeMoWait([])).toEqual({ waiting: false, eta: null });
  });
  it("any buy/requested/ordered/receiving = waiting", () => {
    for (const s of ["buy", "requested", "ordered", "receiving"] as const) expect(summarizeMoWait([{ stage: s, etas: [] }]).waiting).toBe(true);
  });
  it("eta = latest date only when all open lines are ordered with dates", () => {
    expect(summarizeMoWait([{ stage: "ordered", etas: ["2026-12-10"] }, { stage: "receiving", etas: ["2026-12-14T00:00:00"] }, { stage: "have", etas: [] }]).eta).toBe("2026-12-14");
    expect(summarizeMoWait([{ stage: "ordered", etas: ["2026-12-10"] }, { stage: "buy", etas: [] }]).eta).toBeNull();
    expect(summarizeMoWait([{ stage: "ordered", etas: ["2026-12-10", null] }]).eta).toBeNull();
  });
});

describe("customer portal status — helpers", () => {
  it("late = past due and not shipped", () => {
    expect(isLate("2026-12-01", "producing", "2026-12-03")).toBe(true);
    expect(isLate("2026-12-03", "producing", "2026-12-03")).toBe(false);
    expect(isLate("2026-12-01", "shipped", "2026-12-03")).toBe(false);
    expect(isLate(null, "producing", "2026-12-03")).toBe(false);
  });
  it("counts per chip", () => {
    expect(countBuckets([{ bucket: "shipped" }, { bucket: "waiting_mat" }, { bucket: "waiting_mat" }])).toEqual({ all: 3, producing: 0, waiting_mat: 2, ready: 0, shipped: 1 });
  });
  it("search order no / PO / product / sku", () => {
    const l = { order_no: "SO-2612-0003", customer_po_no: "PO-812", product: "กระเป๋า ABC", sku: "ABC01-BK" };
    expect(matchSearch(l, "so-2612")).toBe(true);
    expect(matchSearch(l, "812")).toBe(true);
    expect(matchSearch(l, "abc01")).toBe(true);
    expect(matchSearch(l, "zzz")).toBe(false);
    expect(matchSearch(l, "  ")).toBe(true);
  });
  it("groups by due month, no-due last, Buddhist year", () => {
    const g = groupByDueMonth([{ due_date: "2027-01-08" }, { due_date: null }, { due_date: "2026-12-15" }, { due_date: "2026-12-01" }]);
    expect(g.map((x) => x.key)).toEqual(["2026-12", "2027-01", "none"]);
    expect(g[0].label).toBe("นัดส่ง ธันวาคม 2569");
    expect(g[0].items).toHaveLength(2);
    expect(g[2].label).toBe("ยังไม่กำหนดวันนัด");
  });
});
