import { describe, it, expect } from "vitest";
import { decideResize, defaultRule, mergeRules, validateImageRulePatch, decisionLabel, UPLOAD_SPOTS } from "@/lib/image-upload-rules";

describe("image upload rules", () => {
  it("default rule keeps each spot's own size via fallbackPx", () => {
    const r = defaultRule("image_attach");
    expect(decideResize(r, "rule", 1200)).toEqual({ kind: "resize", px: 1200, quality: 85 });
    expect(decideResize(defaultRule("image_input"))).toEqual({ kind: "original" });
  });
  it("edited rule wins over fallback; overrides apply this run only", () => {
    const [r] = mergeRules([{ spot_key: "parent_gallery", mode: "none", max_px: 2000, quality: 90, updated_by: null, updated_at: null }]);
    expect(decideResize(r, "rule", 1500)).toEqual({ kind: "original" });
    expect(decideResize(r, "resize", 1500)).toEqual({ kind: "resize", px: 2000, quality: 90 });
    expect(decideResize(defaultRule("sku_gallery"), "original", 1500)).toEqual({ kind: "original" });
  });
  it("ask mode", () => {
    const rules = mergeRules([{ spot_key: "sku_gallery", mode: "ask", max_px: 1800, quality: 80, updated_by: null, updated_at: null }]);
    const r = rules.find((x) => x.spot === "sku_gallery")!;
    expect(decideResize(r)).toEqual({ kind: "ask", px: 1800, quality: 80 });
    expect(decisionLabel({ kind: "ask", px: 1, quality: 1 })).toBe("ถามตอนอัป");
  });
  it("mergeRules returns every spot in order", () => {
    expect(mergeRules([]).map((r) => r.spot)).toEqual(UPLOAD_SPOTS.map((s) => s.key));
  });
  it("validates patches", () => {
    const cur = defaultRule("parent_gallery");
    expect(validateImageRulePatch("parent_gallery", cur, { max_px: 100 }).error).toBeTruthy();
    expect(validateImageRulePatch("parent_gallery", cur, { max_px: null }).error).toBeTruthy();
    expect(validateImageRulePatch("product_router", defaultRule("product_router"), { max_px: null }).error).toBeUndefined();
    expect(validateImageRulePatch("parent_gallery", cur, { quality: 101 }).error).toBeTruthy();
    expect(validateImageRulePatch("parent_gallery", cur, { mode: "x" }).error).toBeTruthy();
    const ok = validateImageRulePatch("parent_gallery", cur, { mode: "ask", max_px: "2000", quality: 90 });
    expect("values" in ok && ok.values).toEqual({ mode: "ask", max_px: 2000, quality: 90 });
  });
});
