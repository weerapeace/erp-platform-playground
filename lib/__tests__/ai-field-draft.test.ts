import { describe, expect, it } from "vitest";
import { AI_FIELD_PARTS, draftFromResult, draftPatch, refinePart } from "@/lib/ai-field-draft";
import { partInstruction } from "@/lib/product-detail-draft";

describe("ปุ่ม AI คิดรายช่อง", () => {
  it("รับเฉพาะผลของช่องที่สั่ง", () => {
    expect(draftFromResult("intro", { introduction: " ก ", introduction_en: "A", name_th: "x" })).toEqual({ th: "ก", en: "A", lines: [] });
    expect(draftFromResult("name", { introduction: "ก" })).toBeNull();
    expect(draftFromResult("desc", { lines: [{ th: "ก", en: "A" }, { th: "", en: "B" }] })).toMatchObject({ th: "- ก", en: "- A" });
    expect(draftFromResult("desc", null)).toBeNull();
  });
  it("ใส่ค่าเฉพาะช่องนั้น + คู่อังกฤษ · อังกฤษว่าง/แก้ไม่ได้ = ไม่แตะ", () => {
    const d = { th: "ก", en: "A", lines: [] };
    expect(draftPatch("introduction", d, () => true)).toEqual({ introduction: "ก", introduction_en: "A" });
    expect(draftPatch("introduction", { ...d, en: "" }, () => true)).toEqual({ introduction: "ก" });
    expect(draftPatch("description", d, (k) => k !== AI_FIELD_PARTS.description.en)).toEqual({ description: "ก" });
    expect(draftPatch("weight_g", d, () => true)).toEqual({});
  });
  it("ปรับ Description = เขียนใหม่ทุกบรรทัดของฉบับที่โชว์ · ช่องอื่นใช้ค่าในฟอร์ม", () => {
    const d = { th: "- ก\n- ข", en: "", lines: [{ th: "ก", en: "" }, { th: "ข", en: "" }] };
    const r = refinePart("desc", "shorter", d, { name_th: "กระเป๋า", description: "- เดิม" });
    expect(r).toMatchObject({ target: "desc", how: "shorter", idx: [0, 1], doc: { name_th: "กระเป๋า", lines: d.lines } });
    expect(refinePart("intro", "redo", { th: "ใหม่", en: "", lines: [] }, { introduction: "เก่า" }).doc.introduction).toBe("ใหม่");
  });
  it("Description / ชื่อ มีคำสั่งสั้นลง-ยาวขึ้นของตัวเอง", () => {
    expect(partInstruction("desc", "shorter", { count: 6 })).toContain("สั้นลง");
    expect(partInstruction("desc", "longer", { count: 10 })).toContain("10 ข้อ");
    expect(partInstruction("name", "longer")).toContain("ยาวขึ้น");
  });
});
