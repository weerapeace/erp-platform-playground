/**
 * 📦 Box Studio — ไฟล์ผลิต (สูตรล้วน ไม่แตะหน้าจอ) · อ่านชิ้นจาก generateParts ตัวเดียวกับหน้าจอเสมอ
 *   SVG 1:1 : width/height หน่วย mm + viewBox ตรงกัน · กลุ่ม CUT แดง / CREASE น้ำเงิน · เส้นต่อเนื่อง · ไม่มีข้อความ/มิติ/กาว (ไฟล์มีดล้วน)
 *   CSV     : รายการตัด UTF-8 (หัวคอลัมน์ไทย)
 *   A4      : แผนแบ่งหน้า (แถว/คอลัมน์) ให้ lib/box-studio-pdf ใช้วาด
 *   readSvgPaths : อ่าน SVG กลับเป็นพิกัด → เทียบสูตร (ตรวจไฟล์ ±0.1 มม.)
 *   สีเส้น/ชื่อชั้นเปลี่ยนได้ผ่าน LayerProfile (โปรไฟล์ร้านทำบล็อก)
 *   ใช้ที่: app/misc/box-studio/export-panel.tsx · lib/box-studio-pdf.ts · เทสต์ lib/__tests__/box-studio.test.ts
 */
import { polyBounds, round, type BoxDoc, type Generated, type Part, type PartCode, type PartRow, type Pt } from "@/lib/box-studio";

export type LayerProfile = { cutName: string; cutColor: string; creaseName: string; creaseColor: string; strokeWidth: number };
export const DEFAULT_LAYERS: LayerProfile = { cutName: "CUT", cutColor: "#cf392c", creaseName: "CREASE", creaseColor: "#1164bb", strokeWidth: 0.25 };

const n3 = (v: number) => { const r = round(v, 3); return Object.is(r, -0) ? "0" : String(r); };
const safeId = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_") || "LAYER";
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

export function pathD(pts: Pt[], ox = 0, oy = 0, close = true): string {
  return pts.map(([x, y], i) => `${i ? "L" : "M"}${n3(x + ox)} ${n3(y + oy)}`).join(" ") + (close ? " Z" : "");
}

export type Placed = { part: Part; copy: number; x: number; y: number };

/** วางชิ้นเรียงเป็นแถว (ชั้นวาง) ห่างกัน gap มม. ไม่ย่อสเกล */
export function layoutParts(parts: Part[], copies: (p: Part) => number, gap = 6, maxW = 1200): { placed: Placed[]; w: number; h: number } {
  const placed: Placed[] = [];
  let x = 0, y = 0, rowH = 0, w = 0;
  for (const part of parts) {
    const n = copies(part);
    for (let c = 0; c < n; c++) {
      if (x > 0 && x + part.w > maxW) { x = 0; y += rowH + gap; rowH = 0; }
      placed.push({ part, copy: c, x, y });
      x += part.w + gap; rowH = Math.max(rowH, part.h); w = Math.max(w, x - gap);
    }
  }
  return { placed, w, h: y + rowH };
}

