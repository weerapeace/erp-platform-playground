import { describe, expect, it } from "vitest";
import { DEFAULT_MULTS, applyMult, cleanMults, multLabel, parseMults } from "@/lib/qty-multiply";

describe("qty multiply", () => {
  it("multiplies and divides back", () => {
    const a = applyMult(10, 1, 2);
    expect(a).toEqual({ value: 20, factor: 2 });
    expect(applyMult(a.value, a.factor, 1 / 2)).toEqual({ value: 10, factor: 1 });
  });
  it("labels", () => {
    expect(multLabel(1)).toBe("");
    expect(multLabel(2)).toBe("×2");
    expect(multLabel(0.5)).toBe("÷2");
  });
  it("cleans button sets", () => {
    expect(parseMults("3, 2, x, 2, 0.5")).toEqual([2, 3]);
    expect(cleanMults(null)).toEqual(DEFAULT_MULTS);
    expect(cleanMults([])).toEqual(DEFAULT_MULTS);
  });
});
