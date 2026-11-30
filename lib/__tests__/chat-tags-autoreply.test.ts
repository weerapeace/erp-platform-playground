import { describe, expect, it } from "vitest";
import {
  AUTO_TAG_NEW, AUTO_TAG_RETURNING, DEFAULT_AUTO_REPLY, applyTagOp, autoReplyDecision, carrierKeyOf, cleanChatSettings, cleanConvTags,
  inOffHours, markReturning, matchAutoRule, newTagKey, parseChatFilter, renderTrackingMessage, tagView,
} from "@/lib/chat/rules";
import type { ChatAutoReply, ChatAutoRule } from "@/lib/chat/types";

const B = "bd337b57-c9d9-4f8a-b45d-e0f6cab3ddc8";
/** เวลาไทย hh:mm ของวันที่ 30 พ.ย. 2026 */
const th = (hh: number, mm = 0) => new Date(Date.UTC(2026, 10, 30, hh - 7, mm));

describe("ป้ายลูกค้า", () => {
  it("ป้ายระบบมีได้ตัวเดียว (ใหม่ ↔ เก่า สลับกัน) และขึ้นก่อนป้ายตั้งเอง", () => {
    expect(applyTagOp(["vip", AUTO_TAG_NEW], { add: [AUTO_TAG_RETURNING] })).toEqual([AUTO_TAG_RETURNING, "vip"]);
    expect(applyTagOp([AUTO_TAG_NEW], { add: ["vip", "vip", "BAD KEY"] })).toEqual([AUTO_TAG_NEW, "vip"]);
    expect(applyTagOp([AUTO_TAG_NEW, "vip"], { remove: ["vip"] })).toEqual([AUTO_TAG_NEW]);
  });
  it("พบออเดอร์ = ลูกค้าเก่า · เป็นลูกค้าเก่าอยู่แล้ว = ไม่ต้องแก้", () => {
    expect(markReturning([AUTO_TAG_NEW, "vip"])).toEqual([AUTO_TAG_RETURNING, "vip"]);
    expect(markReturning([])).toEqual([AUTO_TAG_RETURNING]);
    expect(markReturning([AUTO_TAG_RETURNING])).toBeNull();
  });
  it("ชื่อ/สีป้าย: ป้ายระบบ · ป้ายตั้งเอง · ป้ายที่ลบไปแล้ว = ไม่โชว์", () => {
    const defs = [{ key: "vip", label: "VIP", color: "amber" as const }];
    expect(tagView(AUTO_TAG_RETURNING, defs)).toEqual({ label: "ลูกค้าเก่า", color: "green" });
    expect(tagView("vip", defs)).toEqual({ label: "VIP", color: "amber" });
    expect(tagView("gone", defs)).toBeNull();
  });
  it("ป้ายจากหน้าเว็บ + key ป้ายใหม่", () => {
    expect(cleanConvTags(["vip", 3, "@new", "@hack"])).toEqual(["@new", "vip"]);
    expect(cleanConvTags("x")).toEqual([]);
    expect(newTagKey("VIP ลูกค้า", ["vip"])).toBe("vip-2");
    expect(newTagKey("รอโอน", [])).toBe("tag");
  });
  it("ตัวกรอง ?tag=", () => {
    expect(parseChatFilter(new URLSearchParams("tag=@returning")).tag).toBe("@returning");
    expect(parseChatFilter(new URLSearchParams("tag=a,b")).tag).toBeNull();
  });
});

