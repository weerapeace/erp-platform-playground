// หลายอาร์ตบอร์ดบนผ้าใบเดียว — เรียงแถว · ชิ้นเป็นของอาร์ตบอร์ดไหน · id ไม่ชนกันตอนรวมหน้า
import { describe, it, expect } from "vitest";
import { artboardLabel, boardsTouched, layoutRow, nextArtboardBox, ownerOf, parseArtboards, prefixSvgIds, serializeArtboards, unionBoards, type Artboard } from "@/lib/vector-editor/artboards";

describe("อาร์ตบอร์ด", () => {
  it("ชื่อแบบ Illustrator · มีชื่อเดิมใช้ชื่อเดิม", () => {
    expect(artboardLabel(0)).toBe("01 - Artboard 1");
    expect(artboardLabel(11, "")).toBe("12 - Artboard 12");
    expect(artboardLabel(2, "  ป้ายพวงกุญแจ ")).toBe("ป้ายพวงกุญแจ");
  });

  it("เรียงเป็นแถวชิดบน เว้นช่อง · อันใหม่ต่อท้ายขวาสุด", () => {
    const b = layoutRow([{ w: 100, h: 50 }, { w: 30, h: 80 }, { w: 10, h: 10 }], 20);
    expect(b).toEqual([[0, 0, 100, 50], [120, 0, 150, 80], [170, 0, 180, 10]]);
    expect(nextArtboardBox(b, 40, 40, 20)).toEqual([200, 0, 240, 40]);
    expect(nextArtboardBox([], 40, 30, 20)).toEqual([0, 0, 40, 30]);
    expect(unionBoards(b)).toEqual([0, 0, 180, 80]);
  });

  it("ชิ้นเป็นของอาร์ตบอร์ดที่จุดกลางอยู่ · นอกทุกอัน = อันที่ใกล้สุด", () => {
    const boards = layoutRow([{ w: 100, h: 100 }, { w: 100, h: 100 }], 20);
    expect(ownerOf([50, 50], boards)).toBe(0);
    expect(ownerOf([170, 10], boards)).toBe(1);
    expect(ownerOf([108, 50], boards)).toBe(0);   // ในช่องว่าง ใกล้อันซ้าย
    expect(ownerOf([113, 50], boards)).toBe(1);   // ใกล้อันขวา
    expect(ownerOf([400, -50], boards)).toBe(1);
    expect(ownerOf([1, 1], [])).toBe(-1);
  });

  it("กรอบคร่อมหลายอาร์ตบอร์ด = แตกกลุ่มตอนบันทึก", () => {
    const boards = layoutRow([{ w: 100, h: 100 }, { w: 100, h: 100 }], 20);
    expect(boardsTouched([90, 10, 130, 20], boards)).toEqual([0, 1]);
    expect(boardsTouched([10, 10, 20, 20], boards)).toEqual([0]);
    expect(boardsTouched([101, 10, 119, 20], boards)).toEqual([]);
  });

  it("เติมคำนำหน้า id ทั้ง id / url(#) / href(#) (กัน clip_1 ชนกันข้ามหน้า)", () => {
    const src = `<clipPath id="clip_1"><rect/></clipPath><g clip-path="url(#clip_1)"><use xlink:href="#img_1"/><use href='#img_1'/><path style="fill:url('#g1')"/></g><image id="img_1"/>`;
    const out = prefixSvgIds(src, "ab1-");
    expect(out).toContain(`id="ab1-clip_1"`);
    expect(out).toContain(`clip-path="url(#ab1-clip_1)"`);
    expect(out).toContain(`xlink:href="#ab1-img_1"`);
    expect(out).toContain(`href='#ab1-img_1'`);
    expect(out).toContain(`fill:url('#ab1-g1')`);
    expect(out).toContain(`id="ab1-img_1"`);
    expect(prefixSvgIds(src, "")).toBe(src);
  });

  it("รายการอาร์ตบอร์ดเก็บ/อ่านกลับได้ครบ · ค่าเสียคืน null", () => {
    const list: Artboard[] = [{ name: "01 - Artboard 1", box: [0, 0, 100.12345, 50], src: 0 }, { name: "", box: [120, 0, 150, 80], src: null }];
    const back = parseArtboards(serializeArtboards(list));
    expect(back).toEqual([{ name: "01 - Artboard 1", box: [0, 0, 100.123, 50], src: 0 }, { name: "", box: [120, 0, 150, 80], src: null }]);
    expect(parseArtboards("not json")).toBeNull();
    expect(parseArtboards("[]")).toBeNull();
    expect(parseArtboards(null)).toBeNull();
  });
});
