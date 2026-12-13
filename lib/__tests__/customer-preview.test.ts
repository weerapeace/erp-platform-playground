import { describe, expect, it } from "vitest";
import { draftHasContent, draftLabel, emptyDraft, normalizeDraft, previewFileName, previewStyles, sheetTiles, toggleColor, PREVIEW_MAX_COLORS } from "@/lib/customer-preview";

describe("customer preview rules", () => {
  it("all styles = 3 engraving types in order", () => {
    expect(previewStyles("all")).toEqual(["พิมพ์จม", "ฟอยเงิน", "ฟอยทอง"]);
    expect(previewStyles("ฟอยทอง")).toEqual(["ฟอยทอง"]);
  });

  it("toggleColor keeps at least one colour and caps the count", () => {
    expect(toggleColor(["a"], "a")).toEqual(["a"]);
    expect(toggleColor(["a", "b"], "a")).toEqual(["b"]);
    const many = ["a", "b", "c", "d"].slice(0, PREVIEW_MAX_COLORS);
    const next = toggleColor(many, "z");
    expect(next).toHaveLength(PREVIEW_MAX_COLORS);
    expect(next[next.length - 1]).toBe("z");
    expect(next).not.toContain("a");
  });

  it("sheetTiles = colours × styles (no colour → first colour of the model)", () => {
    expect(sheetTiles("all", ["x", "y"])).toHaveLength(6);
    expect(sheetTiles("พิมพ์จม", [])).toEqual([{ type: "พิมพ์จม", colorId: null }]);
    expect(sheetTiles("all", ["x"]).map((t) => t.type)).toEqual(["พิมพ์จม", "ฟอยเงิน", "ฟอยทอง"]);
  });

  it("empty draft is not remembered; typing a name is", () => {
    const d = emptyDraft("pv-1");
    expect(draftHasContent(d)).toBe(false);
    expect(draftHasContent({ ...d, engrave: { ...d.engrave, text: "ANNA" } })).toBe(true);
    expect(draftLabel({ ...d, title: "คุณเอ", engrave: { ...d.engrave, text: "ANNA", model: { id: "1", code: "WK45", name: "Wallet" } } })).toBe("คุณเอ · ANNA · WK45");
    expect(draftLabel({ ...d, card: { ...d.card, message: "สุขสันต์วันเกิด" } })).toBe("สุขสันต์วันเกิด");
  });

  it("normalizeDraft repairs broken local data", () => {
    expect(normalizeDraft(null)).toBeNull();
    expect(normalizeDraft({ title: "x" })).toBeNull();
    const d = normalizeDraft({ id: "pv-2", engrave: { style: "อะไร", position: "ซ้าย", colorIds: ["a", 3, "b", "c", "d", "e"], model: { id: "p", code: "" } }, card: { message: 5 }, tab: "x" });
    expect(d?.engrave.style).toBe("all");
    expect(d?.engrave.position).toBe("มุมขวา");
    expect(d?.engrave.colorIds).toEqual(["a", "b", "c", "d"]);
    expect(d?.engrave.model).toBeNull();
    expect(d?.card.message).toBe("");
    expect(d?.tab).toBe("engrave");
  });

  it("file names", () => {
    const d = { ...emptyDraft("pv-3"), engrave: { ...emptyDraft().engrave, text: " ANNA ", model: { id: "1", code: "WK45", name: "W" } } };
    expect(previewFileName("engrave", d, true)).toBe("ตัวอย่างสลัก WK45 ANNA");
    expect(previewFileName("card", { ...d, title: "คุณบี" }, false)).toBe("Card preview คุณบี");
  });
});
