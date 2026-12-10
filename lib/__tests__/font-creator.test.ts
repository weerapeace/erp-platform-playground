/**
 * สร้างฟอนต์เอง (Vector Editor R-E) — prompt · ตัดแผ่น · แปลงเส้น (vtracer wasm จริงจาก public/vendor) · วางลงกล่อง · TTF/OTF
 * ภาพทดสอบสร้างในเทสต์เอง (สี่เหลี่ยม/วงแหวนดำบนพื้นขาว) — ไม่ใช้ไฟล์ลูกค้า
 */
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { sheetPrompt, singlePrompt, gridCols, gridRows, chunk, glyphClass, PROMPT_MARKS, fontStep } from "@/lib/font-creator/glyphs";
import { contourBounds, contoursToPathD, normalizeWinding, parsePathD, signedArea, flattenContour, traceImage, type RawImage } from "@/lib/vector-editor/trace";
import { autoPlace, bearings, adjustGlyph, sheetScale } from "@/lib/font-creator/place";
import { buildTtf, contourToQuadPoints } from "@/lib/font-creator/ttf";
import { buildOtf } from "@/lib/font-creator/otf";
import { detectGrid, cellRect, cutCell } from "@/lib/font-creator/slice";
import { fontTables } from "@/lib/font-tables";

const g = globalThis as Record<string, unknown>;
beforeAll(() => {
  g.__VTRACER_URL__ = pathToFileURL("public/vendor/vectortracer-0.1.2/vectortracer_bg.js").href;
  g.__VTRACER_WASM__ = new Uint8Array(readFileSync("public/vendor/vectortracer-0.1.2/vectortracer_bg.wasm"));
  g.__OPENTYPE_URL__ = pathToFileURL("public/vendor/opentype-2.0.0/opentype.min.mjs").href;
});

