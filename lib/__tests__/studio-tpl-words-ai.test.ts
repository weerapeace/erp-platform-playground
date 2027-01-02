import { describe, expect, it } from "vitest";
import { DEFAULT_WORDS, SUB_MAX, applyWords, cleanWordAsk, cleanWords, dateTexts, isDateText, parseWordSets, subWords, wordPrompt } from "@/lib/studio-tpl-words";
import { placeDefaultModel } from "@/lib/paid-services";

describe("AI คิดคำ", () => {
  it("ตั้งต้นใช้ Claude Haiku", () => expect(placeDefaultModel("ai.studio_words", "bank")).toBe("claude-haiku-5-5"));
  it("ตัดชุดที่ยาวเกิน มีตัวไทย หรือซ้ำ และเก็บเข้าคลังได้เลย", () => {
    const r = parseWordSets({ sets: [{ top: "PAY", mid: "your", bottom: "DAY", big: ["P", "a", "y"], line: "X" }, { top: "pay", mid: "your", bottom: "day" }, { top: "เงินออก", bottom: "A" }, { top: "WAY TOO LONG HEADLINE", bottom: "A" }, { top: "TREAT", bottom: "TIME", line: "ก" }, null] }, { group: "payday", lang: "th" }, "ai1");
    expect(r.map((x) => [x.id, x.top, x.line])).toEqual([["ai1-1", "PAY", "X"], ["ai1-2", "TREAT", ""]]);
    expect(cleanWords(r).ok).toBe(true);
    expect(parseWordSets({ sets: "x" }, { group: "new", lang: "en" }, "a")).toEqual([]);
  });
  it("ตรุษจีนใช้ภาษาไทยได้ ตัวใหญ่มาจากอักษรจีน", () => {
    expect(parseWordSets({ sets: [{ top: "ปีแพะ", bottom: "เฮง", zh: "羊年大吉", line: "GOOD" }] }, { group: "cny", lang: "th" }, "a")[0]).toMatchObject({ zh: "羊年大吉", big: ["羊", "年", "大吉"], lang: "th" });
  });
  it("หมวดแปลกไม่รับ · คำที่ใช้แล้วอยู่ในคำสั่ง", () => {
    expect(cleanWordAsk({ group: "x" })).toBeNull();
    expect(wordPrompt(cleanWordAsk({ group: "double", extra: "สนุก", avoid: ["A B"] })!)).toMatch(/\{d\}\.\{d\}[\s\S]*สนุก[\s\S]*A B/);
  });
});
describe("วันที่จากปฏิทิน", () => {
  it("วันเดียว", () => expect(dateTexts("2027-02-14")).toEqual(["14.02", "14 FEB", "FEB 14, 2027", "SUNDAY 14 FEB", "SUNDAY", "2027", "14 ก.พ.", "14 กุมภาพันธ์ 2570", "วันอาทิตย์ที่ 14 ก.พ."]));
  it("ช่วงวัน ข้ามเดือน และวันจบผิด", () => {
    expect(dateTexts("2027-02-14", "2027-02-16")[1]).toBe("14 – 16 FEB");
    expect(dateTexts("2027-02-27", "2027-03-02")[1]).toBe("27 FEB – 2 MAR");
    expect(dateTexts("2027-02-14", "2027-02-01")[0]).toBe("14.02"); expect(dateTexts("")).toEqual([]);
  });
  it("รู้ว่าช่องไหนเป็นวันที่", () => expect(["วันที่ & เวลา {สีหลัก}", "ปี", "ปีจีน", "แบรนด์"].map(isDateText)).toEqual([true, true, false, false]));
});

describe("คำประกอบเปลี่ยนตามชุดคำ", () => {
  const T = (label: string, text: string) => ({ id: label, label, label_en: label, text });
  const key = [T("หัวเรื่องบน", "Sneak"), T("แบรนด์", "Louis Montini"), T("คำโปรย", "bag of the month"), T("คำโปรยไทย", "แอบดูก่อนใคร"), T("วันที่", "14.02"), T("เวลา", "20.00"), T("มุมซ้าย", "live"), T("มุมขวา", "only online"), T("ชื่อร้าน", "LOUIS MONTINI"), T("บรรทัดเล็ก", "THE ONLINE STORE"), T("ราคา", "0"), T("ชื่อสินค้า", "X")];
  const set = (id: string) => DEFAULT_WORDS.find((w) => w.id === id)!;
  it("เปลี่ยนคำโปรยและมุม ไม่แตะแบรนด์ ร้าน สินค้า ราคา วันเวลา", () => {
    const r = applyWords(key, set("new-1"), 1);
    expect(Object.keys(r).sort()).toEqual(["หัวเรื่องบน", "คำโปรย", "คำโปรยไทย", "มุมซ้าย", "มุมขวา", "บรรทัดเล็ก"].sort());
    expect(r).toMatchObject({ คำโปรย: "new bag, new day", คำโปรยไทย: "มาใหม่ล่าสุด", มุมซ้าย: "just in", มุมขวา: "this week" });
    expect(applyWords(key, set("new-2"), 1).คำโปรย).not.toBe(r.คำโปรย);
  });
  it("ตัวพิมพ์ตามช่องเดิม · 3 ช่องอ่านต่อกัน", () => {
    expect(applyWords([T("มุมซ้ายบน 1", "LUNAR NEW YEAR 2027")], set("cny-th-1"), 1)).toEqual({ "มุมซ้ายบน 1": "YEAR OF THE GOAT" });
    expect(applyWords([T("มุมซ้ายบน 1", "Made"), T("มุมซ้ายบน 2", "Beyond"), T("มุมซ้ายบน 3", "a\nb")], set("payday-1"), 1)).toEqual({ "มุมซ้ายบน 1": "Treat", "มุมซ้ายบน 2": "Of", "มุมซ้ายบน 3": "the\nmonth" });
  });
  it("เลขรอบตรงกัน และคำที่ตั้งเองชนะ", () => {
    const d11 = { id: "d11-1", group: "double" as const, top: "11.11", mid: "", bottom: "SALE", big: ["", "", ""] as [string, string, string], line: "" };
    expect(applyWords(key, d11, 2).คำโปรย).toBe("the big 11.11 day"); expect(applyWords(key, set("double-1"), 2).คำโปรย).toBe("the big 2.2 day");
    const c = cleanWords([{ ...d11, sub: { tag: "mine", left: "" } }]); expect(c.ok && subWords(c.words[0])).toMatchObject({ tag: "mine", left: "double day" });
  });
  it("คำตั้งต้นไม่เกินความยาวช่อง", () => { for (const w of DEFAULT_WORDS) for (const [k, v] of Object.entries(subWords(w))) expect(v.length, `${w.id} ${k}`).toBeLessThanOrEqual(SUB_MAX[k as keyof typeof SUB_MAX]); });
  it("AI ส่งคำประกอบมาด้วย คำที่ยาวเกินใช้คำตั้งต้น", () => {
    const [w] = parseWordSets({ sets: [{ top: "A", bottom: "B", tag: "nice little thing", th: "น่ารัก", left: "x".repeat(20), right: "ไทย" }] }, { group: "new", lang: "en" }, "a");
    expect(w.sub).toEqual({ tag: "nice little thing", th: "น่ารัก" });
  });
});
