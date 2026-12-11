import { describe, expect, it } from "vitest";

// กันวงวน import (prod พัง 2026-12-11: /api/sample-share + share-links 500 ตอนโหลดโมดูล)
//   share-server → samples-detail-server ต้องโหลดได้ "ก่อน" lib/customer-portal-server โดยไม่พัง
describe("design-sheet share server: import order", () => {
  it("loads share server first, then portal sections still have samples handler", async () => {
    const share = await import("@/lib/design-sheet-share-server");
    expect(typeof share.loadSharedSample).toBe("function");
    const portal = await import("@/lib/customer-portal/sections");
    expect(Object.values(portal).some((v) => v && typeof v === "object" && typeof (v as Record<string, unknown>).samples === "function")).toBe(true);
  });
});
