/**
 * 📦 Box Studio — ไฟล์ตัดเลเซอร์ (เจ้าของเลือก 2026-12-21: widget ไฟล์ตัดเลเซอร์ + ข้อเสนอ 1–6)
 *   สูตรล้วน (ไม่มี DOM) ใช้ได้ทุกแบบในคลัง — รับ "ชิ้นที่วางบนแท่นแล้ว" (PlacedPiece จากตัวจัดแผ่นของกลาง lib/box-nesting)
 *
 *   ทำอะไร
 *     - สีชั้นมาตรฐานเลเซอร์: CUT แดง #FF0000 (ตัดขาด) · SCORE น้ำเงิน #0000FF (ยิงเบาเป็นรอยพับ) · ENGRAVE ดำ (แกะลาย · เฉพาะ SVG)
 *     - รอยพับ 3 แบบ: score = เส้นน้ำเงินเต็ม · perf = ปรุ (ตัดขาดเป็นช่วง perfCut เว้น perfGap ชั้น CUT) · off = ไม่ใส่
 *     - ชดเชยลำแสง (kerf = ความกว้างรอยไหม้ มม.): ขอบนอกขยายออก kerf/2 · รูหดเข้า kerf/2 → ชิ้นได้ขนาดตรงแบบ (รอยพับไม่ชดเชย)
 *     - ลบเส้นซ้อน: เส้นที่ทับกันบนแนวเดียว (ขอบชิ้นที่ชนกันตอนระยะห่าง 0 · รอยพับที่ทับเส้นตัด) ยิงครั้งเดียว
 *     - ลำดับยิง: แกะลาย → รูด้านใน → รอยพับ → ขอบนอกสุดท้าย (ชิ้นไม่หลุดขยับก่อนตัดเสร็จ) · ในกลุ่มเดียวกันเรียงตามระยะใกล้สุด
 *   ไฟล์: laserSvg (LightBurn ฯลฯ · หน่วย มม.) · laserDxf (RDWorks ฯลฯ · R12 · มม.) · ชิ้นทดสอบ laserTestPieces
 *   ใช้ที่: app/misc/box-studio/laser-panel.tsx · lib/box-laser-pdf.ts · ตารางค่าเครื่อง box_laser_profiles · เทสต์ lib/__tests__/box-laser.test.ts
 */
import { round, type Part, type Pt } from "@/lib/box-studio";
import { offsetPolygon } from "@/lib/box-artwork";
import type { BoxNestOpts, PlacedPiece } from "@/lib/box-nesting";

export type CreaseMode = "score" | "perf" | "off";
export type LaserFormat = "svg" | "dxf" | "both";
export type LaserLayer = "CUT" | "SCORE";
export type LaserKind = "hole" | "crease" | "outline";
/** ค่าเครื่องแนะนำต่อชั้น (ไว้ในใบปะหน้า · ค่าจริงแล้วแต่เครื่อง/วัสดุ ให้ช่างจดเอง) */
export type LayerSetting = { power: number | null; speed: number | null; passes: number | null };
export type LaserSettings = { cut?: LayerSetting; score?: LayerSetting; engrave?: LayerSetting };

/** ค่าเครื่องเลเซอร์ (แถวในตาราง box_laser_profiles หรือค่าตั้งต้น) */
export type LaserProfile = {
  id?: string;
  name: string; name_en?: string | null;
  bed_w: number; bed_h: number;
  format: LaserFormat;
  kerf: number;
  crease_mode: CreaseMode;
  perf_cut: number; perf_gap: number;
  margin: number; gap: number;
  dedupe: boolean;
  settings?: LaserSettings | null;
  note?: string | null;
  sort_order?: number; is_active?: boolean;
};

export const LASER_COLORS: Record<LaserLayer | "ENGRAVE", { hex: string; aci: number; th: string; en: string }> = {
  CUT: { hex: "#FF0000", aci: 1, th: "ตัดขาด", en: "Cut" },
  SCORE: { hex: "#0000FF", aci: 5, th: "ยิงเบา (รอยพับ)", en: "Score (crease)" },
  ENGRAVE: { hex: "#000000", aci: 7, th: "แกะลาย", en: "Engrave" },
};

