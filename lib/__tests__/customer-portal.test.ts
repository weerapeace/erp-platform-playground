import { describe, expect, it } from "vitest";
import {
  PORTAL_DEFAULT_SECTION, PORTAL_SECTIONS, PortalLeakError, allowedSections, assertCustomerSafe, findForbiddenKey,
  isForbiddenPortalKey, isPortalSection, isReadOnlyViewer, isReadOp, portalHead, type PortalCtx,
} from "@/lib/customer-portal";

describe("customer portal rules", () => {
  it("sections: status first (layout A)", () => {
    expect(PORTAL_SECTIONS[0]).toBe("status");
    expect(PORTAL_DEFAULT_SECTION).toBe("status");
    expect(isPortalSection("bills")).toBe(true);
    expect(isPortalSection("cost")).toBe(false);
  });

  it("allowedSections: empty = all · restricted list · junk ignored · staff sees all", () => {
    expect(allowedSections(null, "customer")).toEqual([...PORTAL_SECTIONS]);
    expect(allowedSections([], "customer")).toEqual([...PORTAL_SECTIONS]);
    expect(allowedSections(["bills", "status"], "customer")).toEqual(["status", "bills"]);
    expect(allowedSections(["hack"], "customer")).toEqual(["status"]);
    expect(allowedSections(["bills"], "staff_preview")).toEqual([...PORTAL_SECTIONS]);
  });

  it("read-only viewers + read ops", () => {
    expect(isReadOnlyViewer("customer")).toBe(false);
    expect(isReadOnlyViewer("line_admin")).toBe(true);
    expect(isReadOnlyViewer("staff_preview")).toBe(true);
    for (const op of ["list", "get", "view_detail", "load_more", "search"]) expect(isReadOp(op)).toBe(true);
    for (const op of ["add_to_cart", "submit", "cancel", "listing_delete", "getaway"]) expect(isReadOp(op)).toBe(false);
  });

  it("forbidden keys catch cost/margin/internal in any case style", () => {
    for (const k of ["cost", "cost_price", "unitCost", "avg_cost", "margin", "gross_margin", "profit", "internal_note", "note_internal", "supplier_id", "created_by", "labor_cost", "craftsman_name"]) {
      expect(isForbiddenPortalKey(k), k).toBe(true);
    }
    for (const k of ["unit_price", "amount", "grand_total", "amount_due", "qty", "sku", "image_url", "due_date", "costume", "status", "note"]) {
      expect(isForbiddenPortalKey(k), k).toBe(false);
    }
  });

  it("assertCustomerSafe blocks nested leaks and passes clean data", () => {
    const clean = { orders: [{ id: "1", lines: [{ sku: "A", qty: 2, unit_price: 10 }] }] };
    expect(assertCustomerSafe(clean, "t")).toBe(clean);
    const dirty = { orders: [{ id: "1", lines: [{ sku: "A", cost_price: 3 }] }] };
    expect(findForbiddenKey(dirty)).toBe("$.orders[0].lines[0].cost_price");
    expect(() => assertCustomerSafe(dirty, "order.list")).toThrow(PortalLeakError);
  });

  it("portalHead exposes no internal ids beyond brands", () => {
    const ctx: PortalCtx = {
      partnerId: "p", shop: "Good Goods", brandIds: ["b"], brands: [{ id: "b", name: "GG" }], viewer: "customer",
      sections: ["status"], lineUserId: "U1", linkId: "L1", contactName: "นิด", actorId: null, actorName: "นิด",
    };
    const h = portalHead(ctx);
    expect(h).toEqual({ shop: "Good Goods", brands: [{ id: "b", name: "GG" }], sections: ["status"], viewer: "customer", read_only: false, contact_name: "นิด" });
    expect(JSON.stringify(h)).not.toMatch(/U1|L1/);
  });
});
