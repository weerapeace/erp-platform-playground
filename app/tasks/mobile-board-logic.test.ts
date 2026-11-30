import { describe, it, expect } from "vitest";
import { addDays, dueGroupOf, groupByDue, matchesSearch, primaryNext } from "./mobile-board-logic";

const T = "2026-11-30";
describe("บอร์ดงานมือถือ", () => {
  it("บวกวันข้ามเดือน", () => { expect(addDays(T, 1)).toBe("2026-12-01"); });
  it("กลุ่มกำหนดส่ง", () => {
    expect(dueGroupOf("2026-11-29", T)).toBe("overdue");
    expect(dueGroupOf("2026-11-30T10:00:00", T)).toBe("today");
    expect(dueGroupOf("2026-12-01", T)).toBe("tomorrow");
    expect(dueGroupOf("2026-12-07", T)).toBe("week");
    expect(dueGroupOf("2026-12-08", T)).toBe("later");
    expect(dueGroupOf(null, T)).toBe("none");
  });
  it("จัดกลุ่ม + เรียงในกลุ่ม · ข้ามกลุ่มว่าง", () => {
    const g = groupByDue([{ due_date: "2026-12-03" }, { due_date: null }, { due_date: "2026-12-02" }, { due_date: "2026-11-01" }], T);
    expect(g.map((x) => x.key)).toEqual(["overdue", "week", "none"]);
    expect(g[1].items.map((x) => x.due_date)).toEqual(["2026-12-02", "2026-12-03"]);
  });
  it("ค้นหาหลายคำ ไม่สนตัวพิมพ์", () => {
    const t = { title: "ถ่ายรูปสินค้าใหม่", task_no: "CT-0012", parent_sku_code: "LY22" };
    expect(matchesSearch(t, "ly22 ถ่าย")).toBe(true);
    expect(matchesSearch(t, "pix")).toBe(false);
    expect(matchesSearch(t, "  ")).toBe(true);
  });
  it("ปุ่มหลักตอนปัด = ทางไปข้างหน้าอันแรก", () => {
    const tr = [
      { from_key: "in_progress", to_key: "backlog", kind: "revise", sort_order: 0 },
      { from_key: "in_progress", to_key: "cancelled", kind: "normal", sort_order: 1 },
      { from_key: "in_progress", to_key: "need_review", kind: "normal", sort_order: 2 },
    ];
    expect(primaryNext("in_progress", tr)?.to_key).toBe("need_review");
    expect(primaryNext("done", tr)).toBeNull();
  });
});