const base = { format: "svg" as LaserFormat, kerf: 0.1, crease_mode: "score" as CreaseMode, perf_cut: 3, perf_gap: 2, margin: 5, gap: 3, dedupe: true };
/** ค่าตั้งต้น (ยังไม่มีเครื่องในตาราง) */
export const LASER_PRESETS: LaserProfile[] = [
  { ...base, name: "เครื่องเล็ก 600 × 400", name_en: "Small 600 × 400", bed_w: 600, bed_h: 400 },
  { ...base, name: "เครื่องกลาง 900 × 600", name_en: "Medium 900 × 600", bed_w: 900, bed_h: 600 },
  { ...base, name: "เครื่องใหญ่ 1300 × 900", name_en: "Large 1300 × 900", bed_w: 1300, bed_h: 900 },
];

/** ตรวจค่าเครื่อง (ใช้ทั้งหน้าจอและ API) */
export function validateLaserProfile(b: Record<string, unknown>, opts: { partial?: boolean } = {}): { ok: true } | { ok: false; errors: string[] } {
  const e: string[] = [];
  const has = (k: string) => !opts.partial || k in b;
  const num = (k: string) => Number(b[k]);
  if (has("name") && !String(b.name ?? "").trim()) e.push("ใส่ชื่อเครื่อง");
  for (const k of ["bed_w", "bed_h"]) if (has(k) && !(num(k) >= 50 && num(k) <= 5000)) e.push("ขนาดแท่นต้องอยู่ระหว่าง 50–5000 มม.");
  if (has("kerf") && !(num("kerf") >= 0 && num("kerf") <= 2)) e.push("ชดเชยลำแสงต้องอยู่ระหว่าง 0–2 มม.");
  if (has("format") && !["svg", "dxf", "both"].includes(String(b.format))) e.push("เลือกชนิดไฟล์");
  if (has("crease_mode") && !["score", "perf", "off"].includes(String(b.crease_mode))) e.push("เลือกวิธีทำรอยพับ");
  for (const k of ["perf_cut", "perf_gap"]) if (has(k) && !(num(k) >= 0.3 && num(k) <= 50)) e.push("ระยะปรุต้องอยู่ระหว่าง 0.3–50 มม.");
  if (has("margin") && !(num("margin") >= 0 && num("margin") <= 100)) e.push("ขอบแท่นต้องอยู่ระหว่าง 0–100 มม.");
  if (has("gap") && !(num("gap") >= 0 && num("gap") <= 100)) e.push("ระยะห่างชิ้นต้องอยู่ระหว่าง 0–100 มม.");
  const uniq = [...new Set(e)];
  return uniq.length ? { ok: false, errors: uniq } : { ok: true };
}

/** คำเตือนก่อนส่ง (ไม่ห้าม) */
export function laserWarnings(p: LaserProfile): { th: string; en: string }[] {
  const out: { th: string; en: string }[] = [];
  if (p.kerf > 0 && p.gap < p.kerf) out.push({ th: "ระยะห่างชิ้นน้อยกว่ารอยไหม้ — ขอบชิ้นที่ชดเชยแล้วจะทับกัน (ตั้งระยะห่าง ≥ ชดเชยลำแสง หรือ 0 แล้วปิดชดเชย)", en: "Gap is smaller than the kerf — compensated edges overlap" });
  if (p.gap === 0 && !p.dedupe) out.push({ th: "ระยะห่าง 0 แต่ปิดลบเส้นซ้อน — ขอบที่ชนกันจะยิงสองรอบ", en: "Gap 0 without duplicate removal — shared edges are cut twice" });
  return out;
}

/** ตั้งค่าจัดลงแท่นเครื่อง (ใช้ตัวจัดแผ่นของกลาง · ห้ามหมุนแนวขวาง = ลอนกระดาษไปทางเดียวกัน) */
export const laserNestOpts = (p: LaserProfile, sets: number): BoxNestOpts =>
  ({ sheetW: p.bed_w, sheetH: p.bed_h, margin: p.margin, gap: p.gap, rot: "grain", sets: Math.max(1, Math.round(sets)) });

