import { describe, expect, it } from "vitest";
import {
  CARD_PREF_SCOPES, DEFAULT_CARD_PREF, EMPTY_CARD_PREFS, applyCardPreset, cardPrefDiffCount, cleanCardPrefs, hexAlpha,
  resetCardPrefs, resolveCardPref, setCardPref,
} from "@/lib/card-prefs";
import { cleanTypeStyleMap, resolveTypeStyle, TYPE_STYLE_DEFAULTS } from "@/lib/cashflow-type-style";

describe("card-prefs (ตั้งค่าการ์ดของกลาง)", () => {
  it("ค่าเริ่มต้น = DEFAULT เมื่อยังไม่ตั้งอะไร", () => {
    expect(resolveCardPref(EMPTY_CARD_PREFS, "loan")).toEqual(DEFAULT_CARD_PREF);
  });

  it("ตั้งรายประเภท เก็บเฉพาะค่าที่ต่างจากค่ากลาง · ตั้งกลับเท่าค่ากลาง = ลบทิ้ง", () => {
    let p = setCardPref(EMPTY_CARD_PREFS, "loan", "anim", "float");
    expect(p.types.loan).toEqual({ anim: "float" });
    expect(resolveCardPref(p, "loan").anim).toBe("float");
    expect(resolveCardPref(p, "payroll").anim).toBe(DEFAULT_CARD_PREF.anim);
    p = setCardPref(p, "loan", "anim", DEFAULT_CARD_PREF.anim);
    expect(p.types.loan).toBeUndefined();
  });

  it("ชุดสำเร็จรูประดับทั้งหมด ล้างที่แต่งรายประเภท", () => {
    const p = applyCardPreset(setCardPref(EMPTY_CARD_PREFS, "loan", "radius", 24), "all", "pro");
    expect(p.types).toEqual({});
  });

  it("รีเซ็ตประเภท = กลับไปใช้ค่ากลาง · นับจุดที่แก้ได้", () => {
    const a = setCardPref(setCardPref(EMPTY_CARD_PREFS, "all", "style", "shadow"), "loan", "radius", 0);
    expect(cardPrefDiffCount(EMPTY_CARD_PREFS, a)).toBe(2);
    expect(resetCardPrefs(a, "loan").types.loan).toBeUndefined();
    expect(resetCardPrefs(a, "all")).toEqual({ all: {}, types: {} });
  });

  it("ค่าแปลก ๆ จากฐานข้อมูลถูกกรองทิ้ง", () => {
    const p = cleanCardPrefs({ all: { style: "neon", radius: 99, inColor: "red", hover: false }, types: { loan: { anim: "shake" } }, motionOff: true });
    expect(p.all).toEqual({ hover: false });
    expect(p.types.loan).toEqual({ anim: "shake" });
    expect(p.motionOff).toBe(true);
  });

  it("ทุก scope มีสิทธิ์กำกับ (กันบันทึกโดยไม่เช็กสิทธิ์)", () => {
    for (const s of Object.values(CARD_PREF_SCOPES)) expect(s.permission).toMatch(/\./);
    expect(CARD_PREF_SCOPES.bank_debts).toBeTruthy();
  });

  it("hexAlpha", () => {
    expect(hexAlpha("#FF0000", 0.5)).toBe("rgba(255,0,0,0.5)");
  });
});

describe("cashflow-type-style (สี/ไอคอนต่อประเภท แท็บต้องจ่าย)", () => {
  it("ค่าเริ่มต้นมีประเภท Subscription", () => {
    expect(resolveTypeStyle({}, "subscription")).toEqual(TYPE_STYLE_DEFAULTS.subscription);
  });
  it("ค่าที่ไม่รู้จักถูกกรองทิ้ง", () => {
    const m = cleanTypeStyleMap({ shop: { color: "#123456", icon: "rocket", mode: "row" } });
    expect(m.shop).toEqual({ color: "#123456", mode: "row" });
    expect(resolveTypeStyle(m, "shop").icon).toBe(TYPE_STYLE_DEFAULTS.shop.icon);
  });
});
