import { describe, expect, it } from "vitest";
import { buildStatusMeta, type WfStatusRow } from "@/lib/design-sheets-meta";
import { addDaysYmd, daysLate, dueCancelTarget, dueSentTarget, dueTriggerStatuses, isDuePromptJob } from "@/lib/design-due-prompt";

const rows: WfStatusRow[] = [
  { state_key: "design", label: "ออกแบบ", color: "slate", is_terminal: false },
  { state_key: "revising", label: "ทำตัวอย่าง", color: "amber", is_terminal: false },
  { state_key: "quoted", label: "รอส่งลูกค้า", color: "blue", is_terminal: false, customer_only: true },
  { state_key: "sent_customer", label: "ส่งลูกค้าดู", color: "blue", is_terminal: false, customer_only: true },
  { state_key: "approved", label: "อนุมัติ", color: "emerald", is_terminal: false, customer_only: true },
  { state_key: "sku_created", label: "ตั้ง SKU แล้ว", color: "purple", is_terminal: true },
  { state_key: "cancelled", label: "ยกเลิก", color: "red", is_terminal: true },
];
const meta = buildStatusMeta(rows);

describe("design due prompt", () => {
  it("trigger = open statuses before the first customer-only one", () => {
    expect([...dueTriggerStatuses(meta)]).toEqual(["design", "revising"]);
  });
  it("fallback meta (no workflow rows) still works", () => {
    expect([...dueTriggerStatuses(buildStatusMeta([]))]).toEqual(["design"]);
  });
  it("asks only due/overdue jobs in a trigger status", () => {
    const tr = dueTriggerStatuses(meta);
    expect(isDuePromptJob({ status: "revising", deadline: "2026-12-13" }, tr, "2026-12-13")).toBe(true);
    expect(isDuePromptJob({ status: "design", deadline: "2026-12-01T00:00:00" }, tr, "2026-12-13")).toBe(true);
    expect(isDuePromptJob({ status: "revising", deadline: "2026-12-14" }, tr, "2026-12-13")).toBe(false);
    expect(isDuePromptJob({ status: "quoted", deadline: "2026-12-01" }, tr, "2026-12-13")).toBe(false);
    expect(isDuePromptJob({ status: "revising", deadline: null }, tr, "2026-12-13")).toBe(false);
  });
  it("customer job → sent_customer · own brand → next open step", () => {
    expect(dueSentTarget(meta, false, "revising")?.key).toBe("sent_customer");
    expect(dueSentTarget(meta, true, "design")).toMatchObject({ key: "revising", own: true });
    expect(dueSentTarget(meta, true, "revising")).toBeNull();   // ถัดไปคือ ตั้ง SKU แล้ว (ปิดงาน) → ไม่แนะนำ
  });
  it("cancel target needs a cancelled status", () => {
    expect(dueCancelTarget(meta)).toBe("cancelled");
    expect(dueCancelTarget(buildStatusMeta([rows[0]]))).toBeNull();
  });
  it("date helpers", () => {
    expect(addDaysYmd("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysLate("2026-12-11", "2026-12-13")).toBe(2);
    expect(daysLate("2026-12-13", "2026-12-13")).toBe(0);
  });
});