// ─── เส้น ───
type Seg = { a: Pt; b: Pt; layer: LaserLayer; kind: LaserKind };
export type LaserPath = { layer: LaserLayer; kind: LaserKind; pts: Pt[]; closed: boolean; dashes?: [Pt, Pt][] };
export type LaserStats = { cut: number; score: number; removed: number; paths: number };

const len = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const ringSegs = (P: Pt[], layer: LaserLayer, kind: LaserKind): Seg[] => P.map((a, i) => ({ a, b: P[(i + 1) % P.length], layer, kind })).filter((s) => len(s.a, s.b) > 1e-6);

/** ลบเส้นซ้อน: รวมช่วงที่ทับกันบนแนวเดียวกัน · รอยพับส่วนที่ทับเส้นตัด = ทิ้ง */
export function dedupeSegments(segs: Seg[], tol = 0.02): { segs: Seg[]; removed: number } {
  const groups = new Map<string, { segs: Seg[]; ux: number; uy: number; ox: number; oy: number }>();
  for (const s of segs) {
    let dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
    const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    if (dx < -1e-9 || (Math.abs(dx) < 1e-9 && dy < 0)) { dx = -dx; dy = -dy; }
    const rho = -dy * s.a[0] + dx * s.a[1];   // ระยะตั้งฉากจากจุดกำเนิด
    const key = `${Math.round(Math.atan2(dy, dx) * 2000)}|${Math.round(rho / tol)}`;
    const g = groups.get(key) ?? { segs: [], ux: dx, uy: dy, ox: -dy * rho, oy: dx * rho };
    g.segs.push(s); groups.set(key, g);
  }
  const out: Seg[] = [];
  let before = 0, after = 0;
  for (const g of groups.values()) {
    const t = (p: Pt) => (p[0] - g.ox) * g.ux + (p[1] - g.oy) * g.uy;
    const at = (v: number): Pt => [round(g.ox + g.ux * v, 4), round(g.oy + g.uy * v, 4)];
    const iv = (s: Seg) => { const x = t(s.a), y = t(s.b); return { lo: Math.min(x, y), hi: Math.max(x, y), s }; };
    const all = g.segs.map(iv);
    before += all.reduce((n, x) => n + x.hi - x.lo, 0);
    if (g.segs.length === 1) { out.push(g.segs[0]); after += all[0].hi - all[0].lo; continue; }
    const union = (xs: { lo: number; hi: number; s: Seg }[]) => {
      const r: { lo: number; hi: number; s: Seg }[] = [];
      for (const x of [...xs].sort((p, q) => p.lo - q.lo)) {
        const last = r[r.length - 1];
        if (last && x.lo <= last.hi + tol) { if (x.hi > last.hi) last.hi = x.hi; if (x.s.kind === "outline") last.s = x.s; }
        else r.push({ ...x });
      }
      return r;
    };
    const cuts = union(all.filter((x) => x.s.layer === "CUT"));
    const scores = union(all.filter((x) => x.s.layer === "SCORE"));
    for (const c of cuts) { out.push({ ...c.s, a: at(c.lo), b: at(c.hi) }); after += c.hi - c.lo; }
    for (const sc of scores) {
      let pieces = [{ lo: sc.lo, hi: sc.hi }];
      for (const c of cuts) pieces = pieces.flatMap((p) => (c.hi <= p.lo + tol || c.lo >= p.hi - tol ? [p] : [{ lo: p.lo, hi: c.lo }, { lo: c.hi, hi: p.hi }].filter((q) => q.hi - q.lo > tol)));
      for (const p of pieces) { out.push({ ...sc.s, a: at(p.lo), b: at(p.hi) }); after += p.hi - p.lo; }
    }
  }
  return { segs: out, removed: round(Math.max(0, before - after), 1) };
}

