import { describe, expect, it } from "vitest";
import { relayKeyExpired, relayKeyTime } from "../photo-relay";

describe("ล้างรูปถ่ายจากมือถือที่ค้าง (photo-relay)", () => {
  const now = Date.UTC(2026, 11, 2, 3, 25);
  const key = (ms: number) => `tmp/photo-relay/abcdefghijklmnopqrstuvwxyz123456/${ms}-x1y2z3.jpg`;
  it("อ่านเวลาจากชื่อไฟล์", () => {
    expect(relayKeyTime(key(1764600000000))).toBe(1764600000000);
    expect(relayKeyTime("tmp/photo-relay/t/abc.jpg")).toBeNull();
  });
  it("เกิน 1 วัน = ลบ · ไม่ถึง = เก็บ · ชื่อผิดรูป = ลบ", () => {
    expect(relayKeyExpired(key(now - 25 * 3600_000), now)).toBe(true);
    expect(relayKeyExpired(key(now - 2 * 3600_000), now)).toBe(false);
    expect(relayKeyExpired("tmp/photo-relay/t/weird.jpg", now)).toBe(true);
  });
});
