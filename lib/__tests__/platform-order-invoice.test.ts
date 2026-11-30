import { describe, it, expect } from "vitest";
import { thaiDateOf, thaiToday, cleanInvoiceDate, isPastMonth } from "@/lib/platform-order-invoice";

describe("platform-order-invoice", () => {
  it("thaiDateOf ใช้เวลาไทย (UTC+7) — 17:30 UTC = วันถัดไปในไทย", () => {
    expect(thaiDateOf("2026-11-30T17:30:00Z")).toBe("2026-12-01");
    expect(thaiDateOf("2026-11-30T16:59:00Z")).toBe("2026-11-30");
    expect(thaiDateOf(null)).toBeNull();
    expect(thaiDateOf("xx")).toBeNull();
  });
  it("thaiToday", () => {
    expect(thaiToday(new Date("2026-11-30T20:00:00Z"))).toBe("2026-12-01");
  });
  it("cleanInvoiceDate ตรวจรูปแบบ วันมีจริง ไม่เลยวันนี้", () => {
    expect(cleanInvoiceDate("2026-11-15", "2026-11-30")).toEqual({ ok: true, value: "2026-11-15" });
    expect(cleanInvoiceDate("2026-11-30", "2026-11-30").ok).toBe(true);
    expect(cleanInvoiceDate("2026-12-01", "2026-11-30").ok).toBe(false);
    expect(cleanInvoiceDate("2026-02-30", "2026-11-30").ok).toBe(false);
    expect(cleanInvoiceDate("15/11/2026", "2026-11-30").ok).toBe(false);
    expect(cleanInvoiceDate(null, "2026-11-30").ok).toBe(false);
  });
  it("isPastMonth เทียบเดือน", () => {
    expect(isPastMonth("2026-10-31", "2026-11-01")).toBe(true);
    expect(isPastMonth("2026-11-01", "2026-11-30")).toBe(false);
    expect(isPastMonth("2025-12-31", "2026-01-01")).toBe(true);
  });
});