/** ต่อเส้นย่อยเป็นเส้นยาว (ปลายชนกัน · ชั้น/ชนิดเดียวกัน) */
export function chainSegments(segs: Seg[], tol = 0.01): LaserPath[] {
  const k = (p: Pt) => `${Math.round(p[0] / tol)},${Math.round(p[1] / tol)}`;
  const out: LaserPath[] = [];
  const byGroup = new Map<string, Seg[]>();
  for (const s of segs) { const g = `${s.layer}|${s.kind}`; byGroup.set(g, [...(byGroup.get(g) ?? []), s]); }
  for (const list of byGroup.values()) {
    const ends = new Map<string, number[]>();
    list.forEach((s, i) => { for (const p of [s.a, s.b]) ends.set(k(p), [...(ends.get(k(p)) ?? []), i]); });
    const used = new Set<number>();
    const next = (p: Pt) => (ends.get(k(p)) ?? []).find((i) => !used.has(i));
    for (let i = 0; i < list.length; i++) {
      if (used.has(i)) continue;
      used.add(i);
      const pts: Pt[] = [list[i].a, list[i].b];
      for (let dir = 0; dir < 2; dir++) {
        for (;;) {
          const tip = dir === 0 ? pts[pts.length - 1] : pts[0];
          const j = next(tip); if (j == null) break;
          used.add(j);
          const s = list[j]; const o = k(s.a) === k(tip) ? s.b : s.a;
          if (dir === 0) pts.push(o); else pts.unshift(o);
        }
      }
      const closed = pts.length > 3 && k(pts[0]) === k(pts[pts.length - 1]);
      if (closed) pts.pop();
      out.push({ layer: list[i].layer, kind: list[i].kind, pts, closed });
    }
  }
  return out;
}

/** แปลงเส้นเป็นเส้นปรุ: ตัด cut มม. เว้น gap มม. (เริ่ม/จบด้วยช่วงเว้นครึ่งหนึ่ง กันขาดที่ขอบ) */
export function perforate(pts: Pt[], closed: boolean, cut: number, gap: number): [Pt, Pt][] {
  const P = closed ? [...pts, pts[0]] : pts;
  const out: [Pt, Pt][] = [];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], L = len(a, b);
    if (L < 1e-6) continue;
    const step = cut + gap;
    const n = Math.max(1, Math.floor((L - gap) / step));
    const used = n * cut + (n - 1) * gap;
    let s = (L - used) / 2;
    for (let j = 0; j < n; j++) {
      const e = Math.min(L, s + cut);
      const f = (v: number): Pt => [round(a[0] + ((b[0] - a[0]) * v) / L, 4), round(a[1] + ((b[1] - a[1]) * v) / L, 4)];
      if (e - s > 0.05) out.push([f(Math.max(0, s)), f(e)]);
      s += step;
    }
  }
  return out;
}

const pathLen = (p: LaserPath) => (p.dashes ? p.dashes.reduce((s, [a, b]) => s + len(a, b), 0) : p.pts.reduce((s, q, i) => (i === 0 && !p.closed ? s : s + len(p.pts[(i - 1 + p.pts.length) % p.pts.length], q)), 0));
const KIND_ORDER: Record<LaserKind, number> = { hole: 0, crease: 1, outline: 2 };

/** เส้นทั้งหมดของแท่นหนึ่ง (เรียงลำดับยิงแล้ว) */
export function laserPaths(pieces: PlacedPiece[], p: Pick<LaserProfile, "kerf" | "crease_mode" | "perf_cut" | "perf_gap" | "dedupe">): { paths: LaserPath[]; stats: LaserStats } {
  const half = Math.max(0, p.kerf) / 2;
  let segs: Seg[] = [];
  for (const pc of pieces) {
    segs.push(...ringSegs(half > 0 ? offsetPolygon(pc.outline, half) : pc.outline, "CUT", "outline"));
    for (const h of pc.holes) segs.push(...ringSegs(half > 0 ? offsetPolygon(h, -half) : h, "CUT", "hole"));
    if (p.crease_mode !== "off") for (const [a, b] of pc.creases) if (len(a, b) > 1e-6) segs.push({ a, b, layer: "SCORE", kind: "crease" });
  }
  let removed = 0;
  if (p.dedupe) { const d = dedupeSegments(segs); segs = d.segs; removed = d.removed; }
  let paths = chainSegments(segs);
  if (p.crease_mode === "perf") paths = paths.map((x) => (x.kind === "crease" ? { ...x, layer: "CUT" as const, dashes: perforate(x.pts, x.closed, p.perf_cut, p.perf_gap) } : x));
  // ลำดับยิง: รู → รอยพับ → ขอบนอก · ในกลุ่มเลือกเส้นที่ใกล้หัวยิงที่สุดต่อไปเรื่อย ๆ
  const ordered: LaserPath[] = [];
  let head: Pt = [0, 0];
  for (const kind of (["hole", "crease", "outline"] as LaserKind[]).sort((a, b) => KIND_ORDER[a] - KIND_ORDER[b])) {
    const left = paths.filter((x) => x.kind === kind);
    while (left.length) {
      let bi = 0, bd = Infinity;
      left.forEach((x, i) => { const d = len(head, x.pts[0]); if (d < bd) { bd = d; bi = i; } });
      const x = left.splice(bi, 1)[0];
      ordered.push(x);
      head = x.closed ? x.pts[0] : x.pts[x.pts.length - 1];
    }
  }
  const cut = ordered.filter((x) => x.layer === "CUT").reduce((s, x) => s + pathLen(x), 0);
  const score = ordered.filter((x) => x.layer === "SCORE").reduce((s, x) => s + pathLen(x), 0);
  return { paths: ordered, stats: { cut: round(cut, 1), score: round(score, 1), removed, paths: ordered.length } };
}

