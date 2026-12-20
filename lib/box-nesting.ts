/**
 * 📦 Box Studio — จัดชิ้นลงแผ่นกระดาษ (รอบ 4 · เจ้าของเลือก 2026-12-20: แบบ A ทรงชิ้นจริง + ข้อเสนอ 1 ตามลอน · 2 เทียบทุกขนาดแผ่น)
 *
 *   ไม่มีตัววางชิ้นของตัวเอง — ใช้ของกลางตัวเดียวกับหน้าวางผ้า:
 *     lib/pattern-nest (nestShapes · วางตามทรงจริง) + lib/fabric-nest (nestPanels · วางทีละแผ่น นับแผ่นซ้ำ)
 *     คำนวณใน Web Worker เดิม components/pattern-sheet/nest.worker.ts (ส่ง { items, opts, panel: { sheetLen } })
 *   ชิ้นที่มีวัสดุของตัวเอง (part.material เช่น แผ่นใสหน้าต่าง) ไม่จัดลงแผ่นกระดาษ (boardParts ของกลาง) · รูในชิ้น (part.holes) ตัดด้วยบล็อก → นับในเส้นตัด/ไฟล์
 *   ไฟล์นี้แค่ "แปลง" ชิ้นกล่อง (Generated.parts จาก lib/box-studio) ↔ ตัววาง → ใช้ได้กับทุกแบบในคลัง เพราะอ่านแค่ outline/creases/perSet
 *
 *   หน่วย: Box Studio เก็บ มม. · ตัววางของกลางทำงานละเอียดพอดีเมื่อหน่วยเป็น ซม. (ตาราง ~0.25 ซม.) → หาร NEST_SCALE ตอนส่ง แล้วคูณกลับ
 *   วิธีวาง: planDie = บล็อกเดียว (ผังชุดเต็มผังเดียวใช้ซ้ำทุกแผ่น · ค่าเริ่ม เพราะทำบล็อกอันเดียว) · planMixed = ผสมคุ้มสุด (แต่ละแผ่นไม่เหมือนกัน)
 *   การหมุน: "grain" = ตามลอน หมุนแค่ 0°/180° (ลอนทุกชิ้นไปทางเดียวกัน = แกน X ของแบบคลี่ขนานกับด้านกว้างแผ่น) · "free" = หมุนทุก 90°
 *   ระยะ: margin = ขอบกันชนรอบแผ่น (มือจับ/กันเครื่อง) · gap = เว้นระหว่างชิ้น
 *
 *   ใช้ที่: app/misc/box-studio/nesting-panel.tsx · lib/box-nesting-pdf.ts · เทสต์ lib/__tests__/box-nesting.test.ts
 */
import { round, type Generated, type Part, type PartCode, type Pt } from "@/lib/box-studio";
import { nestShapes, type NestItem, type NestPlace, type NestResult } from "@/lib/pattern-nest";
import { nestPanels, type NestPanelsResult } from "@/lib/fabric-nest";
import { boardParts } from "@/lib/box-studio-export";

export const NEST_SCALE = 10;

export type NestRotMode = "grain" | "free";
export type SheetSize = { id: string; th: string; en: string; w: number; h: number; source: "preset" | "rate" | "custom" };

/** ขนาดแผ่นที่ใช้บ่อย (มม. กว้าง × ยาว) — เพิ่มเองได้ที่ตารางราคา (แถวกระดาษ) หรือช่อง "เพิ่มขนาดเอง" */
export const SHEET_PRESETS: SheetSize[] = [
  { id: "p-1000x1200", th: "1000 × 1200 มม.", en: "1000 × 1200 mm", w: 1000, h: 1200, source: "preset" },
  { id: "p-1200x2400", th: "1200 × 2400 มม.", en: "1200 × 2400 mm", w: 1200, h: 2400, source: "preset" },
  { id: "p-31x43", th: "31 × 43 นิ้ว (787 × 1092)", en: '31 × 43" (787 × 1092)', w: 787, h: 1092, source: "preset" },
  { id: "p-25x36", th: "25 × 36 นิ้ว (635 × 914)", en: '25 × 36" (635 × 914)', w: 635, h: 914, source: "preset" },
  { id: "p-24x35", th: "24 × 35 นิ้ว (610 × 889)", en: '24 × 35" (610 × 889)', w: 610, h: 889, source: "preset" },
];

