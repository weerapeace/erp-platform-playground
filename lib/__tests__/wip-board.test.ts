import { describe, it, expect } from "vitest";
import { closedRecent, isLate, isOtherTask, matchClosed, otherTypesOf, searchClosed, DEFAULT_OTHER_TYPES } from "@/lib/wip-board";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const tk = (id: string, p: Record<string, unknown>) => ({ id, status: "in_progress", title: id, ...p });

describe("บอร์ด WIP", () => {
  it("งานอื่นๆ ตามประเภทที่ติ๊ก · ยังไม่ตั้ง = ค่าเริ่มต้น", () => {
    expect(otherTypesOf(undefined)).toBe(DEFAULT_OTHER_TYPES);
    expect(otherTypesOf([])).toEqual([]);
    expect(isOtherTask(tk("a", { task_type: "promote_banner" }), DEFAULT_OTHER_TYPES)).toBe(true);
    expect(isOtherTask(tk("b", { task_type: "opt" }), DEFAULT_OTHER_TYPES)).toBe(false);
    expect(isOtherTask(tk("c", { task_type: null }), DEFAULT_OTHER_TYPES)).toBe(false);
  });
  it("ปิดแล้ว 14 วัน เรียงล่าสุดก่อน · ไม่มี completed_at ใช้ updated_at", () => {
    const list = [
      tk("old", { status: "done", completed_at: "2026-11-01T00:00:00Z" }),
      tk("new", { status: "done", completed_at: "2026-12-03T00:00:00Z" }),
      tk("cxl", { status: "cancelled", updated_at: "2026-11-28T00:00:00Z" }),
      tk("open", { status: "in_progress", updated_at: "2026-12-03T00:00:00Z" }),
    ];
    expect(closedRecent(list, NOW).map((x) => x.id)).toEqual(["new", "cxl"]);
  });
  it("ค้นงานปิด: ชื่อ เลขงาน SKU · รวมผลเซิร์ฟเวอร์ไม่ซ้ำ · ไม่จำกัด 14 วัน", () => {
    const loaded = [tk("1", { status: "done", title: "LM เสื้อโปโล", task_no: "T-0412", completed_at: "2026-09-01T00:00:00Z" }), tk("2", { status: "in_progress", title: "โปโล ใหม่" })];
    const extra = [tk("1", { status: "done", title: "LM เสื้อโปโล" }), tk("3", { status: "published", title: "x", sku_code: "POLO-01" })];
    expect(searchClosed(loaded, "โปโล", extra).map((x) => x.id)).toEqual(["1"]);
    expect(searchClosed(loaded, "polo", extra).map((x) => x.id)).toEqual(["3"]);
    expect(matchClosed(loaded[0], "t-0412")).toBe(true);
  });
  it("เกินกำหนด", () => {
    expect(isLate(tk("a", { due_date: "2026-12-03" }), "2026-12-04")).toBe(true);
    expect(isLate(tk("b", { due_date: "2026-12-04" }), "2026-12-04")).toBe(false);
    expect(isLate(tk("c", {}), "2026-12-04")).toBe(false);
  });
});
