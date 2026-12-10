/**
 * จัดตำแหน่งสระ/วรรณยุกต์ไทยในไฟล์ฟอนต์ (C4 · 2026-12-10) — pure · ใช้ทั้งตอนสร้าง TTF/OTF และกล่องตัวอย่างในหน้า
 *
 * ตัวแปร (GSUB · ฟีเจอร์ ccmp · แทนด้วยรูปที่ขยับแล้ว ตามตัวข้างหน้า):
 *   วรรณยุกต์ตัวต่ำ  .low     — วรรณยุกต์ที่ไม่มีสระบนรองรับ (ก่) ลดลงมาแทนที่สระบน
 *   หลบหางตัวสูง     .left    — สระบน/วรรณยุกต์บน ป ฝ ฟ ฬ ขยับซ้าย (ปิ ปิ่)
 *   ต่ำ + หลบ        .lowleft — วรรณยุกต์บนตัวสูงที่ไม่มีสระบน (ป่)
 *   สระล่างหลบหาง    .blow    — ุ ู ฺ ใต้ ฎ ฏ ญ ฐ ลดลงใต้หาง (ยังไม่มีแบบตัด "เชิง" ญ ฐ)
 *   ก่อนสระอำ        .ama     — วรรณยุกต์หน้า ำ คงสูง (น้ำ) กันชนวงสระอำ
 * ตำแหน่ง (GPOS):
 *   mark  — เครื่องหมายวางกลางเนื้อตัวพยัญชนะจริง (จุดยึดบน/ล่างของแต่ละตัว) ไม่ใช่ระยะตายตัว
 *   mkmk  — วรรณยุกต์บนสระบน วางกลางสระตัวนั้น
 * GDEF — บอกว่าตัวไหนเป็นเครื่องหมาย (โปรแกรมจัดเรียงต้องรู้)
 * โปรแกรมที่ไม่อ่าน GSUB/GPOS ยังเห็นตำแหน่งตายตัวแบบเดิม (เครื่องหมายกว้าง 0 วางซ้อนตัวก่อนหน้า)
 * ใช้ที่: lib/font-creator/ttf.ts · otf.ts (ผ่าน client buildFontFile) · glyph-panel (ตัวอย่าง 2 แบบ)
 */
import { METRICS } from "@/lib/font-creator/glyphs";
import { contourBounds, transformContours, type Contour } from "@/lib/vector-editor/trace";

export const TONES = "่้๊๋์";
export const ABOVE_VOWELS = "ัิีึื็ํ";
export const BELOW_VOWELS = "ฺุู";
export const TALL_BASES = "ปฝฟฬ";
export const DESC_BASES = "ฎฏญฐ";
export const SARA_AM = "ำ";
const MARKS = TONES + ABOVE_VOWELS + BELOW_VOWELS;
export const isThaiMark = (ch: string) => MARKS.includes(ch);

export type VariantKind = "low" | "left" | "lowleft" | "blow" | "ama";
export type LayoutGlyph = { gid: number; ch: string; contours: Contour[]; advance: number };
export type ExtraGlyph = { gid: number; name: string; of: string; kind: VariantKind; contours: Contour[] };
export type ThaiShifts = { low: number; left: number; blow: number };

/** ระยะขยับของแต่ละแบบ — คิดจากตัวที่มีจริงในฟอนต์ */
export function thaiShifts(glyphs: { ch: string; contours: Contour[]; advance: number }[]): ThaiShifts {
  const cons = glyphs.filter((g) => /[ก-ฮ]/.test(g.ch) && g.advance > 0);
  const avg = cons.length ? cons.reduce((a, g) => a + g.advance, 0) / cons.length : 560;
  const descMin = Math.min(...glyphs.filter((g) => DESC_BASES.includes(g.ch)).map((g) => contourBounds(g.contours)?.minY ?? 0), 0);
  return {
    low: METRICS.toneBase - METRICS.aboveBase,                       // 160 — ลงมาอยู่ระดับสระบน
    left: Math.round(avg * 0.22),
    blow: Math.min(0, Math.round(descMin - 30 - METRICS.belowTop)),   // หัวสระล่างอยู่ใต้หาง 30 หน่วย
  };
}
const shiftOf = (k: VariantKind, s: ThaiShifts): [number, number] =>
  k === "low" ? [0, -s.low] : k === "left" ? [-s.left, 0] : k === "lowleft" ? [-s.left, -s.low] : k === "blow" ? [0, s.blow] : [0, 0];