export type BoxNestOpts = { sheetW: number; sheetH: number; margin: number; gap: number; rot: NestRotMode; sets: number };
export const DEFAULT_NEST_OPTS: Omit<BoxNestOpts, "sheetW" | "sheetH" | "sets"> = { margin: 10, gap: 5, rot: "grain" };

/** ตรวจค่าก่อนวาง — คืนข้อความที่ต้องแก้ (ว่าง = วางได้) */
export function nestOptIssues(o: BoxNestOpts): { th: string; en: string }[] {
  const out: { th: string; en: string }[] = [];
  if (!(o.sheetW >= 50 && o.sheetH >= 50)) out.push({ th: "ขนาดแผ่นต้องไม่ต่ำกว่า 50 มม.", en: "Sheet must be at least 50 mm" });
  if (o.sheetW > 5000 || o.sheetH > 5000) out.push({ th: "ขนาดแผ่นต้องไม่เกิน 5000 มม.", en: "Sheet must be at most 5000 mm" });
  if (!(o.margin >= 0) || o.margin * 2 >= Math.min(o.sheetW, o.sheetH)) out.push({ th: "ขอบกันชนกว้างเกินแผ่น", en: "Margin is too wide for the sheet" });
  if (!(o.gap >= 0 && o.gap <= 100)) out.push({ th: "ระยะห่างระหว่างชิ้นต้องอยู่ระหว่าง 0–100 มม.", en: "Gap must be 0–100 mm" });
  if (!(Number.isInteger(o.sets) && o.sets >= 1 && o.sets <= 1_000_000)) out.push({ th: "ยอดผลิตต้องเป็นจำนวนเต็ม 1 ขึ้นไป", en: "Quantity must be a whole number ≥ 1" });
  return out;
}

/** คำขอที่ส่งให้ worker ของกลาง (nest.worker.ts · โหมดแผ่น) */
export type NestRequest = { items: NestItem[]; opts: { width: number; gap: number }; panel: { sheetLen: number } };
export function nestRequest(g: Pick<Generated, "parts">, o: BoxNestOpts): NestRequest {
  const k = NEST_SCALE;
  const items: NestItem[] = boardParts(g.parts).filter((p) => p.outline.length >= 3 && p.perSet > 0).map((p) => ({
    key: p.code, label: p.code,
    outline: p.outline.map(([x, y]) => [x / k, y / k] as [number, number]),
    qty: p.perSet * o.sets,
    rot: o.rot === "grain" ? "grain" : "free",
  }));
  return { items, opts: { width: (o.sheetW - 2 * o.margin) / k, gap: o.gap / k }, panel: { sheetLen: (o.sheetH - 2 * o.margin) / k } };
}

// ─── ความยาวเส้น ───
const dist = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export function perimeter(pts: Pt[]): number { let s = 0; for (let i = 0; i < pts.length; i++) s += dist(pts[i], pts[(i + 1) % pts.length]); return s; }
export const area = (P: Pt[]) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return Math.abs(a) / 2; };
export function partLines(part: Part): { cut: number; crease: number } {
  return { cut: perimeter(part.outline) + (part.holes ?? []).reduce((s, h) => s + perimeter(h), 0), crease: part.creases.reduce((s, c) => s + dist(c.a, c.b), 0) };
}
/** ความยาวเส้นตัด/พับ ต่อ 1 ชุด (มม.) — ใช้คิดบล็อกแบบ "1 ชุด" และในใบสรุปส่งร้าน */
export function setLines(g: Generated): { cut: number; crease: number } {
  return boardParts(g.parts).reduce((s, p) => { const l = partLines(p); return { cut: s.cut + l.cut * p.perSet, crease: s.crease + l.crease * p.perSet }; }, { cut: 0, crease: 0 });
}

