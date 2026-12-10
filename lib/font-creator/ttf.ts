/**
 * สร้างไฟล์ฟอนต์ .ttf ในเบราว์เซอร์ (pure · ไม่พึ่งไลบรารี) — เส้นโค้ง TrueType (quadratic) จากเส้นที่เก็บไว้
 *   ตาราง: head hhea maxp OS/2 hmtx cmap(format 4) loca glyf name post
 *   + GSUB/GPOS/GDEF จัดสระ/วรรณยุกต์ไทย (lib/font-creator/thai-layout.ts · C4) — โปรแกรมที่ไม่อ่านตารางนี้ยังเห็นตำแหน่งตายตัว
 *   .otf (เส้น CFF) สร้างด้วย opentype.js ใน lib/font-creator/otf.ts
 */
import type { Contour, Pt } from "@/lib/vector-editor/trace";
import { METRICS, UPM } from "@/lib/font-creator/glyphs";
import { buildThaiTables } from "@/lib/font-creator/thai-layout";

export type FontGlyphInput = { ch: string; contours: Contour[]; advance: number };
export type FontMeta = { family: string; style?: string; weight?: number; version?: string; designer?: string };

type QPt = { x: number; y: number; on: boolean };

/** cubic → quadratic หลายช่วง (แบ่งครึ่งจนคลาดไม่เกิน tol หน่วย) */
function cubicToQuads(p0: Pt, p1: Pt, p2: Pt, p3: Pt, tol = 1, depth = 0): { c: Pt; p: Pt }[] {
  const c = { x: (3 * (p1.x + p2.x) - p0.x - p3.x) / 4, y: (3 * (p1.y + p2.y) - p0.y - p3.y) / 4 };
  // ค่าคลาดโดยประมาณ ∝ |p3 - 3p2 + 3p1 - p0|
  const ex = p3.x - 3 * p2.x + 3 * p1.x - p0.x, ey = p3.y - 3 * p2.y + 3 * p1.y - p0.y;
  const err = (Math.sqrt(3) / 36) * Math.hypot(ex, ey);
  if (err <= tol || depth >= 6) return [{ c, p: p3 }];
  const m = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const p01 = m(p0, p1), p12 = m(p1, p2), p23 = m(p2, p3), p012 = m(p01, p12), p123 = m(p12, p23), mid = m(p012, p123);
  return [...cubicToQuads(p0, p01, p012, mid, tol, depth + 1), ...cubicToQuads(mid, p123, p23, p3, tol, depth + 1)];
}

/** เส้นปิด → จุด TrueType (on/off curve) ปัดเป็นจำนวนเต็ม */
export function contourToQuadPoints(c: Contour): QPt[] {
  const pts: QPt[] = [{ x: c.start.x, y: c.start.y, on: true }];
  let cur: Pt = c.start;
  for (const g of c.segs) {
    if (g.t === "L") pts.push({ x: g.x, y: g.y, on: true });
    else if (g.t === "Q") pts.push({ x: g.x1, y: g.y1, on: false }, { x: g.x, y: g.y, on: true });
    else for (const q of cubicToQuads(cur, { x: g.x1, y: g.y1 }, { x: g.x2, y: g.y2 }, { x: g.x, y: g.y })) pts.push({ x: q.c.x, y: q.c.y, on: false }, { x: q.p.x, y: q.p.y, on: true });
    cur = { x: g.x, y: g.y };
  }
  // จุดสุดท้ายซ้ำจุดแรก (วงปิด) → ตัดทิ้ง
  const last = pts[pts.length - 1];
  if (pts.length > 1 && last.on && Math.round(last.x) === Math.round(pts[0].x) && Math.round(last.y) === Math.round(pts[0].y)) pts.pop();
  const r = pts.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y), on: p.on }));
  // ตัดจุด on ซ้ำติดกัน
  return r.filter((p, i) => i === 0 || !(p.on && r[i - 1].on && p.x === r[i - 1].x && p.y === r[i - 1].y));
}

class W {
  private b: number[] = [];
  u8(v: number) { this.b.push(v & 255); return this; }
  u16(v: number) { this.b.push((v >> 8) & 255, v & 255); return this; }
  i16(v: number) { return this.u16(v < 0 ? v + 65536 : v); }
  u32(v: number) { this.b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); return this; }
  tag(s: string) { for (let i = 0; i < 4; i++) this.u8(s.charCodeAt(i) || 32); return this; }
  bytes(a: ArrayLike<number>) { for (let i = 0; i < a.length; i++) this.b.push(a[i] & 255); return this; }
  pad4() { while (this.b.length % 4) this.b.push(0); return this; }
  get length() { return this.b.length; }
  out() { return Uint8Array.from(this.b); }
}

