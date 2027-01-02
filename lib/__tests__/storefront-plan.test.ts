import { describe, expect, it } from "vitest";
import { blockFromPlan, isStorefrontPlan, planBlockKind, planFallbacks, planShops, planUsage, storefrontPeriod, type StorefrontPlanItem } from "@/lib/storefront-plan";
import { sanitizeBlocks } from "@/lib/storefront-blocks";
import { previewCut } from "@/lib/wip-board";

const item = (p: Partial<StorefrontPlanItem> = {}): StorefrontPlanItem => ({
  id: "c1", content_no: "CN-1", title: "แบนเนอร์ 1.1", post_type: "image", job_type: null, brand_id: null, brand_label: null, campaign_label: null, date: null,
  shops: ["shopee"], images: [], ref_images: [], shop_images: {}, products: [], video_url: null, used_in: [], ...p,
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

describe("รูปจากแผนในช่องที่ยังว่าง", () => {
  const jan = storefrontPeriod("2027-01-15");
  const img = (id: string, p = {}) => ({ id, kind: "single_image", ...p });
  it("บล็อกที่ผูกแผน: มีรูปจริงใช้รูปจริง ไม่มีใช้อ้างอิง · มีรูปแล้วไม่ยุ่ง", () => {
    const plans = [item({ id: "c1", ref_images: ["r"] }), item({ id: "c2", images: ["real"], ref_images: ["r2"] })];
    const m = planFallbacks([img("a", { plan_content_id: "c1" }), img("b", { plan_content_id: "c2" }), img("c", { images: { all: ["x"] }, plan_content_id: "c1" })], plans, "shopee", jan);
    expect(m.get("a")).toMatchObject({ keys: ["r"], real: false });
    expect(m.get("b")).toMatchObject({ keys: ["real"], real: true });
    expect(m.has("c")).toBe(false);
  });
  it("บล็อกไม่ผูก: ใช้แผนในช่วงเดียวกัน ร้านเดียวกัน ใบละบล็อก ตามวัน", () => {
    const plans = [item({ id: "late", date: "2027-01-20", ref_images: ["l"] }), item({ id: "early", date: "2027-01-02", ref_images: ["e"] }),
      item({ id: "feb", date: "2027-02-02", ref_images: ["f"] }), item({ id: "lz", date: "2027-01-01", shops: ["lazada"], ref_images: ["z"] })];
    const m = planFallbacks([img("a"), img("b"), img("c")], plans, "shopee", jan);
    expect([m.get("a")?.plan_id, m.get("b")?.plan_id, m.has("c")]).toEqual(["early", "late", false]);
  });
  it("ช่วง = แคมเปญก่อน ไม่มีใช้ทั้งเดือน", () => {
    expect(jan).toEqual({ from: "2027-01-01", to: "2027-01-31" });
    expect(storefrontPeriod("2027-01-15", { start: "2027-01-25", end: "2027-02-05" })).toEqual({ from: "2027-01-25", to: "2027-02-05" });
  });
});