describe("ตอบอัตโนมัติ", () => {
  const rule = (o: Partial<ChatAutoRule> = {}): ChatAutoRule => ({ id: "r1", keywords: ["ราคา", "เท่าไหร่"], reply: "ดูราคาได้ที่ลิงก์ค่ะ", channels: ["line", "facebook"], brand_id: null, enabled: true, ...o });
  const cfg = (o: Partial<ChatAutoReply> = {}): ChatAutoReply => ({ ...DEFAULT_AUTO_REPLY, mode: "on", rules: [rule()], ...o });

  it("นอกเวลาทำการ 18:00–09:00 (ข้ามเที่ยงคืน) · เวลาไทย", () => {
    expect(inOffHours(th(20), "18:00", "09:00")).toBe(true);
    expect(inOffHours(th(3), "18:00", "09:00")).toBe(true);
    expect(inOffHours(th(9), "18:00", "09:00")).toBe(false);
    expect(inOffHours(th(12, 30), "12:00", "13:00")).toBe(true);
    expect(inOffHours(th(14), "12:00", "13:00")).toBe(false);
    expect(inOffHours(th(14), "00:00", "00:00")).toBe(true);
  });
  it("จับคำ: ไม่สนตัวเล็ก/ใหญ่ ช่องว่าง · ช่องทาง/แบรนด์/ปิดกฎ", () => {
    expect(matchAutoRule("ขอ  ราคา หน่อยค่ะ", [rule()], { channel: "line", brandId: null })?.id).toBe("r1");
    expect(matchAutoRule("Price?", [rule({ keywords: ["price"] })], { channel: "line", brandId: null })?.id).toBe("r1");
    expect(matchAutoRule("ราคา", [rule()], { channel: "shopee", brandId: null })).toBeNull();
    expect(matchAutoRule("ราคา", [rule({ brand_id: B })], { channel: "line", brandId: "x" })).toBeNull();
    expect(matchAutoRule("ราคา", [rule({ enabled: false })], { channel: "line", brandId: null })).toBeNull();
  });
  it("ตัดสินใจ: ปิด / เวลาทำการ / ข้อความเก่า / ห้องเพิ่งตอบไป / ทดลอง", () => {
    const msg = (text: string | null, at: Date) => ({ text, sentAt: at.toISOString(), channel: "line" as const, brandId: null });
    const night = th(21);
    expect(autoReplyDecision(cfg({ mode: "off" }), msg("ราคา", night), null, night)).toEqual({ act: false, why: "off" });
    expect(autoReplyDecision(cfg(), msg("ราคา", th(10)), null, th(10))).toEqual({ act: false, why: "office_hours" });
    expect(autoReplyDecision(cfg({ off_hours_only: false }), msg("ราคา", th(10)), null, th(10))).toMatchObject({ act: true, trial: false });
    expect(autoReplyDecision(cfg(), msg("ราคา", th(20)), null, night)).toEqual({ act: false, why: "stale" });
    expect(autoReplyDecision(cfg(), msg(null, night), null, night)).toEqual({ act: false, why: "not_text" });
    expect(autoReplyDecision(cfg(), msg("สวัสดี", night), null, night)).toEqual({ act: false, why: "no_rule" });
    expect(autoReplyDecision(cfg(), msg("ราคา", night), th(20, 30).toISOString(), night)).toEqual({ act: false, why: "cooldown" });
    expect(autoReplyDecision(cfg({ mode: "trial" }), msg("ราคา", night), th(18).toISOString(), night)).toMatchObject({ act: true, trial: true });
  });
  it("ค่าตั้ง: ทำความสะอาดกฎ + ค่าเริ่ม", () => {
    const s = cleanChatSettings({
      auto_reply: { mode: "trial", off_start: "25:00", cooldown_min: 1, rules: [{ keywords: "ราคา, เท่าไหร่ ,", reply: " ดูลิงก์ " }, { keywords: [], reply: "x" }] },
      tags: [{ key: "VIP", label: "VIP", color: "amber" }, { key: "vip", label: "ซ้ำ" }, { key: "x y", label: "ผิด" }, { key: "cod", label: "เก็บปลายทาง", color: "neon" }],
      meta_pages: { [B]: { facebook: true }, bad: { facebook: true } },
    });
    expect(s.auto_reply).toMatchObject({ mode: "trial", off_start: "18:00", cooldown_min: 5 });
    expect(s.auto_reply.rules).toEqual([{ id: "ar1", keywords: ["ราคา", "เท่าไหร่"], reply: "ดูลิงก์", channels: ["line", "facebook", "instagram"], brand_id: null, enabled: true }]);
    expect(s.tags).toEqual([{ key: "vip", label: "VIP", color: "amber" }, { key: "cod", label: "เก็บปลายทาง", color: "slate" }]);
    expect(s.meta_pages).toEqual({ [B]: { facebook: true, instagram: false } });
    expect(cleanChatSettings(null).auto_reply.mode).toBe("off");
  });
});

describe("ข้อความแจ้งเลขพัสดุ", () => {
  it("แม่แบบมาตรฐาน · ไม่มีลิงก์ติดตาม = ตัดบรรทัดนั้น", () => {
    expect(renderTrackingMessage("", { customer: "นก", order_no: "M261130-0012", carrier: "Flash Express", tracking: "TH123", track_url: null }))
      .toBe("แจ้งเลขพัสดุค่ะ นก\nออเดอร์ M261130-0012\nFlash Express เลขพัสดุ TH123");
  });
  it("ชื่อขนส่ง → key ลิงก์ติดตาม", () => {
    expect(carrierKeyOf("Flash Express")).toBe("flash");
    expect(carrierKeyOf("Kerry Express (KEX)")).toBe("kerry");
    expect(carrierKeyOf("J&T Express")).toBe("jt");
    expect(carrierKeyOf("ไปรษณีย์ไทย EMS")).toBe("thaipost");
    expect(carrierKeyOf("Best Express")).toBe("best");
    expect(carrierKeyOf(null)).toBe("other");
  });
  it("แม่แบบตั้งเอง + ตัวแปรที่ไม่รู้จักคงไว้", () => {
    expect(renderTrackingMessage("{tracking} {x}", { tracking: "A1" })).toBe("A1 {x}");
    expect(renderTrackingMessage("สวัสดี {customer}", {})).toBe("สวัสดี คุณลูกค้า");
  });
});
