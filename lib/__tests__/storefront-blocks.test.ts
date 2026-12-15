import { describe, it, expect } from "vitest";
import { STOREFRONT_BLOCKS, STOREFRONT_PLATFORMS, isAllPlatforms, suggestAlt, quotaUse, quotaOverflows, sanitizeBlocks, newBlock, blockDef, storefrontZipPlan } from "@/lib/storefront-blocks";

describe("storefront-blocks", () => {
  it("มีบล็อกตามที่ตกลง: 3 ร้าน 12 · 2 ร้าน 8 · ร้านเดียว 7", () => {
    const count = (n: number) => STOREFRONT_BLOCKS.filter((b) => STOREFRONT_PLATFORMS.filter((p) => b.platforms[p]).length === n).length;
    expect(count(3)).toBe(12);
    expect(count(2)).toBe(8);
    expect(count(1)).toBe(7);
  });
  it("kind ไม่ซ้ำ และตัวแทน (alt) ชี้บล็อกที่มีจริง", () => {
    const kinds = STOREFRONT_BLOCKS.map((b) => b.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    for (const b of STOREFRONT_BLOCKS) for (const a of b.alt ?? []) expect(blockDef(a), `${b.kind} → ${a}`).toBeTruthy();
  });
  it("บล็อกที่ไม่ได้มีทุกร้าน มีตัวแทนให้ทุกร้านที่ขาด", () => {
    for (const b of STOREFRONT_BLOCKS) {
      if (isAllPlatforms(b)) continue;
      for (const p of STOREFRONT_PLATFORMS) if (!b.platforms[p]) expect(suggestAlt(b.kind, p)?.platforms[p], `${b.kind} @ ${p}`).toBeTruthy();
    }
  });
  it("นับโควต้าและเตือนเมื่อเกิน", () => {
    const blocks = [newBlock("flash_sale"), newBlock("flash_sale"), newBlock("single_image")];
    expect(quotaUse(blocks, "shopee").get("flash_sale")).toEqual({ used: 2, max: 1 });
    expect(quotaOverflows(blocks).map((o) => o.platform).sort()).toEqual(["lazada", "shopee", "tiktok"]);
  });
  it("sanitizeBlocks ทิ้งชนิดที่ไม่รู้จัก และ id ซ้ำ", () => {
    const out = sanitizeBlocks([{ id: "a", kind: "single_image", title: "x", images: { all: ["k1"] } }, { id: "a", kind: "text" }, { kind: "nope" }, null]);
    expect(out.map((b) => b.kind)).toEqual(["single_image", "text"]);
    expect(new Set(out.map((b) => b.id)).size).toBe(2);
    expect(out[0].images?.all).toEqual(["k1"]);
  });
  it("sanitizeBlocks เก็บจุดกด (ตัดพิกัดให้อยู่ 0-100) และป้ายรูป", () => {
    const [b] = sanitizeBlocks([{ id: "h", kind: "hotspot", regions: [{ id: "r1", x: -5, y: 20, w: 150, h: 10, parent_sku_id: "p1" }, { x: 1 }], captions: [{ th: "ก", en: "A" }] }]);
    expect(b.regions).toEqual([{ id: "r1", x: 0, y: 20, w: 100, h: 10, parent_sku_id: "p1" }]);
    expect(b.captions).toEqual([{ th: "ก", en: "A" }]);
  });
  it("แผนไฟล์ zip: โฟลเดอร์ละร้าน · รูปเฉพาะร้านทับรูปรวม · ข้ามบล็อกที่ร้านไม่มี", () => {
    const blocks = sanitizeBlocks([
      { id: "a", kind: "single_image", images: { all: ["k-all"], lazada: ["k-laz"] } },
      { id: "b", kind: "video", images: { all: ["k-vid"] }, products: [{ parent_sku_id: "p", code: "SKU1", name: "x" }] },
    ]);
    const plan = storefrontZipPlan(blocks);
    const byShop = (p: string) => plan.files.filter((f) => f.path.startsWith(p + "/")).map((f) => f.key);
    expect(byShop("Shopee")).toEqual(["k-all", "k-vid"]);
    expect(byShop("Lazada")).toEqual(["k-laz", "k-vid"]);
    expect(byShop("TikTok Shop")).toEqual(["k-all"]);   // TikTok ไม่มีบล็อกวิดีโอ = ข้าม
    expect(plan.guides.find((g) => g.path.startsWith("Shopee/"))?.text).toContain("SKU1");
  });
});
