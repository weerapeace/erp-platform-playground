import { describe, it, expect } from "vitest";
import { decideResize, defaultRule, RESIZE_SIZE_CHOICES } from "@/lib/image-upload-rules";
import { resizeResultText } from "@/lib/upload-resize-apply";

describe("size buttons (ImageDropBox / ResizeToggle)", () => {
  it("a size button resizes every file to that px, even when the spot keeps originals", () => {
    expect(RESIZE_SIZE_CHOICES).toEqual([800, 1200, 1600, 2400]);
    const d = decideResize(defaultRule("image_input"), 1200);
    expect(d).toMatchObject({ kind: "resize", px: 1200, onlyOverKb: null });
  });
  it("the gift card spot keeps WebP when a size is picked", () => {
    expect(decideResize(defaultRule("gift_card"), 800)).toMatchObject({ kind: "resize", px: 800, format: "webp" });
  });
  it("result text shows px and size change", () => {
    expect(resizeResultText({ name: "ribbon.png", fromPx: 4000, toPx: 1800, fromBytes: 6.2 * 1024 * 1024, toBytes: 410 * 1024 }, "th"))
      .toBe("ribbon.png ย่อจาก 4,000 → 1,800px · 6.2 MB → 410 KB");
    expect(resizeResultText({ name: "a.png", fromPx: 500, toPx: 500, fromBytes: 2048, toBytes: 2048 }, "en", 3)).toBe("a.png kept as is 500px · 2 KB (+2 more)");
  });
});
