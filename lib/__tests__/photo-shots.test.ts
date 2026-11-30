import { describe, expect, it } from "vitest";
import { cleanShotLists, newShotId, parseShotIssueKey, shotIssueKey, shotsFor, shotSummary } from "../photo-shots";

describe("photo-shots", () => {
  it("ล้างค่าที่เสีย + ตัด id ซ้ำ", () => {
    const l = cleanShotLists({ byCategory: { c1: [{ id: "a", label: "หน้า", required: true, ref_keys: ["k1", 3] }, { id: "a", label: "ซ้ำ" }, { label: "ไม่มี id" }], c2: "bad", c3: [] } });
    expect(Object.keys(l.byCategory)).toEqual(["c1"]);
    expect(l.byCategory.c1).toEqual([{ id: "a", label: "หน้า", required: true, ref_keys: ["k1"] }]);
    expect(shotsFor(l, "c1").length).toBe(1);
    expect(shotsFor(l, null)).toEqual([]);
  });
  it("issue key ไป-กลับ", () => {
    expect(parseShotIssueKey(shotIssueKey("p1", "s1"))).toEqual({ parentId: "p1", shotId: "s1" });
    expect(parseShotIssueKey("other")).toBeNull();
  });
  it("สรุปนับเฉพาะช็อตของ Parent นั้น", () => {
    const shots = [{ id: "a", label: "A", required: true, ref_keys: [] }, { id: "b", label: "B", required: false, ref_keys: [] }];
    const st = { [shotIssueKey("p1", "a")]: { done: true, image_keys: [], by: null, at: null }, [shotIssueKey("p2", "b")]: { done: true, image_keys: [], by: null, at: null } };
    expect(shotSummary(shots, "p1", st)).toEqual({ required: 1, requiredDone: 1, total: 2, done: 1 });
  });
  it("id ใหม่ไม่ซ้ำ", () => { expect(["x"]).not.toContain(newShotId(["x"])); });
});
