import { describe, expect, it } from "vitest";
import { findForbiddenKey } from "@/lib/customer-portal";
import {
  groupPortalImages, isCustomerImageKey, isNewImageDate, matchPortalProduct, sortPortalProducts, PORTAL_THUMB_W, PORTAL_VIEW_W,
} from "@/lib/customer-portal/images-rules";
import { fullImageUrl, imageFileName } from "@/app/a/portal/images-save";

const url = (k: string, w: number) => `/api/r2-image?key=${encodeURIComponent(k)}&w=${w}`;

describe("customer portal — images rules", () => {
  it("only real image files go to customers", () => {
    expect(isCustomerImageKey("product_skus/a/1.jpg")).toBe(true);
    expect(isCustomerImageKey("product_skus/a/1")).toBe(true);
    expect(isCustomerImageKey("parent_skus/a/spec.pdf")).toBe(false);
    expect(isCustomerImageKey("library/x/art.AI")).toBe(false);
    expect(isCustomerImageKey("library/x/logo.svg")).toBe(false);
    expect(isCustomerImageKey("drive:abc")).toBe(false);
    expect(isCustomerImageKey("a/1.jpg", "application/pdf")).toBe(false);
    expect(isCustomerImageKey("", null)).toBe(false);
  });

  it("new badge = images added within 30 days", () => {
    const now = Date.parse("2026-12-03T00:00:00Z");
    expect(isNewImageDate("2026-11-20T00:00:00Z", now)).toBe(true);
    expect(isNewImageDate("2026-10-01T00:00:00Z", now)).toBe(false);
    expect(isNewImageDate(null, now)).toBe(false);
    expect(isNewImageDate("junk", now)).toBe(false);
  });

  it("sort: new first (latest first), rest by code (numeric)", () => {
    const s = sortPortalProducts([
      { code: "GG10", is_new: false, latest_at: null },
      { code: "GG2", is_new: false, latest_at: null },
      { code: "GG5", is_new: true, latest_at: "2026-11-01" },
      { code: "GG9", is_new: true, latest_at: "2026-11-25" },
    ]);
    expect(s.map((x) => x.code)).toEqual(["GG9", "GG5", "GG2", "GG10"]);
  });

  it("search by code / name, all words, any case", () => {
    const p = { code: "GG-TOTE01", name: "กระเป๋าผ้าโท้ท" };
    expect(matchPortalProduct(p, "tote")).toBe(true);
    expect(matchPortalProduct(p, "gg กระเป๋า")).toBe(true);
    expect(matchPortalProduct(p, "gg เป้")).toBe(false);
    expect(matchPortalProduct(p, "  ")).toBe(true);
  });

  it("groups: model → each colour (same colour merged) → details; drops filtered", () => {
    const { images, groups } = groupPortalImages([
      { key: "p1.jpg", group: "parent" },
      { key: "d1.jpg", group: "desc" },
      { key: "s1.jpg", group: "sku", sku: "GG01-01" },
      { key: "s2.jpg", group: "sku", sku: "GG01-01S" },
      { key: "s3.jpg", group: "sku", sku: "GG01-02" },
      { key: "old.jpg", group: "sku", sku: "GG01-09" },
    ], {
      code: "GG01",
      colorOf: (c) => ({ "GG01-01": "ดำ", "GG01-01S": "ดำ", "GG01-02": "" } as Record<string, string>)[c] ?? "",
      keep: (r) => r.sku !== "GG01-09",
      url,
    });
    expect(groups.map((g) => [g.label, g.count])).toEqual([["รูปรุ่น", 1], ["ดำ", 2], ["GG01-02", 1], ["รายละเอียด", 1]]);
    expect(images.map((i) => i.group)).toEqual(["parent", "c:ดำ", "c:ดำ", "c:gg01-02", "desc"]);
    expect(images[0].url).toContain(`w=${PORTAL_VIEW_W}`);
    expect(images[0].thumb_url).toContain(`w=${PORTAL_THUMB_W}`);
  });

  it("output keys pass the leak guard", () => {
    const { images, groups } = groupPortalImages([{ key: "p.jpg", group: "parent" }], { code: "X", colorOf: () => "", keep: () => true, url });
    const product = { id: "1", code: "X", name: "n", brand: "b", thumb_url: "u", image_count: 1, latest_at: null, is_new: false };
    expect(findForbiddenKey({ ready: true, no_brand: false, products: [product] })).toBeNull();
    expect(findForbiddenKey({ ready: true, product: { ...product, groups, images } })).toBeNull();
  });

  it("save helpers: full-size url + safe file name", () => {
    expect(fullImageUrl("/api/r2-image?key=a%2Fb.jpg&w=1600")).toBe("/api/r2-image?key=a%2Fb.jpg");
    expect(fullImageUrl("/api/r2-image?key=a&w=1600&q=85")).toBe("/api/r2-image?key=a&q=85");
    expect(imageFileName("GG01 · ดำ", 0)).toBe("GG01_ดำ_1.jpg");
  });
});
