import { describe, expect, it } from "vitest";
import { ELEMENT_CATEGORIES, ELEMENT_STYLES, elementCategory, freepikTerms, guessCategory, isElementCategory } from "@/lib/creative-studio-elements";

describe("Creative Studio round 15 — sticker categories", () => {
  it("8 categories, unique keys, valid styles", () => {
    expect(ELEMENT_CATEGORIES).toHaveLength(8);
    expect(new Set(ELEMENT_CATEGORIES.map((c) => c.key)).size).toBe(8);
    const styles = new Set(ELEMENT_STYLES.map((s) => s.key));
    for (const c of ELEMENT_CATEGORIES) {
      expect(styles.has(c.style)).toBe(true);
      expect(c.icon.startsWith("i:")).toBe(true);
      expect(c.terms.length).toBeGreaterThan(0);
    }
    expect(elementCategory("sale")?.key).toBe("sale");
    expect(elementCategory("nope")).toBeNull();
    expect(isElementCategory("ribbon")).toBe(true);
    expect(isElementCategory("x")).toBe(false);
  });

  it("guesses a category from text, then from box type", () => {
    expect(guessCategory("Red SALE 50% badge", null)).toBe("sale");
    expect(guessCategory("ริบบิ้นของขวัญ", null)).toBe("ribbon");
    expect(guessCategory("", "icon")).toBe("icon");
    expect(guessCategory("", "badge")).toBe("sale");
    expect(guessCategory("", "deco")).toBe("sparkle");
  });

  it("makes short English Freepik terms from a long description", () => {
    const long = "A bright red rounded ribbon banner in #e11d48 with bold white text saying SALE, flat style, transparent background, high resolution";
    const terms = freepikTerms(long, "ribbon");
    expect(terms.length).toBeGreaterThan(0);
    expect(terms.length).toBeLessThanOrEqual(6);
    for (const k of terms) {
      expect(k).not.toMatch(/#|transparent|background|resolution/i);
      expect(k.split(" ").length).toBeLessThanOrEqual(4);
    }
    expect(freepikTerms("", "sale").length).toBeGreaterThan(0);
  });
});
