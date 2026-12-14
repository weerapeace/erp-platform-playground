import { describe, expect, it } from "vitest";
import { DEFAULT_TEXT_STYLE, type CardDoc } from "../gift-card-design";
import { blankDoc } from "../creative-studio-drafts";
import {
  TYPE_PROMPT_DEFAULT, canTypeAction, capLeft, cleanCap, cleanPsName, cleanWords, docFontWarnings, fontLicenseOf, fontMatches, runCount, typePrompt, typeShape,
} from "../creative-studio-type";
import { AI_PROMPT_BUTTONS, cleanPromptBody, effectiveMode, isPromptKey, offReason, promptButton } from "../ai-prompt-mode";
import { paidService } from "../paid-services";
import { buildPsSpec } from "../creative-studio-ps";

const SQ = { key: "sq", label: "โพสต์", w: 1080, h: 1080 };

describe("prompt ตัวหนังสือศิลป์ — ข้อความเดียวกันทั้งเรียก AI และโหมด prompt", () => {
  it("ใส่คำ สไตล์ สี อารมณ์ ทรงรูป", () => {
    const p = typePrompt({ words: "  Louis   Montini ", styleKey: "gold", colors: ["#5B1D12", "bad"], mood: "หรู", shape: "square" });
    expect(p).toContain("\"Louis Montini\"");
    expect(p).toContain("gold metallic");
    expect(p).toContain("#5B1D12");
    expect(p).not.toContain("bad");
    expect(p).toContain("square 1:1");
    expect(p).toContain("Transparent background");
  });
  it("ไม่มีสี/สไตล์ = ค่ากลาง · prompt กลางที่แอดมินแก้ใช้แทนค่าเริ่ม", () => {
    expect(typePrompt({ words: "ลด 50%", styleKey: null })).toContain("choose colors");
    expect(typePrompt({ words: "ลด 50%", styleKey: null }, "ทำคำว่า {{words}} แบบ {{style}}")).toBe("ทำคำว่า ลด 50% แบบ clean modern display lettering");
    expect(typePrompt({ words: "x", styleKey: null }, "   ")).toContain("Create typography artwork only");
  });
  it("คำยาวตัดที่ 120 ตัว · ทรงรูปเพี้ยน = แนวนอน", () => {
    expect(cleanWords("a".repeat(200))).toHaveLength(120);
    expect(typeShape("zzz").key).toBe("wide");
  });
});

describe("เพดานต่อโปรเจกต์ (ข้อ 4)", () => {
  it("เหลือ/รอบนี้สร้างได้กี่รูป", () => {
    expect(capLeft(38, 40)).toBe(2);
    expect(runCount(38, 40)).toBe(2);
    expect(runCount(0, 40)).toBe(4);
    expect(runCount(0, 40, 2)).toBe(2);
    expect(runCount(40, 40)).toBe(0);
    expect(runCount(0, 0)).toBe(0);
  });
  it("ค่าเพดาน 0–500 จำนวนเต็ม", () => {
    expect(cleanCap(40)).toBe(40);
    expect(cleanCap("0")).toBe(0);
    expect(cleanCap(501)).toBeNull();
    expect(cleanCap(1.5)).toBeNull();
    expect(cleanCap("x")).toBeNull();
  });
});

describe("รายการ: ดาว / ลบ / กู้คืน", () => {
  it("ลบแล้วต้องกู้ก่อน · ดาวซ้ำไม่ได้", () => {
    expect(canTypeAction({ deleted_at: null, starred_at: null }, "star")).toBe(true);
    expect(canTypeAction({ deleted_at: null, starred_at: "x" }, "star")).toBe(false);
    expect(canTypeAction({ deleted_at: null, starred_at: "x" }, "unstar")).toBe(true);
    expect(canTypeAction({ deleted_at: "x", starred_at: null }, "edit")).toBe(false);
    expect(canTypeAction({ deleted_at: "x", starred_at: null }, "restore")).toBe(true);
    expect(canTypeAction({ deleted_at: null, starred_at: null }, "restore")).toBe(false);
  });
});

