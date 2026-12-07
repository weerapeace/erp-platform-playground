import { describe, it, expect } from "vitest";
import { isActiveFileType, isPassThroughImageType, servedFileSafetyHeaders, SANDBOX_CSP } from "@/lib/served-file-headers";
import { classifyAccessError, ACCESS_TEXT } from "@/lib/api-access-errors";

// audit 2026-12-07 — ไฟล์ที่ส่งต่อ (r2-image / drive-video / post-image) + error สิทธิ์ของเส้นเอกสารเก่า

describe("servedFileSafetyHeaders", () => {
  it("ทุกไฟล์มี nosniff · รูปธรรมดาไม่ใส่ sandbox (ไม่กระทบ <img>/<video>)", () => {
    expect(servedFileSafetyHeaders("image/jpeg")).toEqual({ "X-Content-Type-Options": "nosniff" });
    expect(servedFileSafetyHeaders("video/mp4")).toEqual({ "X-Content-Type-Options": "nosniff" });
  });
  it("ไฟล์ที่รันได้ (HTML/SVG/XML/JS) → CSP sandbox", () => {
    for (const ct of ["text/html; charset=utf-8", "image/svg+xml", "application/xhtml+xml", "text/xml", "application/javascript", "TEXT/HTML"]) {
      expect(servedFileSafetyHeaders(ct)["Content-Security-Policy"]).toBe(SANDBOX_CSP);
    }
  });
  it("ไม่รู้ชนิดไฟล์ → sandbox ไว้ก่อน", () => {
    expect(servedFileSafetyHeaders("")["Content-Security-Policy"]).toBe(SANDBOX_CSP);
    expect(servedFileSafetyHeaders(null)["Content-Security-Policy"]).toBe(SANDBOX_CSP);
  });
});

describe("isPassThroughImageType", () => {
  it("รูปจริงส่งไฟล์เดิมได้ · SVG/HTML/PDF/ไม่รู้ชนิด ไม่ได้", () => {
    expect(isPassThroughImageType("image/heic")).toBe(true);
    expect(isPassThroughImageType("image/png")).toBe(true);
    expect(isPassThroughImageType("image/svg+xml")).toBe(false);
    expect(isPassThroughImageType("text/html")).toBe(false);
    expect(isPassThroughImageType("application/pdf")).toBe(false);
    expect(isPassThroughImageType("")).toBe(false);
  });
  it("isActiveFileType ไม่จับรูปธรรมดา", () => {
    expect(isActiveFileType("image/webp")).toBe(false);
    expect(isActiveFileType("image/svg+xml")).toBe(true);
  });
});

describe("classifyAccessError", () => {
  it("permission denied (42501) = ไม่มีสิทธิ์ · ข้อความไม่บอกชื่อฟังก์ชัน", () => {
    expect(classifyAccessError({ code: "42501", message: "permission denied for function erp_playground_po_list" })).toBe("denied");
    expect(classifyAccessError({ message: "permission denied for table quotations" })).toBe("denied");
    expect(ACCESS_TEXT.denied).not.toMatch(/erp_|function|table/);
  });
  it("บัตรผ่านเสีย/หมดอายุ = ต้องล็อกอิน", () => {
    expect(classifyAccessError({ code: "PGRST301", message: "JWSError JWSInvalidSignature" })).toBe("login");
    expect(classifyAccessError({ code: "PGRST303", message: "JWT expired" })).toBe("login");
    expect(classifyAccessError({ message: "JWT expired" })).toBe("login");
  });
  it("error อื่น (ข้อความที่ฟังก์ชันตั้งใจส่ง) ไม่แตะ", () => {
    expect(classifyAccessError({ code: "P0001", message: "ใบนี้ส่งแล้ว แก้ไม่ได้" })).toBeNull();
    expect(classifyAccessError({ code: "23505", message: "duplicate key value" })).toBeNull();
    expect(classifyAccessError(null)).toBeNull();
  });
});
