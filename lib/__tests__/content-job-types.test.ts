import { describe, expect, it } from "vitest";
import { DEFAULT_JOB_TYPES, cleanJobType, findJobType, isNewInLabel, normalizeJobTypes, newJobTypeId } from "@/lib/content-job-types";

describe("content-job-types", () => {
  it("ยังไม่เคยบันทึก = 18 ประเภทเริ่มต้น รหัสไม่ซ้ำ", () => {
    const list = normalizeJobTypes(null);
    expect(list).toHaveLength(18);
    expect(new Set(list.map((x) => x.id)).size).toBe(18);
    expect(DEFAULT_JOB_TYPES[0].id).toBe("new_in");
  });
  it("ทำความสะอาด: กลุ่มผิด = other · สีผิด = เทา · ไม่มีชื่อ = ทิ้ง", () => {
    expect(cleanJobType({ id: "x", name: "ทดสอบ", group: "zzz", color: "red" })).toMatchObject({ group: "other", color: "#64748b" });
    expect(cleanJobType({ id: "x", name: " " })).toBeNull();
    expect(cleanJobType({ id: "bad id!", name: "a" })).toBeNull();
  });
  it("หาเจอแม้ลบไปแล้ว (แผนเก่ายังโชว์ชื่อ)", () => {
    const list = normalizeJobTypes({ items: [{ id: "a", name: "ก", deleted_at: "2026-01-01" }] });
    expect(findJobType(list, "a")?.name).toBe("ก");
    expect(findJobType(list, null)).toBeNull();
  });
  it("ป้าย NEW IN จับได้หลายแบบ", () => {
    expect(isNewInLabel("NEW IN (ทำ Content ได้)")).toBe(true);
    expect(isNewInLabel("New-in")).toBe(true);
    expect(isNewInLabel("Hero")).toBe(false);
    expect(newJobTypeId("Flash sale")).toMatch(/^flash_sale_[a-z0-9]{4}$/);
  });
});
