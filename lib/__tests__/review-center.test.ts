import { describe, expect, it } from "vitest";
import {
  autoReplyPlan, cleanReviewSettings, cleanTags, DEFAULT_REVIEW_SETTINGS, groupIssues, matchReview, needsAiTag, renderReviewReply,
  replyProblem, ruleFor, statusCounts, EMPTY_FILTER, type ReviewListRow,
} from "@/lib/review-center";

const NOW = Date.parse("2026-12-01T12:00:00Z");
const day = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const row = (p: Partial<ReviewListRow>): ReviewListRow => ({
  id: "a", platform: "shopee", brand_id: "b1", rating: 5, comment: null, reply: null, hidden: false, draft_reply: null, created_at_shop: day(1),
  item_id: "1", order_sn: null, images: [], reply_source: null, parent_id: null, parent_code: null, product: null, ai_tags: null, ...p,
});

describe("ค่าตั้งตอบรีวิวอัตโนมัติ", () => {
  it("ไม่มีค่า = ปิด + กฎตั้งต้น 5 ดาว", () => {
    const s = cleanReviewSettings(null);
    expect(s.mode).toBe("off");
    expect(s.rules[0]).toMatchObject({ min: 5, max: 5, enabled: true });
  });
  it("ค่าผิด → แก้ให้ถูก (ดาวสลับ · ร้านแปลก · id ซ้ำ)", () => {
    const s = cleanReviewSettings({ mode: "live", max_age_days: 999, rules: [{ id: "x", min: 5, max: 2, platforms: ["shopee", "ebay"] }, { id: "x" }] });
    expect(s.mode).toBe("live");
    expect(s.max_age_days).toBe(60);
    expect(s.rules[0]).toMatchObject({ min: 2, max: 5, platforms: ["shopee"] });
    expect(s.rules[1].id).not.toBe("x");
  });
});

describe("กฎ → รีวิว", () => {
  const rules = cleanReviewSettings({ rules: [
    { id: "empty5", min: 5, max: 5, text: "empty", body: "a" },
    { id: "any45", min: 4, max: 5, body: "b" },
  ] }).rules;
  it("ใช้กฎข้อแรกที่ตรง", () => {
    expect(ruleFor(rules, row({ rating: 5 }))?.id).toBe("empty5");
    expect(ruleFor(rules, row({ rating: 5, comment: "ดีมากค่ะ" }))?.id).toBe("any45");
    expect(ruleFor(rules, row({ rating: 3 }))).toBeNull();
  });
  it("แผนรอบนี้: ข้ามที่ตอบแล้ว/มีร่าง/เก่าเกิน/ร้านที่ยังตอบไม่ได้ · ปิด = ว่าง", () => {
    const s = { ...DEFAULT_REVIEW_SETTINGS, mode: "trial" as const };
    const list = [
      row({ id: "ok" }), row({ id: "replied", reply: "x" }), row({ id: "draft", draft_reply: "ร่าง" }),
      row({ id: "old", created_at_shop: day(30) }), row({ id: "laz", platform: "lazada" }), row({ id: "hidden", hidden: true }),
    ];
    expect(autoReplyPlan(s, list, NOW).map((x) => x.id)).toEqual(["ok"]);
    expect(autoReplyPlan({ ...s, mode: "off" }, list, NOW)).toEqual([]);
  });
});

describe("ข้อความตอบ", () => {
  it("แทน {brand} {customer} · ไม่ใส่ชื่อบัญชีลูกค้า", () => {
    expect(renderReviewReply("ขอบคุณ{customer}ค่ะ {brand}", { brand: "Louis Montini" })).toBe("ขอบคุณคุณลูกค้าค่ะ Louis Montini");
  });
  it("ตรวจก่อนส่ง", () => {
    expect(replyProblem("", "shopee")).toBeTruthy();
    expect(replyProblem("x".repeat(501), "shopee")).toMatch(/ยาวเกิน/);
    expect(replyProblem("ขอบคุณ {product}", "shopee")).toMatch(/ตัวแปร/);
    expect(replyProblem("ขอบคุณค่ะ", "tiktok")).toMatch(/TikTok/);
    expect(replyProblem("ขอบคุณค่ะ", "shopee")).toBeNull();
  });
});

describe("ตัวกรอง + นับ", () => {
  const list = [row({ id: "1", rating: 2 }), row({ id: "2", reply: "ok" }), row({ id: "3", draft_reply: "d" }), row({ id: "4", comment: "รูใหญ่", ai_tags: ["รูเข็มขัดใหญ่"] })];
  it("ให้แค่ดาวไม่นับค้างตอบ (แยกชิป)", () => {
    expect(list.filter((r) => matchReview(r, { ...EMPTY_FILTER, status: "open" })).map((r) => r.id)).toEqual(["4"]);
    expect(list.filter((r) => matchReview(r, { ...EMPTY_FILTER, status: "stars" })).map((r) => r.id)).toEqual(["1", "3"]);
  });
  it("นับปุ่ม", () => expect(statusCounts(list)).toEqual({ open: 1, stars: 2, low: 1, draft: 1, replied: 1, all: 4 }));
  it("ค้นป้าย AI ได้", () => expect(list.filter((r) => matchReview(r, { ...EMPTY_FILTER, status: "all", q: "รูเข็มขัด" })).map((r) => r.id)).toEqual(["4"]));
});

describe("ลูกค้าบ่นอะไร", () => {
  it("ป้ายซ้ำ (ตัวพิมพ์) รวมกัน · จดแล้วติดธง · รุ่นไม่มีป้ายไม่โชว์", () => {
    const g = groupIssues([
      { id: "1", parent_id: "p", parent_code: "BLT1", product: null, rating: 2, ai_tags: ["รูใหญ่"] },
      { id: "2", parent_id: "p", parent_code: "BLT1", product: null, rating: 3, ai_tags: ["รูใหญ่", "สีลอก"] },
      { id: "3", parent_id: "q", parent_code: "BLT2", product: null, rating: 5, ai_tags: [] },
    ], new Map([["p", [{ id: "i1", text: "สีลอก" }]]]));
    expect(g).toHaveLength(1);
    expect(g[0].tags[0]).toMatchObject({ text: "รูใหญ่", review_ids: ["1", "2"], recorded: false });
    expect(g[0].tags[1]).toMatchObject({ text: "สีลอก", recorded: true, issue_id: "i1" });
    expect(g[0].avg).toBe(2.5);
  });
  it("ทำความสะอาดป้าย + เลือกรีวิวที่ต้องอ่าน", () => {
    expect(cleanTags([" - รูใหญ่. ", "รูใหญ่", "", 5])).toEqual(["รูใหญ่", "5"]);
    expect(needsAiTag({ comment: "หัวลอก", rating: 3 })).toBe(true);
    expect(needsAiTag({ comment: "ดีมาก", rating: 5 })).toBe(false);
    expect(needsAiTag({ comment: "หัวลอก", rating: 3, ai_tagged_at: "x" })).toBe(false);
  });
});
