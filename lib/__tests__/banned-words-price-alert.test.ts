import { describe, expect, it } from "vitest";
import { findBannedWords, replaceBannedWords, wordAppliesTo, type BannedWord } from "@/lib/banned-words";
import { cellPriceAlerts, lowestPay, normalizePriceRules, spreadAlerts, DEFAULT_PRICE_RULES } from "@/lib/platform-price-alert";

const W = (word: string, kind: "ban" | "avoid" = "ban", platforms: string[] = [], suggestion: string | null = null): BannedWord => ({ id: word, word, kind, platforms, suggestion });

describe("คำต้องห้าม", () => {
  it("เจอคำไทยในข้อความ · ไม่สนตัวพิมพ์ · นับจำนวน · ตัด HTML", () => {
    const hits = findBannedWords("<p>กระเป๋า<b>ดีที่สุด</b> ดีที่สุด</p>", [W("ดีที่สุด")], "shopee", "รายละเอียด");
    expect(hits).toEqual([{ word: "ดีที่สุด", kind: "ban", suggestion: null, where: "รายละเอียด", count: 2 }]);
  });
  it("คำอังกฤษต้องเป็นคำเต็ม", () => {
    expect(findBannedWords("Original leather", [W("ori")], null, "ชื่อ")).toEqual([]);
    expect(findBannedWords("ไม่ใช่ REPLICA นะ", [W("replica")], null, "ชื่อ")).toHaveLength(1);
  });
  it("คำที่ตั้งเฉพาะร้าน ใช้เฉพาะร้านนั้น", () => {
    const w = W("ของแท้ 100%", "avoid", ["shopee"]);
    expect(wordAppliesTo(w, "shopee")).toBe(true);
    expect(wordAppliesTo(w, "lazada")).toBe(false);
    expect(findBannedWords("ของแท้ 100%", [w], "lazada", "ชื่อ")).toEqual([]);
  });
  it("แทนด้วยคำแนะนำ — ไม่แตะในแท็ก HTML · คำไม่มีคำแนะนำ = ไม่แทน", () => {
    const hits = [{ word: "ดีที่สุด", suggestion: "คุณภาพดี" }, { word: "อันดับ 1", suggestion: null }];
    const r = replaceBannedWords('<span title="ดีที่สุด">ดีที่สุด อันดับ 1</span>', hits);
    expect(r.text).toBe('<span title="ดีที่สุด">คุณภาพดี อันดับ 1</span>');
    expect(r.replaced).toEqual(["ดีที่สุด"]);
  });
});

describe("ราคาผิดปกติ", () => {
  const rules = DEFAULT_PRICE_RULES;   // ขั้นต่ำ 50 · ต่ำกว่าระบบ 30% · ร้านต่างกัน 20%
  it("เกณฑ์พัง = ค่าเริ่มต้น · 0 = ปิดได้", () => {
    expect(normalizePriceRules(null)).toEqual(DEFAULT_PRICE_RULES);
    expect(normalizePriceRules({ min_price: 0, below_sys_pct: "x" })).toEqual({ ...DEFAULT_PRICE_RULES, min_price: 0 });
  });
  it("ต่ำกว่าขั้นต่ำ / ต่ำกว่าระบบ / ต่ำกว่าทุน", () => {
    const a = cellPriceAlerts([{ pay: 1, sys: 1250, cost: 400 }, { pay: 1250, sys: 1250, cost: 400 }], rules);
    expect(a.map((x) => x.k)).toEqual(["min", "sys", "cost"]);
    expect(a[0].text).toContain("1 ตัวเลือก");
  });
  it("ไม่มีทุน (ไม่มีสิทธิ์) = ไม่เตือนต่ำกว่าทุน · ราคาปกติ = ไม่เตือน", () => {
    expect(cellPriceAlerts([{ pay: 390, sys: 390, cost: null }], rules)).toEqual([]);
    expect(cellPriceAlerts([{ pay: 390, sys: 390, cost: 420 }], rules).map((x) => x.k)).toEqual(["cost"]);
  });
  it("ร้านที่ถูกกว่าร้านแพงสุดเกินเกณฑ์", () => {
    expect(Object.keys(spreadAlerts({ shopee: 390, lazada: 590, tiktok: 560 }, rules))).toEqual(["shopee"]);
    expect(spreadAlerts({ shopee: 390 }, rules)).toEqual({});
    expect(lowestPay([{ pay: null, sys: null, cost: null }, { pay: 90, sys: null, cost: null }])).toBe(90);
  });
});
