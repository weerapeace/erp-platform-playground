// ตั้ง/เปลี่ยนแบรนด์สินค้าที่มีอยู่แล้ว (2026-12-10) — แอดมินเท่านั้น · ชื่อ→รหัสผ่านตาราง brands · จดประวัติเวอร์ชัน
import { describe, expect, it } from "vitest";
import { ADMIN_ONLY_FIELDS, AI_PARENT_EXTRA_FIELDS, OPTION_ID_TABLES } from "@/lib/ai-connect";
import { OPTION_LABEL_TABLES, VERSIONED_TEXT_FIELDS } from "@/lib/record-versions";

describe("brand set on existing products", () => {
  it("brand_id is a saveable option field looked up in brands", () => {
    expect(AI_PARENT_EXTRA_FIELDS.some((f) => f.key === "brand_id" && f.kind === "option")).toBe(true);
    expect(OPTION_ID_TABLES.brand_id).toBe("brands");
  });
  it("only admins may change it", () => {
    expect(ADMIN_ONLY_FIELDS.has("brand_id")).toBe(true);
  });
  it("every change is versioned with readable labels (undo from version history)", () => {
    expect(VERSIONED_TEXT_FIELDS.parent_skus_v2).toContain("brand_id");
    expect(OPTION_LABEL_TABLES.brand_id).toBe("brands");
  });
});
