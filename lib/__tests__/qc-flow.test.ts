import { describe, it, expect } from "vitest";
import { QC_FLOW_PATHS, classifyQcAudit, emptyStats, addEvent, rangeStart, qcPathLabel } from "@/lib/qc-flow";
import { FLOW_EDGES } from "@/lib/flow-map";

describe("qc-flow", () => {
  it("has 6 in + 6 out paths with unique keys", () => {
    expect(QC_FLOW_PATHS.filter((p) => p.dir === "in")).toHaveLength(6);
    expect(QC_FLOW_PATHS.filter((p) => p.dir === "out")).toHaveLength(6);
    expect(new Set(QC_FLOW_PATHS.map((p) => p.key)).size).toBe(12);
  });

  it("every path links to a central flow-map edge with TH+EN labels", () => {
    for (const p of QC_FLOW_PATHS) {
      expect(FLOW_EDGES[p.edge], p.key).toBeTruthy();
      const L = qcPathLabel(p);
      expect(FLOW_EDGES[p.edge].label, p.edge).toBeTruthy();
      expect(L.th && L.en && L.sub && L.sub_en, p.key).toBeTruthy();
    }
  });

  it("classifies audit rows into paths with quantities", () => {
    expect(classifyQcAudit({ action: "qc.receive", metadata: { good: 8, bad: 2 } })).toEqual({ key: "receive", qty: 10 });
    expect(classifyQcAudit({ action: "online_receive.qc", metadata: { good: 5, bad: [{ qty: 1 }, { qty: 2 }] } })).toEqual({ key: "online", qty: 8 });
    expect(classifyQcAudit({ action: "qc.move", metadata: { sub: "return_queue", qty: 4 } })?.key).toBe("return_queue");
    expect(classifyQcAudit({ action: "qc.move", metadata: { shelf_id: "x" } })?.key).toBe("move");
    expect(classifyQcAudit({ action: "qc.repair", metadata: { sub: "send" } })?.key).toBe("repair");
    expect(classifyQcAudit({ action: "qc.repair", metadata: { sub: "receive", good: 3 } })).toEqual({ key: "repair_back", qty: 3 });
    expect(classifyQcAudit({ action: "qc.repair", metadata: { sub: "cancel" } })).toBeNull();
    expect(classifyQcAudit({ action: "qc.stock_in", metadata: {} })).toBeNull();
  });

  it("adds events and keeps latest date", () => {
    const s = emptyStats();
    addEvent(s, "ship", 5, "2026-12-01T00:00:00Z");
    addEvent(s, "ship", 3, "2026-12-03T00:00:00Z");
    expect(s.ship).toMatchObject({ events: 2, qty: 8, last: "2026-12-03T00:00:00Z" });
  });

  it("range start uses Thai calendar days", () => {
    const now = new Date("2026-12-19T20:00:00Z"); // 20 ธ.ค. 03:00 เวลาไทย
    expect(rangeStart("today", now)).toBe("2026-12-19T17:00:00.000Z");
    expect(rangeStart("month", now)).toBe("2026-11-30T17:00:00.000Z");
    expect(rangeStart("7d", now)).toBe("2026-12-13T17:00:00.000Z");
  });
});