// ─── แปลงผลวางกลับเป็นชิ้นบนแผ่น (มม. · รวมขอบกันชนแล้ว) ───
export type PlacedPiece = { code: PartCode; outline: Pt[]; holes: Pt[][]; creases: [Pt, Pt][]; rot: number };
export type SheetPattern = {
  count: number;              // จำนวนแผ่นที่วางแบบนี้
  pieces: PlacedPiece[];
  setsFull: number;           // ได้ครบกี่ชุดในแผ่นนี้ (นับชิ้นที่ครบชุด)
  efficiency: number;         // % ใช้กระดาษ (พื้นที่ชิ้น ÷ พื้นที่ทั้งแผ่น)
  cut: number; crease: number; // ความยาวเส้นในแผ่นนี้ (มม.) — ใช้คิดบล็อกแบบ "ทั้งแผ่นตามผัง"
};
/** die = บล็อกเดียว: ผังชุดเต็มผังเดียวใช้ซ้ำทุกแผ่น (ทำบล็อกอันเดียว · ค่าเริ่ม) · mixed = ผสมคุ้มสุด แต่ละแผ่นวางไม่เหมือนกัน (ตัดดิจิทัล/ไม่ใช้บล็อก) */
export type NestMode = "die" | "mixed";
export type BoxNestSummary = {
  mode: NestMode;
  /** บล็อกเดียว: ชุดเดียวใหญ่กว่าแผ่น → เปลี่ยนไปวางแบบผสมให้เอง */
  fellBack?: boolean;
  /** เทียบขนาดแผ่น (ไม่วางแบบผสมแทน): ชุดเดียวใหญ่กว่าแผ่นนี้ */
  tooBig?: boolean;
  ok: boolean;
  approx: boolean;            // คำนวณครบทุกแผ่นไม่ทัน → แผ่นท้ายประมาณจากพื้นที่
  failed: PartCode[];         // ชิ้นที่ใหญ่เกินแผ่น
  sheets: number;             // แผ่นที่ต้องใช้ตามยอด (ยังไม่รวมเผื่อเสีย)
  setsPerSheet: number;       // เฉลี่ยชุดต่อแผ่น = ยอด ÷ แผ่น
  bestSetsPerSheet: number;   // แผ่นแบบหลัก (แบบแรก) ได้ครบกี่ชุด
  efficiency: number;         // % ใช้กระดาษรวมทั้งงาน
  patterns: SheetPattern[];
};

function orientPts(P: Pt[], rot: number, flip: boolean): { pts: Pt[]; mx: number; my: number } {
  const c = Math.round(Math.cos((rot * Math.PI) / 180)), s = Math.round(Math.sin((rot * Math.PI) / 180));
  const Q = P.map(([x, y]): Pt => { const fx = flip ? -x : x; return [fx * c - y * s, fx * s + y * c]; });
  return { pts: Q, mx: Math.min(...Q.map((q) => q[0])), my: Math.min(...Q.map((q) => q[1])) };
}

/** ชิ้นที่วางแล้ว (หน่วยตัววาง) → ชิ้นบนแผ่น มม. พร้อมรอยพับที่หมุนตาม */
export function placePiece(part: Part, pl: NestPlace, margin: number): PlacedPiece {
  const k = NEST_SCALE;
  const o = orientPts(part.outline.map(([x, y]) => [x / k, y / k] as Pt), pl.rot, pl.flip);
  const tx = (p: Pt): Pt => [round((p[0] - o.mx + pl.x) * k + margin, 3), round((p[1] - o.my + pl.y) * k + margin, 3)];
  const turn = (pts: Pt[]) => orientPts(pts.map(([x, y]) => [x / k, y / k] as Pt), pl.rot, pl.flip).pts.map(tx);
  const creases = part.creases.map((c): [Pt, Pt] => { const q = turn([c.a, c.b]); return [q[0], q[1]]; });
  return { code: part.code, outline: o.pts.map(tx), holes: (part.holes ?? []).map(turn), creases, rot: pl.rot };
}

