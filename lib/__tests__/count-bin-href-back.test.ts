import { describe, expect, it } from "vitest";
import { countBinHref, safeLayoutBack } from "@/lib/warehouse-layout";

describe("ลิงก์นับช่องจากผังคลัง + ปุ่มกลับผัง (2026-12-18)", () => {
  it("รับเฉพาะหน้าในผังคลัง", () => {
    expect(safeLayoutBack("/inventory/layout?loc=A-2F-S-01-2-3")).toBe("/inventory/layout?loc=A-2F-S-01-2-3");
    expect(safeLayoutBack("/inventory/layout")).toBe("/inventory/layout");
    expect(safeLayoutBack("https://evil.example/inventory/layout")).toBeNull();
    expect(safeLayoutBack("//evil.example")).toBeNull();
    expect(safeLayoutBack("/inventory/layoutx")).toBeNull();
    expect(safeLayoutBack("/inventory/count")).toBeNull();
    expect(safeLayoutBack(null)).toBeNull();
  });
  it("countBinHref ใส่ back เมื่อผ่าน · ไม่ใส่ = เหมือนเดิม", () => {
    expect(countBinHref("A-1", "c1")).toBe("/inventory/count?count=c1&loc=A-1");
    const u = new URLSearchParams(countBinHref("A-1", null, "wh1", "/inventory/layout?loc=A-1").split("?")[1]);
    expect(u.get("wh")).toBe("wh1");
    expect(u.get("back")).toBe("/inventory/layout?loc=A-1");
    expect(countBinHref("A-1", "c1", null, "https://x.y")).not.toContain("back");
  });
});