/** SVG 1:1 ของชิ้นที่ให้ (วางเรียง) · margin = ขอบรอบกรอบชิ้น (ไม่รวมในมิติชิ้น) */
export function buildSvg(placed: Placed[], w: number, h: number, opts: { margin?: number; layers?: LayerProfile; title?: string } = {}): string {
  const m = opts.margin ?? 5;
  const L = opts.layers ?? DEFAULT_LAYERS;
  const W = round(w + 2 * m, 3), H = round(h + 2 * m, 3);
  const cut = placed.map((pl) => {
    const b = polyBounds(pl.part.outline), ox = pl.x - b.minX, oy = pl.y - b.minY;
    return [pathD(pl.part.outline, ox, oy), ...(pl.part.holes ?? []).map((h) => pathD(h, ox, oy)), ...(pl.part.lines ?? []).filter((l) => l.kind === "cut").map((l) => pathD([l.a, l.b], ox, oy, false))].join(" ");
  }).join(" ");
  const extra = (kind: "perf" | "half") => placed.flatMap((pl) => {
    const b = polyBounds(pl.part.outline);
    return (pl.part.lines ?? []).filter((l) => l.kind === kind).map((l) => pathD([l.a, l.b], pl.x - b.minX, pl.y - b.minY, false));
  }).join(" ");
  const perf = extra("perf"), half = extra("half");
  const creases = placed.flatMap((pl) => {
    const b = polyBounds(pl.part.outline);
    return pl.part.creases.map((c) => pathD([c.a, c.b], pl.x - b.minX, pl.y - b.minY, false));
  }).join(" ");
  return `<?xml version="1.0" encoding="UTF-8"?>\n`
    + `<svg xmlns="http://www.w3.org/2000/svg" width="${n3(W)}mm" height="${n3(H)}mm" viewBox="${n3(-m)} ${n3(-m)} ${n3(W)} ${n3(H)}">`
    + (opts.title ? `<title>${esc(opts.title)}</title>` : "")
    + `<g id="${safeId(L.cutName)}" fill="none" stroke="${L.cutColor}" stroke-width="${L.strokeWidth}"><path d="${cut}"/></g>`
    + (creases ? `<g id="${safeId(L.creaseName)}" fill="none" stroke="${L.creaseColor}" stroke-width="${L.strokeWidth}"><path d="${creases}"/></g>` : "")
    + (perf ? `<g id="PERF" fill="none" stroke="#c026d3" stroke-width="${L.strokeWidth}"><path d="${perf}"/></g>` : "")
    + (half ? `<g id="HALF" fill="none" stroke="#ea580c" stroke-width="${L.strokeWidth}"><path d="${half}"/></g>` : "")
    + `</svg>\n`;
}

export function partSvg(part: Part, layers?: LayerProfile): string {
  return buildSvg([{ part, copy: 0, x: 0, y: 0 }], part.w, part.h, { layers, title: part.en });
}

/** ชิ้นที่ตัดจากกระดาษ (แผ่นใสตัดแยก ไม่อยู่ในไฟล์มีดรวม) */
export const boardParts = (parts: Part[]) => parts.filter((p) => !p.material);

/** ทุกชิ้นกระดาษในไฟล์เดียว: prototype = อย่างละ 1 · production = ครบตามยอดผลิต */
export function sheetSvg(g: Generated, mode: "prototype" | "production", quantity: number, layers?: LayerProfile): string {
  const lay = layoutParts(boardParts(g.parts), (p) => (mode === "prototype" ? 1 : p.perSet * quantity));
  return buildSvg(lay.placed, lay.w, lay.h, { layers, title: mode === "prototype" ? "Prototype set" : `Production x${quantity}` });
}

export const fileSlug = (s: string) => (s.trim() || "box").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "-").slice(0, 60);

// ─── อ่าน SVG กลับ (ตรวจไฟล์) ───
/** คืนเส้นในแต่ละกลุ่ม (id → รายการเส้น ซึ่งแต่ละเส้น = จุด) จาก SVG ที่ buildSvg สร้าง */
export function readSvgPaths(svg: string): { width: number; height: number; viewBox: number[]; groups: Record<string, Pt[][]> } {
  const width = parseFloat(svg.match(/width="([\d.]+)mm"/)?.[1] ?? "NaN");
  const height = parseFloat(svg.match(/height="([\d.]+)mm"/)?.[1] ?? "NaN");
  const viewBox = (svg.match(/viewBox="([^"]+)"/)?.[1] ?? "").split(/\s+/).map(Number);
  const groups: Record<string, Pt[][]> = {};
  for (const gm of svg.matchAll(/<g id="([^"]+)"[^>]*>([\s\S]*?)<\/g>/g)) {
    const list: Pt[][] = [];
    for (const pm of gm[2].matchAll(/d="([^"]+)"/g)) {
      let cur: Pt[] | null = null;
      for (const tok of pm[1].matchAll(/([MLZ])\s*(?:(-?[\d.]+)\s+(-?[\d.]+))?/g)) {
        if (tok[1] === "M") { cur = [[+tok[2], +tok[3]]]; list.push(cur); }
        else if (tok[1] === "L" && cur) cur.push([+tok[2], +tok[3]]);
      }
    }
    groups[gm[1]] = list;
  }
  return { width, height, viewBox, groups };
}