export const variantContours = (c: Contour[], k: VariantKind, s: ThaiShifts) => { const [dx, dy] = shiftOf(k, s); return dx || dy ? transformContours(c, 1, 1, dx, dy) : c; };
const glyphName = (ch: string, k: VariantKind) => `uni${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}.${k}`;

/* ───── กฎเลือกแบบ (ใช้ร่วม: ตัวสร้างตาราง GSUB เขียนกฎชุดเดียวกันนี้ · ตัวอย่างในหน้าเรียกตรง) ───── */
/** เครื่องหมายตำแหน่ง i ในกลุ่ม [ตัวพื้น, เครื่องหมาย…] (+ ตัวถัดไปหลังกลุ่ม) ควรใช้แบบไหน · null = แบบปกติ */
export function pickVariant(seq: string[], i: number, next: string | null, has: (ch: string) => boolean): VariantKind | null {
  const ch = seq[i], p1 = seq[i - 1] ?? "", p2 = seq[i - 2] ?? "";
  const tall = (c: string) => TALL_BASES.includes(c) && has(c);
  if (TONES.includes(ch)) {
    if (next === SARA_AM && has(SARA_AM)) return "ama";
    if (ABOVE_VOWELS.includes(p1)) return tall(p2) ? "left" : null;
    if (BELOW_VOWELS.includes(p1)) return tall(p2) ? "lowleft" : p2 && !isThaiMark(p2) ? "low" : null;
    if (tall(p1)) return "lowleft";
    if (p1 && !isThaiMark(p1)) return "low";
    return null;
  }
  if (ABOVE_VOWELS.includes(ch)) return tall(p1) ? "left" : null;
  if (BELOW_VOWELS.includes(ch)) return DESC_BASES.includes(p1) && has(p1) ? "blow" : null;
  return null;
}

/** ตัวอย่างในหน้า: กลุ่ม [ตัวพื้น, เครื่องหมาย…] → ชิ้นที่ขยับแล้ว (หน่วยฟอนต์ · ตัวพื้นที่ x 0) — ตรงกับที่ไฟล์ฟอนต์ทำ */
export function layoutCluster(seq: string[], get: (ch: string) => { contours: Contour[]; advance: number } | null, s?: ThaiShifts, next: string | null = null): { ch: string; kind: VariantKind | null; contours: Contour[] }[] {
  const has = (c: string) => !!get(c);
  const base = get(seq[0]);
  const sh = s ?? thaiShifts(seq.flatMap((ch) => { const g = get(ch); return g ? [{ ch, ...g }] : []; }));
  const bb = base ? contourBounds(base.contours) : null;
  const cx = bb ? (bb.minX + bb.maxX) / 2 : METRICS.sideBearing + 240;
  const out: { ch: string; kind: VariantKind | null; contours: Contour[] }[] = base ? [{ ch: seq[0], kind: null, contours: base.contours }] : [];
  let vowel: { dx: number; cx: number } | null = null;
  for (let i = 1; i < seq.length; i++) {
    const g = get(seq[i]);
    if (!g) continue;
    const kind = pickVariant(seq, i, i === seq.length - 1 ? next : seq[i + 1], has);
    const c = kind ? variantContours(g.contours, kind, sh) : g.contours;
    // GPOS: mkmk (วรรณยุกต์บนสระบน) ไม่งั้น mark (กลางตัวพื้น)
    const dx: number = TONES.includes(seq[i]) && vowel ? vowel.dx + vowel.cx - METRICS.markCenter : cx - METRICS.markCenter;
    if (ABOVE_VOWELS.includes(seq[i])) { const vb = contourBounds(g.contours); vowel = { dx, cx: vb ? (vb.minX + vb.maxX) / 2 : METRICS.markCenter }; }
    out.push({ ch: seq[i], kind, contours: transformContours(c, 1, 1, dx, 0) });
  }
  return out;
}

