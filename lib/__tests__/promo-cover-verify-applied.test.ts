import { describe, expect, it } from "vitest";
import { campaignProgress, checkApplied, countTargets, isReviewOverdue, reviewWaitText, APPLY_REVIEW_MAX_H, type TargetStatus } from "@/lib/promo-cover";

// เช็กหลังส่ง (Lazada/TikTok "รอร้านตรวจ") — เคสจริง 2026-12-05: Lazada 31 รุ่นขึ้นปกโปรแล้วแต่ระบบค้าง "รอร้านตรวจ" 4 วัน
const PROMO = "https://sg-test-11.slatic.net/p/9ca437b9ff64f34075139814c9f9051b.jpg";
const ORIG = "https://th-live-01.slatic.net/p/d52526c11acd4ffea152f56d2e1b3a11.jpg";
const H = 3600_000;

describe("checkApplied", () => {
  it("รูปแรกบนร้าน = ปกโปร (ชื่อเซิร์ฟเวอร์ Lazada เปลี่ยน) → ok", () => {
    expect(checkApplied({ current: "https://th-live.slatic.net/p/9ca437b9ff64f34075139814c9f9051b.jpg", original: ORIG, applied: PROMO, reviewing: false, rejected: [] }).verdict).toBe("ok");
  });
  it("ร้านไม่ผ่าน → rejected พร้อมเหตุผล", () => {
    const r = checkApplied({ current: ORIG, original: ORIG, applied: PROMO, reviewing: false, rejected: ["รูปมีข้อความเกิน"] });
    expect(r.verdict).toBe("rejected");
    expect(r.reason).toContain("รูปมีข้อความเกิน");
  });
  it("กำลังตรวจ / ยังเป็นปกเดิม / ไม่มีรูป → wait", () => {
    expect(checkApplied({ current: PROMO, original: ORIG, applied: PROMO, reviewing: true, rejected: [] }).verdict).toBe("wait");
    expect(checkApplied({ current: ORIG, original: ORIG, applied: PROMO, reviewing: false, rejected: [] }).verdict).toBe("wait");
    expect(checkApplied({ current: null, original: ORIG, applied: PROMO, reviewing: false, rejected: [] }).verdict).toBe("wait");
  });
  it("รูปแรกเป็นรูปอื่น → changed (มีคนเปลี่ยนเอง)", () => {
    expect(checkApplied({ current: "https://th-live.slatic.net/p/aaaa.jpg", original: ORIG, applied: PROMO, reviewing: false, rejected: [] }).verdict).toBe("changed");
  });
  it("TikTok เทียบ uri ตรงตัว", () => {
    expect(checkApplied({ current: "tos-a/1", original: "tos-a/0", applied: "tos-a/1", reviewing: false, rejected: [], same: (a, b) => a === b }).verdict).toBe("ok");
  });
});

describe("ค้างเกินเวลา", () => {
  const now = Date.parse("2026-12-05T12:00:00Z");
  it(`review เกิน ${APPLY_REVIEW_MAX_H} ชม. = ค้าง · ไม่ถึง/สถานะอื่น = ไม่ค้าง`, () => {
    expect(isReviewOverdue({ status: "review", applied_at: new Date(now - 25 * H).toISOString() }, now)).toBe(true);
    expect(isReviewOverdue({ status: "review", applied_at: new Date(now - 2 * H).toISOString() }, now)).toBe(false);
    expect(isReviewOverdue({ status: "applied", applied_at: new Date(now - 99 * H).toISOString() }, now)).toBe(false);
    expect(isReviewOverdue({ status: "review", applied_at: null }, now)).toBe(false);
  });
  it("ข้อความบอกค้างเกินเวลาชัด", () => {
    expect(reviewWaitText(true, new Date(now).toISOString())).toContain("ค้างเกินเวลา");
    expect(reviewWaitText(false, new Date(now).toISOString())).toContain("ร้านยังตรวจ");
  });
});

describe("campaignProgress (ข้อ 5.2: รายการซ้ายต้องตรงกับข้างใน)", () => {
  it("31 ขึ้น + 31 รอร้านตรวจ → ไม่นับรอตรวจเป็นขึ้นแล้ว", () => {
    const list = [...Array(31).fill("applied"), ...Array(31).fill("review")].map((status) => ({ status: status as TargetStatus }));
    const p = campaignProgress(countTargets(list));
    expect(p.applied).toBe(31);
    expect(p.review).toBe(31);
    expect(p.text).toBe("ขึ้นแล้ว 31 · รอร้านตรวจ 31 · ล้มเหลว 0 จาก 62");
  });
  it("ล้มเหลวรวม ส่งไม่ผ่าน + ย้อนไม่ผ่าน + มีคนเปลี่ยนเอง", () => {
    const p = campaignProgress(countTargets([{ status: "failed" }, { status: "revert_failed" }, { status: "conflict" }, { status: "applied" }]));
    expect(p.bad).toBe(3);
  });
});
