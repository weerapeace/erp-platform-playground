import { describe, it, expect } from "vitest";
import {
  modeCamera, isPhoneMode, newChannelId, isChannelId, pairUrl, parsePairCode, readPair, writePair, bkkToday,
  cleanScan, cleanCmd, isStale, gunBadge, needsGunTest, PC_STALE_MS,
} from "@/lib/packing-remote";

const CH = "0123456789abcdef0123456789abcdef";

describe("packing-remote", () => {
  it("แบบมือถือ → กล้อง", () => {
    expect(modeCamera("gun")).toEqual({ record: true, camScan: false });
    expect(modeCamera("camera")).toEqual({ record: false, camScan: true });
    expect(modeCamera("pair")).toEqual({ record: false, camScan: false });
    expect(modeCamera("")).toBeNull();
    expect(isPhoneMode("gun")).toBe(true);
    expect(isPhoneMode("x")).toBe(false);
  });

  it("รหัสห้อง 32 ตัว + ลิงก์ QR อ่านกลับได้", () => {
    const ch = newChannelId(() => new Uint8Array(16).fill(171));
    expect(ch).toBe("ab".repeat(16));
    expect(isChannelId(ch)).toBe(true);
    expect(parsePairCode(pairUrl("https://x.app/", CH))).toBe(CH);
    expect(parsePairCode(CH.toUpperCase())).toBe(CH);
    expect(parsePairCode("https://x.app/packing?pair=123")).toBeNull();
    expect(parsePairCode("SKU-001")).toBeNull();
  });

  it("จำการจับคู่เฉพาะวันนี้ (เวลาไทย)", () => {
    const t = Date.UTC(2026, 11, 16, 16, 59);   // 23:59 ไทย
    const raw = writePair(CH, t);
    expect(readPair(raw, t)).toBe(CH);
    expect(readPair(raw, t + 2 * 60_000)).toBeNull();   // ข้ามเที่ยงคืนไทย
    expect(readPair("{bad", t)).toBeNull();
    expect(bkkToday(Date.UTC(2026, 11, 16, 17, 1))).toBe("2026-12-17");
  });

  it("ข้อความจากห้องต้องผ่านการตรวจ", () => {
    expect(cleanScan({ code: " ABC " })).toBe("ABC");
    expect(cleanScan({ code: "" })).toBeNull();
    expect(cleanScan({ code: "x".repeat(201) })).toBeNull();
    expect(cleanScan(null)).toBeNull();
    expect(cleanCmd({ cmd: "done" })).toBe("done");
    expect(cleanCmd({ cmd: "delete" })).toBeNull();
  });

  it("คอมหลุด / ป้ายเครื่องยิง / ทดสอบรายวัน", () => {
    expect(isStale(null, 1000, PC_STALE_MS)).toBe(true);
    expect(isStale(0 + 1, 10_000, PC_STALE_MS)).toBe(false);
    expect(isStale(1, 20_000, PC_STALE_MS)).toBe(true);
    expect(gunBadge(null, 5000)).toEqual({ tone: "idle", sec: null });
    expect(gunBadge(1000, 4000)).toEqual({ tone: "ok", sec: 3 });
    expect(gunBadge(0 + 1, 200_000).tone).toBe("idle");
    const t = Date.UTC(2026, 11, 16, 3);
    expect(needsGunTest(null, t)).toBe(true);
    expect(needsGunTest("2026-12-16", t)).toBe(false);
  });
});
