import { describe, expect, it } from "vitest";
import { connectionAlertBell, connectionAlertLineText, connectionAlerts, daysLeftOf, fmtThaiDateTime } from "@/lib/platform-connection-alerts";

// IG Lazada หมด 10 ธ.ค. 2026 13:23 (เวลาไทย) · รอบตรวจ 07:30 เวลาไทย
const IG_EXP = Date.UTC(2026, 11, 10, 6, 23);
const at = (day: number) => Date.UTC(2026, 11, day, 0, 30);
const ig = { platformName: "Lazada", brandName: "IG International", reconnectBy: IG_EXP };

describe("connectionAlerts — เตือนเฉพาะวันที่ตรงเกณฑ์ 7 · 3 · 1 · 0", () => {
  it("รอบเช้าแต่ละวัน: 3 ธ.ค.=7 · 7 ธ.ค.=3 · 9 ธ.ค.=1 · 10 ธ.ค.=วันนี้ · วันอื่นเงียบ", () => {
    const fired = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((d) => connectionAlerts([ig], at(d)).length).map((d) => [d, connectionAlerts([ig], at(d))[0].daysLeft]);
    expect(fired).toEqual([[3, 7], [7, 3], [9, 1], [10, 0]]);
    expect(daysLeftOf(IG_EXP, at(3))).toBe(7);
  });
  it("หมดไปแล้ว / ไม่รู้วันหมด = ไม่เตือนแบบใกล้หมด", () => {
    expect(connectionAlerts([{ ...ig, reconnectBy: at(1) }], at(3))).toEqual([]);
    expect(connectionAlerts([{ ...ig, reconnectBy: null }], at(3))).toEqual([]);
  });
  it("ต่ออายุไม่สำเร็จ = เตือนทุกวัน และขึ้นก่อน", () => {
    const out = connectionAlerts([ig, { platformName: "Shopee", brandName: "Louis Montini", reconnectBy: null, failedError: "invalid refresh token" }], at(3));
    expect(out.map((a) => [a.kind, a.platformName])).toEqual([["failed", "Shopee"], ["expiring", "Lazada"]]);
  });
});

describe("ข้อความ", () => {
  it("เวลาไทย", () => expect(fmtThaiDateTime(IG_EXP)).toMatch(/10 ธ\.ค\. 13:23/));
  it("LINE รวมเป็นข้อความเดียว มีลิงก์ + บอกว่าต้องล็อกอินใหม่", () => {
    const t = connectionAlertLineText(connectionAlerts([ig, { platformName: "Lazada", brandName: "Louis Montini", reconnectBy: Date.UTC(2026, 11, 13, 6, 32) }], at(10)), "https://x/admin/platform-accounts");
    expect(t).toContain("IG International — หมด 10 ธ.ค. 13:23 (วันนี้)");
    expect(t).toContain("Louis Montini — หมด 13 ธ.ค. 13:32 (อีก 3 วัน)");
    expect(t).toContain("ต้องล็อกอินร้านใหม่");
    expect(t).toContain("https://x/admin/platform-accounts");
  });
  it("กระดิ่ง: เหลือ ≤ 1 วัน / ต่อไม่สำเร็จ = สำคัญ", () => {
    expect(connectionAlertBell(connectionAlerts([ig], at(3))[0])).toMatchObject({ priority: "normal" });
    expect(connectionAlertBell(connectionAlerts([ig], at(9))[0]).title).toContain("พรุ่งนี้");
    expect(connectionAlertBell(connectionAlerts([{ ...ig, failedError: "x" }], at(3))[0])).toMatchObject({ priority: "high" });
  });
});
