import { describe, expect, it } from "vitest";
import { missingOnCreate } from "../create-required";

describe("missingOnCreate", () => {
  it("Parent ไม่มีหมวดกลาง = แจ้ง · มี = ผ่าน · ตารางอื่นไม่บังคับ", () => {
    expect(missingOnCreate("parent_skus_v2", { code: "A" })).toContain("หมวดกลางสำหรับลงขาย");
    expect(missingOnCreate("parent_skus_v2", { platform_category_id: " " })).not.toBeNull();
    expect(missingOnCreate("parent_skus_v2", { platform_category_id: "x" })).toBeNull();
    expect(missingOnCreate("skus_v2", {})).toBeNull();
  });
});
