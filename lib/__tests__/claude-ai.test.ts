import { describe, expect, it } from "vitest";
import { parseJsonReply, toClaudeContent } from "@/lib/claude-ai";
import { AI_MODEL_CHOICES, CLAUDE_FALLBACK_GPT, CLAUDE_MONTHLY_CREDIT_THB, cleanReadSetting, isClaudeModel, isReasoningModel, reasoningExtraOut } from "@/lib/ai-caption-models";
import { estimateCostThb, followsMain, followsRead, isValidModel, modelSource, PAID_SERVICES, paidService } from "@/lib/paid-services";

describe("claude-ai — แปลงเนื้อหาแบบ GPT เป็นแบบ Claude", () => {
  it("ข้อความ · รูป data URL · รูปลิงก์ · PDF", () => {
    const out = toClaudeContent([
      { type: "text", text: "อ่านบิลนี้" },
      { type: "image_url", image_url: { url: "data:image/jpg;base64,AAAA", detail: "high" } },
      { type: "image_url", image_url: { url: "https://example.com/a.webp" } },
      { type: "file", file: { filename: "bill.pdf", file_data: "data:application/pdf;base64,JVBE" } },
      "ข้อความล้วน",
    ]);
    expect(out).toEqual([
      { type: "text", text: "อ่านบิลนี้" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "AAAA" } },
      { type: "image", source: { type: "url", url: "https://example.com/a.webp" } },
      { type: "document", source: { type: "base64", media_type: "application/pdf", data: "JVBE" } },
      { type: "text", text: "ข้อความล้วน" },
    ]);
  });

  it("ข้ามส่วนที่ Claude ไม่รับ (รูป HEIC · ข้อความว่าง · ไฟล์ที่ไม่ใช่ PDF)", () => {
    expect(toClaudeContent([
      { type: "image_url", image_url: { url: "data:image/heic;base64,AAAA" } },
      { type: "text", text: "   " },
      { type: "file", file: { file_data: "data:text/plain;base64,AAAA" } },
      null, 5,
    ])).toEqual([]);
  });

  it("อ่าน JSON จากคำตอบ — ล้วน · ห่อ ``` · มีข้อความหน้า/หลัง", () => {
    expect(parseJsonReply('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonReply('```json\n{"a":"ข"}\n```')).toEqual({ a: "ข" });
    expect(parseJsonReply('นี่คือผลลัพธ์ {"a":[1,2]} ครับ')).toEqual({ a: [1, 2] });
  });

  it("คำตอบที่ไม่ใช่ JSON object = แจ้งเป็นภาษาคน", () => {
    expect(() => parseJsonReply("ขอโทษ ทำไม่ได้")).toThrow(/รูปแบบที่อ่านได้/);
    expect(() => parseJsonReply("[1,2]")).toThrow(/รูปแบบที่อ่านได้/);
  });
});

describe("รุ่น Claude ในรายการกลาง", () => {
  it("มี Sonnet / Opus / Haiku 5.5 · ติดป้าย provider claude · ศูนย์ AI ยอมรับ", () => {
    for (const id of ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"]) {
      const m = AI_MODEL_CHOICES.find((x) => x.id === id);
      expect(m?.provider, id).toBe("claude");
      expect(m?.label_en, id).toBeTruthy();
      expect(isValidModel(id)).toBe(true);
      expect(isClaudeModel(id)).toBe(true);
    }
    expect(AI_MODEL_CHOICES.filter((m) => m.provider !== "claude").every((m) => !isClaudeModel(m.id))).toBe(true);
  });

  it("ราคา = $/ล้าน token × 36 · คิดก่อนตอบเสมอ (บวก token คิด) · ไม่ปนกับรุ่น GPT", () => {
    expect(estimateCostThb("claude-sonnet-5-5", 1_000_000, 0)).toBeCloseTo(72);
    expect(estimateCostThb("claude-sonnet-5-5", 0, 1_000_000)).toBeCloseTo(360);
    expect(estimateCostThb("claude-haiku-5-5", 1_000_000, 1_000_000)).toBeCloseTo(21.6);
    expect(reasoningExtraOut("claude-sonnet-5-5", "medium")).toBeGreaterThan(0);
    expect(isReasoningModel("claude-sonnet-5-5")).toBe(false);   // ไม่ส่งพารามิเตอร์แบบ GPT 5.x
    expect(isClaudeModel(CLAUDE_FALLBACK_GPT)).toBe(false);
    expect(CLAUDE_MONTHLY_CREDIT_THB).toBe(7200);
  });
});

describe("รุ่นงานอ่านบิล/รูป/เอกสาร (modelTier read)", () => {
  it("ค่าที่เก็บ: ว่าง/ไม่อยู่ในรายการ = null (ใช้รุ่นในโค้ด)", () => {
    expect(cleanReadSetting(null)).toEqual({ model: null });
    expect(cleanReadSetting({ model: "gpt-99" })).toEqual({ model: null });
    expect(cleanReadSetting({ model: "claude-sonnet-5-5" })).toEqual({ model: "claude-sonnet-5-5" });
  });

  it("งานอ่านทุกตัวเป็น ai_chat · ไม่ซ้อนกับรุ่นหลัก · มีงานอ่านบิลร้าน/ใบส่งของ", () => {
    const readers = PAID_SERVICES.filter((s) => s.modelTier === "read");
    expect(readers.length).toBeGreaterThanOrEqual(10);
    for (const s of readers) {
      expect(s.kind, s.key).toBe("ai_chat");
      expect(followsRead(s), s.key).toBe(true);
      expect(followsMain(s), s.key).toBe(false);
    }
    expect(followsRead(paidService("ai.seller_bill"))).toBe(true);
    expect(followsRead(paidService("ai.delivery_bill"))).toBe(true);
    expect(followsRead(paidService("ai.translate"))).toBe(false);
  });

  it("ที่มาของรุ่น: ตั้งเฉพาะ > ตามรุ่นงานอ่าน (เมื่อตั้งไว้) > รุ่นในโค้ด", () => {
    const bill = paidService("ai.seller_bill")!;
    expect(modelSource(bill, "gpt-4o", "claude-sonnet-5-5")).toBe("own");
    expect(modelSource(bill, null, "claude-sonnet-5-5")).toBe("read");
    expect(modelSource(bill, null, null)).toBe("fixed");
  });
});
