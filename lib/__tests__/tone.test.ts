import { describe, expect, it } from "vitest";
import { TONES, TONE_RANK, TONE_STYLE, isTone, toneClass, toneFromLegacy } from "@/lib/tone";

describe("ป้ายสีกลาง 5 สี", () => {
  it("ครบ 5 โทน ทุกโทนมีทุกส่วน", () => {
    expect(TONES).toEqual(["danger", "warning", "success", "info", "neutral"]);
    for (const t of TONES) for (const k of ["label", "meaning", "chip", "card", "text", "dot"] as const) expect(TONE_STYLE[t][k]).toBeTruthy();
  });
  it("ไม่รู้จัก = ทั่วไป", () => {
    expect(isTone("danger")).toBe(true);
    expect(isTone("rose")).toBe(false);
    expect(toneClass("xxx")).toBe(TONE_STYLE.neutral.chip);
    expect(toneClass("danger", "dot")).toBe("bg-red-500");
  });
  it("ชื่อเก่าของแต่ละหน้า → โทนกลาง", () => {
    expect(toneFromLegacy("rose")).toBe("danger");
    expect(toneFromLegacy("amber")).toBe("warning");
    expect(toneFromLegacy("emerald")).toBe("success");
    expect(toneFromLegacy("sky")).toBe("info");
    expect(toneFromLegacy("muted")).toBe("neutral");
    expect(toneFromLegacy(null)).toBe("neutral");
  });
  it("ด่วนก่อน", () => {
    expect([...TONES].sort((a, b) => TONE_RANK[a] - TONE_RANK[b])[0]).toBe("danger");
  });
});
