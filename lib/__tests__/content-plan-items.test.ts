import { describe, expect, it } from "vitest";
import {
  addCounts, cleanUpcoming, countProgress, defaultWeekdays, goalFrom, isDateKey, isOverdue, monthRange, needsPosts,
  overdueDays, overlaps, pct, planPostSlots, planPostTitle, postGoal, statusFrom, weekdayMon0, EMPTY_COUNTS, MAX_PLAN_POSTS,
} from "@/lib/content-plan-items";
import { modelHint, sortModels, type ModelSalesStock } from "@/lib/model-sales-stock-server";

describe("statusFrom / goalFrom", () => {
  it("maps AI words, stored keys and Thai words", () => {
    expect(statusFrom("planned")).toBe("planning");
    expect(statusFrom("doing")).toBe("active");
    expect(statusFrom("skipped")).toBe("cancelled");
    expect(statusFrom("done")).toBe("done");
    expect(statusFrom("กำลังทำ")).toBe("active");
    expect(statusFrom("In_Progress")).toBe("active");
    expect(statusFrom("ยกเลิก")).toBe("cancelled");
    expect(statusFrom("whatever")).toBeNull();
    expect(statusFrom(3)).toBeNull();
  });
  it("goal accepts loose words", () => {
    expect(goalFrom("ดันยอด")).toBe("push_sales");
    expect(goalFrom("push sales")).toBe("push_sales");
    expect(goalFrom("เปิดตัวรุ่นใหม่")).toBe("launch");
    expect(goalFrom("clear_stock")).toBe("clear_stock");
    expect(goalFrom("เคลียร์สต็อก")).toBe("clear_stock");
    expect(goalFrom("อื่น ๆ")).toBe("other");
    expect(goalFrom("")).toBeNull();
  });
});