describe("ทะเบียนฟอนต์ + สิทธิ์ (ข้อ 3)", () => {
  const brand = [{ id: "11111111-1111-1111-1111-111111111111", name: "Louis Serif", license: "no_commercial" as const }, { id: "22222222-2222-2222-2222-222222222222", name: "Brand Sans", license: "unknown" as const }];
  it("ฟอนต์ฟรีในระบบ = ใช้ขายได้ · อัปโหลด = ตามทะเบียน", () => {
    expect(fontLicenseOf("Kanit", brand)).toBe("commercial");
    expect(fontLicenseOf(`upload:${brand[0].id}`, brand)).toBe("no_commercial");
    expect(fontLicenseOf("upload:nope", brand)).toBe("unknown");
  });
  it("เตือนก่อนส่งออกเมื่อใช้ฟอนต์ห้ามใช้ขาย", () => {
    const doc: CardDoc = { ...blankDoc(SQ), els: [
      { id: "a", kind: "text", x: 0, y: 0, w: 10, h: 10, rot: 0, opacity: 1, text: "x", role: null, style: { ...DEFAULT_TEXT_STYLE, font: `upload:${brand[0].id}` } },
      { id: "b", kind: "text", x: 0, y: 0, w: 10, h: 10, rot: 0, opacity: 1, text: "y", role: null, style: { ...DEFAULT_TEXT_STYLE, font: `upload:${brand[1].id}` } },
      { id: "c", kind: "text", x: 0, y: 0, w: 10, h: 10, rot: 0, opacity: 1, text: "z", role: null, style: { ...DEFAULT_TEXT_STYLE, font: "Kanit" } },
    ] };
    expect(docFontWarnings([doc], brand)).toEqual({ blocked: ["Louis Serif"], unknown: ["Brand Sans"] });
  });
  it("ชื่อ Photoshop ตัดอักขระแปลก", () => {
    expect(cleanPsName(" Louis Serif-Bold! ")).toBe("LouisSerif-Bold");
    expect(cleanPsName("")).toBeNull();
  });
  it("ฟอนต์แบรนด์ที่ตั้งชื่อ Photoshop → PSD ใช้ฟอนต์จริง · ไม่ตั้ง = Kanit", () => {
    const doc: CardDoc = { ...blankDoc(SQ), els: [
      { id: "a", kind: "text", x: 0, y: 0, w: 10, h: 10, rot: 0, opacity: 1, text: "x", role: null, style: { ...DEFAULT_TEXT_STYLE, font: `upload:${brand[0].id}` } },
      { id: "b", kind: "text", x: 0, y: 0, w: 10, h: 10, rot: 0, opacity: 1, text: "y", role: null, style: { ...DEFAULT_TEXT_STYLE, font: `upload:${brand[1].id}` } },
    ] };
    const sp = buildPsSpec(doc, SQ, "x", { [brand[0].id]: "LouisSerif-Bold" });
    expect(sp.layers.map((l) => (l.t === "text" ? l.font.family : ""))).toEqual(["LouisSerif-Bold", "Kanit"]);
  });
});

describe("ฟอนต์ใกล้เคียง (ข้อ 1)", () => {
  it("ชื่อตรงมาก่อน แล้วสไตล์ใกล้เคียง แล้วฟอนต์แบรนด์", () => {
    const m = fontMatches(["Playfair Display"], "หรูหรา คลาสสิก", [{ id: "b1", name: "Louis Serif", license: "commercial" }], 8);
    expect(m[0]).toMatchObject({ font: "Playfair Display", reason: expect.stringContaining("ตรง") });
    expect(m.slice(1, 4).every((x) => ["Pridi", "Trirong", "Cormorant Garamond", "Playfair Display"].includes(x.font))).toBe(true);
    expect(m.some((x) => x.font === "upload:b1" && x.brand)).toBe(true);
    expect(new Set(m.map((x) => x.font)).size).toBe(m.length);
  });
  it("ไม่มีผลอ่าน = ยังได้ฟอนต์ในระบบครบตามจำนวน", () => {
    expect(fontMatches([], "", [], 6)).toHaveLength(6);
  });
});

describe("ระบบ prompt กลาง", () => {
  it("ทุกปุ่มในทะเบียน = มีในศูนย์ AI · prompt ค่าเริ่มของสตูดิโอตรงกัน", () => {
    for (const b of AI_PROMPT_BUTTONS.filter((x) => !x.copyOnly)) expect(paidService(b.key), b.key).toBeTruthy();
    expect(promptButton("ai.studio_type_art")?.defaultPrompt).toBe(TYPE_PROMPT_DEFAULT);
    expect(isPromptKey("ai.studio_type_art")).toBe(true);
    expect(isPromptKey("ai.nope")).toBe(false);
  });
  it("ใช้ AI ไม่ได้ = โหมด prompt เสมอ · ได้ = ตามที่เลือก (ค่าเริ่ม AI)", () => {
    expect(effectiveMode(false, "api")).toBe("prompt");
    expect(effectiveMode(true, null)).toBe("api");
    expect(effectiveMode(true, "prompt")).toBe("prompt");
  });
  it("เหตุผลภาษาคน", () => {
    expect(offReason({ configured: true, on: false, access: false, over: null })).toContain("ปิด");
    expect(offReason({ configured: true, on: true, access: true, over: "เกินงบ" })).toContain("งบ");
    expect(offReason({ configured: true, on: true, access: true, over: null })).toBeNull();
    expect(cleanPromptBody("a\r\nb  ")).toBe("a\nb");
  });
});
