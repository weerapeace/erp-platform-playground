// 🌐 ทุกขนาดการ์ด / ฟอนต์ในตัว / สติ๊กเกอร์ ต้องมีป้ายอังกฤษ (เพิ่มรายการใหม่แล้วลืมใส่ = เทสต์แดง)
import { describe, expect, it } from "vitest";
import { CARD_FONTS, CARD_FONT_LABEL_EN, CARD_SIZES, CARD_SIZE_LABEL_EN, STICKERS, STICKER_LABEL_EN, cardStatus } from "@/lib/gift-card-design";

describe("gift card English labels", () => {
  it("every card size has an English label", () => {
    expect(CARD_SIZES.filter((s) => !CARD_SIZE_LABEL_EN[s.key]).map((s) => s.key)).toEqual([]);
  });
  it("every built-in font has an English label", () => {
    expect(CARD_FONTS.filter((f) => !CARD_FONT_LABEL_EN[f.family]).map((f) => f.family)).toEqual([]);
  });
  it("every sticker has an English label", () => {
    expect(STICKERS.filter((s) => !STICKER_LABEL_EN[s.key]).map((s) => s.key)).toEqual([]);
  });
  it("card status has an English label", () => {
    expect([cardStatus(null), cardStatus({}), cardStatus({ printed_at: "x" }), cardStatus({ hand_written_at: "x" })].map((s) => s.label_en)).toEqual(["Not written", "Draft", "Printed", "Hand-written"]);
  });
});
