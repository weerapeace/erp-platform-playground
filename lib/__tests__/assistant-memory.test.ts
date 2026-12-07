import { describe, expect, it } from "vitest";
import { cleanMemoryText, memoryPromptLines, normalizeAssistantPrefs, DEFAULT_ASSISTANT_PREFS } from "@/lib/assistant-memory";
import { buildCapabilities, CLAUDE_TOOL_INFO } from "@/lib/assistant-capabilities";
import { DEFAULT_VOICE_SETTINGS, normalizeVoiceReply, buildVoiceSystemPrompt, VOICE_COMMANDS } from "@/lib/voice-assistant";

describe("ความจำผู้ช่วย", () => {
  it("ตัดคำว่า จำไว้ว่า และช่องว่าง", () => {
    expect(cleanMemoryText("  จำไว้ว่า   Eva ดูแล JEAN10 ")).toBe("Eva ดูแล JEAN10");
    expect(cleanMemoryText("ช่วยจำว่า: งานถ่ายรูปส่งให้มิ้นท์")).toBe("งานถ่ายรูปส่งให้มิ้นท์");
    expect(cleanMemoryText("remember that BC = Bag Collection")).toBe("BC = Bag Collection");
    expect(cleanMemoryText(123)).toBe("");
    expect(cleanMemoryText("ก".repeat(400)).length).toBe(300);
  });
  it("ค่าตั้งเริ่มต้น + ค่าผิดชนิด = ค่าเริ่มต้น", () => {
    expect(normalizeAssistantPrefs(null)).toEqual(DEFAULT_ASSISTANT_PREFS);
    expect(normalizeAssistantPrefs({ remember: false, voice_short: "x" })).toEqual({ ...DEFAULT_ASSISTANT_PREFS, remember: false });
  });
  it("ใส่ prompt: ทีมก่อน มีป้าย [ทีม]", () => {
    expect(memoryPromptLines([{ scope: "mine", text: "a" }, { scope: "team", text: "b" }])).toEqual(["[ทีม] b", "a"]);
  });
});

describe("รายการสั่งอะไรได้", () => {
  it("เครื่องมือ Claude ทุกตัวมีคำอธิบายภาษาคน", async () => {
    const { ALL_TOOLS } = await import("@/lib/mcp/erp-tools-server");
    const missing = ALL_TOOLS.map((t) => t.name).filter((n) => !CLAUDE_TOOL_INFO[n]);
    expect(missing).toEqual([]);
  }, 30_000);   // โหลดเครื่องมือทั้งหมดครั้งแรกใช้ ~7 วิ (เกินค่าเริ่ม 5 วิ)
  it("ช่องทาง + สิทธิ์", () => {
    const items = buildCapabilities({
      claudeTools: ["create_task", "whoami", "remember"], can: (p) => p !== "products.create", voiceSettings: DEFAULT_VOICE_SETTINGS,
      claudeOn: true, micOn: true, lineOn: false,
    });
    expect(items.find((i) => i.key === "claude:whoami")).toBeUndefined();
    expect(items.find((i) => i.key === "claude:remember")?.channels[0].on).toBe(true);
    const addSku = items.find((i) => i.key === "voice:add_sku")!;
    expect(addSku.channels.find((c) => c.ch === "mic")).toMatchObject({ on: false, why: "ไม่มีสิทธิ์" });
    const search = items.find((i) => i.key === "voice:search_here")!;
    expect(search.channels.some((c) => c.ch === "line")).toBe(false);
    expect(items.find((i) => i.key === "voice:remember")?.channels.map((c) => c.ch)).toEqual(["mic", "line"]);
  });
});

describe("ไมค์/LINE: คำสั่งจำไว้", () => {
  it("remember ต้องมีข้อความ", () => {
    const base = { pages: [], choices: [], canAddSku: true, settings: DEFAULT_VOICE_SETTINGS };
    expect(normalizeVoiceReply({ action: "remember", query: "Eva ดูแล JEAN10" }, base)).toMatchObject({ action: "remember", query: "Eva ดูแล JEAN10" });
    expect(normalizeVoiceReply({ action: "remember" }, base).action).toBe("none");
  });
  it("ใส่ความจำใน prompt", () => {
    const p = buildVoiceSystemPrompt([], { canAddSku: true }, DEFAULT_VOICE_SETTINGS, true, ["[ทีม] BC = Bag Collection"]);
    expect(p).toContain("- [ทีม] BC = Bag Collection");
    expect(VOICE_COMMANDS).toContain("remember");
  });
});

describe("ลงร้านผ่าน Claude", () => {
  it("ชื่อร้าน + คำยืนยันเปิดขาย", async () => {
    const { shopCode, isOpenSalePhrase } = await import("@/lib/mcp/erp-listing-tools-server");
    expect(shopCode("Shopee")).toBe("shopee");
    expect(shopCode("ไลน์")).toBe("line_shopping");
    expect(shopCode("ติ๊กต็อก")).toBe("tiktok");
    expect(shopCode("amazon")).toBeNull();
    expect(isOpenSalePhrase("ยืนยันเปิดขาย")).toBe(true);
    expect(isOpenSalePhrase(" ยืนยันเปิดขาย ")).toBe(true);
    expect(isOpenSalePhrase("ใช่")).toBe(false);
    expect(isOpenSalePhrase("ok")).toBe(false);
  });
});

describe("สเปก MCP เต็ม รอบ A", () => {
  it("เตือนราคา", async () => {
    const { priceWarnings } = await import("@/lib/ai-connect");
    const w = priceWarnings([{ code: "KCPB014-01", list_price: 1 }, { code: "X", list_price: 300, fake_price: 250 }, { code: "Y", list_price: 299, fake_price: 399 }, { code: "Z", list_price: 300000 }]);
    expect(w.length).toBe(3);
    expect(w[0]).toContain("1 บาท");
    expect(w.some((x) => x.startsWith("X:"))).toBe(true);
    expect(w.some((x) => x.startsWith("Y:"))).toBe(false);
  });
});
