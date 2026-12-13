import { describe, expect, it } from "vitest";
import { CHOICE_COLLAPSE, CHOICE_USES, choiceCollapses } from "@/lib/choice";

describe("choiceCollapses — ยุบเป็นดรอปดาวน์เมื่อไหร่", () => {
  it("ค่าเริ่ม: PC เกิน 6 · มือถือเกิน 4", () => {
    expect(choiceCollapses("one", 6, false)).toBe(false);
    expect(choiceCollapses("one", 7, false)).toBe(true);
    expect(choiceCollapses("one", 4, true)).toBe(false);
    expect(choiceCollapses("one", 5, true)).toBe(true);
    expect(choiceCollapses("few", 7, false)).toBe(true);
    expect(choiceCollapses("action", 5, true)).toBe(true);
  });
  it("many ยุบเสมอ · section ไม่ยุบ · switches ค่าเริ่มไม่ยุบ", () => {
    expect(choiceCollapses("many", 1, false)).toBe(true);
    expect(choiceCollapses("section", 40, true)).toBe(false);
    expect(choiceCollapses("switches", 12, true)).toBe(false);
    expect(choiceCollapses("switches", 12, false, 6)).toBe(true);
  });
  it("ตั้งต่อจุด: false = ไม่ยุบทั้ง PC และมือถือ", () => {
    expect(choiceCollapses("action", 7, false, false)).toBe(false);
    expect(choiceCollapses("action", 7, true, false)).toBe(false);
  });
  it("ตั้ง PC อย่างเดียว → มือถือใช้ค่าที่น้อยกว่า", () => {
    expect(choiceCollapses("one", 7, false, 8)).toBe(false);
    expect(choiceCollapses("one", 5, true, 8)).toBe(true);
    expect(choiceCollapses("one", 3, true, 3)).toBe(false);
  });
  it("ตั้งมือถือแยกได้", () => {
    expect(choiceCollapses("few", 7, true, 8, 8)).toBe(false);
    expect(choiceCollapses("few", 7, true, undefined, false)).toBe(false);
  });
  it("ทุกหน้าที่มีป้าย 2 ภาษา + ค่ายุบ", () => {
    for (const k of Object.keys(CHOICE_USES) as (keyof typeof CHOICE_USES)[]) {
      expect(CHOICE_USES[k].th && CHOICE_USES[k].en && CHOICE_USES[k].look_en).toBeTruthy();
      expect(CHOICE_COLLAPSE[k]).toBeDefined();
    }
  });
});
