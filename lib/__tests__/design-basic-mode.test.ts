import { describe, expect, it } from "vitest";
import { defaultBasicForRole, resolveBasicMode } from "@/lib/design-basic-mode-rules";

describe("โหมดง่าย ดีไซน์แดชบอร์ด", () => {
  it("staff เริ่มที่โหมดง่าย ตำแหน่งอื่นเริ่มที่โหมดเต็ม", () => {
    expect(defaultBasicForRole("staff")).toBe(true);
    for (const r of ["admin", "manager", "designer", "PR_manager", "viewer", null, undefined]) expect(defaultBasicForRole(r)).toBe(false);
  });
  it("เลือกเองแล้วชนะค่าตามตำแหน่ง", () => {
    expect(resolveBasicMode(false, "staff")).toBe(false);
    expect(resolveBasicMode(true, "admin")).toBe(true);
    expect(resolveBasicMode(null, "staff")).toBe(true);
    expect(resolveBasicMode(undefined, "admin")).toBe(false);
  });
});

describe("บังคับโหมดง่าย (สิทธิ์ design.basic_only)", () => {
  it("มีสิทธิ์ + โหลดสิทธิ์เสร็จ = บังคับ · แอดมินไม่ถูกบังคับ · ยังโหลดไม่เสร็จ = ยังไม่บังคับ", async () => {
    const { isBasicForced } = await import("@/lib/design-basic-mode-rules");
    expect(isBasicForced("staff", true, true)).toBe(true);
    expect(isBasicForced("designer", true, true)).toBe(true);
    expect(isBasicForced("admin", true, true)).toBe(false);
    expect(isBasicForced("staff", false, true)).toBe(false);
    expect(isBasicForced("staff", true, false)).toBe(false);
  });
});
