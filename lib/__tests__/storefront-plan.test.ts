import { describe, expect, it } from "vitest";
import { blockFromPlan, isStorefrontPlan, planBlockKind, planShops, planUsage, type StorefrontPlanItem } from "@/lib/storefront-plan";
import { sanitizeBlocks } from "@/lib/storefront-blocks";
import { previewCut } from "@/lib/wip-board";

const item = (p: Partial<StorefrontPlanItem> = {}): StorefrontPlanItem => ({
  id: "c1", content_no: "CN-1", title: "แบนเนอร์ 1.1", post_type: "image", job_type: null, brand_id: null, brand_label: null, campaign_label: null, date: null,
  shops: ["shopee"], images: [], shop_images: {}, products: [], video_url: null, used_in: [], ...p,
});

describe("แผนคอนเทนต์ → บล็อกหน้าร้าน", () => {
  it("tiktok ในแผนคือโซเชียล ไม่นับเป็นร้าน", () => {
    expect(planShops(["tiktok", "tiktok_shop", "shopee", "facebook"])).toEqual(["tiktok", "shopee"]);
    expect(isStorefrontPlan({ platforms: ["tiktok", "facebook"] })).toBe(false);
    expect(isStorefrontPlan({ platforms: ["facebook"], job_type: "shop_banner" })).toBe(true);
    expect(isStorefrontPlan({ platforms: ["shopee"], post_type: "story" })).toBe(false);
    expect(isStorefrontPlan({ platforms: ["shopee"], post_type: "image,story" })).toBe(true);
  });
  it("เลือกชนิดบล็อกตามแผน", () => {
    expect(planBlockKind(item({ post_type: "reel" }))).toBe("video");
    expect(planBlockKind(item({ post_type: "album" }))).toBe("carousel");
    expect(planBlockKind(item({ images: ["a", "b"] }))).toBe("carousel");
    expect(planBlockKind(item())).toBe("single_image");
  });
  it("บล็อกพารูป สินค้า และที่มาไปด้วย และรอดการทำความสะอาดตอนบันทึก", () => {
    const b = blockFromPlan(item({ images: ["a"], shop_images: { lazada: ["l1", "l2"] }, products: [{ parent_sku_id: "p1", code: "TTM1", name: "x", image_key: null }] }));
    const [s] = sanitizeBlocks([b]);
    expect(s).toMatchObject({ kind: "single_image", title: "แบนเนอร์ 1.1", plan_content_id: "c1", images: { all: ["a"], lazada: ["l1"] } });
    expect(s.products?.[0].code).toBe("TTM1");
  });
  it("นับว่าแผนถูกใช้ในเวอร์ชันไหน (ซ้ำในเวอร์ชันเดียวนับครั้งเดียว)", () => {
    const u = planUsage([{ id: "d1", name: "A", status: "live", blocks: [{ plan_content_id: "c1" }, { plan_content_id: "c1" }, {}] }, { id: "d2", name: "B", status: null, blocks: null }]);
    expect(u.get("c1")).toEqual([{ design_id: "d1", name: "A", name_en: null, status: "live" }]);
    expect(u.size).toBe(1);
  });
});

describe("ย่อช่องงาน", () => {
  it("เกินจำนวน = ตัดและบอกที่เหลือ · Infinity = เห็นครบ", () => {
    expect(previewCut([1, 2, 3], 2)).toEqual({ shown: [1, 2], hidden: 1 });
    expect(previewCut([1, 2], 2).hidden).toBe(0);
    expect(previewCut([1, 2, 3], Infinity).shown).toHaveLength(3);
  });
});
