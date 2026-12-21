import { describe, expect, it } from "vitest";
import { allTemplates } from "@/lib/box-templates";
import { isScalable, roundScaled, scaleDoc, scaleDocTo } from "@/lib/box-scale";
import { materialLook } from "@/lib/box-texture";
import { defaultDoc, validateParameters, validateSloped } from "@/lib/box-studio";

describe("box-scale", () => {
  it("สเกลขนาดหลัก + ส่วนย่อย แต่ความหนา/ค่าเผื่อ/ระยะหลวมคงที่", () => {
    const d = defaultDoc();
    const s = scaleDoc(d, 1.5);
    expect(s.parameters.W).toBe(roundScaled(d.parameters.W * 1.5));
    expect(s.parameters.G).toBe(roundScaled(d.parameters.G * 1.5));
    expect(s.parameters.t).toBe(d.parameters.t);
    expect(s.parameters.clearance).toBe(d.parameters.clearance);
    expect(s.parameters.allowA).toBe(d.parameters.allowA);
    expect(s.options.measuredSlotSpan).toBeNull();
    expect(d.parameters.W).toBe(130);   // ของเดิมไม่ถูกแก้
  });
  it("ล็อกสัดส่วน: ตั้ง W ใหม่ → ช่องอื่นตามอัตราเดียวกัน และ W เป็นค่าที่ตั้งพอดี", () => {
    const d = defaultDoc();
    const s = scaleDocTo(d, "W", 260);
    expect(s.parameters.W).toBe(260);
    expect(s.parameters.D).toBe(d.parameters.D * 2);
    expect(s.parameters.H).toBe(d.parameters.H * 2);
    expect(s.parameters.t).toBe(d.parameters.t);
  });
  it("ช่องที่ไม่สเกล → แก้แค่ช่องนั้น", () => {
    const d = defaultDoc();
    const s = scaleDocTo(d, "t", 4);
    expect(s.parameters.t).toBe(4);
    expect(s.parameters.W).toBe(d.parameters.W);
  });
  it("ทุกแบบในคลังสเกลแล้วยังสร้างแบบได้ ไม่มี error ใหม่", () => {
    for (const tpl of allTemplates()) {
      const d = tpl.defaults();
      const before = tpl.validate(d).filter((i) => i.level === "error").length;
      const s = scaleDoc(d, 1.2);
      expect(tpl.validate(s).filter((i) => i.level === "error").length, tpl.id).toBeLessThanOrEqual(before);
      expect(() => tpl.generate(s), tpl.id).not.toThrow();
    }
  });
  it("ทรงลาด: สเกลแล้วแผ่นกั้นยังอยู่บนร่อง (ไม่มี error)", () => {
    for (const r of [0.8, 0.9, 1.1, 1.25, 1.5]) {
      const s = scaleDoc(defaultDoc(), r);
      const errs = [...validateParameters(s), ...validateSloped(s)].filter((i) => i.level === "error");
      expect(errs.map((e) => e.th), String(r)).toEqual([]);
      expect(s.options.dividerPositionsFromFront.length).toBe(defaultDoc().options.dividerPositionsFromFront.length);
    }
  });
  it("จำนวน/อัตราไม่สเกล", () => {
    for (const k of ["cols", "rows", "t", "slotExtra", "allowCFlat", "lidClear"]) expect(isScalable(k), k).toBe(false);
    for (const k of ["W", "D", "H", "F", "L", "G", "tuck", "railH", "winTop"]) expect(isScalable(k), k).toBe(true);
  });
});

describe("box-texture", () => {
  it("เดาชนิดวัสดุจากชื่อ", () => {
    expect(materialLook("ลูกฟูก 3 ชั้น ลอน E", 1.5).flute).toBe("E");
    expect(materialLook("ลูกฟูก 5 ชั้น ลอน BC", 6.5).flute).toBe("BC");
    expect(materialLook("Single wall C-flute", 4).flute).toBe("C");
    expect(materialLook("กระดาษอาร์ตการ์ด 350 แกรม", 0.42).kind).toBe("board");
    expect(materialLook("กระดาษกล่องแป้งหลังเทา 450 แกรม", 0.65).th).toContain("หลังเทา");
    expect(materialLook("", 3).flute).toBe("B");
  });
});