export function summarizeNest(g: Pick<Generated, "parts">, o: BoxNestOpts, r: NestPanelsResult, mode: NestMode = "mixed"): BoxNestSummary {
  const byCode = new Map(g.parts.map((p) => [p.code, p]));
  const sheetArea = o.sheetW * o.sheetH;
  let usedArea = 0;
  const patterns: SheetPattern[] = r.sheets.map((sh) => {
    const pieces = sh.places.map((pl) => { const part = byCode.get(pl.key as PartCode)!; return placePiece(part, pl, o.margin); });
    const counts = new Map<PartCode, number>();
    for (const p of pieces) counts.set(p.code, (counts.get(p.code) ?? 0) + 1);
    let setsFull = Infinity;
    for (const p of boardParts(g.parts)) if (p.perSet > 0) setsFull = Math.min(setsFull, Math.floor((counts.get(p.code) ?? 0) / p.perSet));
    const a = pieces.reduce((s, p) => s + area(p.outline) - p.holes.reduce((t, h) => t + area(h), 0), 0);
    usedArea += a * sh.count;
    const lines = pieces.reduce((s, p) => { const l = partLines(byCode.get(p.code)!); return { cut: s.cut + l.cut, crease: s.crease + l.crease }; }, { cut: 0, crease: 0 });
    return { count: sh.count, pieces, setsFull: setsFull === Infinity ? 0 : setsFull, efficiency: round((a / sheetArea) * 100, 1), cut: round(lines.cut, 1), crease: round(lines.crease, 1) };
  });
  const sheets = r.total_sheets;
  return {
    mode, ok: r.ok, approx: r.approx, failed: r.failed as PartCode[], sheets,
    setsPerSheet: sheets > 0 ? round(o.sets / sheets, 2) : 0,
    bestSetsPerSheet: patterns[0]?.setsFull ?? 0,
    efficiency: sheets > 0 ? round((usedArea / (sheets * sheetArea)) * 100, 1) : 0,
    patterns,
  };
}

/** ความละเอียดตารางของตัววาง (ซม.) — แผ่นใหญ่ใช้ช่องหยาบขึ้นนิดหน่อยให้คิดเร็ว (ช่องที่ชิ้นแตะ = เต็ม → ไม่มีทางทับกันจริง) */
export const nestRes = (o: Pick<BoxNestOpts, "sheetW" | "sheetH">) => Math.max(0.25, Math.min(0.5, Math.round((Math.max(o.sheetW, o.sheetH) / 4800) * 4) / 4 || 0.25));

/** ชุดเต็ม 1 ชุดมีพื้นที่เท่าไร (มม.²) */
const setArea = (parts: Part[]) => boardParts(parts).reduce((s, p) => s + area(p.outline) * p.perSet, 0);

/**
 * บล็อกเดียว (ค่าเริ่ม): หาจำนวนชุดเต็มมากที่สุดที่วางลงแผ่นเดียวได้ (ค้นแบบแบ่งครึ่ง) → ผังนี้ใช้ซ้ำทุกแผ่น = แผ่น = ยอด ÷ ชุดต่อแผ่น (ปัดขึ้น)
 * ชุดเดียวใหญ่กว่าแผ่น → วางแบบผสมให้ (fellBack) · onStep = บอกความคืบหน้า · stop() คืน true = หยุด
 */