/* ───── ตัวเขียนตาราง (โครงสร้าง + offset 16 บิตนับจากต้นโครงสร้างที่เก็บ — ตรงกับสเปก OpenType ทุกตารางที่ใช้) ───── */
type F = { k: "u16" | "i16"; v: number } | { k: "tag"; v: string } | { k: "off"; v: F[] | null };
const u = (v: number): F => ({ k: "u16", v }), i = (v: number): F => ({ k: "i16", v: Math.round(v) }), off = (v: F[] | null): F => ({ k: "off", v }), tag = (v: string): F => ({ k: "tag", v });
function ser(s: F[]): number[] {
  const size = s.reduce((n, f) => n + (f.k === "tag" ? 4 : 2), 0);
  const head: number[] = [], kids: number[] = [];
  for (const f of s) {
    if (f.k === "tag") for (let j = 0; j < 4; j++) head.push(f.v.charCodeAt(j) || 32);
    else if (f.k === "off") {
      if (!f.v) { head.push(0, 0); continue; }
      const at = size + kids.length;
      if (at > 0xffff) throw new Error("ตารางจัดตำแหน่งใหญ่เกิน");
      head.push((at >> 8) & 255, at & 255); kids.push(...ser(f.v));
    } else { const v = f.v < 0 ? f.v + 65536 : f.v; head.push((v >> 8) & 255, v & 255); }
  }
  return [...head, ...kids];
}
const sortU = (a: number[]) => Array.from(new Set(a)).sort((x, y) => x - y);
const coverage = (gids: number[]): F[] => { const g = sortU(gids); return [u(1), u(g.length), ...g.map(u)]; };
const anchor = (x: number, y: number): F[] => [u(1), i(x), i(y)];
const lookup = (type: number, subs: F[][]): F[] => [u(type), u(0), u(subs.length), ...subs.map(off)];
const single = (pairs: [number, number][]): F[] => { const p = [...pairs].sort((a, b) => a[0] - b[0]); return [u(2), off(coverage(p.map((x) => x[0]))), u(p.length), ...p.map((x) => u(x[1]))]; };
const chain = (back: number[][], input: number[], ahead: number[][], lookupIndex: number): F[] =>
  [u(3), u(back.length), ...back.map((b) => off(coverage(b))), u(1), off(coverage(input)), u(ahead.length), ...ahead.map((a) => off(coverage(a))), u(1), u(0), u(lookupIndex)];
function layoutTable(features: { tag: string; lookups: number[] }[], lookups: F[][]): Uint8Array {
  const langSys: F[] = [u(0), u(0xffff), u(features.length), ...features.map((_, k) => u(k))];
  const script = (): F[] => [off(langSys), u(0)];
  const scriptList: F[] = [u(2), tag("DFLT"), off(script()), tag("thai"), off(script())];
  const featureList: F[] = [u(features.length), ...features.flatMap((f) => [tag(f.tag), off([u(0), u(f.lookups.length), ...f.lookups.map(u)])])];
  const lookupList: F[] = [u(lookups.length), ...lookups.map(off)];
  return Uint8Array.from(ser([u(1), u(0), off(scriptList), off(featureList), off(lookupList)]));
}

export type ThaiTables = { extras: ExtraGlyph[]; GSUB: Uint8Array; GPOS: Uint8Array; GDEF: Uint8Array; shifts: ThaiShifts };

/**
 * สร้างตัวแปร + ตาราง GSUB/GPOS/GDEF · glyphs = ทุกตัวในฟอนต์ (gid จริง) · nextGid = gid ถัดไปสำหรับตัวแปร
 * ไม่มีเครื่องหมายไทยเลย = null (ไม่ใส่ตาราง)
 */
