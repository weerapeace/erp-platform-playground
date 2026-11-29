import { describe, expect, it } from "vitest";
import {
  cardMsg, choicePostback, erpUrl, isHelpText, isResetText, listMsg, parseVoicePostback, quickReply, sessionExpired, shopStatusCard, textMsg,
  VOICE_PICK_SKIP, withVoiceToken,
} from "@/lib/voice-line";
import { normalizeVoiceSettings, voiceLineCommandOn, voiceSettingsForLine, VOICE_COMMANDS } from "@/lib/voice-assistant";
import { signVoiceLink, verifyVoiceLink } from "@/lib/voice-link-token";

const BASE = "https://erp.example.com";

describe("ลิงก์ ERP ในแชต LINE", () => {
  it("ต่อ openExternalBrowser=1 เสมอ (ข้อ 2 เปิดเบราว์เซอร์หลัก)", () => {
    expect(erpUrl(BASE, "/purchasing/orders")).toBe(`${BASE}/purchasing/orders?openExternalBrowser=1`);
    expect(erpUrl(BASE + "/", "/x?open=1")).toBe(`${BASE}/x?open=1&openExternalBrowser=1`);
  });
  it("ลิงก์ภายนอก/แปลก = กลับหน้าแรก (กันพาไปเว็บอื่น)", () => {
    expect(erpUrl(BASE, "https://evil.com")).toBe(`${BASE}/?openExternalBrowser=1`);
    expect(erpUrl(BASE, "//evil.com")).toBe(`${BASE}/?openExternalBrowser=1`);
  });
  it("withVoiceToken ต่อ va= ถูกตัวคั่น", () => {
    expect(withVoiceToken("/master/skus", "a.b")).toBe("/master/skus?va=a.b");
    expect(withVoiceToken("/x?new=1", "t")).toBe("/x?new=1&va=t");
  });
});

describe("ปุ่มด่วน (ตัวเลือก)", () => {
  it("postback ไป-กลับได้ · ไม่ใช่ของผู้ช่วย = null", () => {
    expect(parseVoicePostback(choicePostback("abc-1"))).toBe("abc-1");
    expect(parseVoicePostback("cmp=payslip")).toBeNull();
    expect(parseVoicePostback(undefined)).toBeNull();
  });
  it("ป้ายไม่เกิน 20 ตัวอักษร + มีปุ่มข้ามท้ายสุด", () => {
    const q = quickReply([{ id: "1", label: "กระเป๋าผ้าแคนวาสใบใหญ่พิเศษมาก" }], "ไม่แน่ใจ") as { items: { action: { label: string; data: string } }[] };
    expect(q.items).toHaveLength(2);
    expect(q.items[0].action.label.length).toBeLessThanOrEqual(20);
    expect(parseVoicePostback(q.items[1].action.data)).toBe(VOICE_PICK_SKIP);
  });
});

describe("การ์ด/ข้อความ", () => {
  it("ข้อความว่างไม่หลุดไป LINE (LINE ตีกลับทั้งชุด)", () => {
    expect((textMsg("") as { text: string }).text).not.toBe("");
    const c = cardMsg({ title: "", rows: [["", ""]] }) as { contents: { body: { contents: { text?: string; contents?: { text: string }[] }[] } } };
    const texts = JSON.stringify(c);
    expect(texts).not.toContain('"text":""');
  });
  it("ไม่ใช้ size micro · ปุ่มไม่เกิน 3", () => {
    const c = cardMsg({ title: "PO", buttons: [1, 2, 3, 4].map((i) => ({ label: `b${i}`, uri: `${BASE}/${i}` })) });
    expect(JSON.stringify(c)).not.toContain("micro");
    expect((c as { contents: { footer: { contents: unknown[] } } }).contents.footer.contents).toHaveLength(3);
  });
  it("รายการให้แตะไม่เกิน 6 แถว", () => {
    const l = listMsg({ title: "เจอ", items: Array.from({ length: 9 }, (_, i) => ({ label: `r${i}`, uri: `${BASE}/${i}` })) });
    expect(JSON.stringify(l).match(/"label":"เปิด"/g)?.length).toBe(6);
  });
  it("การ์ดสถานะร้าน: นับร้าน + ป้ายขายอยู่/ยังไม่ลง", () => {
    const c = shopStatusCard({ parent: { id: "p", code: "MA01", name: "Ma tote", brandId: null }, listed: [{ code: "shopee", name: "Shopee", listingId: "1" }], notListed: [{ code: "tiktok", name: "TikTok" }], addable: [] }, []);
    const s = JSON.stringify(c);
    expect(s).toContain("MA01 — ลง 1 จาก 2 ร้าน");
    expect(s).toContain("✓ ขายอยู่");
    expect(s).toContain("ยังไม่ลง");
  });
});

