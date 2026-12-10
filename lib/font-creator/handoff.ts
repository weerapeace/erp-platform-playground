/**
 * สร้างฟอนต์เอง ↔ ตัวแก้ไข Vector — แปลงเส้นตัวอักษร (หน่วยฟอนต์ 1000/em · y ขึ้น) เป็น SVG ให้ตัวแก้ไขเปิด และอ่านกลับเมื่อบันทึก (pure · เทสต์ได้ใน Node)
 *   SVG: viewBox เป็นหน่วยฟอนต์ (y กลับหัว: y_svg = ASC − y_font) · กลุ่ม #font-guides = เส้นอ้างอิง (ล็อก · ไม่ถูกนับกลับ)
 *        กลุ่ม #glyph = ตัวอักษร (พื้นดำ) — แก้/วาดเพิ่มได้ทั้งปากกา รูปทรง ย้าย/ย่อขยาย
 *   อ่านกลับ: ทุกรูปทรงที่มีสีพื้น (path/rect/circle/ellipse/polygon) นอก #font-guides · รวม transform ทุกชั้น · กลับทิศขอบนอก/รูให้ตรงกฎฟอนต์
 *   เส้นที่ไม่มีสีพื้น (fill="none" — เส้นขอบล้วน) ไม่นับ เพราะฟอนต์มีแต่พื้น
 * ใช้ที่: app/design/vector/font-creator/glyph-panel.tsx (ผ่าน lib/vector-editor/handoff.ts)
 */
import { METRICS } from "@/lib/font-creator/glyphs";
import { contourBounds, contoursToPathD, normalizeWinding, parsePathD } from "@/lib/vector-editor/trace";
import { IDENT, mul, parseTransform, shapeToPath, type Mat } from "@/lib/vector-editor/geometry";
import { parsePath, serializePath, transformSubs } from "@/lib/vector-editor/path-model";

const ASC = METRICS.ascender, DESC = METRICS.descender;
const PAD = 150;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** หน่วยฟอนต์ (y ขึ้น) ↔ SVG (y ลง) — กลับหัวรอบเส้น ASC */
const FLIP: Mat = [1, 0, 0, -1, 0, ASC];

export type GlyphSvgInput = { ch: string; path: string | null; advance: number | null; base?: { path: string | null; advance: number | null } | null; fontName?: string };

