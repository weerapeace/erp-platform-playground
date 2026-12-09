import { describe, expect, it } from "vitest";
import { applyFrameSize, cleanSpec, depthFromFrame, frameMismatchPct, heightFromFrame } from "./design-library";

/** หมวด D (2026-12-09) — ขนาดจากกรอบบนรูป */
describe("ขนาดจากกรอบ", () => {
  const front = { key: "f.jpg", w: 1200, h: 900, frame: { x: 10, y: 20, w: 60, h: 40 } };
  it("สูง = กว้าง × สัดส่วนกรอบเป็นพิกเซล", () => {
    // กรอบ 720×360 px → สูง = ครึ่งของกว้าง
    expect(heightFromFrame(34, front)).toBe(17);
    expect(heightFromFrame(0, front)).toBe(0);
    expect(heightFromFrame(34, null)).toBe(0);
  });
  it("หนา = สูง × สัดส่วนกรอบด้านข้าง", () => {
    const side = { key: "s.jpg", w: 1000, h: 1000, frame: { x: 30, y: 10, w: 20, h: 80 } };
    expect(depthFromFrame(20, side)).toBe(5);
    expect(depthFromFrame(0, side)).toBe(0);
  });
  it("สูตรใหม่ (ยังไม่มีสูง) = อัตโนมัติ · สูตรเก่าที่พิมพ์ไว้ = ใช้ค่าที่พิมพ์", () => {
    expect(cleanSpec({}).size_auto).toEqual({ h: true, d: true });
    expect(cleanSpec({ size: { w: 30, h: 20, d: 10 } }).size_auto).toEqual({ h: false, d: false });
    expect(cleanSpec({ size: { w: 30, h: 20 } }).size_auto).toEqual({ h: false, d: true });
    expect(cleanSpec({ size_auto: { h: false } }).size_auto).toEqual({ h: false, d: true });
    expect(cleanSpec({}).side_bg).toBeNull();
    expect(cleanSpec({ side_bg: { key: "s", w: 10, h: 20, frame: { x: 0, y: 0, w: 50, h: 50 } } }).side_bg?.key).toBe("s");
    expect(cleanSpec({ side_bg: { key: "s", w: 0, h: 20 } }).side_bg).toBeNull();
  });
  it("applyFrameSize เติมเฉพาะช่องอัตโนมัติ", () => {
    const s = cleanSpec({ size: { w: 34 }, pocket_bg: { front } });
    expect(applyFrameSize(s).size.h).toBe(17);
    const manual = { ...s, size: { ...s.size, h: 25 }, size_auto: { h: false, d: true } };
    expect(applyFrameSize(manual).size.h).toBe(25);
    expect(frameMismatchPct(25, 17)).toBe(47);
    expect(frameMismatchPct(0, 17)).toBe(0);
  });
});

import { handlesText, isAiSide, SIDE_PROMPT_DEFAULT, sidePrompt } from "./design-library-ai";
describe("AI สร้างรูปแต่ละด้าน (รอบ 2)", () => {
  it("prompt ใส่ด้าน/ขนาด/หู ครบ · ไม่มีขนาด = ตามรูป", () => {
    const p = sidePrompt({ side: "back", bag: "โท้ท · KC Tote", w: 34, h: 17, d: 10, handles: 2 });
    expect(p).toContain("BACK view");
    expect(p).toContain("width 34 cm × height 17 cm × depth 10 cm");
    expect(p).toContain("2 handles");
    expect(p).not.toContain("{{");
    expect(sidePrompt({ side: "side", bag: "", w: 0, h: 0, d: 0, handles: -1 })).toContain("same as the photo");
  });
  it("prompt กลางที่แอดมินแก้ ใช้แทนค่าเริ่ม", () => {
    expect(sidePrompt({ side: "front", bag: "x", w: 1, h: 1, d: 1, handles: 0 }, "วาด {{view}} ของ {{bag}}")).toMatch(/^วาด the FRONT view.* ของ x$/);
    expect(SIDE_PROMPT_DEFAULT).toContain("{{view}}");
  });
  it("ตัวช่วย", () => {
    expect(handlesText(0)).toBe("none");
    expect(isAiSide("side")).toBe(true);
    expect(isAiSide("top")).toBe(false);
  });
});
