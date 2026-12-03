import { describe, expect, it } from "vitest";
import {
  LOCK_MINUTES, LOGIN_CODE_RE, MAX_FAILED, REMEMBER_DAYS, SESSION_HOURS, afterFailedAttempt, isLocked, isPinShape,
  normalizeLoginCode, normalizePin, sessionExpiry,
} from "@/lib/customer-portal-access";

describe("customer portal code login rules", () => {
  it("normalizes customer code and pin", () => {
    expect(normalizeLoginCode(" c-12 345 ")).toBe("C12345");
    expect(LOGIN_CODE_RE.test("C12345")).toBe(true);
    expect(LOGIN_CODE_RE.test("C1234")).toBe(false);
    expect(normalizePin("48 29-17")).toBe("482917");
    expect(isPinShape("482917")).toBe(true);
    expect(isPinShape("48291")).toBe(false);
  });
  it("locks after MAX_FAILED wrong tries for LOCK_MINUTES", () => {
    const now = Date.parse("2026-12-03T10:00:00Z");
    let failed = 0; let lock: string | null = null;
    for (let i = 0; i < MAX_FAILED; i++) { const r = afterFailedAttempt(failed, now); failed = r.failed_count; lock = r.locked_until; }
    expect(lock).toBe(new Date(now + LOCK_MINUTES * 60_000).toISOString());
    expect(failed).toBe(0);
    expect(isLocked(lock, now + 60_000)).toBe(true);
    expect(isLocked(lock, now + LOCK_MINUTES * 60_000 + 1)).toBe(false);
    expect(afterFailedAttempt(1, now)).toEqual({ failed_count: 2, locked_until: null });
  });
  it("session length: remember 30 days, else 12 hours", () => {
    const now = 0;
    expect(sessionExpiry(true, now)).toBe(REMEMBER_DAYS * 86_400_000);
    expect(sessionExpiry(false, now)).toBe(SESSION_HOURS * 3_600_000);
  });
});
