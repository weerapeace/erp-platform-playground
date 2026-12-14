import { describe, expect, it } from "vitest";
import {
  CARD_PROMPT_DEFAULTS, CARD_PROMPT_KEYS, FOLD_SHEET_MM, buildCardPrompt, cardPromptKey, cardRatioText, flatPromptVars, foldPromptVars, parseCardPromptPrefs,
} from "@/lib/gift-card-ai-prompt";
import { FOLD_SHEET } from "@/lib/gift-card-design";
import { AI_PROMPT_BUTTONS, isCopyOnlyKey, isPromptKey, promptButton } from "@/lib/ai-prompt-mode";
import { paidService } from "@/lib/paid-services";

const opts = { lang: "en" as const, occasion: "bday", note: "", headline: false };
const leftover = (s: string) => s.match(/\{\{\s*\w+\s*\}\}/g) ?? [];

describe("prompt สร้างการ์ดด้วย AI", () => {
  it("แผ่นพับตรงกับตัวออกแบบการ์ด", () => {
    for (const f of ["side", "top"] as const) expect(FOLD_SHEET_MM[f]).toEqual({ w: FOLD_SHEET[f].w, h: FOLD_SHEET[f].h });
  });
  it("สัดส่วนภาพเป็นคำ", () => {
    expect(cardRatioText(148, 105, "en")).toBe("1.41 : 1 (landscape)");
    expect(cardRatioText(105, 148, "th")).toBe("1 : 1.41 (แนวตั้ง)");
    expect(cardRatioText(100, 100, "en")).toBe("1 : 1 (square)");
  });
  it("prompt ค่าเริ่มเติมตัวแปรครบ ไม่มี {{…}} ค้าง (ทั้ง 4 แบบ)", () => {
    for (const lang of ["en", "th"] as const) {
      const o = { ...opts, lang };
      const flat = buildCardPrompt(CARD_PROMPT_DEFAULTS[cardPromptKey("flat", lang)], flatPromptVars({ w: 148, h: 105, label: "A6" }, o));
      expect(leftover(flat)).toEqual([]);
      expect(flat).toContain("148 × 105");
      for (const fold of ["side", "top"] as const) {
        const f = buildCardPrompt(CARD_PROMPT_DEFAULTS[cardPromptKey("fold", lang)], foldPromptVars(fold, o));
        expect(leftover(f)).toEqual([]);
        expect(f).toContain(fold === "side" ? "210 × 148" : "148 × 210");
      }
    }
  });
  it("บังคับเปลี่ยน reference + เว้นที่ข้อความ + สวิตช์หัวข้อ + โอกาส/โน้ต", () => {
    const off = buildCardPrompt(CARD_PROMPT_DEFAULTS[CARD_PROMPT_KEYS.flat.en], flatPromptVars({ w: 148, h: 105 }, opts));
    expect(off).toMatch(/MUST BE DIFFERENT/);
    expect(off).toMatch(/Background/);
    expect(off).toMatch(/Decorative elements/);
    expect(off).toMatch(/No text or letters/);
    const on = buildCardPrompt(CARD_PROMPT_DEFAULTS[CARD_PROMPT_KEYS.flat.en], flatPromptVars({ w: 148, h: 105 }, { ...opts, headline: true, occasion: "thanks", note: "pastel" }));
    expect(on).toMatch(/ONE short English headline/);
    expect(on).toContain("Occasion: Thank you · Extra wishes: pastel");
    const fold = buildCardPrompt(CARD_PROMPT_DEFAULTS[CARD_PROMPT_KEYS.fold.en], foldPromptVars("top", opts));
    expect(fold).toMatch(/upside down/);
    expect(fold).toMatch(/IMAGE 2 — INSIDE/);
  });
  it("ค่าที่จำต่อคน", () => {
    expect(parseCardPromptPrefs({ lang: "th", occasion: "love", note: "x", headline: true })).toEqual({ lang: "th", occasion: "love", note: "x", headline: true });
    expect(parseCardPromptPrefs({ lang: "zz", occasion: "nope" })).toEqual({ lang: "en", occasion: "bday", note: "", headline: false });
    expect(parseCardPromptPrefs(null)).toBeNull();
  });
  it("ลงทะเบียน prompt กลางแบบคัดลอกอย่างเดียว (ไม่ใช่บริการเสียเงิน)", () => {
    for (const k of Object.values(CARD_PROMPT_KEYS).flatMap((x) => [x.en, x.th])) {
      expect(isPromptKey(k), k).toBe(true);
      expect(isCopyOnlyKey(k), k).toBe(true);
      expect(paidService(k), k).toBeNull();
      expect(promptButton(k)?.defaultPrompt).toBe(CARD_PROMPT_DEFAULTS[k]);
    }
    for (const b of AI_PROMPT_BUTTONS.filter((x) => x.copyOnly)) expect(b.key.startsWith("copy."), b.key).toBe(true);
  });
});
