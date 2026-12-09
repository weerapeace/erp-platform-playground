/**
 * สร้างฟอนต์เอง — วางเส้นที่แปลงจากรูปลงกล่องตัวอักษร (pure)
 *   พิกเซลของรูป (y ลง) → หน่วยฟอนต์ (1000/em · y ขึ้น · เส้นฐาน 0) ตามชนิดตัว (glyphClass)
 *   แผ่นเดียวกันใช้ "สเกลเดียว" ทั้งแผ่น → เส้นหนาเท่ากันทุกตัว · รูปเดี่ยวใช้ความสูงเป้าหมายของตัวนั้น
 */
import {
  contourBounds, contoursToPathD, normalizeWinding, parsePathD, transformContours, type Box, type Contour,
} from "@/lib/vector-editor/trace";
import { METRICS, glyphClass, isMark } from "@/lib/font-creator/glyphs";

/** ความสูงหมึกที่ควรเป็น (หน่วยฟอนต์) — ใช้คิดสเกลของรูปเดี่ยว และสเกลกลางของแผ่น */
const TARGET_H: Record<string, number> = {
  "ะ": 420, "า": 500, "ำ": 690, "เ": 520, "แ": 520, "โ": 720, "ใ": 720, "ไ": 720, "ๅ": 760, "ๆ": 500, "ฯ": 520,
  "ป": 720, "ฝ": 720, "ฟ": 720, "ฬ": 720, "ฎ": 760, "ฏ": 760, "ญ": 720, "ฐ": 720,
  "ิ": 150, "ี": 160, "ึ": 160, "ื": 160, "ั": 120, "็": 160, "ํ": 80,
  "่": 140, "้": 170, "๊": 160, "๋": 170, "์": 120, "ุ": 180, "ู": 190, "ฺ": 60,
  g: 690, p: 690, q: 690, y: 690, j: 900, i: 700, t: 650,
  ".": 90, ",": 210, ":": 400, ";": 560, "!": 700, "?": 700, "&": 700, "@": 760, "#": 700, "%": 700,
  "+": 420, "-": 70, "(": 900, ")": 900, "/": 900,
};
export function targetHeight(ch: string): number {
  if (TARGET_H[ch] != null) return TARGET_H[ch];
  const c = glyphClass(ch);
  if (c.kind === "base" && c.h) return c.h;
  return METRICS.xHeight;
}

/** สเกลกลางของแผ่น (หน่วยฟอนต์ต่อพิกเซล) = ค่ากลางของ (ความสูงเป้าหมาย ÷ ความสูงหมึก) ของตัวที่ไม่ใช่เครื่องหมาย */
export function sheetScale(items: { ch: string; inkH: number }[], fallback: number): number {
  const ratios = items.filter((x) => x.inkH > 2 && !isMark(x.ch) && !"-.".includes(x.ch)).map((x) => targetHeight(x.ch) / x.inkH).sort((a, b) => a - b);
  if (!ratios.length) return fallback;
  return ratios[Math.floor(ratios.length / 2)];
}

export type Placed = { contours: Contour[]; advance: number; path: string };

/** วางเส้นลงกล่อง: px (y ลง) → หน่วยฟอนต์ · scale = หน่วยฟอนต์ต่อพิกเซล (ไม่ส่ง = ใช้ความสูงเป้าหมายของตัวนี้) */
export function autoPlace(ch: string, px: Contour[], scale?: number): Placed | null {
  const b0 = contourBounds(px);
  if (!b0) return null;
  const s = scale ?? targetHeight(ch) / Math.max(1, b0.maxY - b0.minY);
  let c = transformContours(px, s, -s, 0, 0);
  const b = contourBounds(c)!;
  const cls = glyphClass(ch);
  const ty = cls.kind === "desc" ? cls.top - b.maxY
    : cls.kind === "above" ? cls.y - b.minY
    : cls.kind === "below" ? cls.y - b.maxY
    : cls.kind === "mid" ? cls.y - (b.minY + b.maxY) / 2
    : -b.minY;
  if (isMark(ch)) {
    c = transformContours(c, 1, 1, METRICS.markCenter - (b.minX + b.maxX) / 2, ty);
    return finish(c, 0);
  }
  c = transformContours(c, 1, 1, METRICS.sideBearing - b.minX, ty);
  return finish(c, Math.round(b.maxX - b.minX + 2 * METRICS.sideBearing));
}

function finish(c: Contour[], advance: number): Placed {
  const n = normalizeWinding(c);
  return { contours: n, advance, path: contoursToPathD(n) };
}

/** อ่านเส้นที่เก็บไว้ (SVG path หน่วยฟอนต์) */
export const readPath = (d: string | null | undefined): Contour[] => (d ? parsePathD(d) : []);

/** ระยะซ้าย / กว้าง / ระยะขวา (โชว์ใต้กล่อง) */
export function bearings(path: string | null | undefined, advance: number | null | undefined): { lsb: number; width: number; rsb: number; box: Box | null } {
  const box = contourBounds(readPath(path));
  if (!box) return { lsb: 0, width: 0, rsb: 0, box: null };
  const adv = advance ?? 0;
  return { lsb: Math.round(box.minX), width: Math.round(box.maxX - box.minX), rsb: Math.round(adv - box.maxX), box };
}

/** ขยับ / ย่อขยาย (รอบกึ่งกลางล่างของกรอบ) / ตั้งระยะซ้ายขวาใหม่ — คืน path + advance ใหม่ */
export function adjustGlyph(ch: string, path: string, advance: number, op: { dx?: number; dy?: number; scale?: number; lsb?: number; rsb?: number }): { path: string; advance: number } {
  let c = readPath(path);
  const b = contourBounds(c);
  if (!b) return { path, advance };
  let adv = advance;
  if (op.scale && op.scale !== 1) {
    const cx = (b.minX + b.maxX) / 2, by = isMark(ch) ? (b.minY + b.maxY) / 2 : b.minY;
    c = transformContours(c, op.scale, op.scale, cx - cx * op.scale, by - by * op.scale);
    if (!isMark(ch)) {
      const nb = contourBounds(c)!;
      c = transformContours(c, 1, 1, b.minX - nb.minX, 0);
      adv = Math.round(adv + (nb.maxX - nb.minX) - (b.maxX - b.minX));
    }
  }
  if (op.dx || op.dy) c = transformContours(c, 1, 1, op.dx ?? 0, op.dy ?? 0);
  if (!isMark(ch) && (op.lsb != null || op.rsb != null)) {
    const nb = contourBounds(c)!;
    const lsb = op.lsb ?? nb.minX;
    const rsb = op.rsb ?? adv - nb.maxX;
    c = transformContours(c, 1, 1, lsb - nb.minX, 0);
    adv = Math.round(lsb + (nb.maxX - nb.minX) + rsb);
  }
  return { path: contoursToPathD(c), advance: Math.max(0, adv) };
}