// ─── แกะลาย: ตำแหน่งชิ้นบนแท่น ───
/** เมทริกซ์ (a b c d e f แบบ SVG) ที่พาพิกัดชิ้นเดิม → ตำแหน่งบนแท่น (หมุน + เลื่อน · ตัววางไม่กลับด้าน) */
export function pieceMatrix(part: Part, piece: PlacedPiece): [number, number, number, number, number, number] | null {
  const P = part.outline, Q = piece.outline;
  if (P.length < 3 || P.length !== Q.length) return null;
  for (let j = 1; j < P.length; j++) for (let k2 = j + 1; k2 < P.length; k2++) {
    const [x0, y0] = P[0], [x1, y1] = P[j], [x2, y2] = P[k2];
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    if (Math.abs(det) < 1) continue;
    const solve = (u0: number, u1: number, u2: number) => {
      const a = ((u1 - u0) * (y2 - y0) - (u2 - u0) * (y1 - y0)) / det;
      const b = ((x1 - x0) * (u2 - u0) - (x2 - x0) * (u1 - u0)) / det;
      return [a, b, u0 - a * x0 - b * y0];
    };
    const [a, c, e] = solve(Q[0][0], Q[j][0], Q[k2][0]);
    const [b, d, f] = solve(Q[0][1], Q[j][1], Q[k2][1]);
    return [round(a, 6), round(b, 6), round(c, 6), round(d, 6), round(e, 4), round(f, 4)];
  }
  return null;
}

/** ภาพแกะลายบนแท่น: ภาพ (data URL) ในพิกัดชิ้นเดิม (x y w h มม.) + เมทริกซ์ไปแท่น */
export type EngraveImage = { href: string; x: number; y: number; w: number; h: number; m: [number, number, number, number, number, number] };

// ─── ไฟล์ ───
const n3 = (v: number) => { const r = round(v, 3); return Object.is(r, -0) ? "0" : String(r); };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