/** ตัวอักษร → SVG ให้ตัวแก้ไขเปิด (กว้าง = ความกว้างตัว + ขอบ · สูง = ASC..DESC) */
export function glyphToSvg(g: GlyphSvgInput): string {
  const adv = Math.max(200, g.advance ?? 600);
  const x0 = -PAD, w = adv + PAD * 2, h = ASC - DESC;
  const toSvgD = (d: string | null | undefined) => (d ? serializePath(transformSubs(parsePath(d), FLIP)) : "");
  const line = (y: number, label: string, color: string, dash = "") =>
    `<line x1="${x0}" x2="${x0 + w}" y1="${ASC - y}" y2="${ASC - y}" stroke="${color}" stroke-width="2"${dash ? ` stroke-dasharray="${dash}"` : ""} data-name="${label}"/>`;
  const guides = [
    line(METRICS.baseline, "เส้นฐาน", "#2B55C8"),
    line(METRICS.xHeight, "ความสูงตัว (x)", "#8FA7E6", "12 8"),
    line(METRICS.capHeight, "ตัวสูง/ตัวใหญ่", "#8FA7E6", "12 8"),
    line(METRICS.aboveBase, "ก้นสระบน", "#C9A5D6", "6 6"),
    line(METRICS.toneBase, "ก้นวรรณยุกต์", "#C9A5D6", "6 6"),
    line(METRICS.belowTop, "หัวสระล่าง", "#C9A5D6", "6 6"),
    `<line x1="0" x2="0" y1="0" y2="${h}" stroke="#E0A526" stroke-width="2" data-name="ขอบซ้าย"/>`,
    `<line x1="${adv}" x2="${adv}" y1="0" y2="${h}" stroke="#E0A526" stroke-width="2" data-name="ขอบขวา (ความกว้างตัว ${adv})"/>`,
  ];
  if (g.base?.path) guides.push(`<path d="${toSvgD(g.base.path)}" fill="#000" fill-opacity="0.12" data-name="ตัวพื้น (ดูตำแหน่ง)"/>`);
  const glyphD = toSvgD(g.path);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${r1(w / 10)}mm" height="${r1(h / 10)}mm" viewBox="${x0} 0 ${w} ${h}">
<title>${esc(`${g.fontName ? g.fontName + " · " : ""}ตัว ${g.ch}`)}</title>
<g id="font-guides" data-name="เส้นอ้างอิง (ล็อก — ไม่ถูกส่งกลับ)" data-ve-locked="1">${guides.join("")}</g>
<g id="glyph" data-name="ตัว ${esc(g.ch)}">${glyphD ? `<path d="${glyphD}" fill="#000" fill-rule="nonzero" data-name="เส้นตัว ${esc(g.ch)}"/>` : ""}</g>
</svg>`;
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/* ── อ่าน SVG กลับ (ตัวอ่าน XML เล็ก ๆ — ไม่ต้องใช้ DOM จะได้เทสต์ใน Node ได้) ── */
type Tag = { name: string; attrs: Map<string, string>; close: boolean; self: boolean };
function* tags(xml: string): Generator<Tag> {
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    if (!m[2]) continue;
    const attrs = new Map<string, string>();
    const ar = /([^\s=>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a: RegExpExecArray | null;
    while ((a = ar.exec(m[3] ?? ""))) attrs.set(a[1], decode(a[2] ?? a[3] ?? ""));
    yield { name: m[2].replace(/^.*:/, ""), attrs, close: m[1] === "/", self: m[4] === "/" };
  }
}
const decode = (s: string) => s.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi, (_, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))
    : ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" } as Record<string, string>)[e.toLowerCase()]);
function styleProp(attrs: Map<string, string>, prop: string): string | null {
  const st = attrs.get("style");
  if (st) { const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, "i").exec(st); if (m) return m[1].trim(); }
  return attrs.get(prop) ?? null;
}
const SKIP = new Set(["defs", "clipPath", "mask", "symbol", "pattern", "marker", "title", "desc", "metadata", "style", "linearGradient", "radialGradient", "filter", "text"]);
const SHAPES = new Set(["path", "rect", "circle", "ellipse", "polygon"]);

export type GlyphFromSvg = { path: string; count: number; skippedStroke: number; box: { minX: number; maxX: number; minY: number; maxY: number } | null };

/** SVG ที่ตัวแก้ไขบันทึก → เส้นตัวอักษร (หน่วยฟอนต์) · ไม่มีรูปทรงเลย = path "" */
export function svgToGlyph(svg: string): GlyphFromSvg {
  type Frame = { name: string; m: Mat; skip: boolean; guide: boolean; fill: string | null };
  const stack: Frame[] = [{ name: "#root", m: IDENT, skip: false, guide: false, fill: null }];
  const parts: string[] = [];
  let count = 0, skippedStroke = 0;
  for (const t of tags(svg)) {
    if (t.close) { if (stack.length > 1 && stack[stack.length - 1].name === t.name) stack.pop(); continue; }
    const top = stack[stack.length - 1];
    const m = mul(top.m, parseTransform(t.attrs.get("transform")));
    const skip = top.skip || SKIP.has(t.name) || styleProp(t.attrs, "display") === "none" || t.attrs.get("data-ve-hidden") === "1";
    const guide = top.guide || t.attrs.get("id") === "font-guides";
    const fill = styleProp(t.attrs, "fill") ?? top.fill;
    if (!skip && !guide && SHAPES.has(t.name)) {
      const d = t.name === "path" ? t.attrs.get("d") ?? null : shapeToPath(t.name, (k) => t.attrs.get(k) ?? null);
      if (d) {
        if (fill && /^none$/i.test(fill)) skippedStroke++;
        else { parts.push(serializePath(transformSubs(parsePath(d), mul(FLIP, m)))); count++; }
      }
    }
    if (!t.self) stack.push({ name: t.name, m, skip, guide, fill });
  }
  if (!parts.length) return { path: "", count: 0, skippedStroke, box: null };
  const contours = normalizeWinding(parsePathD(parts.join(" ")));
  return { path: contoursToPathD(contours), count, skippedStroke, box: contourBounds(contours) };
}
