import { describe, it, expect } from "vitest";
import { DEFAULT_TEXT_RULES, normalizeTextRules, checkShopText, splitAtLimit, shopTextLength, tightestOver } from "@/lib/platform-text-rules";
import { TITLE_LIMITS } from "@/lib/platform-cross-shop";

describe("platform-text-rules", () => {
  it("default title limits match the cross-shop check", () => {
    for (const r of DEFAULT_TEXT_RULES) expect(r.title).toBe(TITLE_LIMITS[r.code]);
  });
  it("owner-chosen colour limits", () => {
    expect(Object.fromEntries(DEFAULT_TEXT_RULES.map((r) => [r.code, r.option]))).toEqual({ shopee: 20, lazada: 20, tiktok: 50, line_shopping: 30 });
  });
  it("normalize falls back to defaults and keeps custom shops", () => {
    expect(normalizeTextRules(null)).toEqual(DEFAULT_TEXT_RULES);
    const r = normalizeTextRules({ shops: [{ code: "shopee", option: 25 }, { code: "web", label: "Web", title: 150 }] });
    expect(r.find((x) => x.code === "shopee")?.option).toBe(25);
    expect(r.find((x) => x.code === "shopee")?.title).toBe(120);
    expect(r.find((x) => x.code === "web")?.title).toBe(150);
  });
  it("Shopee counts Thai combining marks as one", () => {
    expect(shopTextLength("shopee", "กิ่ง")).toBe(2);
    expect(shopTextLength("lazada", "กิ่ง")).toBe(4);
  });
  it("flags overflow, symbols and EN-only shops", () => {
    const s = "เขียวสาหร่ายเข้มพิเศษ ★ (03)";
    const iss = checkShopText(s, DEFAULT_TEXT_RULES, "option");
    const sh = iss.find((i) => i.code === "shopee")!;
    expect(sh.over).toBeGreaterThan(0);
    expect(sh.bad).toEqual(["★"]);
    expect(iss.find((i) => i.code === "tiktok")!.bad).toEqual([]);
    expect(tightestOver(iss)?.code).toBe("shopee");
    expect(checkShopText("Black", DEFAULT_TEXT_RULES, "option", "en").map((i) => i.code)).toEqual(["lazada"]);
  });
  it("splitAtLimit cuts at the shop's count", () => {
    expect(splitAtLimit("lazada", "abcdef", 4)).toEqual(["abcd", "ef"]);
    expect(splitAtLimit("lazada", "abc", 4)).toEqual(["abc", ""]);
  });
});

import { suggestShortOption } from "@/lib/platform-text-rules";
describe("ย่อชื่อตัวเลือกให้พอดีทุกร้าน (2026-12-14)", () => {
  it("ตัดช่องว่างชิดวงเล็บก่อน · ไม่พอค่อยตัดวงเล็บ · ไม่พอดีบอก fits=false", () => {
    expect(suggestShortOption("หมวก (กวางขาว)", " (06)", DEFAULT_TEXT_RULES)).toEqual({ name: "หมวก (กวางขาว)", fits: true });
    expect(suggestShortOption("หมวก (กวางน้ำตาล)", " (07)", DEFAULT_TEXT_RULES)).toEqual({ name: "หมวกกวางน้ำตาล", fits: true });
    expect(suggestShortOption("เสื้อโค้ท(ต้นไม้ขาว)", " (19)", DEFAULT_TEXT_RULES).fits).toBe(false);
  });
});
