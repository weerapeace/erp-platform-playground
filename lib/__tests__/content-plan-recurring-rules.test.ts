import { describe, expect, it } from "vitest";
import { addDaysKey, campaignDatesFor, cleanPlanRule, occurrenceTaskTitle, shouldAutoCreate } from "@/lib/content-plan-recurring-rules";
import { cleanTrendColors, cleanTrendRefs } from "@/lib/creative-trends-server";
import { cleanTrendRefMeta, isHttpUrl } from "@/lib/creative-trends-meta";

describe("campaignDatesFor", () => {
  it("monthly day clamps to month end (31 → 28/29/30)", () => {
    expect(campaignDatesFor({ rule_kind: "monthly_day", day_of_month: 31 }, "2027-01-01", "2027-04-30"))
      .toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect(campaignDatesFor({ rule_kind: "monthly_day", day_of_month: 30 }, "2028-02-01", "2028-02-29")).toEqual(["2028-02-29"]);
  });
  it("respects range edges", () => {
    expect(campaignDatesFor({ rule_kind: "monthly_day", day_of_month: 25 }, "2026-12-26", "2027-01-25")).toEqual(["2027-01-25"]);
    expect(campaignDatesFor({ rule_kind: "monthly_day", day_of_month: 25 }, "2027-01-26", "2027-01-20")).toEqual([]);
  });
  it("double day = m.m across a year boundary", () => {
    expect(campaignDatesFor({ rule_kind: "double_day", day_of_month: null }, "2026-11-01", "2027-02-28"))
      .toEqual(["2026-11-11", "2026-12-12", "2027-01-01", "2027-02-02"]);
  });
});