export function buildThaiTables(glyphs: LayoutGlyph[], nextGid: number): ThaiTables | null {
  const by = new Map(glyphs.filter((g) => g.ch).map((g) => [g.ch, g]));
  const pick = (chars: string) => Array.from(chars).filter((c) => by.has(c));
  const tones = pick(TONES), aboveV = pick(ABOVE_VOWELS), below = pick(BELOW_VOWELS), tall = pick(TALL_BASES), desc = pick(DESC_BASES);
  if (!tones.length && !aboveV.length && !below.length) return null;
  const sh = thaiShifts(glyphs);
  const hasAm = by.has(SARA_AM);
  const extras: ExtraGlyph[] = [];
  const vmap = new Map<string, number>();   // "ch|kind" → gid
  const add = (ch: string, kind: VariantKind) => {
    const g = by.get(ch)!; const gid = nextGid + extras.length;
    extras.push({ gid, name: glyphName(ch, kind), of: ch, kind, contours: variantContours(g.contours, kind, sh) });
    vmap.set(`${ch}|${kind}`, gid);
  };
  for (const t of tones) { add(t, "low"); if (tall.length) { add(t, "left"); add(t, "lowleft"); } if (hasAm) add(t, "ama"); }
  if (tall.length) for (const v of aboveV) add(v, "left");
  if (desc.length) for (const b of below) add(b, "blow");
  const G = (c: string) => by.get(c)!.gid;
  const V = (c: string, k: VariantKind) => vmap.get(`${c}|${k}`)!;
  const gids = (cs: string[]) => cs.map(G);
  const markChars = new Set(MARKS);
  const bases = glyphs.filter((g) => g.ch && !markChars.has(g.ch) && g.ch !== " " && g.contours.length);
  const baseNonTall = bases.filter((g) => !TALL_BASES.includes(g.ch)).map((g) => g.gid);

  // ── GSUB ──
  const singles: { name: string; pairs: [number, number][] }[] = [];
  const S = (name: string, pairs: [number, number][]) => { if (!pairs.length) return -1; singles.push({ name, pairs }); return singles.length - 1; };
  const sLow = S("low", tones.map((t) => [G(t), V(t, "low")]));
  const sLeft = tall.length ? S("left", [...tones, ...aboveV].map((c) => [G(c), V(c, "left")])) : -1;
  const sLowLeft = tall.length ? S("lowleft", tones.map((t) => [G(t), V(t, "lowleft")])) : -1;
  const sBlow = desc.length ? S("blow", below.map((b) => [G(b), V(b, "blow")])) : -1;
  const sAma = hasAm ? S("ama", tones.map((t) => [G(t), V(t, "ama")])) : -1;
  type Ch = { back: number[][]; input: number[]; ahead: number[][]; single: number };
  const chains: Ch[] = [];
  const C = (c: Ch) => { if (c.single >= 0 && c.input.length && c.back.every((b) => b.length) && c.ahead.every((a) => a.length)) chains.push(c); };
  // ลำดับสำคัญ (ทำทีละกฎทั้งบรรทัด ตามลำดับนี้) — ตรงกับ pickVariant
  C({ back: [], input: gids(tones), ahead: [[hasAm ? G(SARA_AM) : -1].filter((x) => x >= 0)], single: sAma });
  C({ back: [gids(aboveV), gids(tall)], input: gids(tones), ahead: [], single: sLeft });
  C({ back: [gids(below), gids(tall)], input: gids(tones), ahead: [], single: sLowLeft });
  C({ back: [gids(tall)], input: gids(tones), ahead: [], single: sLowLeft });
  C({ back: [gids(tall)], input: gids(aboveV), ahead: [], single: sLeft });
  C({ back: [baseNonTall], input: gids(tones), ahead: [], single: sLow });
  C({ back: [gids(below), baseNonTall], input: gids(tones), ahead: [], single: sLow });
  C({ back: [gids(desc)], input: gids(below), ahead: [], single: sBlow });
  const nChain = chains.length;
  const gsubLookups: F[][] = [
    ...chains.map((c) => lookup(6, [chain(c.back, c.input, c.ahead, nChain + c.single)])),
    ...singles.map((s) => lookup(1, [single(s.pairs)])),
  ];
  const GSUB = layoutTable([{ tag: "ccmp", lookups: chains.map((_, k) => k) }], gsubLookups);

  // ── GPOS ──
  const markOf = (c: string) => [G(c), ...extras.filter((e) => e.of === c).map((e) => e.gid)];
  const topMarks = [...tones, ...aboveV].flatMap(markOf), botMarks = below.flatMap(markOf);
  const markRecs = [...topMarks.map((g) => ({ g, cls: 0, y: METRICS.aboveBase })), ...botMarks.map((g) => ({ g, cls: 1, y: 0 }))].sort((a, b) => a.g - b.g);
  const baseRecs = bases.map((b) => { const bb = contourBounds(b.contours)!; return { g: b.gid, cx: (bb.minX + bb.maxX) / 2 }; }).sort((a, b) => a.g - b.g);
  const markBase: F[] = [u(1), off(coverage(markRecs.map((m) => m.g))), off(coverage(baseRecs.map((b) => b.g))), u(2),
    off([u(markRecs.length), ...markRecs.flatMap((m) => [u(m.cls), off(anchor(METRICS.markCenter, m.y))])]),
    off([u(baseRecs.length), ...baseRecs.flatMap((b) => [off(anchor(b.cx, METRICS.aboveBase)), off(anchor(b.cx, 0))])])];
  const lookupsPos: F[][] = [lookup(4, [markBase])];
  const features = [{ tag: "mark", lookups: [0] }];
  if (tones.length && aboveV.length) {
    const m1 = tones.flatMap(markOf).sort((a, b) => a - b);
    // จุดยึดของสระแบบหลบซ้าย = จุดเดิม (วรรณยุกต์แบบหลบซ้ายขยับในรูปของตัวเองแล้ว)
    const m2 = aboveV.flatMap((v) => markOf(v).map((g) => ({ g, cx: (() => { const bb = contourBounds(by.get(v)!.contours); return bb ? (bb.minX + bb.maxX) / 2 : METRICS.markCenter; })() }))).sort((a, b) => a.g - b.g);
    const markMark: F[] = [u(1), off(coverage(m1)), off(coverage(m2.map((m) => m.g))), u(1),
      off([u(m1.length), ...m1.flatMap(() => [u(0), off(anchor(METRICS.markCenter, METRICS.toneBase))])]),
      off([u(m2.length), ...m2.flatMap((m) => [off(anchor(m.cx, METRICS.toneBase))])])];
    lookupsPos.push(lookup(6, [markMark]));
    features.push({ tag: "mkmk", lookups: [1] });
  }
  const GPOS = layoutTable(features, lookupsPos);

  // ── GDEF: 1 = ตัวพื้น · 3 = เครื่องหมาย ──
  const cls = new Map<number, number>();
  for (const g of glyphs) cls.set(g.gid, markChars.has(g.ch) ? 3 : 1);
  for (const e of extras) cls.set(e.gid, 3);
  const ranges: [number, number, number][] = [];
  for (const g of sortU([...cls.keys()])) {
    const c = cls.get(g)!; const r = ranges[ranges.length - 1];
    if (r && r[1] === g - 1 && r[2] === c) r[1] = g; else ranges.push([g, g, c]);
  }
  const GDEF = Uint8Array.from(ser([u(1), u(0), off([u(2), u(ranges.length), ...ranges.flatMap((r) => [u(r[0]), u(r[1]), u(r[2])])]), u(0), u(0), u(0)]));
  return { extras, GSUB, GPOS, GDEF, shifts: sh };
}

