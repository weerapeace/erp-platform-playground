// C4: จัดสระ/วรรณยุกต์ไทยในไฟล์ฟอนต์ — สร้าง TTF/OTF แล้วให้ harfbuzz (ตัวจัดเรียงจริง) วาง แล้วเทียบกับตัวอย่างในหน้า (layoutText)
import { describe, it, expect } from "vitest";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { buildTtf } from "@/lib/font-creator/ttf";
import { buildOtf } from "@/lib/font-creator/otf";
import { buildThaiTables, layoutText, pickVariant, thaiShifts } from "@/lib/font-creator/thai-layout";
import { contourBounds, type Contour } from "@/lib/vector-editor/trace";
import type { HbLib } from "@/lib/vector-editor/text-outline";

const g = globalThis as { __OPENTYPE_URL__?: string };
g.__OPENTYPE_URL__ = pathToFileURL(resolve("public/vendor/opentype-2.0.0/opentype.min.mjs")).href;
const loadHb = async () => (await import(/* @vite-ignore */ pathToFileURL(resolve("public/vendor/harfbuzzjs-1.6.4/index.mjs")).href)) as HbLib;

const rect = (x0: number, y0: number, x1: number, y1: number): Contour[] => [{ start: { x: x0, y: y0 }, segs: [{ t: "L", x: x0, y: y1 }, { t: "L", x: x1, y: y1 }, { t: "L", x: x1, y: y0 }, { t: "L", x: x0, y: y0 }] }];
const GLYPHS = [
  { ch: "ก", contours: rect(40, 0, 400, 500), advance: 560 },
  { ch: "น", contours: rect(40, 0, 460, 500), advance: 540 },
  { ch: "ป", contours: rect(40, 0, 440, 700), advance: 560 },
  { ch: "ฎ", contours: rect(40, -250, 480, 500), advance: 560 },
  { ch: "า", contours: rect(40, 0, 300, 500), advance: 380 },
  { ch: "ิ", contours: rect(-420, 540, -140, 640), advance: 0 },
  { ch: "ี", contours: rect(-400, 540, -160, 660), advance: 0 },
  { ch: "ํ", contours: rect(-200, 560, -120, 640), advance: 0 },
  { ch: "่", contours: rect(-300, 700, -260, 820), advance: 0 },
  { ch: "้", contours: rect(-320, 700, -240, 840), advance: 0 },
  { ch: "ุ", contours: rect(-320, -160, -240, -40), advance: 0 },
];
const by = new Map(GLYPHS.map((x) => [x.ch, x]));
const shifts = thaiShifts(GLYPHS);

type Box = { minX: number; maxX: number; minY: number; maxY: number };
function hbBoxes(hb: HbLib, bytes: Uint8Array, text: string): Box[] {
  const face = new hb.Face(new hb.Blob(bytes)); const font = new hb.Font(face);
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(font, buf);
  const infos = buf.getGlyphInfos(), pos = buf.getGlyphPositions();
  let x = 0; const out: Box[] = [];
  infos.forEach((info, k) => {
    const xs: number[] = [], ys: number[] = [];
    for (const c of font.glyphToJson(info.codepoint)) for (let j = 0; j < c.values.length; j += 2) { xs.push(c.values[j]); ys.push(c.values[j + 1]); }
    if (xs.length) out.push({ minX: x + pos[k].xOffset + Math.min(...xs), maxX: x + pos[k].xOffset + Math.max(...xs), minY: pos[k].yOffset + Math.min(...ys), maxY: pos[k].yOffset + Math.max(...ys) });
    x += pos[k].xAdvance;
  });
  return out;
}
function previewBoxes(text: string): Box[] {
  const r = layoutText(text, (c) => by.get(c) ?? null, { space: 260, missingAdvance: 480, shifts });
  return r.pieces.filter((p) => p.contours).map((p) => { const b = contourBounds(p.contours!)!; return { minX: b.minX + p.x, maxX: b.maxX + p.x, minY: b.minY, maxY: b.maxY }; });
}
const sortB = (a: Box[]) => [...a].sort((p, q) => p.minX - q.minX || p.minY - q.minY).map((b) => [b.minX, b.maxX, b.minY, b.maxY].map(Math.round));

const SAMPLES = ["ก่", "กิ่", "กี้", "ป่", "ปิ", "ปิ่", "กุ่", "ฎุ", "นิ่า", "ก่ ป้ ฎุ"];

describe("Thai mark layout (C4)", () => {
  it("กฎเลือกแบบ: ต่ำ · หลบซ้าย · หลบหาง", () => {
    const has = (c: string) => by.has(c);
    expect(pickVariant(["ก", "่"], 1, null, has)).toBe("low");
    expect(pickVariant(["ก", "ิ", "่"], 2, null, has)).toBe(null);
    expect(pickVariant(["ป", "่"], 1, null, has)).toBe("lowleft");
    expect(pickVariant(["ป", "ิ", "่"], 2, null, has)).toBe("left");
    expect(pickVariant(["ป", "ิ"], 1, null, has)).toBe("left");
    expect(pickVariant(["ฎ", "ุ"], 1, null, has)).toBe("blow");
    expect(pickVariant(["ก", "ุ", "่"], 2, null, has)).toBe("low");
  });
  it("สร้างตาราง: ไม่มีเครื่องหมายไทย = ไม่ใส่", () => {
    expect(buildThaiTables([{ gid: 2, ch: "A", contours: rect(0, 0, 100, 100), advance: 200 }], 3)).toBeNull();
    const t = buildThaiTables(GLYPHS.map((x, k) => ({ gid: k + 2, ...x })), GLYPHS.length + 2)!;
    expect(t.extras.length).toBeGreaterThan(5);
    expect(t.GSUB.length).toBeGreaterThan(50); expect(t.GPOS.length).toBeGreaterThan(50);
  });
  it("TTF: harfbuzz วางตรงกับตัวอย่างในหน้า", async () => {
    const hb = await loadHb();
    const ttf = buildTtf({ family: "Thai Test" }, GLYPHS);
    for (const s of SAMPLES) expect(sortB(hbBoxes(hb, ttf, s)), s).toEqual(sortB(previewBoxes(s)));
    // โปรแกรมเข้มงวดอ่านเส้นได้ (เคยพัง: ตาราง maxp ขาด 2 ไบต์ → อ่านเป็น 0 ตัว)
    expect(new hb.Font(new hb.Face(new hb.Blob(ttf))).glyphToJson(2).length).toBeGreaterThan(0);
    // วรรณยุกต์ต่ำจริง (ก่ อยู่ต่ำกว่า กิ่)
    const low = hbBoxes(hb, ttf, "ก่")[1], high = hbBoxes(hb, ttf, "กิ่")[2];
    expect(low.minY).toBeLessThan(high.minY);
    // สระล่างใต้ ฎ ลงต่ำกว่าหาง
    expect(hbBoxes(hb, ttf, "ฎุ")[1].maxY).toBeLessThan(-250);
  });
  it("OTF: ใส่ตารางเดียวกันได้ · harfbuzz วางตรงกับตัวอย่าง", async () => {
    const hb = await loadHb();
    const otf = await buildOtf({ family: "Thai Test" }, GLYPHS);
    for (const s of ["ก่", "ปิ่", "ฎุ"]) expect(sortB(hbBoxes(hb, otf, s)), s).toEqual(sortB(previewBoxes(s)));
  });
});
