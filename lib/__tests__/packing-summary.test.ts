import { describe, expect, it } from "vitest";
import { summarizePacking, instantOnTime, queueAge, instantLeft, hoursText, perOrderText, pctChange, bkkDay, type PackSummaryInput } from "@/lib/packing-summary";
import { cleanPackClipConfig, PACK_CLIP_DEFAULT, clipMaxSec, estimateClipSize, clipMinLabel, mmss } from "@/lib/packing-config";

const row = (p: Partial<PackSummaryInput>): PackSummaryInput => ({
  id: Math.random().toString(36), order_id: "o", order_no: "A1", status: "done", packer_id: "u1", packer_name: "สมชาย", station: "โต๊ะ 1", platform: "Shopee",
  started_at: "2026-12-06T03:00:00Z", finished_at: "2026-12-06T03:01:00Z", duration_sec: 60, problem: null, has_clip: true,
  ordered_at: null, ship_by_at: null, carrier: null, manual_codes: [], ...p,
});

describe("packing-config", () => {
  it("ค่าเริ่ม = 1 นาที (เท่าของเดิม 60 วิ) และกันค่าแปลก", () => {
    expect(cleanPackClipConfig(null)).toEqual(PACK_CLIP_DEFAULT);
    expect(clipMaxSec(PACK_CLIP_DEFAULT)).toBe(60);
    expect(cleanPackClipConfig({ clipMin: 99, capMin: 1 })).toEqual({ clipMin: 15, capMin: 2, specialLock: true });
    expect(cleanPackClipConfig({ clipMin: 1.3 }).clipMin).toBe(1.5);
    expect(cleanPackClipConfig({ clipMin: "x" }).clipMin).toBe(1);
  });
  it("ประมาณขนาด + ป้าย", () => {
    expect(estimateClipSize(2, 300)).toEqual({ perOrderMb: 15, perDayGb: 4.4 });
    expect(clipMinLabel(1.5)).toBe("1 นาที 30 วิ");
    expect(clipMinLabel(0.5)).toBe("30 วิ");
    expect(mmss(102)).toBe("1:42");
  });
});

describe("packing-summary", () => {
  it("เวลารวม/เฉลี่ย/มัธยฐาน + เพดานต่อใบ", () => {
    const s = summarizePacking([row({ duration_sec: 40 }), row({ duration_sec: 60 }), row({ duration_sec: 3600 }), row({ status: "abandoned", duration_sec: 500 })], { capSec: 600 });
    expect(s.count).toBe(3);
    expect(s.totalSec).toBe(40 + 60 + 600);
    expect(s.medianSec).toBe(60);
    expect(s.slowest?.duration_sec).toBe(3600);
    expect(s.review[0].reason).toContain("เกินเพดาน");
  });
  it("Instant ทัน 2 ชม. + ส่งวันนี้แยกกลุ่ม", () => {
    const s = summarizePacking([
      row({ carrier: "Shopee Instant", ordered_at: "2026-12-06T02:00:00Z", finished_at: "2026-12-06T03:30:00Z" }),
      row({ carrier: "Grab Instant", ordered_at: "2026-12-06T00:00:00Z", finished_at: "2026-12-06T03:00:00Z" }),
      row({ ship_by_at: "2026-12-06T10:00:00Z" }),
      row({ ship_by_at: "2026-12-08T10:00:00Z" }),
    ], { capSec: 600 });
    expect(s.instant.count).toBe(2);
    expect(s.instant.onTimePct).toBe(50);
    expect(s.instant.late).toHaveLength(1);
    expect(s.shipToday.count).toBe(1);
    expect(s.normal.count).toBe(1);
  });
  it("กดมือ: นับใบ + รหัสที่เจอบ่อย", () => {
    const s = summarizePacking([row({ manual_codes: ["X1", "X1"] }), row({ manual_codes: ["X1", "Y2"], platform: "TikTok" }), row({})], { capSec: 600 });
    expect(s.manual.count).toBe(2);
    expect(s.manual.pct).toBe(66.7);
    expect(s.manual.topCodes[0]).toEqual({ code: "X1", count: 2 });
  });
  it("รายคน + รายวัน (เวลาไทย)", () => {
    const s = summarizePacking([row({ finished_at: "2026-12-05T18:00:00Z" }), row({ packer_id: "u2", packer_name: "มาลี" })], { capSec: 600 });
    expect(s.packers).toHaveLength(2);
    expect(s.daily.map((d) => d.day)).toEqual(["2026-12-06"]);
    expect(bkkDay("2026-12-05T16:59:00Z")).toBe("2026-12-05");
  });
  it("ตัวช่วยข้อความ", () => {
    expect(instantOnTime({ ordered_at: null, finished_at: null })).toBeNull();
    expect(hoursText(67230)).toBe("18 ชม. 41 น.");
    expect(perOrderText(370)).toBe("6:10 นาที");
    expect(pctChange(94, 100)).toBe(-6);
    const now = Date.parse("2026-12-06T05:00:00Z");
    expect(queueAge("2026-12-06T02:00:00Z", now)).toEqual({ text: "รอ 3 ชม.", tone: "ok" });
    expect(queueAge("2026-12-05T02:00:00Z", now)?.tone).toBe("late");
    expect(instantLeft("2026-12-06T03:30:00Z", now)).toEqual({ text: "Instant เหลือ 0:30", tone: "ok" });
    expect(instantLeft("2026-12-06T03:20:00Z", now)?.tone).toBe("warn");
    expect(instantLeft("2026-12-06T02:00:00Z", now)?.tone).toBe("late");
  });
});