/** ความคลาดเคลื่อนสูงสุด (มม.) ระหว่างจุดในไฟล์กับจุดตามสูตร (ลำดับเดียวกัน) */
export function maxDeviation(a: Pt[], b: Pt[]): number {
  if (a.length !== b.length) return Infinity;
  return a.reduce((m, p, i) => Math.max(m, Math.hypot(p[0] - b[i][0], p[1] - b[i][1])), 0);
}

// ─── CSV รายการตัด ───
export const CSV_COLUMNS = [
  { key: "code", header: "รหัสชิ้น" }, { key: "name", header: "ชื่อ" }, { key: "material", header: "วัสดุ" },
  { key: "thickness", header: "ความหนา (มม.)" }, { key: "w", header: "กว้าง (มม.)" }, { key: "h", header: "ยาว (มม.)" },
  { key: "flute", header: "แนวลอน" }, { key: "perSet", header: "จำนวนต่อชุด" }, { key: "total", header: "จำนวนรวม" }, { key: "note", header: "หมายเหตุ" },
] as const;

/** รหัสชิ้นในไฟล์ (CSV / หัวหน้า PDF) */
export const PART_FILE_CODE: Record<string, string> = { body: "BODY", rail: "RAIL", divider: "DIV", lid: "LID", drawer: "DRAWER", film: "FILM", divLong: "DIV-L", divCross: "DIV-X" };
export function cutListRows(doc: BoxDoc, rows: PartRow[]): Record<string, string | number>[] {
  return rows.map((r) => ({
    code: PART_FILE_CODE[r.code] ?? r.code,
    name: r.th, material: r.material?.th ?? doc.material, thickness: r.material?.thickness ?? doc.parameters.t, w: r.w, h: r.h, flute: r.flute,
    perSet: r.perSet, total: r.total, note: r.note,
  }));
}
export function cutListCsv(doc: BoxDoc, rows: PartRow[]): string {
  const q = (v: unknown) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const data = cutListRows(doc, rows);
  return "\uFEFF" + [CSV_COLUMNS.map((c) => q(c.header)).join(","), ...data.map((r) => CSV_COLUMNS.map((c) => q(r[c.key])).join(","))].join("\r\n") + "\r\n";
}

// ─── แบ่งหน้า A4 ───
export const A4 = { w: 210, h: 297, mx: 12, top: 14, bottom: 20 };
export const A4_CONTENT = { w: A4.w - 2 * A4.mx, h: A4.h - A4.top - A4.bottom };
export type Tile = { code: PartCode; copy: number; row: number; col: number; rows: number; cols: number; ox: number; oy: number };
/** แบ่งชิ้นเป็นหน้า A4 (แนวตั้ง) — ชิ้นละชุดหน้า · ox/oy = มุมซ้ายบนของช่วงชิ้นที่หน้านี้แสดง (มม. ในพิกัดชิ้น) */
export function a4Tiles(parts: Part[], pad = 4): Tile[] {
  const out: Tile[] = [];
  for (const part of parts) {
    const cols = Math.max(1, Math.ceil((part.w + 2 * pad) / A4_CONTENT.w));
    const rows = Math.max(1, Math.ceil((part.h + 2 * pad) / A4_CONTENT.h));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
      out.push({ code: part.code, copy: 0, row: r + 1, col: c + 1, rows, cols, ox: c * A4_CONTENT.w - pad, oy: r * A4_CONTENT.h - pad });
  }
  return out;
}