type GlyphRec = { bytes: Uint8Array; xMin: number; yMin: number; xMax: number; yMax: number; nPts: number; nCont: number; advance: number; lsb: number };

function encodeGlyph(contours: Contour[], advance: number): GlyphRec {
  const conts = contours.map(contourToQuadPoints).filter((c) => c.length >= 2);
  if (!conts.length) return { bytes: new Uint8Array(0), xMin: 0, yMin: 0, xMax: 0, yMax: 0, nPts: 0, nCont: 0, advance, lsb: 0 };
  const all = conts.flat();
  const xMin = Math.min(...all.map((p) => p.x)), xMax = Math.max(...all.map((p) => p.x));
  const yMin = Math.min(...all.map((p) => p.y)), yMax = Math.max(...all.map((p) => p.y));
  const w = new W();
  w.i16(conts.length).i16(xMin).i16(yMin).i16(xMax).i16(yMax);
  let end = -1;
  for (const c of conts) { end += c.length; w.u16(end); }
  w.u16(0); // ไม่มีคำสั่ง hinting
  // flags + พิกัด (ใช้แบบ 16 บิตทุกจุด — ง่ายและถูกต้อง)
  for (const p of all) w.u8(p.on ? 1 : 0);
  let px = 0, py = 0;
  for (const p of all) { w.i16(p.x - px); px = p.x; }
  for (const p of all) { w.i16(p.y - py); py = p.y; }
  w.pad4();
  return { bytes: w.out(), xMin, yMin, xMax, yMax, nPts: all.length, nCont: conts.length, advance, lsb: xMin };
}

function nameTable(meta: FontMeta): Uint8Array {
  const style = meta.style || "Regular";
  const full = `${meta.family} ${style}`.trim();
  const ps = full.replace(/[^A-Za-z0-9-]/g, "") || "CustomFont";
  const recs: [number, string][] = [
    [0, `Created with ERP Font Creator${meta.designer ? ` by ${meta.designer}` : ""}`],
    [1, meta.family], [2, style], [3, `${ps};${meta.version ?? "1.000"}`], [4, full],
    [5, `Version ${meta.version ?? "1.000"}`], [6, ps.slice(0, 63)],
  ];
  const enc = recs.map(([id, s]) => {
    const b: number[] = [];
    for (const ch of s) { const cp = ch.codePointAt(0)!; if (cp > 0xffff) { const v = cp - 0x10000; b.push(((0xd800 + (v >> 10)) >> 8) & 255, (0xd800 + (v >> 10)) & 255, ((0xdc00 + (v & 1023)) >> 8) & 255, (0xdc00 + (v & 1023)) & 255); } else b.push((cp >> 8) & 255, cp & 255); }
    return { id, b };
  });
  const w = new W();
  w.u16(0).u16(enc.length).u16(6 + enc.length * 12);
  let off = 0;
  for (const e of enc) { w.u16(3).u16(1).u16(0x409).u16(e.id).u16(e.b.length).u16(off); off += e.b.length; }
  for (const e of enc) w.bytes(e.b);
  return w.out();
}

/** cmap format 4 (platform 0/3 · BMP) */
function cmapTable(map: { code: number; gid: number }[]): Uint8Array {
  const sorted = [...map].sort((a, b) => a.code - b.code);
  type Segm = { start: number; end: number; gids: number[] };
  const segs: Segm[] = [];
  for (const m of sorted) {
    const s = segs[segs.length - 1];
    if (s && m.code === s.end + 1) { s.end = m.code; s.gids.push(m.gid); } else segs.push({ start: m.code, end: m.code, gids: [m.gid] });
  }
  segs.push({ start: 0xffff, end: 0xffff, gids: [0] });
  const n = segs.length;
  // ใช้ idRangeOffset → glyphIdArray (รองรับ gid ไม่ต่อเนื่อง)
  const glyphIds: number[] = [];
  const offsets: number[] = [];
  segs.forEach((s, i) => {
    if (s.start === 0xffff) { offsets.push(0); return; }
    offsets.push((n - i) * 2 + glyphIds.length * 2);
    glyphIds.push(...s.gids);
  });
  const sub = new W();
  const len = 16 + n * 8 + glyphIds.length * 2;
  let sr = 1, es = 0; while (sr * 2 <= n) { sr *= 2; es++; }
  sub.u16(4).u16(len).u16(0).u16(n * 2).u16(sr * 2).u16(es).u16(n * 2 - sr * 2);
  segs.forEach((s) => sub.u16(s.end));
  sub.u16(0);
  segs.forEach((s) => sub.u16(s.start));
  segs.forEach((s) => sub.i16(s.start === 0xffff ? 1 : 0));
  offsets.forEach((o) => sub.u16(o));
  glyphIds.forEach((g) => sub.u16(g));
  const subBytes = sub.out();
  const w = new W();
  w.u16(0).u16(2).u16(0).u16(3).u32(20).u16(3).u16(1).u32(20).bytes(subBytes);
  return w.out();
}