export function planDie(g: Pick<Generated, "parts">, o: BoxNestOpts, onStep?: (n: number) => void, stop?: () => boolean, fallback = true): BoxNestSummary {
  const req = nestRequest(g, { ...o, sets: 1 });
  const usable = (o.sheetW - 2 * o.margin) * (o.sheetH - 2 * o.margin);
  const res = nestRes(o);
  const tryN = (n: number): NestResult | null => {
    const items = req.items.map((it) => ({ ...it, qty: it.qty * n }));
    const total = items.reduce((s, it) => s + it.qty, 0);
    const r = nestShapes(items, { width: req.opts.width, gap: req.opts.gap, maxLength: req.panel.sheetLen, res }, undefined, stop);
    onStep?.(n);
    return !r.stopped && r.failed.length === 0 && r.places.length === total ? r : null;
  };
  const sa = setArea(g.parts);
  let lo = 0, best: NestResult | null = null;
  let hi = Math.max(1, Math.floor(usable / Math.max(1, sa))) + 1;   // พื้นที่ล้วน ๆ = เพดาน (วางจริงได้ไม่เกินนี้)
  // เดาเริ่มที่ ~75% ของเพดาน แล้วแบ่งครึ่ง
  const guess = Math.max(1, Math.floor((hi - 1) * 0.75));
  const first = tryN(guess);
  if (first) { lo = guess; best = first; } else hi = guess;
  while (hi - lo > 1 && !stop?.()) {
    const mid = Math.floor((lo + hi) / 2);
    const r = tryN(mid);
    if (r) { lo = mid; best = r; } else hi = mid;
  }
  if (!best || lo < 1) {
    if (fallback) return { ...planMixed(g, o, stop), fellBack: true };
    return { ...summarizeNest(g, o, { ok: false, sheets: [], total_sheets: 0, approx: false, failed: [] }, "die"), tooBig: true };
  }
  const sheets = Math.ceil(o.sets / lo);
  const s = summarizeNest(g, o, { ok: true, sheets: [{ places: best.places, count: sheets }], total_sheets: sheets, approx: false, failed: [] }, "die");
  return { ...s, setsPerSheet: lo, bestSetsPerSheet: lo };
}

/** ผสมคุ้มสุด: วางทีละแผ่นด้วยตัววางของกลาง (แต่ละแผ่นอาจไม่เหมือนกัน → ใช้กับเครื่องตัดดิจิทัล/ตัดมือ ไม่ใช่บล็อกเดียว) */
export function planMixed(g: Pick<Generated, "parts">, o: BoxNestOpts, stop?: () => boolean): BoxNestSummary {
  const req = nestRequest(g, o);
  if (stop?.()) return summarizeNest(g, o, { ok: false, sheets: [], total_sheets: 0, approx: false, failed: [] }, "mixed");
  return summarizeNest(g, o, nestPanels(req.items, req.opts.width, req.panel.sheetLen, req.opts.gap), "mixed");
}

// ─── ส่งออกผังแผ่น ───
export type SheetLayers = { cutName: string; creaseName: string; sheetName: string };
export const DEFAULT_SHEET_LAYERS: SheetLayers = { cutName: "CUT", creaseName: "CREASE", sheetName: "SHEET" };