/** SVG ของแท่นหนึ่ง (มม. · ลำดับในไฟล์ = ลำดับยิง) — LightBurn: สีแดง/น้ำเงิน/ดำ แยกเลเยอร์อัตโนมัติ */
export function laserSvg(paths: LaserPath[], bedW: number, bedH: number, o: { title?: string; engrave?: EngraveImage[] } = {}): string {
  const sw = 0.05;
  const d = (x: LaserPath) => x.dashes
    ? x.dashes.map(([a, b]) => `M${n3(a[0])} ${n3(a[1])}L${n3(b[0])} ${n3(b[1])}`).join("")
    : `M${x.pts.map((q) => `${n3(q[0])} ${n3(q[1])}`).join("L")}${x.closed ? "Z" : ""}`;
  const group = (id: string, color: string, xs: LaserPath[]) => xs.length
    ? `<g id="${id}" fill="none" stroke="${color}" stroke-width="${sw}">${xs.map((x) => `<path d="${d(x)}"/>`).join("")}</g>` : "";
  const parts: string[] = [];
  if (o.engrave?.length) parts.push(`<g id="ENGRAVE">${o.engrave.map((im) => `<image href="${esc(im.href)}" x="${n3(im.x)}" y="${n3(im.y)}" width="${n3(im.w)}" height="${n3(im.h)}" transform="matrix(${im.m.join(" ")})" preserveAspectRatio="none"/>`).join("")}</g>`);
  // กลุ่มตามลำดับยิง (รู → รอยพับ → ขอบนอก) · ชื่อกลุ่มบอกชั้น
  const kinds: [LaserKind, string][] = [["hole", "1-inner"], ["crease", "2-crease"], ["outline", "3-outline"]];
  for (const [kind, nm] of kinds) for (const layer of ["SCORE", "CUT"] as LaserLayer[]) parts.push(group(`${layer}-${nm}`, LASER_COLORS[layer].hex, paths.filter((x) => x.kind === kind && x.layer === layer)));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${n3(bedW)}mm" height="${n3(bedH)}mm" viewBox="0 0 ${n3(bedW)} ${n3(bedH)}">` +
    `<title>${esc(o.title ?? "Box Studio laser")}</title>` +
    `<desc>red #FF0000 = cut · blue #0000FF = score (crease) · black = engrave · order: engrave, inner, crease, outline · units mm</desc>` +
    parts.join("") + `</svg>\n`;
}

/** DXF R12 ของแท่นหนึ่ง (มม.) — ชั้น CUT (แดง ACI 1) / SCORE (น้ำเงิน ACI 5) · ลายแกะไม่ไปกับ DXF */
export function laserDxf(paths: LaserPath[], bedW: number, bedH: number): string {
  const out: string[] = [];
  const v = (q: Pt) => ["10", n3(q[0]), "20", n3(bedH - q[1]), "30", "0"];
  out.push("0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "9", "$EXTMIN", "10", "0", "20", "0", "9", "$EXTMAX", "10", n3(bedW), "20", n3(bedH), "0", "ENDSEC");
  out.push("0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", "2");
  for (const l of ["CUT", "SCORE"] as LaserLayer[]) out.push("0", "LAYER", "2", l, "70", "0", "62", String(LASER_COLORS[l].aci), "6", "CONTINUOUS");
  out.push("0", "ENDTAB", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES");
  for (const x of paths) {
    if (x.dashes) { for (const [a, b] of x.dashes) out.push("0", "LINE", "8", x.layer, ...v(a), "11", n3(b[0]), "21", n3(bedH - b[1]), "31", "0"); continue; }
    out.push("0", "POLYLINE", "8", x.layer, "66", "1", "10", "0", "20", "0", "30", "0", "70", x.closed ? "1" : "0");
    for (const q of x.pts) out.push("0", "VERTEX", "8", x.layer, ...v(q));
    out.push("0", "SEQEND", "8", x.layer);
  }
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\r\n") + "\r\n";
}

/** อ่าน DXF ที่ laserDxf สร้าง → นับเส้นต่อชั้น (เทสต์) */
export function readLaserDxfCounts(dxf: string): Record<string, number> {
  const L = dxf.split(/\r?\n/);
  const out: Record<string, number> = {};
  for (let i = 0; i < L.length - 3; i++) if ((L[i] === "POLYLINE" || L[i] === "LINE") && L[i - 1] === "0" && L[i + 1] === "8") out[L[i + 2]] = (out[L[i + 2]] ?? 0) + 1;
  return out;
}

/** ชิ้นทดสอบ: แถบ 40 × 20 มม. รอยพับกลาง + รู 6 มม. (ลองค่าเครื่องก่อนตัดจริง) — วางที่มุมแท่น */
export function laserTestPieces(margin: number): PlacedPiece[] {
  const x = margin, y = margin;
  return [{
    code: "body",
    outline: [[x, y], [x + 40, y], [x + 40, y + 20], [x, y + 20]],
    holes: [[[x + 7, y + 7], [x + 13, y + 7], [x + 13, y + 13], [x + 7, y + 13]]],
    creases: [[[x + 20, y], [x + 20, y + 20]]],
    rot: 0,
  }];
}