function checksum(b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < b.length; i += 4) sum = (sum + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0;
  return sum;
}

/** สร้าง .ttf — glyphs = ตัวที่มีเส้น (ใส่ .notdef + ช่องว่างให้เอง) */
export function buildTtf(meta: FontMeta, glyphs: FontGlyphInput[]): Uint8Array {
  const M = METRICS;
  const notdef: Contour[] = [
    { start: { x: 60, y: 0 }, segs: [{ t: "L", x: 60, y: 700 }, { t: "L", x: 440, y: 700 }, { t: "L", x: 440, y: 0 }, { t: "L", x: 60, y: 0 }] },
    { start: { x: 110, y: 50 }, segs: [{ t: "L", x: 390, y: 50 }, { t: "L", x: 390, y: 650 }, { t: "L", x: 110, y: 650 }, { t: "L", x: 110, y: 50 }] },
  ];
  const list: { code: number | null; rec: GlyphRec }[] = [
    { code: null, rec: encodeGlyph(notdef, 500) },
    { code: 32, rec: encodeGlyph([], M.spaceAdvance) },
    ...glyphs.filter((g) => g.ch !== " ").map((g) => ({ code: g.ch.codePointAt(0) ?? 0, rec: encodeGlyph(g.contours, Math.max(0, Math.round(g.advance))) })),
  ];
  // ตัวแปรสระ/วรรณยุกต์ไทย (ไม่มีรหัสตัวอักษร · ถูกเรียกผ่าน GSUB) ต่อท้าย
  const real = glyphs.filter((g) => g.ch !== " ");
  const thai = buildThaiTables(real.map((g, k) => ({ gid: k + 2, ch: g.ch, contours: g.contours, advance: g.advance })), list.length);
  for (const e of thai?.extras ?? []) list.push({ code: null, rec: encodeGlyph(e.contours, 0) });
  const recs = list.map((l) => l.rec);
  const nonEmpty = recs.filter((r) => r.nCont > 0);
  const xMin = Math.min(0, ...nonEmpty.map((r) => r.xMin)), yMin = Math.min(M.descender, ...nonEmpty.map((r) => r.yMin));
  const xMax = Math.max(...nonEmpty.map((r) => r.xMax), 500), yMax = Math.max(M.ascender, ...nonEmpty.map((r) => r.yMax));
  const advMax = Math.max(...recs.map((r) => r.advance));
  const weight = meta.weight ?? 400;

  // glyf + loca
  const glyf = new W(); const loca = new W();
  for (const r of recs) { loca.u32(glyf.length); glyf.bytes(r.bytes); }
  loca.u32(glyf.length);

  const head = new W();
  head.u32(0x00010000).u32(0x00010000).u32(0).u32(0x5f0f3cf5).u16(0b1001).u16(UPM)
    .u32(0).u32(0).u32(0).u32(0) // created / modified (ไม่สำคัญ)
    .i16(xMin).i16(yMin).i16(xMax).i16(yMax).u16(weight >= 700 ? 1 : 0).u16(8).i16(2).i16(1).i16(0);

  const hhea = new W();
  hhea.u32(0x00010000).i16(M.ascender).i16(M.descender).i16(90).u16(advMax)
    .i16(Math.min(0, ...nonEmpty.map((r) => r.lsb))).i16(Math.min(0, ...recs.map((r) => r.advance - r.xMax)))
    .i16(xMax).i16(1).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).u16(recs.length);

  const maxp = new W();
  maxp.u32(0x00010000).u16(recs.length).u16(Math.max(0, ...recs.map((r) => r.nPts))).u16(Math.max(0, ...recs.map((r) => r.nCont)))
    // maxCompositePoints/Contours · maxZones · twilight · storage · functionDefs · instructionDefs · stack · sizeOfInstructions · componentElements · componentDepth (ครบ 32 ไบต์ — ขาดไป 2 ไบต์ = โปรแกรมเข้มงวดอ่านเป็น 0 ตัว)
    .u16(0).u16(0).u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);

  const codes = list.filter((l) => l.code != null).map((l) => l.code as number);
  const hasThai = codes.some((c) => c >= 0x0e00 && c <= 0x0e7f);
  const avg = Math.round(recs.filter((r) => r.advance > 0).reduce((a, r) => a + r.advance, 0) / Math.max(1, recs.filter((r) => r.advance > 0).length));
  const os2 = new W();
  os2.u16(4).i16(avg).u16(weight).u16(5).u16(0)
    .i16(650).i16(600).i16(0).i16(75).i16(650).i16(600).i16(0).i16(350).i16(50).i16(250).i16(0)
    .bytes([2, 0, 5, 3, 0, 0, 0, 0, 0, 0]) // panose
    .u32(1).u32(0).u32(hasThai ? 1 << 24 : 0).u32(0) // ulUnicodeRange: Basic Latin + Thai (bit 24)
    .tag("ERPF").u16(weight >= 700 ? 0x20 : 0x40).u16(Math.min(...codes)).u16(Math.min(0xffff, Math.max(...codes)))
    .i16(M.ascender).i16(M.descender).i16(90).u16(Math.max(yMax, M.ascender)).u16(Math.max(-yMin, -M.descender))
    .u32(1 | (hasThai ? 1 << 16 : 0)).u32(0) // ulCodePageRange: Latin1 + Thai (874)
    .i16(M.xHeight).i16(M.capHeight).u16(0).u16(32).u16(0);

  const hmtx = new W();
  for (const r of recs) hmtx.u16(r.advance).i16(r.lsb);

  const cmap = cmapTable(list.flatMap((l, gid) => (l.code != null && l.code <= 0xffff ? [{ code: l.code, gid }] : [])));
  const post = new W();
  post.u32(0x00030000).u32(0).i16(-100).i16(50).u32(0).u32(0).u32(0).u32(0).u32(0);

  const tables: [string, Uint8Array][] = [
    ["OS/2", os2.out()], ["cmap", cmap], ["glyf", glyf.out()], ["head", head.out()], ["hhea", hhea.out()],
    ["hmtx", hmtx.out()], ["loca", loca.out()], ["maxp", maxp.out()], ["name", nameTable(meta)], ["post", post.out()],
  ];
  if (thai) tables.unshift(["GDEF", thai.GDEF], ["GPOS", thai.GPOS], ["GSUB", thai.GSUB]);
  return writeSfnt(0x00010000, tables);
}