describe("dates", () => {
  it("isDateKey rejects impossible dates", () => {
    expect(isDateKey("2027-02-29")).toBe(false);
    expect(isDateKey("2028-02-29")).toBe(true);
    expect(isDateKey("2027-1-05")).toBe(false);
  });
  it("monthRange gives the real last day (UTC, no timezone shift)", () => {
    expect(monthRange("2027-02")).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("weekdayMon0: 0 = Monday", () => {
    expect(weekdayMon0("2026-12-07")).toBe(0); // Monday
    expect(weekdayMon0("2026-12-13")).toBe(6); // Sunday
  });
  it("overlaps treats missing dates as open-ended", () => {
    expect(overlaps({ start_date: null, end_date: null }, "2027-01-01", "2027-01-31")).toBe(true);
    expect(overlaps({ start_date: "2027-02-01", end_date: null }, "2027-01-01", "2027-01-31")).toBe(false);
    expect(overlaps({ start_date: "2026-12-20", end_date: "2027-01-02" }, "2027-01-01", "2027-01-31")).toBe(true);
  });
  it("overdue only for open plans past their end date", () => {
    expect(isOverdue({ status: "active", end_date: "2026-12-01" }, "2026-12-07")).toBe(true);
    expect(overdueDays({ status: "planning", end_date: "2026-12-01" }, "2026-12-07")).toBe(6);
    expect(isOverdue({ status: "done", end_date: "2026-12-01" }, "2026-12-07")).toBe(false);
    expect(isOverdue({ status: "active", end_date: null }, "2026-12-07")).toBe(false);
    expect(overdueDays({ status: "active", end_date: "2026-12-07" }, "2026-12-07")).toBe(0);
  });
});

describe("progress", () => {
  const done = (s: string) => s === "done";
  it("ignores cancelled posts and tasks", () => {
    const c = countProgress(
      [{ status: "draft" }, { status: "ready" }, { status: "published" }, { status: "cancelled" }],
      [{ status: "todo" }, { status: "done" }, { status: "cancelled" }],
      done,
    );
    expect(c).toEqual({ posts: 3, posts_ready: 2, posts_published: 1, tasks: 2, tasks_done: 1 });
    expect(addCounts(c, c).posts).toBe(6);
  });
  it("post goal = target or linked posts, whichever is larger", () => {
    expect(postGoal({ ...EMPTY_COUNTS, posts: 3 }, 8)).toBe(8);
    expect(postGoal({ ...EMPTY_COUNTS, posts: 10 }, 8)).toBe(10);
    expect(postGoal(EMPTY_COUNTS, null)).toBe(0);
    expect(pct(3, 8)).toBe(38);
    expect(pct(5, 0)).toBe(0);
    expect(pct(9, 8)).toBe(100);
  });
  it("needsPosts only for open plans with zero posts", () => {
    expect(needsPosts({ status: "planning" }, EMPTY_COUNTS)).toBe(true);
    expect(needsPosts({ status: "cancelled" }, EMPTY_COUNTS)).toBe(false);
    expect(needsPosts({ status: "active" }, { ...EMPTY_COUNTS, posts: 1 })).toBe(false);
  });
});

describe("cleanUpcoming", () => {
  it("keeps name-or-sheet rows, drops junk, cleans dates", () => {
    const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    expect(cleanUpcoming([
      { name: " กระเป๋ารุ่นใหม่ ", expected_date: "2027-01-15" },
      { design_sheet_id: id, design_sheet_code: "DS-12", expected_date: "2027-02-30" },
      { name: "" },
      "x",
      { design_sheet_id: "not-a-uuid" },
    ])).toEqual([
      { name: "กระเป๋ารุ่นใหม่", design_sheet_id: null, design_sheet_code: null, expected_date: "2027-01-15" },
      { name: "DS-12", design_sheet_id: id, design_sheet_code: "DS-12", expected_date: null },
    ]);
    expect(cleanUpcoming("nope")).toEqual([]);
  });
});

describe("planPostSlots", () => {
  it("default weekdays are spread out", () => {
    expect(defaultWeekdays(2)).toEqual([1, 4]);
    expect(defaultWeekdays(9)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(defaultWeekdays(0)).toEqual([2]);
  });
  it("2 per week across January = Tue + Fri, one post shared by all platforms", () => {
    const r = planPostSlots({ from: "2027-01-01", to: "2027-01-31", per_week: 2, platforms: ["facebook", "instagram", "tiktok"] });
    expect(r.capped).toBe(false);
    expect(r.slots.length).toBe(9); // Fridays 1,8,15,22,29 + Tuesdays 5,12,19,26
    expect(r.slots[0]).toEqual({ date: "2027-01-01", time: "19:00", platforms: ["facebook", "instagram", "tiktok"] });
    expect(r.slots.every((s) => [1, 4].includes(weekdayMon0(s.date)))).toBe(true);
  });
  it("share=false splits one post per platform", () => {
    const r = planPostSlots({ from: "2027-01-04", to: "2027-01-10", per_week: 1, platforms: ["facebook", "tiktok"], share: false, time: "12:30" });
    expect(r.slots).toEqual([
      { date: "2027-01-06", time: "12:30", platforms: ["facebook"] },
      { date: "2027-01-06", time: "12:30", platforms: ["tiktok"] },
    ]);
  });
  it("custom weekdays, skip_before, bad time, bad range", () => {
    const r = planPostSlots({ from: "2027-01-04", to: "2027-01-17", per_week: 2, platforms: ["facebook"], weekdays: [5, 6, 0], time: "25:00", skip_before: "2027-01-10" });
    // weekdays sorted then cut to per_week → [0, 5] (Mon, Sat) · from the 10th on
    expect(r.slots.map((s) => s.date)).toEqual(["2027-01-11", "2027-01-16"]);
    expect(r.slots[0].time).toBe("19:00");
    expect(planPostSlots({ from: "2027-02-01", to: "2027-01-01", per_week: 2, platforms: [] }).slots).toEqual([]);
  });
  it("caps at MAX_PLAN_POSTS", () => {
    const r = planPostSlots({ from: "2027-01-01", to: "2027-12-31", per_week: 7, platforms: ["facebook"] });
    expect(r.capped).toBe(true);
    expect(r.slots.length).toBe(MAX_PLAN_POSTS);
  });
  it("post titles", () => {
    expect(planPostTitle(" ดันกระเป๋า X ", 2, 8)).toBe("ดันกระเป๋า X #3/8");
    expect(planPostTitle("ดัน", 0, 2, "tiktok")).toBe("ดัน #1/2 · tiktok");
  });
});

describe("model sales/stock hints", () => {
  const row = (p: Partial<ModelSalesStock>): ModelSalesStock => ({
    parent_id: p.code ?? "x", code: "x", name: null, brand_id: null, sold_30d: 0, sold_14d: 0, pending: 0,
    stock_shop: null, stock_system: null, days_cover: null, sku_count: 1, plans: [], hint: null, ...p,
  });
  it("hint priority: low stock → best seller → slow + high stock", () => {
    expect(modelHint({ sold_30d: 60, stock_shop: 20, days_cover: 10 })).toBe("low_stock");
    expect(modelHint({ sold_30d: 60, stock_shop: 200, days_cover: 100 })).toBe("best_seller");
    expect(modelHint({ sold_30d: 0, stock_shop: 80, days_cover: null })).toBe("slow_high_stock");
    expect(modelHint({ sold_30d: 5, stock_shop: 10, days_cover: 60 })).toBeNull();
  });
  it("sort slow = no sales but stock on top, models without stock dropped", () => {
    const rows = [
      row({ code: "A", sold_30d: 10, stock_shop: 100, days_cover: 300 }),
      row({ code: "B", sold_30d: 0, stock_shop: 40, days_cover: null }),
      row({ code: "C", sold_30d: 50, stock_shop: 0, days_cover: null }),
      row({ code: "D", sold_30d: 30, stock_shop: 30, days_cover: 30 }),
    ];
    expect(sortModels(rows, "slow").map((r) => r.code)).toEqual(["B", "A", "D"]);
    expect(sortModels(rows, "best").map((r) => r.code)).toEqual(["C", "D", "A", "B"]);
    expect(sortModels(rows, "stock").map((r) => r.code)).toEqual(["A", "B", "D", "C"]);
  });
});
