import { describe, it, expect } from "vitest";
import { cleanFillRules, fillGaps, fillTone, FILL_RULES_DEFAULT } from "../stock-count-fill-rules";

describe("ตั้งค่าช่องต้องมี/ควรมี (A5)", () => {
  it("ค่าแปลก/หาย = ค่าเริ่ม · ค่าถูกต้องเก็บไว้", () => {
    expect(cleanFillRules(null)).toEqual(FILL_RULES_DEFAULT);
    expect(cleanFillRules({ note: "required", photo: "x", junk: "required" })).toEqual({ ...FILL_RULES_DEFAULT, note: "required" });
  });
  it("ช่องที่ขาดแยกระดับ · ไม่ส่งค่ามา = ไม่ตัดสิน · ไม่บังคับ = ไม่นับ", () => {
    const rules = { ...FILL_RULES_DEFAULT, note: "optional" as const };
    expect(fillGaps({ photo: false, supplier: true, uom: false, note: false }, rules)).toEqual({ required: ["photo"], recommended: ["uom"] });
  });
  it("สีกรอบ: แดง = ต้องมี · เหลือง = ควรมี · กรอกแล้ว = ไม่มีกรอบ", () => {
    expect(fillTone("photo", false, FILL_RULES_DEFAULT)).toBe("red");
    expect(fillTone("parent", false, FILL_RULES_DEFAULT)).toBe("amber");
    expect(fillTone("note", false, FILL_RULES_DEFAULT)).toBeNull();
    expect(fillTone("photo", true, FILL_RULES_DEFAULT)).toBeNull();
  });
});