describe("helpers", () => {
  it("addDaysKey crosses months without timezone drift", () => {
    expect(addDaysKey("2027-03-01", -1)).toBe("2027-02-28");
    expect(addDaysKey("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("task titles", () => {
    expect(occurrenceTaskTitle({ name: "แบนเนอร์วันเลขเบิ้ล", rule_kind: "double_day" }, "2026-12-12")).toBe("แบนเนอร์วันเลขเบิ้ล 12.12");
    expect(occurrenceTaskTitle({ name: "แบนเนอร์เงินเดือนออก", rule_kind: "monthly_day" }, "2026-12-25")).toBe("แบนเนอร์เงินเดือนออก 25 ธ.ค.");
  });
  it("shouldAutoCreate window", () => {
    const rule = { auto_create: true, auto_days: 3, is_active: true };
    const occ = { status: "planned" as const, due_date: "2026-12-20", campaign_date: "2026-12-25" };
    expect(shouldAutoCreate(rule, occ, "2026-12-16")).toBe(false);
    expect(shouldAutoCreate(rule, occ, "2026-12-17")).toBe(true);
    expect(shouldAutoCreate(rule, occ, "2026-12-26")).toBe(false);   // campaign passed
    expect(shouldAutoCreate({ ...rule, auto_create: false }, occ, "2026-12-18")).toBe(false);
    expect(shouldAutoCreate(rule, { ...occ, status: "skipped" }, "2026-12-18")).toBe(false);
  });
});

describe("cleanPlanRule", () => {
  it("requires name and valid day for monthly", () => {
    expect(cleanPlanRule({ name: "" }).ok).toBe(false);
    expect(cleanPlanRule({ name: "x", rule_kind: "monthly_day", day_of_month: 32 }).ok).toBe(false);
    const r = cleanPlanRule({ name: " x ", rule_kind: "monthly_day", day_of_month: "25", lead_days: 99, brand_id: "bad" });
    expect(r.ok && r.row).toMatchObject({ name: "x", day_of_month: 25, lead_days: 60, brand_id: null, auto_create: false, is_active: true });
  });
  it("double day clears day; partial only touches sent keys", () => {
    const r = cleanPlanRule({ name: "y", rule_kind: "double_day", day_of_month: 5 });
    expect(r.ok && r.row.day_of_month).toBe(null);
    const p = cleanPlanRule({ is_active: false }, true);
    expect(p.ok && p.row).toEqual({ is_active: false });
  });
});

describe("trend cleaners", () => {
  it("ข้อมูลต่อรูป: หมวดต้องรู้จัก · รูปที่ไม่มีข้อมูลไม่เก็บ", () => {
    expect(cleanTrendRefMeta({ a: { cat: "color", note: "สวย", link: " https://x.co " }, b: { cat: "zzz" }, c: null, d: { note: "  " } }))
      .toEqual({ a: { cat: "color", note: "สวย", link: "https://x.co" } });
    expect(cleanTrendRefMeta([1])).toEqual({});
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("https://a.b/c")).toBe(true);
  });
  it("colours: normalise hex, dedupe, max 5", () => {
    expect(cleanTrendColors(["FFF", "#ffffff", "#123456", "zzz", "#a1b2c3", "#000", "#111111", "#222222"]))
      .toEqual(["#ffffff", "#123456", "#a1b2c3", "#000000", "#111111"]);
  });
  it("refs: dedupe, max 6", () => {
    expect(cleanTrendRefs(["a", "a", "b", "", "c", "d", "e", "f", "g"])).toEqual(["a", "b", "c", "d", "e", "f", "g"]);
    expect(cleanTrendRefs(Array.from({ length: 80 }, (_, i) => `k${i}`))).toHaveLength(60);
    expect(cleanTrendRefs("x")).toEqual([]);
  });
});

describe("campaignDatesFor — daily/weekly/biweekly/every N days (2026-12-14)", () => {
  it("daily", () => {
    expect(campaignDatesFor({ rule_kind: "daily", day_of_month: null }, "2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
  it("weekly on Monday (1)", () => {
    expect(campaignDatesFor({ rule_kind: "weekly", day_of_month: null, weekday: 1 }, "2026-12-01", "2026-12-31")).toEqual(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  });
  it("biweekly anchored on start_date", () => {
    expect(campaignDatesFor({ rule_kind: "biweekly", day_of_month: null, weekday: 1, start_date: "2026-12-07" }, "2026-12-01", "2027-01-10")).toEqual(["2026-12-07", "2026-12-21", "2027-01-04"]);
    // same rule, different window → same dates (not shifting)
    expect(campaignDatesFor({ rule_kind: "biweekly", day_of_month: null, weekday: 1, start_date: "2026-12-07" }, "2026-12-15", "2026-12-31")).toEqual(["2026-12-21"]);
  });
  it("every 3 days from start", () => {
    expect(campaignDatesFor({ rule_kind: "every_n_days", day_of_month: null, interval_days: 3, start_date: "2026-12-10" }, "2026-12-01", "2026-12-20")).toEqual(["2026-12-10", "2026-12-13", "2026-12-16", "2026-12-19"]);
    expect(campaignDatesFor({ rule_kind: "every_n_days", day_of_month: null, interval_days: 3, start_date: "2026-12-10" }, "2026-12-14", "2026-12-20")).toEqual(["2026-12-16", "2026-12-19"]);
  });
  it("cleanPlanRule validates weekday / interval", () => {
    expect(cleanPlanRule({ name: "x", rule_kind: "weekly" }).ok).toBe(false);
    const ok = cleanPlanRule({ name: "x", rule_kind: "weekly", weekday: 3, platforms: ["facebook", "bad value!"] });
    expect(ok.ok && ok.row.weekday).toBe(3);
    expect(ok.ok && ok.row.day_of_month).toBe(null);
    expect(ok.ok && ok.row.platforms).toEqual(["facebook"]);
    expect(cleanPlanRule({ name: "x", rule_kind: "every_n_days", interval_days: 0 }).ok).toBe(false);
    const n = cleanPlanRule({ name: "x", rule_kind: "every_n_days", interval_days: 4 });
    expect(n.ok && typeof n.row.start_date).toBe("string");
  });
});