describe("ความจำ + คำพิเศษ", () => {
  it("เงียบเกิน 10 นาที = หมดอายุ", () => {
    const now = Date.parse("2026-11-29T10:00:00Z");
    expect(sessionExpired("2026-11-29T09:55:00Z", now)).toBe(false);
    expect(sessionExpired("2026-11-29T09:49:00Z", now)).toBe(true);
    expect(sessionExpired(null, now)).toBe(true);
  });
  it("เริ่มใหม่ / ช่วย", () => {
    expect(isResetText(" เริ่มใหม่ ")).toBe(true);
    expect(isResetText("เริ่มใหม่ PO")).toBe(false);
    expect(isHelpText("ช่วย")).toBe(true);
  });
});

describe("ค่าตั้งช่องทาง LINE", () => {
  it("ค่าเริ่ม = เปิด · ชุดเก่าที่ไม่มี line อ่านได้", () => {
    const s = normalizeVoiceSettings({ commands: {} });
    expect(s.line).toEqual({ enabled: true, off: [] });
  });
  it("ค้นในหน้านี้ใช้ใน LINE ไม่ได้ · ปิดเฉพาะ LINE ได้ · ปิดบนเว็บ = ปิดใน LINE ด้วย", () => {
    const s = normalizeVoiceSettings({ line: { enabled: true, off: ["shop_status", "ขยะ"] }, commands: { open_page: { enabled: false } } });
    expect(s.line?.off).toEqual(["shop_status"]);
    expect(voiceLineCommandOn(s, "search_here")).toBe(false);
    expect(voiceLineCommandOn(s, "shop_status")).toBe(false);
    expect(voiceLineCommandOn(s, "open_page")).toBe(false);
    expect(voiceLineCommandOn(s, "open_record")).toBe(true);
  });
  it("สั่งจาก LINE: ทุกคำสั่งเป็นโหมดเปิดฟอร์ม (ไม่บันทึกในแชต)", () => {
    const s = normalizeVoiceSettings({ commands: { add_sku: { mode: "confirm" }, product_detail: { mode: "confirm" } } });
    const l = voiceSettingsForLine(s);
    for (const k of VOICE_COMMANDS) expect(l.commands[k].mode).toBe("form");
    expect(l.commands.search_here.enabled).toBe(false);
  });
});

describe("โทเคนลิงก์ทำต่อใน ERP", () => {
  it("คนสั่งเปิดได้ · คนอื่น/แก้โทเคน = ไม่ได้", () => {
    const tok = signVoiceLink("user-a", { k: "sku", sku: { name_th: "กระเป๋า" }, tagId: null });
    expect(verifyVoiceLink(tok, "user-a")).toEqual({ k: "sku", sku: { name_th: "กระเป๋า" }, tagId: null });
    expect(verifyVoiceLink(tok, "user-b")).toBeNull();
    expect(verifyVoiceLink(tok.slice(0, -2) + "xx", "user-a")).toBeNull();
    expect(verifyVoiceLink("junk", "user-a")).toBeNull();
  });
  it("หมดอายุ = ไม่ได้", () => {
    const tok = signVoiceLink("user-a", { k: "new", href: "/x", values: {} }, -1);
    expect(verifyVoiceLink(tok, "user-a")).toBeNull();
  });
});