/* ───── แถบทดสอบพิมพ์ในหน้า: ข้อความ → ชิ้นที่วางแล้ว (กฎเดียวกับไฟล์ฟอนต์) ───── */
export type LaidPiece = { ch: string; x: number; contours: Contour[] | null; mark: boolean; kind: VariantKind | null };
/** get = ตัวที่มีเส้น (null = ยังไม่มี → วางกรอบประ) · คืนชิ้น + ความกว้างรวม */
export function layoutText(text: string, get: (ch: string) => { contours: Contour[]; advance: number } | null, opts: { space: number; missingAdvance: number; shifts: ThaiShifts }): { pieces: LaidPiece[]; width: number } {
  const chars = Array.from(text);
  const pieces: LaidPiece[] = [];
  let x = 0;
  for (let i = 0; i < chars.length;) {
    const ch = chars[i];
    if (ch === " ") { x += opts.space; i++; continue; }
    let j = i + 1;
    while (j < chars.length && isThaiMark(chars[j])) j++;
    const seq = chars.slice(i, j);
    const base = isThaiMark(ch) ? null : get(ch);
    const laid = layoutCluster(isThaiMark(ch) ? [" ", ...seq] : seq, (c) => (c === " " ? null : get(c)), opts.shifts, chars[j] ?? null);
    const at = new Map(laid.map((p) => [p.ch, p]));
    seq.forEach((c, k) => {
      const p = k === 0 && !isThaiMark(c) ? (base ? laid[0] : undefined) : at.get(c);
      pieces.push({ ch: c, x, contours: p?.contours ?? null, mark: isThaiMark(c), kind: p?.kind ?? null });
    });
    x += isThaiMark(ch) ? 0 : base ? base.advance : opts.missingAdvance;
    i = j;
  }
  return { pieces, width: x };
}

/** ข้อความตัวอย่าง 2 แบบสำหรับตัวที่เลือก (ไม่มีสระบน / มีสระบน) · null = ตัวนี้ไม่เกี่ยวกับการจัดเครื่องหมาย */
export function markSamples(ch: string): { plain: string; upper: string } | null {
  if (TONES.includes(ch)) return { plain: `ก${ch} ป${ch} ก${"ุ"}${ch} น${ch}ำ`, upper: `กิ${ch} ปี${ch} กั${ch}` };
  if (ABOVE_VOWELS.includes(ch)) return { plain: `ก${ch} ป${ch} ฟ${ch}`, upper: `ก${ch}่ ป${ch}้ ฟ${ch}๊` };
  if (BELOW_VOWELS.includes(ch)) return { plain: `ก${ch} ฎ${ch} ญ${ch}`, upper: `ก${ch}่ ป${ch}้ ฐ${ch}่` };
  if (/[ก-ฮ]/.test(ch)) return { plain: `${ch}่ ${ch}้ ${ch}ุ ${ch}้ำ`, upper: `${ch}ิ่ ${ch}ี้ ${ch}ั๊ ${ch}ึ๋` };
  return null;
}