/** DXF (R12 ASCII · มม.) ของผังแผ่นแบบเดียว — เส้น LINE แยกชั้น CUT (แดง) / CREASE (น้ำเงิน) / SHEET (เทา กรอบแผ่น) · แกน Y กลับขึ้นบนตามมาตรฐาน DXF */
export function sheetDxf(pattern: SheetPattern, sheetW: number, sheetH: number, L: SheetLayers = DEFAULT_SHEET_LAYERS): string {
  const out: string[] = [];
  const n = (v: number) => String(round(v, 3));
  const line = (layer: string, a: Pt, b: Pt) => out.push("0", "LINE", "8", layer, "10", n(a[0]), "20", n(sheetH - a[1]), "30", "0", "11", n(b[0]), "21", n(sheetH - b[1]), "31", "0");
  const layer = (name: string, color: number) => ["0", "LAYER", "2", name, "70", "0", "62", String(color), "6", "CONTINUOUS"];
  out.push("0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "9", "$EXTMIN", "10", "0", "20", "0", "9", "$EXTMAX", "10", n(sheetW), "20", n(sheetH), "0", "ENDSEC");
  out.push("0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", "3", ...layer(L.cutName, 1), ...layer(L.creaseName, 5), ...layer(L.sheetName, 8), "0", "ENDTAB", "0", "ENDSEC");
  out.push("0", "SECTION", "2", "ENTITIES");
  const box: Pt[] = [[0, 0], [sheetW, 0], [sheetW, sheetH], [0, sheetH]];
  box.forEach((p, i) => line(L.sheetName, p, box[(i + 1) % 4]));
  for (const pc of pattern.pieces) {
    for (const ring of [pc.outline, ...pc.holes]) ring.forEach((p, i) => line(L.cutName, p, ring[(i + 1) % ring.length]));
    for (const [a, b] of pc.creases) line(L.creaseName, a, b);
  }
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\r\n") + "\r\n";
}

/** SVG ของผังแผ่น (ใช้แสดงบนจอ/ใบสรุป) — หน่วย มม. */
export function sheetSvgMarkup(pattern: SheetPattern, sheetW: number, sheetH: number, colors: Partial<Record<PartCode | "other", string>> = {}): string {
  const d = (pts: Pt[]) => pts.map(([x, y], i) => `${i ? "L" : "M"}${round(x, 2)} ${round(y, 2)}`).join(" ") + " Z";
  const body = pattern.pieces.map((p) => `<path d="${[p.outline, ...p.holes].map(d).join(" ")}" fill-rule="evenodd" fill="${colors[p.code] ?? colors.other ?? "#eef2ff"}" stroke="#cf392c" stroke-width="1.2"/>`
    + p.creases.map(([a, b]) => `<path d="M${round(a[0], 2)} ${round(a[1], 2)} L${round(b[0], 2)} ${round(b[1], 2)}" stroke="#1164bb" stroke-width="0.9" stroke-dasharray="6 4"/>`).join("")).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sheetW} ${sheetH}"><rect x="0" y="0" width="${sheetW}" height="${sheetH}" fill="#fff" stroke="#94a3b8" stroke-width="2" stroke-dasharray="12 8"/>${body}</svg>`;
}

/** รายการขนาดแผ่นให้เลือก = ที่ใช้บ่อย + จากตารางราคา (กระดาษวัสดุนี้) + ที่เพิ่มเอง · ตัดขนาดซ้ำ (±1 มม.) */
export function sheetChoices(fromRates: { w: number; h: number; label?: string }[], custom: { w: number; h: number }[]): SheetSize[] {
  const out: SheetSize[] = [...SHEET_PRESETS];
  const has = (w: number, h: number) => out.some((s) => Math.abs(s.w - w) <= 1 && Math.abs(s.h - h) <= 1);
  for (const r of fromRates) if (r.w > 0 && r.h > 0 && !has(r.w, r.h)) out.push({ id: `r-${r.w}x${r.h}`, th: `${r.w} × ${r.h} มม.${r.label ? ` · ${r.label}` : ""}`, en: `${r.w} × ${r.h} mm${r.label ? ` · ${r.label}` : ""}`, w: r.w, h: r.h, source: "rate" });
  for (const c of custom) if (c.w > 0 && c.h > 0 && !has(c.w, c.h)) out.push({ id: `c-${c.w}x${c.h}`, th: `${c.w} × ${c.h} มม. (เพิ่มเอง)`, en: `${c.w} × ${c.h} mm (custom)`, w: c.w, h: c.h, source: "custom" });
  return out;
}
