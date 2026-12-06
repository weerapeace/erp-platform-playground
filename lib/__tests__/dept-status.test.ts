import { describe, it, expect } from "vitest";
import { resolveDept, daysOverdue, sortRows, stageProgress, groupRows, dueText, type StatusRow } from "@/lib/dept-status";
import { safeInternalPath } from "@/lib/screen-open";

const row = (id: string, d: number | null, extra: Partial<StatusRow> = {}): StatusRow => ({
  id, code: id, title: id, owner: null, status: "ออกแบบ", statusKey: "design", tone: "neutral", due: null, daysOverdue: d, progress: null, href: "/", ...extra,
});

describe("dept-status", () => {
  it("แปลงคำพูดเป็นแผนก", () => {
    expect(resolveDept("เช็คงานแผนกออกแบบให้หน่อย")?.key).toBe("design");
    expect(resolveDept("เช็คสถานะผลิตให้หน่อย")?.key).toBe("production");
    expect(resolveDept("production")?.key).toBe("production");
    expect(resolveDept("งานทีมโปรดักชัน")?.key).toBe("production-wip");
    expect(resolveDept("สต๊อก")?.key).toBe("stock");
    expect(resolveDept("อะไรก็ไม่รู้")).toBeUndefined();
  });
  it("นับวันเลยกำหนดตามวันไทย", () => {
    expect(daysOverdue("2026-12-01", "2026-12-06")).toBe(5);
    expect(daysOverdue("2026-12-06", "2026-12-06")).toBe(0);
    expect(daysOverdue("2026-12-08", "2026-12-06")).toBe(-2);
    expect(daysOverdue(null, "2026-12-06")).toBeNull();
  });
  it("เรียงเลยกำหนดก่อน ไม่มีกำหนดไว้ท้าย", () => {
    expect(sortRows([row("a", null), row("b", -3), row("c", 9), row("d", 1)]).map((r) => r.id)).toEqual(["c", "d", "b", "a"]);
  });
  it("คืบหน้าจากขั้นสถานะ", () => {
    const open = ["design", "revising", "quoted", "sent_customer", "approved"];
    const term = [{ key: "sku_created", done: true }, { key: "cancelled", done: false }];
    expect(stageProgress("design", open, term)).toBe(15);
    expect(stageProgress("approved", open, term)).toBe(85);
    expect(stageProgress("sku_created", open, term)).toBe(100);
    expect(stageProgress("cancelled", open, term)).toBeNull();
  });
  it("จัดกลุ่มตามคน — ไม่มีคน = ยังไม่ระบุ", () => {
    const g = groupRows([row("a", 2, { owner: "มิ้นท์" }), row("b", null), row("c", null, { owner: "มิ้นท์" })], "owner");
    expect(g[0].label).toBe("มิ้นท์");
    expect(g.find((x) => x.label === "ยังไม่ระบุ")?.rows.length).toBe(1);
  });
  it("ข้อความกำหนด", () => {
    expect(dueText({ daysOverdue: 3 })).toBe("เลย 3 วัน");
    expect(dueText({ daysOverdue: null })).toBe("ไม่มีกำหนด");
  });
  it("เปิดจอได้เฉพาะหน้าภายใน ERP", () => {
    expect(safeInternalPath("/status/design")).toBe("/status/design");
    expect(safeInternalPath("https://evil.com")).toBeNull();
    expect(safeInternalPath("//evil.com")).toBeNull();
    expect(safeInternalPath("/api/x")).toBeNull();
  });
});