/** เขียนไฟล์ sfnt จากรายการตาราง (เรียงตามชื่อ · checksum + head.checkSumAdjustment) */
function writeSfnt(version: number, tablesIn: [string, Uint8Array][]): Uint8Array {
  const tables = [...tablesIn].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const n = tables.length;
  let sr = 1, es = 0; while (sr * 2 <= n) { sr *= 2; es++; }
  const dir = new W();
  dir.u32(version).u16(n).u16(sr * 16).u16(es).u16(n * 16 - sr * 16);
  let off = 12 + n * 16;
  const body = new W();
  let headOffset = 0;
  for (const [tag, data] of tables) {
    if (tag === "head") { headOffset = off; data[8] = data[9] = data[10] = data[11] = 0; }
    dir.tag(tag).u32(checksum(data)).u32(off).u32(data.length);
    body.bytes(data).pad4();
    off += Math.ceil(data.length / 4) * 4;
  }
  const out = new Uint8Array(dir.length + body.length);
  out.set(dir.out(), 0); out.set(body.out(), dir.length);
  const adj = (0xb1b0afba - checksum(out)) >>> 0;
  out[headOffset + 8] = (adj >>> 24) & 255; out[headOffset + 9] = (adj >>> 16) & 255; out[headOffset + 10] = (adj >>> 8) & 255; out[headOffset + 11] = adj & 255;
  return out;
}

/** เติม/แทนตารางในไฟล์ฟอนต์ที่มีอยู่ (ใช้กับ .otf จาก opentype.js) */
export function addSfntTables(font: Uint8Array, add: [string, Uint8Array][]): Uint8Array {
  const dv = new DataView(font.buffer, font.byteOffset, font.byteLength);
  const version = dv.getUint32(0), n = dv.getUint16(4);
  const keep = new Set(add.map((a) => a[0]));
  const tables: [string, Uint8Array][] = [];
  for (let k = 0; k < n; k++) {
    const p = 12 + k * 16;
    const tag = String.fromCharCode(font[p], font[p + 1], font[p + 2], font[p + 3]);
    if (keep.has(tag)) continue;
    const off = dv.getUint32(p + 8), len = dv.getUint32(p + 12);
    tables.push([tag, font.slice(off, off + len)]);
  }
  return writeSfnt(version, [...tables, ...add]);
}

/** ชื่อไฟล์ปลอดภัย */
export const fontFileName = (family: string, style: string, ext: "ttf" | "otf") => `${(`${family}-${style}`).replace(/[^\p{L}\p{N}-]+/gu, "") || "font"}.${ext}`;
