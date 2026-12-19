import { describe, it, expect } from "vitest";
import { onlineReceiveMoReady, onlineReceiveMoState, onlineReceiveMoInState, allocateQcSlips, matchScan, clampQty, ONLINE_RECEIVE_BRANDS } from "@/lib/online-receive";

describe("online-receive", () => {
  it("only the 2 online brands", () => {
    expect(ONLINE_RECEIVE_BRANDS).toEqual(["Louis Montini", "Pixie Dustie"]);
  });
  it("ready = passed QC − already online, capped by WH-FG", () => {
    expect(onlineReceiveMoReady({ ordered: 60, qc_good: 40, online_in: 20, fg_available: 100 })).toBe(20);
    expect(onlineReceiveMoReady({ ordered: 60, qc_good: 40, online_in: 0, fg_available: 15 })).toBe(15);
    expect(onlineReceiveMoReady({ ordered: 60, qc_good: 0, online_in: 0, fg_available: 50 })).toBe(0);
    expect(onlineReceiveMoReady({ ordered: 60, qc_good: 30, online_in: 40, fg_available: 50 })).toBe(0);
  });
  it("state", () => {
    expect(onlineReceiveMoState({ ordered: 60, qc_good: 40, online_in: 20, fg_available: 100 })).toBe("ready");
    expect(onlineReceiveMoState({ ordered: 60, qc_good: 0, online_in: 0, fg_available: 0 })).toBe("with_worker");
    expect(onlineReceiveMoState({ ordered: 60, qc_good: 60, online_in: 60, fg_available: 0 })).toBe("done");
  });
  it("matchScan exact first, then prefix, case-insensitive", () => {
    const rows = [{ c: "MGN236-02", m: "MO-1" }, { c: "MGN236-021", m: "MO-2" }];
    expect(matchScan(rows, "mgn236-02", (r) => [r.c, r.m])?.m).toBe("MO-1");
    expect(matchScan(rows, "MO-2", (r) => [r.c, r.m])?.c).toBe("MGN236-021");
    expect(matchScan(rows, "MGN2", (r) => [r.c])?.m).toBe("MO-1");
    expect(matchScan(rows, "  ", (r) => [r.c])).toBeNull();
    expect(matchScan(rows, "XYZ", (r) => [r.c])).toBeNull();
  });
  it("clampQty", () => {
    expect(clampQty("5.7", 10)).toBe(5);
    expect(clampQty(-1, 10)).toBe(0);
    expect(clampQty(99, 10)).toBe(10);
    expect(clampQty("abc", 10)).toBe(0);
  });
});

describe("QC pending groups", () => {
  it("returned but not QC-received goes to qc_pending, may also be ready", () => {
    const r = { ordered: 50, qc_good: 10, online_in: 0, fg_available: 10, qc_pending: 40 };
    expect(onlineReceiveMoState(r)).toBe("ready");
    expect(onlineReceiveMoInState(r, "ready")).toBe(true);
    expect(onlineReceiveMoInState(r, "qc_pending")).toBe(true);
    expect(onlineReceiveMoInState(r, "with_worker")).toBe(false);
    expect(onlineReceiveMoState({ ordered: 50, qc_good: 0, online_in: 0, fg_available: 0, qc_pending: 50 })).toBe("qc_pending");
  });
});

describe("allocateQcSlips", () => {
  const slips = [{ wo_id: "a", remaining: 30 }, { wo_id: "b", remaining: 20 }];
  it("fills older slips first, good before bad", () => {
    expect(allocateQcSlips(slips, 45, [{ reason: "ด้ายหลุด", qty: 2 }])).toEqual([
      { wo_id: "a", good: 30, bad: [] },
      { wo_id: "b", good: 15, bad: [{ reason: "ด้ายหลุด", qty: 2 }] },
    ]);
  });
  it("splits a bad reason across slips", () => {
    expect(allocateQcSlips(slips, 28, [{ reason: "x", qty: 5 }])).toEqual([
      { wo_id: "a", good: 28, bad: [{ reason: "x", qty: 2 }] },
      { wo_id: "b", good: 0, bad: [{ reason: "x", qty: 3 }] },
    ]);
  });
  it("refuses more than returned", () => { expect(allocateQcSlips(slips, 50, [{ reason: "x", qty: 1 }])).toBeNull(); });
});
