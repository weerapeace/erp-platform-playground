import { describe, expect, it } from "vitest";
import { CARD_MESSAGE_MAX, cleanCommandDetails } from "../order-ops";
import { CARD_TEXT_MAX, builtinTemplates, fillTexts, hasOwnContent, newTextEl } from "../gift-card-design";

const C = "การ์ดธรรมดา";
describe("การ์ดในคำสั่งพิเศษ — บันทึกแล้วต้องไม่หาย", () => {
  it("จำว่าเป็นการ์ดสำเร็จรูป", () => {
    expect(cleanCommandDetails({ [C]: { ready: true, template_id: "t1" } }, [C])[C]).toEqual({ ready: true, template_id: "t1" });
    expect(cleanCommandDetails({ [C]: { ready: false } }, [C])[C]).toBeUndefined();
  });
  it("ข้อความยาวเท่าที่การ์ดรับได้ ไม่ตัดที่ 300", () => {
    expect(CARD_MESSAGE_MAX).toBe(CARD_TEXT_MAX);
    expect(cleanCommandDetails({ [C]: { message: "ก".repeat(700) } }, [C])[C]?.message).toHaveLength(CARD_TEXT_MAX);
  });
  it("เพิ่มข้อความเอง = มีเนื้อหา · แค่ย้าย/ข้อความตั้งต้น/ช่องลูกค้า = ไม่นับ", () => {
    const base = fillTexts(builtinTemplates()[0].doc, { message: "" });
    const add = (text: string) => ({ ...base, els: [...base.els, newTextEl(base, text, {})] });
    expect(hasOwnContent(add("Happy birthday"), base)).toBe(true);
    expect(hasOwnContent(add("ข้อความ "), base)).toBe(false);
    expect(hasOwnContent({ ...base, els: base.els.map((e) => ({ ...e, x: e.x + 3 })) }, base)).toBe(false);
    expect(hasOwnContent(fillTexts(base, { message: "สวัสดี" }), base)).toBe(false);
  });
});
