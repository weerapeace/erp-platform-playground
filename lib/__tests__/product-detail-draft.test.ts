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

import { answerForAi, guessQuestionKind, guessUnit, normalizeQuestionTypes, ANSWER_UNSURE } from "@/lib/product-detail-draft";
describe("คำถามที่ AI ถามกลับ: ชนิดคำตอบ (2026-12-13 รอบ 2)", () => {
  it("เดาชนิดจากถ้อยคำ", () => {
    expect(guessQuestionKind("จี้ที่ให้มาในแต่ละชุดเป็น 1 ชิ้นตามแบบที่เลือกใช่ไหมคะ")).toBe("yesno");
    expect(guessQuestionKind("ตัวตุ๊กตาในรูปไม่รวมในสินค้าหรือไม่")).toBe("yesno");
    expect(guessQuestionKind("ขนาดตุ๊กตาที่ใส่ได้เป็นกี่ซม.")).toBe("number");
    expect(guessQuestionKind("หูหิ้วเป็นแบบตะขอเกี่ยวใช่ไหม")).toBe("yesno"); // "เกี่ยว" ไม่ใช่ "กี่"
    expect(guessQuestionKind("ด้านในมีช่องอะไรบ้าง")).toBe("text");
    expect(guessQuestionKind("Is the doll included?")).toBe("yesno");
    expect(guessQuestionKind("How many pieces are in the set?")).toBe("number");
  });
  it("เดาหน่วย", () => {
    expect(guessUnit("ขนาดตุ๊กตาที่ใส่ได้เป็นกี่ซม.")).toEqual({ unit: "ซม.", unit_en: "cm" });
    expect(guessUnit("หนักกี่กรัม")).toEqual({ unit: "กรัม", unit_en: "g" });
    expect(guessUnit("ในชุดมีกี่ชิ้น")).toEqual({ unit: "ชิ้น", unit_en: "pcs" });
    expect(guessUnit("มีกี่สี")).toEqual({ unit: "", unit_en: "" });
  });
  it("ใช้ชนิดที่ AI บอก · ไม่บอก/ผิดรูปแบบ = เดา", () => {
    const qs = ["มีกระเป๋าซ่อนด้านในใช่ไหม", "สายยาวกี่ซม.", "ด้านในมีอะไรบ้าง"];
    const out = normalizeQuestionTypes([{ type: "yesno" }, { type: "number", unit: "นิ้ว", unit_en: "in" }, { type: "weird" }], qs);
    expect(out.map((x) => x.kind)).toEqual(["yesno", "number", "text"]);
    expect(out[1]).toEqual({ kind: "number", unit: "นิ้ว", unit_en: "in" });
    expect(normalizeQuestionTypes(undefined, qs)[1]).toEqual({ kind: "number", unit: "ซม.", unit_en: "cm" });
  });
  it("คำตอบที่ส่ง AI", () => {
    expect(answerForAi("20", { kind: "number", unit: "ซม.", unit_en: "cm" })).toBe("20 ซม.");
    expect(answerForAi("20 ซม.", { kind: "number", unit: "ซม.", unit_en: "cm" })).toBe("20 ซม.");
    expect(answerForAi(ANSWER_UNSURE)).toContain("ห้ามเขียนเรื่องนี้แบบฟันธง");
    expect(answerForAi("  ")).toBe("");
  });
  it("เขียนใหม่จากคำตอบ = เฉพาะช่องที่สั่ง", () => {
    const onlyDesc = partInstruction("all", "redo", { count: 4, fields: ["desc"] });
    expect(onlyDesc).toContain('"lines"');
    expect(onlyDesc).not.toContain('"name_th"');
    expect(onlyDesc).not.toContain('"introduction"');
    const all = partInstruction("all", "redo", { count: 0 });
    expect(all).toContain('"name_th"');
    expect(all).toContain('"introduction"');
    expect(all).not.toContain('"lines"');
  });
});
