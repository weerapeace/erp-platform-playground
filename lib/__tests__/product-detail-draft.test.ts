import { describe, it, expect } from "vitest";
import {
  NAME_MAX, DESC_MIN_LINES, stripHighlightLabel, cleanLine, splitDescription, joinLines, pairLines, draftLengthRules, partInstruction,
  normalizePhotoRead, fillFromPhoto, skuColorsToTranslate, applySkuColorTranslations, codeParts, previousModels,
} from "@/lib/product-detail-draft";

describe("ป้าย จุดเด่น/ไฮไลท์ ถูกตัด (เจ้าของสั่ง 2026-12-13)", () => {
  it("ตัดคำนำหน้าทุกแบบ", () => {
    expect(stripHighlightLabel("จุดเด่น: หนังวัวแท้")).toBe("หนังวัวแท้");
    expect(stripHighlightLabel("จุดเด่นสินค้า 2 - เย็บมือ")).toBe("เย็บมือ");
    expect(stripHighlightLabel("ไฮไลท์ : ใส่ได้ 13 นิ้ว")).toBe("ใส่ได้ 13 นิ้ว");
    expect(stripHighlightLabel("Highlight: Genuine leather")).toBe("Genuine leather");
    expect(stripHighlightLabel("Key features — Slim")).toBe("Slim");
  });
  it("ไม่แตะคำที่อยู่กลางประโยค", () => {
    expect(stripHighlightLabel("วัสดุ: หนังวัว จุดเด่นคือเงา")).toBe("วัสดุ: หนังวัว จุดเด่นคือเงา");
  });
  it("cleanLine ตัด - และป้าย", () => {
    expect(cleanLine("- จุดเด่น: กันน้ำ")).toBe("กันน้ำ");
    expect(cleanLine("•   สลักชื่อได้")).toBe("สลักชื่อได้");
  });
});

describe("แยก/รวมบรรทัด Description", () => {
  it("แยกทั้งขึ้นบรรทัดและ · - ที่ต่อเป็นพืด", () => {
    expect(splitDescription("- ก\n- ข")).toEqual(["ก", "ข"]);
    expect(splitDescription("- ก · - ข · - ค")).toEqual(["ก", "ข", "ค"]);
    expect(splitDescription("")).toEqual([]);
  });
  it("รวมกลับเป็น - บรรทัดละข้อ", () => {
    expect(joinLines(["ก", " ", "ข"])).toBe("- ก\n- ข");
  });
  it("จับคู่ไทย/อังกฤษ จำนวนไม่เท่ากันเติมว่าง", () => {
    expect(pairLines(["ก", "ข"], ["A"])).toEqual([{ th: "ก", en: "A" }, { th: "ข", en: "" }]);
    expect(pairLines("- ก\n- ข", "- A\n- B")).toEqual([{ th: "ก", en: "A" }, { th: "ข", en: "B" }]);
  });
});

describe("กติกาที่ส่งให้ AI", () => {
  it("ชื่อ ≤ 100 · Description ≥ 6 · ห้ามป้ายจุดเด่น · ข้อมูลไม่พอให้บอก", () => {
    const r = draftLengthRules();
    expect(NAME_MAX).toBe(100);
    expect(DESC_MIN_LINES).toBe(6);
    expect(r).toContain("ไม่เกิน 100");
    expect(r).toContain("อย่างน้อย 6");
    expect(r).toContain("จุดเด่น");
    expect(r).toContain("desc_short_reason");
  });
  it("คำสั่งคิดใหม่เฉพาะส่วนบอกรูปแบบ JSON ตามส่วน", () => {
    expect(partInstruction("name", "shorter")).toContain("name_th");
    expect(partInstruction("intro", "longer")).toContain("introduction_en");
    expect(partInstruction("desc", "fill", { count: 3 })).toContain("3 ข้อ");
    expect(partInstruction("desc", "lines", { count: 2 })).toContain('"lines"');
  });
});