/** ภาพขาวล้วน + ช่วยวาด */
function blank(w: number, h: number): RawImage {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  return { data, width: w, height: h };
}
function fill(img: RawImage, x0: number, y0: number, w: number, h: number, v = 0) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const i = (y * img.width + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; }
}
function ring(img: RawImage, cx: number, cy: number, r1: number, r2: number) {
  for (let y = cy - r2; y <= cy + r2; y++) for (let x = cx - r2; x <= cx + r2; x++) {
    const d = Math.hypot(x - cx, y - cy);
    if (d <= r2 && d >= r1) { const i = (y * img.width + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 0; }
  }
}

describe("prompt", () => {
  it("แผ่นตาราง: ลำดับ · คอลัมน์ · กฎเครื่องหมายไทย ◌", () => {
    const p = sheetPrompt(["ก", "ข", "่", "A"], "Elegant.");
    expect(p).toContain("4 columns x 1 rows");
    expect(p).toContain("1=ก  2=ข  3=◌่  4=A");
    expect(p).toContain("Thai script characters");
    expect(p).toContain("Draw ONLY the mark");
    expect(p).toContain("Style (keep identical for every character): Elegant.");
    const en = sheetPrompt(["A", "B"], "x");
    expect(en).not.toContain("Thai");
    expect(singlePrompt("ก", "S.")).toContain('"ก"');
  });
  it("ขนาดตาราง + แบ่งรอบ", () => {
    expect(gridCols(12)).toBe(4); expect(gridCols(24)).toBe(6); expect(gridRows(24)).toBe(4); expect(gridRows(36)).toBe(6);
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
  it("แถบขั้นตอน: ดูจากสถานะตัวอักษร", () => {
    expect(fontStep([0, 0], false)).toBe(1);
    expect(fontStep([0, 0], true)).toBe(2);
    expect(fontStep([3, 1, 0], false)).toBe(3);
    expect(fontStep([3, 2], true)).toBe(3);
    expect(fontStep([3, 3], false)).toBe(4);
    expect(fontStep([], false)).toBe(1);
    expect(fontStep([3, 0], false)).toBe(1);
  });
  it("จัดกลุ่มตำแหน่ง", () => {
    expect(glyphClass("ก").kind).toBe("base");
    expect(glyphClass("่").kind).toBe("above");
    expect(glyphClass("ุ").kind).toBe("below");
    for (const m of PROMPT_MARKS) expect(["above", "below"]).toContain(glyphClass(m).kind);
  });
});

describe("path helpers", () => {
  it("parsePathD รองรับคำสั่งสัมพัทธ์ + ปิดเส้น", () => {
    const c = parsePathD("m10 10 h20 v20 h-20 z M50 50 q10 0 10 10 t10 10 z");
    expect(c).toHaveLength(2);
    expect(contourBounds([c[0]])).toEqual({ minX: 10, minY: 10, maxX: 30, maxY: 30 });
    expect(contoursToPathD(c)).toMatch(/^M10 10/);
  });
  it("normalizeWinding: ขอบนอกตามเข็ม (y ขึ้น) รูในทวน", () => {
    const outer = parsePathD("M0 0 L0 100 L100 100 L100 0 Z")[0];
    const hole = parsePathD("M30 30 L30 70 L70 70 L70 30 Z")[0];
    const [o, h] = normalizeWinding([outer, hole]);
    expect(Math.sign(signedArea(flattenContour(o)))).not.toBe(Math.sign(signedArea(flattenContour(h))));
  });
  it("cubic → quadratic ได้จุดครบ", () => {
    const c = parsePathD("M0 0 C0 100 100 100 100 0 Z")[0];
    expect(contourToQuadPoints(c).length).toBeGreaterThan(3);
  });
});

describe("ตัดแผ่น → แปลงเส้น → วาง → TTF", () => {
  // แผ่น 4×1 ช่อง 100px มีเส้นตารางเทาอ่อน · ช่อง 1 = สี่เหลี่ยม · ช่อง 2 = วงแหวน (มีรู)
  const W = 400, H = 100;
  const sheet = blank(W, H);
  for (let x = 0; x <= W; x += 100) fill(sheet, Math.min(x, W - 1), 0, 1, H, 220);
  fill(sheet, 0, 0, W, 1, 220); fill(sheet, 0, H - 1, W, 1, 220);
  fill(sheet, 30, 20, 40, 60);
  ring(sheet, 150, 50, 14, 30);

  it("หาเส้นตาราง + ตัดช่องเหลือแต่หมึก", () => {
    const grid = detectGrid(sheet, 4, 1);
    expect(grid.xs).toHaveLength(5);
    const r0 = cellRect(grid, 0);
    expect(Math.abs(r0.x - 0)).toBeLessThan(6);
    expect(Math.abs(r0.w - 100)).toBeLessThan(10);
    const cut = cutCell(sheet, r0, { inset: 0.04 });
    expect(cut).not.toBeNull();
    expect(Math.abs(cut!.ink.h - 60)).toBeLessThan(4);
    expect(cutCell(sheet, cellRect(grid, 3), { inset: 0.04 })).toBeNull(); // ช่องว่าง
  });

  it("vtracer แปลงวงแหวนได้ 2 เส้น (ขอบนอก + รู) → วาง → TTF อ่านกลับได้", async () => {
    const grid = detectGrid(sheet, 4, 1);
    const sq = cutCell(sheet, cellRect(grid, 0), { inset: 0.04 })!;
    const rg = cutCell(sheet, cellRect(grid, 1), { inset: 0.04 })!;
    const tSq = await traceImage(sq.image);
    const tRg = await traceImage(rg.image);
    expect(tSq.contours.length).toBeGreaterThanOrEqual(1);
    expect(tRg.contours.length).toBe(2);

    const scale = sheetScale([{ ch: "I", inkH: sq.ink.h }, { ch: "O", inkH: rg.ink.h }], 10);
    const pI = autoPlace("I", tSq.contours, scale)!;
    const pO = autoPlace("O", tRg.contours, scale)!;
    const bI = contourBounds(pI.contours)!;
    expect(Math.abs(bI.minY)).toBeLessThan(15); // ตั้งบนเส้นฐาน
    expect(bI.maxY).toBeGreaterThan(600);
    const be = bearings(pO.path, pO.advance);
    expect(be.lsb).toBeGreaterThan(0); expect(be.rsb).toBeGreaterThan(0);
    const moved = adjustGlyph("O", pO.path, pO.advance, { lsb: 80 });
    expect(bearings(moved.path, moved.advance).lsb).toBeCloseTo(80, 0);

    const mark = autoPlace("่", tSq.contours, scale)!;
    expect(mark.advance).toBe(0);
    expect(contourBounds(mark.contours)!.maxX).toBeLessThanOrEqual(0); // วางคร่อมตัวก่อนหน้า

    const ttf = buildTtf({ family: "Test Font", style: "Regular", weight: 400 }, [
      { ch: "I", contours: pI.contours, advance: pI.advance },
      { ch: "O", contours: pO.contours, advance: pO.advance },
      { ch: "่", contours: mark.contours, advance: 0 },
    ]);
    const tags = (fontTables(ttf) ?? []).map((t) => t.tag).sort();
    expect(tags.filter((t) => !["GDEF", "GPOS", "GSUB"].includes(t))).toEqual(["OS/2", "cmap", "glyf", "head", "hhea", "hmtx", "loca", "maxp", "name", "post"]);
    // checksum ทั้งไฟล์ต้องเป็น 0xB1B0AFBA หลังใส่ checkSumAdjustment
    const dv = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength);
    let sum = 0;
    for (let i = 0; i < ttf.length; i += 4) sum = (sum + (i + 4 <= ttf.length ? dv.getUint32(i) : 0)) >>> 0;
    expect(sum).toBe(0xb1b0afba);

    const ot = (await import(/* @vite-ignore */ g.__OPENTYPE_URL__ as string)) as { parse: (b: ArrayBuffer) => { charToGlyph: (c: string) => { advanceWidth: number; path: { commands: unknown[] } }; names: { fontFamily?: { en?: string }; windows?: { fontFamily?: { en?: string } } } } };
    const f = ot.parse(ttf.slice().buffer);
    expect(f.names.windows?.fontFamily?.en ?? f.names.fontFamily?.en).toBe("Test Font");
    expect(f.charToGlyph("O").advanceWidth).toBe(pO.advance);
    expect(f.charToGlyph("O").path.commands.length).toBeGreaterThan(4);

    const otf = await buildOtf({ family: "Test Font", style: "Regular" }, [{ ch: "I", contours: pI.contours, advance: pI.advance }]);
    expect((fontTables(otf) ?? []).some((t) => t.tag === "CFF ")).toBe(true);
  }, 30000);
});
