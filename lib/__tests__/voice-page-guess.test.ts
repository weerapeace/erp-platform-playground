/**
 * ผู้ช่วยเสียง — หาหน้าเมื่อถอดเสียงเพี้ยน (เคสจริง 2026-11-29: พูด "เปิดหน้า ปฏิทิน Content หน่อย" → ถอดได้ "เปิดหน้าประทินคน" → เดิมตอบ "ไม่พบหน้า")
 * ทางแก้: AI ส่ง page_ids เมื่อไม่แน่ใจ + รอบสองเทียบตามเสียงอ่าน · ทุก id ต้องอยู่ในหน้าที่คนนี้เห็นได้
 * (เคยลองจับตามตัวอักษร/โครงพยัญชนะ — ชนชื่ออื่นมั่วกับเมนูจริง 194 หน้า จึงไม่ใช้)
 */
import { describe, expect, it } from "vitest";
import { buildPageGuessPrompt, buildVoiceSystemPrompt, looksLikeOpenPage, normalizePageGuess, normalizeVoiceReply, spokenPageName } from "@/lib/voice-assistant";

const pages = [
  { id: "cal-content", label: "ปฏิทินคอนเทนต์", href: "/tasks/content-calendar" },
  { id: "cal-all", label: "ปฏิทินรวม", href: "/calendar" },
  { id: "plan", label: "วางแผนคอนเทนต์", href: "/marketing/content-plan" },
];
const base = { pages, choices: [], canAddSku: true };

describe("ประโยคเปิดหน้า", () => {
  it("จับได้ว่าเป็นคำสั่งเปิดหน้า + ตัดคำสั่ง/คำลงท้าย", () => {
    expect(looksLikeOpenPage("เปิดหน้าประทินคน")).toBe(true);
    expect(looksLikeOpenPage("ไปหน้าสต็อก")).toBe(true);
    expect(looksLikeOpenPage("เพิ่ม SKU ใหม่")).toBe(false);
    expect(spokenPageName("เปิดหน้าประทินคน")).toBe("ประทินคน");
    expect(spokenPageName("ช่วยเปิดหน้า ปฏิทิน Content หน่อยครับ")).toBe("ปฏิทิน Content");
  });
});

describe("รอบแรก: AI ไม่แน่ใจ → page_ids", () => {
  it("หลาย id ที่ถูก = ให้เลือก · id มั่วถูกทิ้ง", () => {
    const r = normalizeVoiceReply({ action: "open_page", page_ids: ["cal-content", "nope", "cal-all"] }, { ...base, text: "เปิดหน้าปฏิทิน" });
    expect(r.action).toBe("none");
    expect(r.pageChoices?.map((p) => p.id)).toEqual(["cal-content", "cal-all"]);
  });
  it("เหลือ id ถูกตัวเดียว = เปิดเลย · ไม่มีตัวถูก = ไม่เจอ", () => {
    expect(normalizeVoiceReply({ action: "open_page", page_ids: ["x", "plan"] }, base).page?.id).toBe("plan");
    expect(normalizeVoiceReply({ action: "open_page", page_ids: ["x"] }, base).action).toBe("none");
  });
  it("คำสั่งระบบบอกเรื่องสะกดเพี้ยน + page_ids", () => {
    const s = buildVoiceSystemPrompt(pages, true);
    expect(s).toContain("ประทินคน");
    expect(s).toContain("page_ids");
  });
});

describe("รอบสอง: เทียบตามเสียงอ่าน", () => {
  it("มั่นใจ = เปิดตัวแรก (เคสจริง)", () => {
    const r = normalizePageGuess({ page_ids: ["cal-content", "plan"], sure: true }, pages);
    expect(r?.action).toBe("open_page");
    expect(r?.page?.href).toBe("/tasks/content-calendar");
  });
  it("ไม่มั่นใจ = ให้กดเลือก แม้มีตัวเดียว", () => {
    const one = normalizePageGuess({ page_ids: ["cal-content"], sure: false }, pages);
    expect(one?.action).toBe("none");
    expect(one?.pageChoices?.[0].id).toBe("cal-content");
    expect(normalizePageGuess({ page_ids: ["cal-content", "cal-all", "plan", "x"], sure: false }, pages)?.pageChoices?.length).toBe(3);
  });
  it("ไม่มีหน้าใกล้ / id มั่ว / ผลเพี้ยน = null (คงคำตอบเดิม)", () => {
    expect(normalizePageGuess({ page_ids: [], sure: false }, pages)).toBeNull();
    expect(normalizePageGuess({ page_ids: ["hacked"], sure: true }, pages)).toBeNull();
    expect(normalizePageGuess(null, pages)).toBeNull();
  });
  it("คำสั่งรอบสองมีรายการหน้า + ตัวอย่างเสียงเพี้ยน", () => {
    const s = buildPageGuessPrompt(pages);
    expect(s).toContain("cal-content | ปฏิทินคอนเทนต์");
    expect(s).toContain("ประทินคน");
  });
});
