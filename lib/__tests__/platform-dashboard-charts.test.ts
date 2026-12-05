import { describe, expect, it } from "vitest";
import { hourlyStats, monthOverlay, platformDaily, prevYm, sameTimeCompare, toWeekly } from "@/lib/platform-dashboard-charts";

// เวลาไทย = UTC+7 → "2026-12-05T12:00:00+07:00"
const at = (ymd: string, hm: string) => new Date(`${ymd}T${hm}:00+07:00`).toISOString();
const o = (ymd: string, hm: string, v: number, platform_id: string | null = "s") => ({ ordered_at: at(ymd, hm), v, platform_id });
const val = (x: { v: number }) => x.v;

describe("sameTimeCompare — เทียบ ณ เวลาเดียวกัน (แก้การ์ด -67%)", () => {
  const now = Date.parse(at("2026-12-05", "12:00"));
  const orders = [o("2026-12-05", "09:00", 100), o("2026-12-04", "10:00", 100), o("2026-12-04", "20:00", 900), o("2026-11-30", "11:59", 70)];
  const r = sameTimeCompare(orders, "2026-12-05", now, val);
  it("เมื่อวานนับเฉพาะก่อน 12:00 (ไม่นับ 20:00)", () => { expect(r.cur).toBe(100); expect(r.yday).toBe(100); expect(r.at).toBe("12:00"); });
  it("เฉลี่ย 7 วัน ณ เวลาเดียวกัน = (100 + 70) / 7", () => expect(r.avg7).toBeCloseTo(170 / 7));
});

describe("hourlyStats", () => {
  const orders = [o("2026-12-05", "10:15", 50), o("2026-12-04", "10:30", 70), o("2026-11-20", "10:00", 300)];
  const h = hourlyStats(orders, "2026-12-05", val, { untilHour: 12 });
  it("วันนี้ + เฉลี่ย 7/30 วันก่อนหน้า", () => {
    expect(h.cur[10]).toBe(50);
    expect(h.avg7[10]).toBeCloseTo(10);
    expect(h.avg30[10]).toBeCloseTo(370 / 30);
  });
  it("สะสมวันนี้ตัดที่ชั่วโมงปัจจุบัน", () => { expect(h.cumCur[12]).toBe(50); expect(h.cumCur[13]).toBeNull(); expect(h.cumAvg7[23]).toBeCloseTo(10); });
});

describe("monthOverlay", () => {
  const orders = [o("2026-12-01", "10:00", 100), o("2026-12-02", "10:00", 100), o("2026-11-01", "10:00", 50), o("2026-11-02", "10:00", 50), o("2026-11-30", "10:00", 999)];
  const m = monthOverlay(orders, "2026-12", 2, val);
  it("เดือนนี้ถึงวันที่ 2 · เดือนก่อนทั้งเดือน · % ช่วงเดียวกัน", () => {
    expect(m.cur).toHaveLength(2); expect(m.prev).toHaveLength(30);
    expect(m.growth).toBeCloseTo(100);
  });
  it("มกราคม → ธันวาปีก่อน", () => expect(prevYm("2027-01")).toBe("2026-12"));
});

describe("platformDaily + toWeekly", () => {
  const orders = [o("2026-11-30", "10:00", 10, "s"), o("2026-12-01", "10:00", 20, "l"), o("2026-12-01", "11:00", 5, "s")];
  const p = platformDaily(orders, "2026-11-30", "2026-12-01", (id) => (id === "s" ? "shopee" : "lazada"), val);
  it("แยกช่องทางรายวัน", () => { expect(p.days[1].by.lazada.sales).toBe(20); expect(p.days[1].by.shopee.orders).toBe(1); });
  it("รายสัปดาห์เริ่มวันจันทร์ (30 พ.ย. 69 = จันทร์)", () => {
    const w = toWeekly(p.days);
    expect(w).toHaveLength(1); expect(w[0].date).toBe("2026-11-30"); expect(w[0].by.shopee.sales).toBe(15);
  });
});
