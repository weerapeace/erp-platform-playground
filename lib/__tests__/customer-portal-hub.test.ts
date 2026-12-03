import { describe, expect, it } from "vitest";
import { PORTAL_MENU_SINCE, menuReadiness, portalInviteText, readyCount, shopReadiness, type HubGlobal } from "@/lib/customer-portal-hub";

const g = (ready: boolean, has = true): HubGlobal => ({ menu_ready: ready, menu_has_portal: has, menu_published_at: null, company_bot: true });

describe("customer portal hub", () => {
  it("readiness: brand + linked person + menu", () => {
    const none = shopReadiness({ brands: [], people: [] }, g(false, false));
    expect(readyCount(none)).toBe(0);
    expect(none.find((s) => s.key === "menu")?.hint).toMatch(/เพิ่มปุ่ม/);
    const pending = shopReadiness({ brands: [{ id: "b", name: "GG" }], people: [{ id: "1", status: "pending", name: "นิด", role: null, sections: null, conversation_id: null }] }, g(true));
    expect(readyCount(pending)).toBe(2);
    expect(pending.find((s) => s.key === "people")?.label).toMatch(/รอยืนยัน 1/);
    const full = shopReadiness({ brands: [{ id: "b", name: "GG" }], people: [{ id: "1", status: "linked", name: "นิด", role: null, sections: null, conversation_id: "c" }] }, g(true));
    expect(readyCount(full)).toBe(3);
  });

  it("menu readiness: default layout must be published after portal date", () => {
    const layoutCustomer = [{ act: "portal" }, { act: "schedule" }];
    expect(menuReadiness({ layoutCustomer, layoutSavedAt: null, publishedCustomer: true, publishedAt: "2026-11-23T00:00:00Z", publishedLayoutSavedAt: null }).ready).toBe(false);
    expect(menuReadiness({ layoutCustomer, layoutSavedAt: null, publishedCustomer: true, publishedAt: PORTAL_MENU_SINCE, publishedLayoutSavedAt: null }).ready).toBe(true);
  });

  it("menu readiness: saved layout must match published layout and contain visible portal", () => {
    expect(menuReadiness({ layoutCustomer: [{ act: "portal" }], layoutSavedAt: "2026-12-04", publishedCustomer: true, publishedAt: "2026-12-04", publishedLayoutSavedAt: "2026-12-01" }).ready).toBe(false);
    expect(menuReadiness({ layoutCustomer: [{ act: "portal" }], layoutSavedAt: "2026-12-04", publishedCustomer: true, publishedAt: "2026-12-04", publishedLayoutSavedAt: "2026-12-04" }).ready).toBe(true);
    const hidden = menuReadiness({ layoutCustomer: [{ act: "portal", hidden: true }], layoutSavedAt: null, publishedCustomer: true, publishedAt: "2026-12-05", publishedLayoutSavedAt: null });
    expect(hidden).toEqual({ has_portal: false, ready: false });
    expect(menuReadiness({ layoutCustomer: [{ act: "portal" }], layoutSavedAt: null, publishedCustomer: false, publishedAt: null, publishedLayoutSavedAt: null }).ready).toBe(false);
  });

  it("invite text has shop + link", () => {
    const t = portalInviteText("Good Goods", "https://liff.line.me/x?me=portal");
    expect(t).toContain("Good Goods");
    expect(t.endsWith("https://liff.line.me/x?me=portal")).toBe(true);
  });
});

import { isPortalTarget, portalShortUrl, shortCodeOf } from "@/lib/customer-portal-hub";
describe("portal short links on company domain", () => {
  it("builds isgtrading.com/c/<code>", () => {
    expect(portalShortUrl("https://isgtrading.com/", "ab12x")).toBe("https://isgtrading.com/c/ab12x");
    expect(shortCodeOf("https://louismontini.co.th/go/ab12x")).toBe("ab12x");
    expect(shortCodeOf("https://x/go/AB!")).toBeNull();
  });
  it("only portal targets pass", () => {
    expect(isPortalTarget("https://liff.line.me/2010621559-NELkN0OU?cq=shop.abc.def")).toBe(true);
    expect(isPortalTarget("https://liff.line.me/2010621559-NELkN0OU?me=portal")).toBe(true);
    expect(isPortalTarget("https://isgtrading.com/a?cq=shop.x.y")).toBe(true);
    expect(isPortalTarget("https://liff.line.me/2010621559-NELkN0OU?cq=staff.abc")).toBe(false);
    expect(isPortalTarget("https://shopee.co.th/product/1")).toBe(false);
    expect(isPortalTarget("https://evil.com/?me=portal")).toBe(false);
    expect(isPortalTarget("https://evil.com/a?me=portal")).toBe(false);
    expect(isPortalTarget(null)).toBe(false);
  });
});

import { NO_BRAND_GROUP, groupShopsByBrand } from "@/lib/customer-portal-hub";
describe("group shops by brand", () => {
  const shop = (id: string, brands: string[], linked = 0) => ({
    id, name: id, code: "", open_orders: 0, open_bills: 0, access: null, brands: brands.map((b) => ({ id: b, name: b })),
    people: Array.from({ length: linked }, (_, i) => ({ id: `${id}${i}`, status: "linked" as const, name: "x", role: null, sections: null, conversation_id: null })),
  });
  it("one group per brand, multi-brand shop in each, no-brand last", () => {
    const g = groupShopsByBrand([shop("a", ["Good Goods"], 1), shop("b", []), shop("c", ["Findig"]), shop("d", ["Findig", "Good Goods"])]);
    expect(g.map((x) => x.name)).toEqual(["Findig", "Good Goods", "ยังไม่ตั้งแบรนด์"]);
    expect(g[0].shops.map((s) => s.id)).toEqual(["c", "d"]);
    expect(g[1].linked).toBe(1);
    expect(g[2].key).toBe(NO_BRAND_GROUP);
  });
});
