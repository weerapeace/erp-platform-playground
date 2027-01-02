import { describe, expect, it } from "vitest";
import { cleanFxLook, cleanFxPart, fxFilter, fxPad, growBox, shrinkBox, unbakePhoto } from "@/lib/studio-tpl-fx";
import { cleanElements, decorKey, toDraft } from "@/lib/studio-tpl-elements";
import { cleanDraftData } from "@/lib/studio-tpl-drafts";
import { swapPhotos } from "@/lib/studio-album";

const ok = (k: string) => k.startsWith("library/");
const shadow = { color: "#000000", x: 1, y: 2, blur: 4, amount: 60 }, look = { adj: { shadow, sat: 20 } };

describe("แต่งรูปบนเทมเพลต", () => {
  it("เก็บเฉพาะค่าที่อบลงรูปได้ ไม่มีโหมดผสม มาสก์ หรือยางลบ", () => {
    expect(cleanFxLook({ adj: { sat: 20, blend: "multiply" }, erase: { orig: "library/a", mask: "library/b" } })).toEqual({ adj: { sat: 20 } });
    for (const x of [null, "x", {}, { adj: { blend: "multiply" } }]) expect(cleanFxLook(x)).toBeUndefined();
  });
  it("เผื่อขอบเฉพาะของที่ล้นออกนอกรูป", () => {
    expect(fxPad({ adj: { sat: 20 } })).toBe(0);
    expect(fxPad(look)).toBe(8); // เลื่อน 2 + ฟุ้ง 4×1.5
    expect(fxPad({ adj: { stroke: { color: "#ffffff", size: 3, pos: "in" } } })).toBe(0);
    expect(fxPad({ adj: { stroke: { color: "#ffffff", size: 3 } } })).toBe(3);
  });
  it("ฟิลเตอร์มีเงา (ตัวแต่งรูปกลางตัดเงาทิ้ง)", () => { expect(fxFilter(look, "a", 800)?.defs).toContain("feGaussianBlur"); });
  it("ขยายกรอบแล้วย่อกลับได้เท่าเดิม", () => {
    const b = { w: 0.3, ratio: 0.6 }, g = growBox(b, 8), r = shrinkBox(g, 8);
    expect(g.w).toBeCloseTo(0.348); expect(g.w / g.ratio - b.w / b.ratio).toBeCloseTo(0.048); // สูงเพิ่มเท่ากับกว้าง
    expect(r.w).toBeCloseTo(b.w); expect(r.ratio).toBeCloseTo(b.ratio); expect(growBox(b, 0)).toBe(b);
  });
  it("งานที่ส่งแล้วเปิดแก้ได้รูปเดิมและค่าแต่งเดิม", () => {
    const e = { id: "e1", label: "", ratio: 0.6, x: 0.5, y: 0.5, w: 0.3, rot: 10, opacity: 80, flip: false, back: false };
    for (const src of ["library/a.png", decorKey("gift")]) {
      const c = cleanElements([{ ...growBox(e, 8), key: "library/baked.webp", look, fx: { src, pad: 8 } }], ok);
      if (!c.ok) throw new Error(c.error);
      const d = toDraft(c.elements, "4x5")[0];
      expect(d).toMatchObject({ key: src, look }); expect("fx" in d).toBe(false);
      expect(d.at["4x5"].w).toBeCloseTo(0.3, 3); expect(d.ratio).toBeCloseTo(0.6, 3);
    }
    expect(unbakePhoto({ key: "library/b", label: "x", look, fx: { src: "library/a", pad: 0 } })).toEqual({ key: "library/a", label: "x", look });
  });
  it("รูปเดิมที่ไม่ปลอดภัย = ไม่รับค่าแต่ง", () => { expect(cleanFxPart({ look, fx: { src: "http://x", pad: 1 } }, ok)).toEqual({}); expect(cleanFxPart({ look }, ok)).toEqual({ look }); });
  it("ดราฟต์และการสลับช่องจำค่าแต่ง", () => {
    const d = cleanDraftData({ photos: { "1": { key: "library/a", label: "a", look } }, elements: [{ id: "e1", key: "library/a", ratio: 1, look, at: {} }] }, ok);
    expect(d?.photos["1"].look).toEqual(look); expect(d?.elements[0].look).toEqual(look);
    expect(swapPhotos({ a: { key: "library/a", label: "", look } }, "a", "b").b.look).toEqual(look);
  });
});
