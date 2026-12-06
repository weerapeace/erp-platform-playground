import { describe, expect, it } from "vitest";
import { CLOSED_STALE_DAYS, inShopQueue, isClosedStale, notListedGroup, shopUpdatedAt } from "@/lib/platform-listing-health";

// สเปก 6 ธ.ค. ส่วน 2 — ตัวกรอง "ปิดขายเกิน 90 วัน" + กองในแท็บ "ยังไม่ลง"
describe("shopUpdatedAt", () => {
  it("อ่านวันที่ร้านแก้สินค้าล่าสุด ตามหน่วยของแต่ละร้าน", () => {
    expect(shopUpdatedAt("shopee", { shopee: { update_time: 1786163380 } })).toBe(new Date(1786163380 * 1000).toISOString());
    expect(shopUpdatedAt("tiktok", { tiktok: { update_time: "1764994783" } })).toBe(new Date(1764994783 * 1000).toISOString());
    expect(shopUpdatedAt("lazada", { lazada: { updated_time: "1796316415189" } })).toBe(new Date(1796316415189).toISOString());
  });
  it("LINE / เว็บ / ไม่มีข้อมูล = null", () => {
    expect(shopUpdatedAt("line_shopping", { line: { id: 1 } })).toBeNull();
    expect(shopUpdatedAt("website", { website: {} })).toBeNull();
    expect(shopUpdatedAt("shopee", null)).toBeNull();
    expect(shopUpdatedAt("shopee", { shopee: { update_time: 0 } })).toBeNull();
  });
});

describe("isClosedStale", () => {
  const now = Date.UTC(2026, 11, 6);
  const daysAgo = (d: number) => new Date(now - d * 86_400_000).toISOString();
  it("ปิดขายและไม่ได้แก้เกินเกณฑ์ = true", () => {
    expect(isClosedStale("hidden", daysAgo(CLOSED_STALE_DAYS + 1), now)).toBe(true);
  });
  it("ยังไม่ถึงเกณฑ์ / ไม่ได้ปิดขาย / ไม่รู้วันที่ = false", () => {
    expect(isClosedStale("hidden", daysAgo(CLOSED_STALE_DAYS - 1), now)).toBe(false);
    expect(isClosedStale("selling", daysAgo(400), now)).toBe(false);
    expect(isClosedStale("hidden", null, now)).toBe(false);
    expect(isClosedStale("hidden", "ไม่ใช่วันที่", now)).toBe(false);
  });
  it("กอง closed_stale ใช้กติกาเดียวกัน", () => {
    const base = { matched_parent_sku_id: "p", match_ignored: false, dup_count: 1, imageKnown: true, image: "x" };
    expect(inShopQueue({ ...base, state: "hidden", shop_updated_at: daysAgo(200) } as never, "closed_stale")).toBe(true);
    expect(inShopQueue({ ...base, state: "hidden", shop_updated_at: daysAgo(10) } as never, "closed_stale")).toBe(false);
  });
});

describe("notListedGroup", () => {
  it("แยก พร้อมลง / ขาดข้อมูล / ตั้งใจไม่ลง", () => {
    expect(notListedGroup({ missing: [], skipped: false })).toBe("ready");
    expect(notListedGroup({})).toBe("ready");
    expect(notListedGroup({ missing: ["no_image"] })).toBe("missing");
    expect(notListedGroup({ missing: ["no_image"], skipped: true })).toBe("skipped");
  });
});
