import { describe, expect, it } from "vitest";
import { NO_LOOK, cleanGrade, cleanJobLook, cleanTextLook, draftLookOf, gradeOf, hideText, inkOf, jobLook, jobLookFrom, lookIn, lum, matchShade, partOfText, pasteText, patchText, resetText, styleOnly, textsIn, type InkCtx } from "@/lib/studio-tpl-look";
import { newTheme, previewTheme, type AppliedTheme } from "@/lib/studio-themes";

const theme: AppliedTheme = { ...previewTheme({ ...newTheme("brand"), colors: { main: "#4a12ff", second: "#1e293b", mid: "#ffd24a" } }) };
const ctx: InkCtx = { theme, color: null, defaultColor: "#b3121b", colors: {} };
const T = (id: string, color = "#111111", con = false) => ({ id: `[ข้อความ] ${id}`, color, con });

describe("หน้าตาคำ", () => {
  it("ค่าเกินช่วงถูกบีบ ค่าแปลกถูกตัด", () => {
    expect(cleanTextLook({ size: 900, track: -40, align: "top", color: "red", role: "x", bold: 1, shadow: 3, x: 0.123456789, font: { family: 'a";}' } })).toEqual({ size: 300, track: -5, shadow: 3, x: 0.12346 });
  });
  it("ตั้งทุกขนาดทับค่ารายขนาด · ตำแหน่งจำแยกขนาด", () => {
    let d = patchText(NO_LOOK, "a", "3x4", { size: 120 }, "3x4");
    expect([lookIn(d, "3x4", "a").size, lookIn(d, "1x1", "a").size]).toEqual([120, undefined]);
    d = patchText(d, "a", null, { size: 80, x: 0.1 }, "1x1");
    expect([lookIn(d, "3x4", "a"), lookIn(d, "1x1", "a")]).toEqual([{ size: 80 }, { size: 80, x: 0.1 }]);
    d = patchText(d, "a", "3x4", { size: undefined }, "3x4");
    expect(lookIn(d, "3x4", "a")).toEqual({});
    expect(resetText(d, "a")).toEqual({ ...NO_LOOK, by: { "3x4": {}, "1x1": {} } });
  });
  it("ก๊อปหน้าตา = แทนทั้งชุด ไม่ย้ายตำแหน่ง", () => {
    const d = patchText(NO_LOOK, "b", "3x4", { italic: true, x: 0.2 }, "3x4");
    expect(lookIn(pasteText(d, "b", "3x4", { size: 130, x: 0.9 }, "3x4"), "3x4", "b")).toEqual({ size: 130, x: 0.2 });
    expect(styleOnly({ size: 130, rot: 3 })).toEqual({ size: 130 });
  });
});
describe("สีของคำ", () => {
  it("ไม่มีธีมและไม่ได้ตั้งอะไร = ไม่แตะ", () => {
    expect(inkOf(T("แบรนด์"), undefined, { ...ctx, theme: null })).toBeNull();
    expect(jobLook(NO_LOOK, "3x4", [T("แบรนด์")], { ...ctx, theme: null })).toBeNull();
  });
  it("มีธีม = ทุกคำได้สี ยกเว้นตัวอักษรที่ข้างในเป็นรูปและตัวเส้น", () => {
    for (const n of ["แบรนด์ {ตัวอ่อน}", "วันที่ {ตัวอ่อน}", "หัวเรื่องบน", "เมนู 1", "คำกลาง", "เวลา {สีหลัก}"]) expect(inkOf(T(n), undefined, ctx)).toMatch(/^#/);
    for (const n of ["ตัวอักษรสติกเกอร์ 1", "ตัวเส้นขวา 2"]) expect(inkOf(T(n), undefined, ctx)).toBeNull();
    expect([partOfText("[ข้อความ] วันที่"), partOfText("[ข้อความ] หัวเรื่องบน"), partOfText("[ข้อความ] แบรนด์")]).toEqual(["mid", "main", "second"]);
  });
  it("คำเดิมอ่อนได้สีอ่อน คำเดิมเข้มได้สีเข้ม", () => {
    expect(lum(inkOf(T("หัวเรื่องบน", "#f7ddb0"), undefined, ctx) as string)).toBeGreaterThan(0.7);
    expect(lum(matchShade("#ffd24a", "#8e1016"))).toBeLessThanOrEqual(0.4);
    // ฉากพลิกจากเข้มเป็นสว่าง → คำ {ตัดพื้น} ต้องเข้มตาม
    expect(lum(inkOf(T("ชื่อชุด {ตัดพื้น}", "#f7ddb0", true), undefined, { ...ctx, color: "#f6ead6" }) as string)).toBeLessThan(0.45);
  });
  it("ตั้งเองชนะธีม · กลับไปใช้สีธีมได้ · เลือกส่วนเองได้ · สีที่เลือกต่อส่วนใช้ตรง ๆ", () => {
    expect(inkOf(T("แบรนด์"), { color: "#00ff00" }, ctx)).toBe("#00ff00");
    expect(inkOf(T("แบรนด์"), {}, ctx)).toBe(inkOf(T("แบรนด์"), undefined, ctx));
    expect(inkOf(T("แบรนด์"), { role: "original" }, ctx)).toBe("#111111");
    expect(inkOf(T("แบรนด์"), { role: "mid" }, { ...ctx, colors: { mid: "#c9a227" } })).toBe("#c9a227");
    expect(inkOf(T("คำโปรย {สีหลัก}"), undefined, ctx)).toBe("#1e293b");
    // วันที่เป็นคำเน้น: ยังไม่เลือกสีเน้น = สีเดิมตามธีม · เลือกแล้วใช้สีนั้น
    expect([inkOf(T("วันที่ {สีหลัก}"), undefined, ctx), inkOf(T("วันที่ {สีหลัก}"), undefined, { ...ctx, colors: { mid: "#c9a227" } })]).toEqual(["#1e293b", "#c9a227"]);
  });
});
describe("ส่งไปกับงาน", () => {
  it("เก็บเฉพาะคำที่มีในแบบ อ่านกลับได้เท่าเดิม", () => {
    const d = patchText({ ...NO_LOOK, tone: { bright: 4, contrast: 6, fade: 4, sat: 8, temp: 28 }, lut: { key: "b:gold", amt: 60 }, photoOnly: true }, T("แบรนด์").id, null, { size: 110 }, "3x4"), j = jobLook(d, "3x4", [T("แบรนด์")], ctx);
    expect(jobLookFrom(JSON.parse(JSON.stringify(j)))).toEqual(j);
    expect(draftLookOf(j, "3x4").by["3x4"]).toEqual({ [T("แบรนด์").id]: { size: 110 } });
    expect(cleanJobLook({ texts: { "ไม่มี": { size: 90 } }, ink: { "__proto__": "#ffffff" } }, ["a"])).toBeNull();
    expect([j?.lut, j?.photoOnly, gradeOf(j)?.photoOnly, gradeOf({ tone: null }), cleanGrade({ photoOnly: true, lut: { key: "b:nope", amt: 50 } })]).toEqual([{ key: "b:gold", amt: 60 }, true, true, null, { tone: null }]);
  });
});
describe("ลบคำออกจากภาพ", () => {
  const id = T("แบรนด์").id, off = (d: typeof NO_LOOK, z: string) => !!textsIn(d, z)[id]?.hide;
  it("ลบทุกขนาด เอากลับเฉพาะขนาดเดียว หรือเอากลับทั้งหมด", () => {
    const all = hideText(NO_LOOK, id, null, true, "3x4"), one = hideText(all, id, "1x1", false, "1x1");
    expect([off(all, "3x4"), off(all, "1x1"), off(one, "3x4"), off(one, "1x1")]).toEqual([true, true, true, false]);
    expect(hideText(all, id, null, false, "3x4")).toMatchObject({ all: {} });
    expect(off(hideText(one, id, "1x1", true, "1x1"), "1x1")).toBe(true);
  });
  it("ลบเฉพาะขนาดเดียว ขนาดอื่นยังอยู่ · ส่งไปกับงานได้ · ก๊อปหน้าตาไม่ติดการลบ", () => {
    const d = hideText(NO_LOOK, id, "1x1", true, "1x1");
    expect([off(d, "3x4"), off(d, "1x1")]).toEqual([false, true]);
    expect(jobLook(d, "1x1", [T("แบรนด์")], { ...ctx, theme: null })?.texts[id]).toEqual({ hide: true });
    expect(styleOnly({ hide: true, size: 90 })).toEqual({ size: 90 });
  });
});
