import { describe, it, expect } from "vitest";
import { scoreStorefrontCandidates, pickForAi, parseStorefrontAiPlan, aiPlanToBlocks, type StorefrontCandidate } from "@/lib/storefront-ai";

const c = (code: string, x: Partial<StorefrontCandidate> = {}): StorefrontCandidate => ({
  parent_sku_id: `id-${code}`, code, name: code, image_key: null, label: null, sold_30d: 0, sold_14d: 0, stock_shop: null, days_cover: null, ...x,
});

describe("storefront-ai", () => {
  it("คะแนน: ขายดีมีของ > ขายดีแต่ของใกล้หมด · ตัดป้ายหมด/ของแถม · Hero ได้โบนัส", () => {
    const out = scoreStorefrontCandidates([
      c("A", { sold_30d: 100, sold_14d: 50, stock_shop: 300, days_cover: 90 }),
      c("B", { sold_30d: 100, sold_14d: 50, stock_shop: 20, days_cover: 6 }),
      c("C", { label: "Out Of Stock", sold_30d: 200 }),
      c("D", { label: "Free สินค้าสำหรับแถม" }),
      c("E", { label: "Hero Products" }),
    ]);
    expect(out.map((r) => r.code)).not.toContain("C");
    expect(out.map((r) => r.code)).not.toContain("D");
    const s = (k: string) => out.find((r) => r.code === k)!;
    expect(s("A").score).toBeGreaterThan(s("B").score);
    expect(s("E").role).toBe("hero");
    expect(s("A").role).toBe("bestseller");
    expect(out.every((r) => r.score >= 0 && r.score <= 100)).toBe(true);
  });
  it("pickForAi เติมของควรระบายแม้คะแนนต่ำ", () => {
    const rows = scoreStorefrontCandidates([
      ...Array.from({ length: 5 }, (_, i) => c(`T${i}`, { sold_30d: 50 + i, stock_shop: 100, days_cover: 60 })),
      c("SLOW", { sold_30d: 0, stock_shop: 500 }),
    ]);
    const picked = pickForAi(rows, 3, 2).map((r) => r.code);
    expect(picked).toHaveLength(4);
    expect(picked).toContain("SLOW");
  });
  it("parse: ทิ้งชนิดบล็อกที่ไม่มี · ทิ้งรหัสที่ AI แต่งขึ้น · แก้ตัวพิมพ์รหัส", () => {
    const plan = parseStorefrontAiPlan({
      picks: [{ code: "a1", role: "hero", reason_th: "ขายดี" }, { code: "FAKE" }, { code: "A1" }],
      layout: [{ kind: "nope" }, { kind: "featured_products", title_th: "ขายดี", product_codes: ["a1", "FAKE"] }, { kind: "text", text_th: "สวัสดี" }],
    }, ["A1", "B2"]);
    expect(plan.picks).toEqual([{ code: "A1", role: "hero", reason_th: "ขายดี", reason_en: "" }]);
    expect(plan.layout.map((l) => l.kind)).toEqual(["featured_products", "text"]);
    expect(plan.layout[0].product_codes).toEqual(["A1"]);
    const blocks = aiPlanToBlocks(plan.layout, new Map([["A1", { parent_sku_id: "id-A1", code: "A1", name: "x", image_key: "k" }]]));
    expect(blocks[0].products?.[0].image_key).toBe("k");
    expect(blocks[1].text).toBe("สวัสดี");
  });
});
