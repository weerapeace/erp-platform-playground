/**
 * โหมด prompt — ตัวอ่านคำตอบที่ผู้ใช้วางกลับจาก ChatGPT / Gemini (กลุ่ม B: แคปชั่น / คอนเทนต์ · 2026-12-04)
 */
import { describe, expect, it } from "vitest";
import { AI_PROMPT_BUTTONS, AI_PROMPT_NOT_NEEDED, extractJsonObject, parseModePref, promptButton } from "@/lib/ai-prompt-mode";
import { captionOptionsFormat, normalizeHashtags, parseCaptionOptions, parseSingleCaption } from "@/lib/ai-caption-prompt";
import { brandDraftFromJson } from "@/lib/marketing/brand-profile";
import { PAID_SERVICES, paidService } from "@/lib/paid-services";

describe("extractJsonObject", () => {
  it("อ่าน JSON ที่ห่อด้วย ```json + คำนำหน้า", () => {
    const r = extractJsonObject('นี่คือคำตอบครับ\n```json\n{"caption":"สวัสดี","hashtags":["a"],}\n```\nหวังว่าจะชอบ');
    expect(r.ok && r.value.caption).toBe("สวัสดี");
  });
  it("แปลงเครื่องหมายคำพูดโค้ง", () => {
    const r = extractJsonObject("{\u201Ccaption\u201D: \u201Cok\u201D}");
    expect(r.ok && r.value.caption).toBe("ok");
  });
  it("ไม่มี JSON / JSON ถูกตัด = บอกเหตุผล", () => {
    expect(extractJsonObject("").ok).toBe(false);
    const a = extractJsonObject("แคปชั่นคือ สวัสดีครับ");
    expect(!a.ok && a.error).toMatch(/JSON/);
    const b = extractJsonObject('{"caption": "ยาวมาก');
    expect(b.ok).toBe(false);
    const c = extractJsonObject('{"caption": "x", "y": }');
    expect(!c.ok && c.error).toMatch(/ตอบใหม่/);
  });
});

describe("parseCaptionOptions", () => {
  const ans = JSON.stringify({ platforms: {
    facebook: { variants: [{ paragraphs: ["เปิด", "กลาง", "ปิด"], hashtags: ["กระเป๋า", "#bag"] }, { paragraphs: ["A", "B"], hashtags: [] }] },
    IG: { variants: [{ paragraphs: ["ไอจี"], hashtags: ["#ig"] }] },
  } });
  it("หลายแพลตฟอร์ม · ชื่อตัวพิมพ์ต่างกันได้ · บอกแพลตฟอร์มที่ขาด", () => {
    const r = parseCaptionOptions(ans, ["facebook", "ig", "tiktok"], 3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.results.map((x) => x.platform)).toEqual(["facebook", "ig"]);
    expect(r.value.results[0].variants[0].hashtags).toEqual(["#กระเป๋า", "#bag"]);
    expect(r.value.missing).toEqual(["tiktok"]);
  });
  it("จำนวนแบบตัดตามที่ขอ + ตัดย่อหน้าที่ไม่ชอบ", () => {
    const r = parseCaptionOptions(ans, ["facebook"], 1, (t) => t === "กลาง");
    expect(r.ok && r.value.results[0].variants).toEqual([{ paragraphs: ["เปิด", "ปิด"], hashtags: ["#กระเป๋า", "#bag"] }]);
  });
  it("แพลตฟอร์มเดียวรับ {variants} ตรง ๆ", () => {
    const r = parseCaptionOptions('{"variants":[{"paragraphs":["x"],"hashtags":[]}]}', ["facebook"], 3);
    expect(r.ok && r.value.results[0].platform).toBe("facebook");
  });
  it("ไม่มีแพลตฟอร์มที่ขอ = error ภาษาคน", () => {
    const r = parseCaptionOptions('{"platforms":{"line":{"variants":[]}}}', ["facebook"], 3);
    expect(!r.ok && r.error).toMatch(/facebook/);
  });
  it("รูปแบบคำตอบระบุทุกแพลตฟอร์ม", () => {
    const f = captionOptionsFormat(["facebook", "ig"], 3);
    expect(f).toContain('"facebook"');
    expect(f).toContain("3 แบบ");
  });
});

describe("parseSingleCaption / brandDraftFromJson", () => {
  it("แคปชั่นอัลบั้ม", () => {
    const r = parseSingleCaption('{"caption":" สวัสดี ","hashtags":["a","a"]}');
    expect(r.ok && r.value).toEqual({ caption: "สวัสดี", hashtags: ["#a"] });
    expect(parseSingleCaption('{"text":"x"}').ok).toBe(false);
  });
  it("การ์ดแบรนด์ · ตัด example_idx ที่เกิน", () => {
    const { draft, exampleIdx } = brandDraftFromJson({ about: " แบรนด์กระเป๋า ", tone: 5, example_idx: [0, 2, 9, -1, "1"] }, 3);
    expect(draft.about).toBe("แบรนด์กระเป๋า");
    expect(draft.tone).toBe("");
    expect(exampleIdx).toEqual([0, 2, 1]);
  });
  it("normalizeHashtags ตัวเดียวกับที่ API ใช้", () => {
    expect(normalizeHashtags(["x", "#x", " "])).toEqual(["#x"]);
  });
});

describe("ทะเบียนปุ่มโหมด prompt", () => {
  it("ทุกปุ่มมีในศูนย์ AI · กลุ่ม B ครบ", () => {
    for (const b of AI_PROMPT_BUTTONS.filter((x) => !x.copyOnly)) expect(paidService(b.key), b.key).not.toBeNull();
    for (const k of ["ai.caption", "ai.mass_plan", "ai.brand_profile"]) expect(promptButton(k)?.result).toBe("text");
  });
  it("รายการไม่ต้องมีโหมด prompt = key ที่มีจริง และไม่ซ้ำกับปุ่มที่มีแล้ว", () => {
    for (const k of AI_PROMPT_NOT_NEEDED) {
      expect(PAID_SERVICES.some((s) => s.key === k), k).toBe(true);
      expect(promptButton(k), k).toBeNull();
    }
  });
  it("ค่าที่จำต่อคน", () => {
    expect(parseModePref("prompt")).toBe("prompt");
    expect(parseModePref("x")).toBeNull();
  });
});
