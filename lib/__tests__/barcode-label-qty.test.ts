import { describe, it, expect } from "vitest";
import { labelQty, labelCellSize, countLabelOpts } from "@/components/barcode-print/labels";

describe("label qty mode", () => {
  it("count follows counted, min 1, max 999", () => {
    expect(labelQty("count", 4)).toBe(4); expect(labelQty("count", 0)).toBe(1); expect(labelQty("count", 2.6)).toBe(3); expect(labelQty("count", 5000)).toBe(999);
  });
  it("one and custom", () => { expect(labelQty("one", 9)).toBe(1); expect(labelQty("custom", 9, 3)).toBe(3); expect(labelQty("custom", 9, 0)).toBe(1); });
  it("cell size", () => {
    expect(labelCellSize(countLabelOpts())).toEqual({ w: 40, h: 25 });
    expect(labelCellSize({ custom: null, preset: "a4-3x8" }).w).toBeGreaterThan(60);
  });
});

import { presetToCustom, paperKeyOf, nearestSizeStep, labelKindOf, labelKindPatch } from "@/components/barcode-print/labels";
describe("page align helpers", () => {
  it("A4 preset converts to a custom layout that still fits every row", () => {
    const c = presetToCustom("a4-3x8");
    expect(c.mode).toBe("a4");
    const rows = Math.floor((297 - c.mTop - c.mBottom + c.gapY) / (c.labelH + c.gapY));
    expect(rows).toBe(8);
    expect(paperKeyOf(c)).toMatch(/^a4:/);
  });
  it("size steps and kind", () => {
    expect(nearestSizeStep(14, 14)).toBe(1); expect(nearestSizeStep(19.6, 14)).toBe(3);
    expect(labelKindOf(labelKindPatch("both"))).toBe("both"); expect(labelKindOf(labelKindPatch("qr"))).toBe("qr");
  });
});

import { encodeForFormat, resolveBarcode, gs1CheckDigit } from "@/components/barcode-print/labels";
describe("barcode formats", () => {
  it("adds/validates GS1 check digits", () => {
    expect(gs1CheckDigit("885123456789")).toBe(Number(encodeForFormat("EAN13", "885123456789")!.slice(-1)));
    expect(encodeForFormat("EAN13", "4006381333931")).toBe("4006381333931");
    expect(encodeForFormat("EAN13", "4006381333932")).toBeNull();
    expect(encodeForFormat("EAN13", "400638133393")).toBe("4006381333931");
    expect(encodeForFormat("UPC", "03600029145")).toBe("036000291452");
  });
  it("SKU codes fall back to Code 128 for digit-only types", () => {
    expect(encodeForFormat("EAN13", "KR44-01")).toBeNull();
    expect(resolveBarcode("EAN13", "KR44-01")).toEqual({ format: "CODE128", value: "KR44-01", fellBack: true });
    expect(resolveBarcode("EAN13", "KR44-01", false)).toBeNull();
    expect(resolveBarcode("CODE93", "kr44-01")).toEqual({ format: "CODE93", value: "KR44-01", fellBack: false });
    expect(encodeForFormat("ITF", "123")).toBeNull();
  });
});
