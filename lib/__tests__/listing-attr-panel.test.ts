import { describe, expect, it } from "vitest";
import { attrGroupOf, attrsByName, carryAttrsByName, freeAttrHits } from "@/lib/listing-attr-panel";
import type { TtsAttrField } from "@/lib/tiktok-attrs";

const f = (id: string, name: string, opts: string[] = [], extra: Partial<TtsAttrField> = {}): TtsAttrField => ({
  id, name, required: false, multiple: false, customizable: false, numeric: false, options: opts.map((o, i) => ({ id: `${id}-${i}`, name: o })), ...extra,
});

describe("จัดกลุ่มช่อง", () => {
  it("บังคับ · ทั่วไป · แบต/ของอันตราย", () => {
    expect(attrGroupOf({ name: "วัสดุ", required: true })).toBe("required");
    expect(attrGroupOf({ name: "Contains batteries or cells?", required: false })).toBe("safety");
    expect(attrGroupOf({ name: "Flammable liquid volume in ml", required: false })).toBe("safety");
    expect(attrGroupOf({ name: "Contains Dangerous Goods?", required: false })).toBe("safety");
    expect(attrGroupOf({ name: "ประเภทแบตเตอรี่", required: false })).toBe("safety");
    expect(attrGroupOf({ name: "ประเภทของการรับประกัน", required: false })).toBe("general");
  });
});

describe("ข้อ 6: ย้ายค่าตามเมื่อเปลี่ยนหมวด", () => {
  const oldFields = [f("a1", "วัสดุ", ["หนังแท้", "หนัง PU"]), f("a2", "ประเภทการปิด", ["ซิป"]), f("a3", "ธีม", [], { customizable: true })];
  const oldVals = { a1: [{ id: "a1-1", name: "หนัง PU" }], a2: [{ id: "a2-0", name: "ซิป" }], a3: [{ name: "คริสต์มาส" }] };
  it("เก็บเป็นชื่อ (ไม่ใช่รหัสตัวเลือก)", () => {
    expect(attrsByName(oldFields, oldVals)).toEqual({ วัสดุ: "หนัง PU", ประเภทการปิด: "ซิป", ธีม: "คริสต์มาส" });
  });
  it("ชื่อช่องตรงกัน = ย้ายค่า (ตัวเลือกต้องมีในหมวดใหม่) · หมวดใหม่ไม่มีช่อง = รายชื่อที่หาย · ช่องที่มีค่าแล้วไม่ทับ", () => {
    const newFields = [f("b1", "วัสดุ", ["หนัง PU", "ผ้า"]), f("b3", "ธีม", ["คริสต์มาส", "วาเลนไทน์"]), f("b9", "ความยาว", [], { numeric: true })];
    const r = carryAttrsByName(newFields, {}, attrsByName(oldFields, oldVals));
    expect(r.values).toEqual({ b1: [{ id: "b1-0", name: "หนัง PU" }], b3: [{ id: "b3-0", name: "คริสต์มาส" }] });
    expect(r.carried).toEqual(["b1", "b3"]);
    expect(r.lost).toEqual(["ประเภทการปิด"]);
    expect(carryAttrsByName(newFields, { b1: [{ id: "b1-1", name: "ผ้า" }] }, { วัสดุ: "หนัง PU" }).values.b1).toEqual([{ id: "b1-1", name: "ผ้า" }]);
    // ตัวเลือกไม่มีในหมวดใหม่ (ช่องเลือกอย่างเดียว) = ไม่ใส่
    expect(carryAttrsByName([f("c1", "วัสดุ", ["ผ้า"])], {}, { วัสดุ: "หนัง PU" }).carried).toEqual([]);
  });
});

describe("คำแนะนำ N รายการ (ฟรี)", () => {
  const fields = [f("x1", "Contains batteries or cells?", ["Yes", "No"]), f("x2", "วัสดุ", ["หนังแท้", "หนัง PU"]), f("x3", "ประเทศต้นกำเนิด", ["ไทย", "จีน"])];
  it("ค่าเริ่มต้นของร้านก่อน แล้วจับคำจากชื่อ/รายละเอียด · เฉพาะช่องว่าง", () => {
    const hits = freeAttrHits(fields, {}, "พวงกุญแจหนัง pu สีแดง", [{ field: "Contains batteries*", source: "fixed", value: "No" }]);
    expect(hits.map((h) => [h.fieldName, h.values.map((v) => v.name).join(), h.source])).toEqual([
      ["Contains batteries or cells?", "No", "default"],
      ["วัสดุ", "หนัง PU", "text"],
    ]);
    expect(freeAttrHits(fields, { x2: [{ id: "x2-0", name: "หนังแท้" }] }, "หนัง pu", null)).toEqual([]);
  });
});
