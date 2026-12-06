import { describe, it, expect } from "vitest";
import { effectiveResize, parseResizeSettings, resizableType, looksAlreadySmall, fmtBytes, DEFAULT_RESIZE_SETTINGS } from "@/lib/image-library-resize";

describe("library image resize helpers", () => {
  it("presets and custom values", () => {
    expect(effectiveResize(DEFAULT_RESIZE_SETTINGS)).toEqual({ px: 1600, quality: 82, maxKb: null });
    expect(effectiveResize({ ...DEFAULT_RESIZE_SETTINGS, preset: "large" }).px).toBe(2400);
    expect(effectiveResize({ ...DEFAULT_RESIZE_SETTINGS, preset: "custom", px: 50, quality: 300, maxKb: 500 })).toEqual({ px: 200, quality: 100, maxKb: 500 });
  });
  it("parses remembered settings safely", () => {
    expect(parseResizeSettings(null)).toBeNull();
    expect(parseResizeSettings({ preset: "x", format: "gif", target: "copy" })).toMatchObject({ preset: "web", format: "auto", target: "copy" });
  });
  it("images only", () => {
    expect(resizableType({ asset_type: "image", content_type: "image/png" })).toBe("image/png");
    expect(resizableType({ asset_type: "image", content_type: null, ext: "JPG" })).toBe("image/jpeg");
    expect(resizableType({ asset_type: "image", content_type: "image/gif" })).toBeNull();
    expect(resizableType({ asset_type: "image", content_type: "image/svg+xml" })).toBeNull();
    expect(resizableType({ asset_type: "video", content_type: "video/mp4" })).toBeNull();
  });
  it("already small", () => {
    expect(looksAlreadySmall({ width: 900, height: 600, size_bytes: 200_000 }, { px: 1600, maxKb: null })).toBe(true);
    expect(looksAlreadySmall({ width: 3000, height: 2000, size_bytes: 200_000 }, { px: 1600, maxKb: null })).toBe(false);
    expect(looksAlreadySmall({ width: 900, height: 600, size_bytes: 900_000 }, { px: 1600, maxKb: 500 })).toBe(false);
    expect(fmtBytes(2.8 * 1024 * 1024)).toBe("2.8 MB");
  });
});
