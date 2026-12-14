import { describe, it, expect } from "vitest";
import { decideResize, defaultRule, mergeRules, validateImageRulePatch, decisionLabel, UPLOAD_SPOTS, qualitySteps, capNoteText, formatKb, keepsOriginalOnDrive, parseDriveFolderInput } from "@/lib/image-upload-rules";

describe("image upload rules", () => {
  it("default rule keeps each spot's own size via fallbackPx", () => {
    const r = defaultRule("image_attach");
    expect(decideResize(r, "rule", 1200)).toEqual({ kind: "resize", px: 1200, quality: 85, maxKb: null, minQuality: 60, onlyOverKb: null });
    expect(decideResize(defaultRule("image_input"))).toEqual({ kind: "original" });
  });
  it("edited rule wins over fallback; overrides apply this run only", () => {
    const [r] = mergeRules([{ spot_key: "parent_gallery", mode: "none", max_px: 2000, quality: 90, max_kb: 500, min_quality: 70, updated_by: null, updated_at: null }]);
    expect(decideResize(r, "rule", 1500)).toEqual({ kind: "original" });
    expect(decideResize(r, "resize", 1500)).toEqual({ kind: "resize", px: 2000, quality: 90, maxKb: 500, minQuality: 70, onlyOverKb: null });
    expect(decideResize(defaultRule("sku_gallery"), "original", 1500)).toEqual({ kind: "original" });
  });
  it("ask mode", () => {
    const rules = mergeRules([{ spot_key: "sku_gallery", mode: "ask", max_px: 1800, quality: 80, updated_by: null, updated_at: null }]);
    const r = rules.find((x) => x.spot === "sku_gallery")!;
    expect(decideResize(r)).toEqual({ kind: "ask", px: 1800, quality: 80, maxKb: null, minQuality: 60, onlyOverKb: null });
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
    expect("values" in ok && ok.values).toEqual({ mode: "ask", max_px: 2000, quality: 90, max_kb: null, min_quality: 60, only_over_kb: null, format: "keep", keep_drive: false, drive_folder: null, drive_folder_name: null });
    expect(validateImageRulePatch("parent_gallery", cur, { max_kb: 10 }).error).toBeTruthy();
    expect(validateImageRulePatch("parent_gallery", cur, { min_quality: 20 }).error).toBeTruthy();
    const kb = validateImageRulePatch("parent_gallery", cur, { max_kb: "512", min_quality: 70 });
    expect("values" in kb && kb.values.max_kb).toBe(512);
    const cleared = validateImageRulePatch("parent_gallery", { ...cur, max_kb: 500 }, { max_kb: "" });
    expect("values" in cleared && cleared.values.max_kb).toBeNull();
  });
  it("only shrink files over a size (library default 1 MB)", () => {
    const lib = defaultRule("asset_library");
    expect(lib.only_over_kb).toBe(1024);
    expect(decideResize(lib)).toMatchObject({ kind: "resize", onlyOverKb: 1024 });
    expect(decideResize(lib, "resize")).toMatchObject({ kind: "resize", onlyOverKb: null });
    expect(decisionLabel(decideResize(lib))).toBe("ย่อ ≤1,200px (เกิน 1 MB)");
    expect(validateImageRulePatch("asset_library", lib, { only_over_kb: 10 }).error).toBeTruthy();
    const ok = validateImageRulePatch("asset_library", lib, { only_over_kb: "" });
    expect("values" in ok && ok.values.only_over_kb).toBeNull();
  });
  it("max file size helpers", () => {
    expect(qualitySteps(85, 60)).toEqual([79, 73, 67, 61, 60]);
    expect(qualitySteps(100, 90)).toEqual([90]);
    expect(qualitySteps(60, 60)).toEqual([]);
    expect(formatKb(470)).toBe("470 KB");
    expect(formatKb(1536)).toBe("1.5 MB");
    expect(capNoteText("a.jpg", { kb: 470, quality: 82, px: null, over: false }, 500)).toBe("a.jpg: ลดเหลือ 470 KB (คุณภาพ 82%)");
    expect(capNoteText("a.jpg", { kb: 900, quality: 60, px: 800, over: true }, 500)).toContain("ยัง 900 KB");
  });
  it("card images: WebP + keep original on Drive by default (owner 2026-12-14)", () => {
    const r = defaultRule("gift_card");
    expect(decideResize(r)).toEqual({ kind: "resize", px: 1800, quality: 85, maxKb: null, minQuality: 60, onlyOverKb: null, format: "webp" });
    expect(decisionLabel(decideResize(r))).toBe("ย่อ ≤1,800px · WebP");
    expect(keepsOriginalOnDrive(r)).toBe(true);
    expect(keepsOriginalOnDrive(defaultRule("parent_gallery"))).toBe(false);
    // แถวที่บันทึกไว้ก่อนมีช่องใหม่ (null) = ใช้ค่าเริ่มของจุด
    const [g] = mergeRules([{ spot_key: "gift_card", mode: "resize", max_px: 1500, quality: 80, format: null, keep_drive: null, updated_by: null, updated_at: null }]).filter((x) => x.spot === "gift_card");
    expect([g.format, g.keep_drive, g.max_px]).toEqual(["webp", true, 1500]);
    // จุดที่ยังไม่รองรับ = ไม่สนค่าในตาราง
    const pg = mergeRules([{ spot_key: "parent_gallery", mode: "resize", max_px: 1500, quality: 85, format: "webp", keep_drive: true, updated_by: null, updated_at: null }]).find((x) => x.spot === "parent_gallery")!;
    expect([pg.format, pg.keep_drive]).toEqual(["keep", false]);
  });
  it("validates format / Drive patches", () => {
    const cur = defaultRule("gift_card");
    expect(validateImageRulePatch("parent_gallery", defaultRule("parent_gallery"), { format: "webp" }).error).toBeTruthy();
    expect(validateImageRulePatch("parent_gallery", defaultRule("parent_gallery"), { keep_drive: true }).error).toBeTruthy();
    expect(validateImageRulePatch("gift_card", cur, { format: "gif" }).error).toBeTruthy();
    expect(validateImageRulePatch("gift_card", cur, { keep_drive: "yes" }).error).toBeTruthy();
    expect(validateImageRulePatch("gift_card", cur, { drive_folder: "not a link" }).error).toBeTruthy();
    const f = validateImageRulePatch("gift_card", cur, { format: "keep", keep_drive: false, drive_folder: "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp?usp=sharing" });
    expect("values" in f && [f.values.format, f.values.keep_drive, f.values.drive_folder, f.values.drive_folder_name]).toEqual(["keep", false, "1AbCdEfGhIjKlMnOp", null]);
    const cleared = validateImageRulePatch("gift_card", { ...cur, drive_folder: "1AbCdEfGhIjKlMnOp", drive_folder_name: "x" }, { drive_folder: null });
    expect("values" in cleared && [cleared.values.drive_folder, cleared.values.drive_folder_name]).toEqual([null, null]);
    expect(parseDriveFolderInput("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp")).toBe("1AbCdEfGhIjKlMnOp");
    expect(parseDriveFolderInput("1AbCdEfGhIjKlMnOp")).toBe("1AbCdEfGhIjKlMnOp");
    expect(parseDriveFolderInput("https://example.com/x")).toBeNull();
  });
});