describe("ผล AI ดูจากรูป", () => {
  it("ตัดค่าเพี้ยน + ไม่มีอะไรเลย = null", () => {
    expect(normalizePhotoRead(null)).toBeNull();
    expect(normalizePhotoRead({ size_length_cm: null, materials: [] })).toBeNull();
    const r = normalizePhotoRead({ size_length_cm: "30 cm", size_height_cm: 9999, weight_g: 450, size_from: "estimate", materials: ["หนังวัว"], has_strap: "true" });
    expect(r?.size_length_cm).toBe(30);
    expect(r?.size_height_cm).toBeNull();
    expect(r?.weight_g).toBe(450);
    expect(r?.size_from).toBe("estimate");
    expect(r?.has_strap).toBe(true);
  });
  it("ไม่มีตัวเลขขนาด = size_from none", () => {
    expect(normalizePhotoRead({ size_from: "written", materials: ["ผ้า"] })?.size_from).toBe("none");
  });
  it("เติมเฉพาะช่องว่าง · ช่องที่มีค่าแล้วต่างมาก = เตือน", () => {
    const read = normalizePhotoRead({ size_length_cm: 30, size_height_cm: 20, weight_g: 500, size_from: "estimate" });
    const { next, filled, differs } = fillFromPhoto({ size_length_cm: "", size_height_cm: "21", weight_g: "800" }, read, ["size_length_cm", "size_height_cm", "weight_g"]);
    expect(next.size_length_cm).toBe("30");
    expect(next.size_height_cm).toBe("21");
    expect(filled).toEqual(["size_length_cm"]);
    expect(differs).toEqual({ weight_g: 500 });
  });
});

describe("สี SKU ไทย ↔ อังกฤษ", () => {
  const rows = [
    { id: "1", code: "A-RED", color_th: "แดง", color: null },
    { id: "2", code: "A-NV", color_th: "", color: "Navy" },
    { id: "3", code: "A-BK", color_th: "ดำ", color: "Black" },
    { id: "4", code: "A-X", color_th: null, color: null },
  ];
  it("เลือกเฉพาะ SKU ที่ขาดฝั่งเดียว", () => {
    expect(skuColorsToTranslate(rows).map((r) => r.id)).toEqual(["1", "2"]);
  });
  it("เติมเฉพาะฝั่งที่ขาด ฝั่งที่มีอยู่คงเดิม", () => {
    const fixes = applySkuColorTranslations(rows, [
      { code: "a-red", th: "แดงสด", en: "Red" },
      { code: "A-NV", th: "กรมท่า", en: "Dark Navy" },
      { code: "A-BK", th: "ดำ", en: "Jet Black" },
    ]);
    expect(fixes).toEqual([
      { id: "1", code: "A-RED", th: "แดง", en: "Red", filled: "en" },
      { id: "2", code: "A-NV", th: "กรมท่า", en: "Navy", filled: "th" },
    ]);
  });
});

describe("10 รุ่นก่อนหน้า", () => {
  it("prefix เดียวกัน เลขน้อยกว่า ใกล้สุดก่อน ข้ามที่ไม่มี Description", () => {
    expect(codeParts("LJER012")).toEqual({ prefix: "LJER", n: 12 });
    expect(codeParts("ไม่มี")).toBeNull();
    const rows = [
      { code: "LJER011", description: "x" }, { code: "LJER013", description: "x" }, { code: "LJER009", description: "" },
      { code: "KCPB005", description: "x" }, { code: "LJER002", description: "x" },
    ];
    expect(previousModels("LJER012", rows).map((r) => r.code)).toEqual(["LJER011", "LJER002"]);
  });
});

import { cleanPopupDefaults, cleanStyle, styleInstruction, draftWarnings } from "@/lib/product-detail-draft";
describe("ค่าเริ่มของป๊อป + สไตล์ + เตือน", () => {
  it("ค่าเริ่มพัง = null · ต้องมีช่องข้อความอย่างน้อย 1", () => {
    expect(cleanPopupDefaults(null)).toBeNull();
    expect(cleanPopupDefaults({ fields: ["colors"], style: "x" })).toEqual({ fields: ["name", "intro", "desc", "colors"], style: "standard", examples: true });
    expect(cleanPopupDefaults({ fields: ["name", "bad"], style: "story", examples: false })).toEqual({ fields: ["name"], style: "story", examples: false });
  });
  it("สไตล์", () => {
    expect(cleanStyle("short")).toBe("short");
    expect(styleInstruction("standard")).toBe("");
    expect(styleInstruction("story")).toContain("เล่าเรื่อง");
  });
  it("เตือน: ไม่มีประกัน · ชื่อยาว · ข้อไม่ครบ (ข้อที่ไม่ชอบไม่นับ)", () => {
    const w = draftWarnings({ name_th: "ก".repeat(101), warranty: "", lines: [{ th: "a" }, { th: "b", disliked: true }] }, (th) => th);
    expect(w).toHaveLength(3);
    expect(draftWarnings({ name_th: "ok", warranty: "1 ปี", lines: Array.from({ length: 6 }, (_, i) => ({ th: `l${i}` })) }, (th) => th)).toEqual([]);
  });
});
