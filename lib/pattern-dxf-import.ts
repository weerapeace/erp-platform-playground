/**
 * 📥 นำเข้าแพทเทิร์นจากไฟล์ DXF — สูตรบริสุทธิ์ ไม่มีหน้าจอ · สตูดิโอแพทเทิร์น (เจ้าของสั่ง 2026-11-11 "ทำต่อเลย" — ย้ายแพทเทิร์นเก่าจาก CLO3D)
 *
 *   อ่าน DXF แบบข้อความ (ASCII) 2 แบบ:
 *     1) แบบโรงงานเสื้อผ้า (AAMA / ASTM — ที่ CLO3D ส่งออก): 1 ชิ้น = 1 บล็อก · ชั้น 1 = เส้นตัด · 14 = เส้นเย็บ · 8 = เส้นใน · 4 = รอยบาก · 7 = เส้นทางผ้า · ข้อความ "Piece Name:" / "Quantity:"
 *     2) แบบเส้นล้วน (รวมไฟล์ที่ระบบนี้ส่งออกเอง): ชั้น CUT / SEW / HOLE / INNER / FOLD / NOTCH / GRAIN / LABEL · ชั้นที่ไม่รู้จัก = เส้นตัด
 *   ขั้นตอน: แตกไฟล์เป็นเส้น → ต่อเส้นสั้น ๆ เป็นวงปิด → วงนอกสุด = ชิ้น · วงข้างใน = เส้นเย็บ / รูเจาะ · เส้นเปิดข้างใน = เส้นใน
 *            → เส้นโค้งที่ไฟล์เก็บเป็นจุดถี่ ๆ ถูกแปลงกลับเป็น "ขอบโค้ง 1 ขอบ" (หามุม แล้วหาเส้นโค้งที่ทับจุดเดิม) เพื่อให้เย็บขอบกับขอบได้
 *   หน่วย: อ่านจากหัวไฟล์ ($INSUNITS) ถ้ามี · ไม่มี = มิลลิเมตร (ผู้ใช้เปลี่ยนได้ในหน้าต่างนำเข้า แล้วดูขนาดชิ้นว่าตรงไหม)
 *
 *   ⚠️ ทำจากรูปแบบมาตรฐานของ DXF — ยังไม่ได้ทดสอบกับไฟล์ที่ส่งออกจาก CLO3D ของโรงงานจริง · เส้นแบบ SPLINE ใช้จุดควบคุมแทน (รูปใกล้เคียง ไม่เป๊ะ)
 *      ไม่อ่าน: ไฟล์ DXF แบบไบนารี · ตะเข็บ (DXF ไม่มีข้อมูลว่าขอบไหนเย็บกับขอบไหน) · วัสดุ · หลายไซซ์
 *
 * ใช้ที่: components/pattern-studio/dxf-modal · เทสต์ lib/__tests__/pattern-dxf-import.test.ts · คู่มือ: docs/pattern-studio.md
 */
import { MAX_ALLOW, flattenShape, offsetShape, pointInPolygon, polyBox, projectOnOutline, shapeBox, type InnerLine, type PNode, type Pt, type Shape } from "@/lib/pattern-shape";

export type DxfUnit = "mm" | "cm" | "inch";
export const DXF_UNIT_CM: Record<DxfUnit, number> = { mm: 0.1, cm: 1, inch: 2.54 };
export type DxfPiece = {
  name: string; count: number; shape: Shape; holes: Shape[]; allow: number;
  inner: InnerLine[]; notches: Pt[]; grain: [Pt, Pt] | null;
  /** มุมซ้ายบนของกรอบเส้นเย็บ ในพื้นที่ของไฟล์ (ซม. · y ลง · ชิ้นซ้ายบนสุดเริ่มที่ 0,0) + ขนาดสำเร็จ */
  at: [number, number]; w: number; h: number; edges: number;
  /** ชิ้นนี้มีแต่เส้นตัด (ไม่มีเส้นเย็บในไฟล์) — หน้าจอถามระยะเผื่อก่อนวาง (รอบ H) */ cutOnly?: boolean;
  /** ชื่อวัสดุที่ไฟล์เขียนไว้ ("Material:" / "Fabric:" / "วัสดุ:") — ใช้เสนอวัสดุในคลังให้เลือกเท่านั้น ไม่ผูกเอง (สเปก BOM §2 ข้อเสนอ 4) */ material?: string;
};
/** spline = มีเส้นแบบ SPLINE (ใช้จุดควบคุมแทน) · uneven = เผื่อเย็บไม่เท่ากันทุกด้าน (ใช้ค่าน้อยสุด) · open = มีเส้นที่ต่อไม่ครบวง (ข้ามไป) · nocut = ไม่มีเส้นตัด ใช้เส้นเย็บเป็นรูปชิ้น */
export type DxfNote = "spline" | "uneven" | "open" | "nocut";
export type DxfImport = { pieces: DxfPiece[]; unit: DxfUnit; detected: DxfUnit | null; notes: DxfNote[]; width: number; height: number };

// ───────────────────────── 1) แตกไฟล์เป็นเส้น ─────────────────────────
type Rec = { type: string; g: [number, string][] };
type Ent =
  | { t: "poly"; layer: string; pts: Pt[]; closed: boolean; grp: number }
  | { t: "point"; layer: string; p: Pt; grp: number }
  | { t: "text"; layer: string; p: Pt; s: string; grp: number };
type Raw = { layer: string } & (
  | { t: "poly"; pts: Pt[]; closed: boolean }
  | { t: "point"; p: Pt }
  | { t: "text"; p: Pt; s: string }
  | { t: "insert"; name: string; p: Pt; sx: number; sy: number; rot: number });

const num = (v: string | undefined) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const one = (r: Rec, code: number) => r.g.find(([c]) => c === code)?.[1];
const all = (r: Rec, code: number) => r.g.filter(([c]) => c === code).map(([, v]) => num(v));

/** ส่วนโค้งระหว่างจุด a → b ตามค่า bulge ของ DXF (0 = ตรง) → จุดระหว่างทาง (ไม่รวม a, b) */
function bulgePts(a: Pt, b: Pt, bulge: number): Pt[] {
  if (Math.abs(bulge) < 1e-9) return [];
  const th = 4 * Math.atan(bulge), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(d > 1e-9)) return [];
  const r = d / (2 * Math.sin(th / 2)), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, h = r * Math.cos(th / 2);
  const cx = mx - ((b[1] - a[1]) / d) * h, cy = my + ((b[0] - a[0]) / d) * h;
  const a0 = Math.atan2(a[1] - cy, a[0] - cx), n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 18))), out: Pt[] = [];
  for (let i = 1; i < n; i++) { const an = a0 + (th * i) / n; out.push([cx + Math.abs(r) * Math.cos(an), cy + Math.abs(r) * Math.sin(an)]); }
  return out;
}
const arcPts = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, rot = 0): Pt[] => {
  let sweep = a1 - a0; while (sweep <= 0) sweep += 2 * Math.PI;
  const n = Math.max(6, Math.ceil(sweep / (Math.PI / 24))), out: Pt[] = [], c = Math.cos(rot), s = Math.sin(rot);
  for (let i = 0; i <= n; i++) { const an = a0 + (sweep * i) / n, x = rx * Math.cos(an), y = ry * Math.sin(an); out.push([cx + x * c - y * s, cy + x * s + y * c]); }
  return out;
};
const withBulges = (V: { p: Pt; b: number }[], closed: boolean): Pt[] => {
  const out: Pt[] = [];
  V.forEach((v, i) => { out.push(v.p); const nx = V[i + 1] ?? (closed ? V[0] : null); if (nx && v.b) out.push(...bulgePts(v.p, nx.p, v.b)); });
  return out;
};

function readRecords(text: string): Rec[] {
  const L = text.split(/\r\n|\r|\n/), out: Rec[] = [];
  let cur: Rec | null = null;
  for (let i = 0; i + 1 < L.length; i += 2) {
    const code = parseInt(L[i].trim(), 10), val = L[i + 1].trim();
    if (!Number.isFinite(code)) continue;
    if (code === 0) { cur = { type: val.toUpperCase(), g: [] }; out.push(cur); } else cur?.g.push([code, val]);
  }
  return out;
}

/** อ่านไฟล์ → เส้นทั้งหมด (แตกบล็อกที่ถูกวางแล้ว) · grp = ลำดับของบล็อกที่วาง (ชิ้นแบบ AAMA) · 0 = เส้นลอย */
function readEntities(text: string): { ents: Ent[]; insunits: number | null; spline: boolean; stacked: boolean } {
  const R = readRecords(text);
  const blocks = new Map<string, Raw[]>(), top: Raw[] = [];
  let section = "", block: Raw[] | null = null, insunits: number | null = null, spline = false;
  for (let i = 0; i < R.length; i++) {
    const r = R[i], layer = (one(r, 8) ?? "0").toUpperCase(), into = block ?? (section === "ENTITIES" ? top : null);
    if (r.type === "SECTION") { section = (one(r, 2) ?? "").toUpperCase(); if (section === "HEADER") { const k = r.g.findIndex(([c, v]) => c === 9 && v.toUpperCase() === "$INSUNITS"); if (k >= 0) insunits = num(r.g.slice(k + 1).find(([c]) => c === 70)?.[1]); } continue; }
    if (r.type === "ENDSEC") { section = ""; continue; }
    if (r.type === "BLOCK") { block = []; blocks.set((one(r, 2) ?? "").toUpperCase(), block); continue; }
    if (r.type === "ENDBLK") { block = null; continue; }
    if (!into) continue;
    const xs = all(r, 10), ys = all(r, 20);
    if (r.type === "LINE") into.push({ t: "poly", layer, closed: false, pts: [[xs[0] ?? 0, ys[0] ?? 0], [num(one(r, 11)), num(one(r, 21))]] });
    else if (r.type === "LWPOLYLINE") {
      // bulge (42) ของจุดอยู่หลังพิกัดของจุดนั้น → ไล่ตามลำดับในไฟล์
      const V: { p: Pt; b: number }[] = [];
      for (let k = 0; k < r.g.length; k++) { const [c, v] = r.g[k]; if (c === 10) V.push({ p: [num(v), 0], b: 0 }); else if (c === 20 && V.length) V[V.length - 1].p[1] = num(v); else if (c === 42 && V.length) V[V.length - 1].b = num(v); }
      const closed = (num(one(r, 70)) & 1) === 1;
      if (V.length >= 2) into.push({ t: "poly", layer, closed, pts: withBulges(V, closed) });
    } else if (r.type === "POLYLINE") {
      const closed = (num(one(r, 70)) & 1) === 1, V: { p: Pt; b: number }[] = [];
      for (i++; i < R.length && R[i].type === "VERTEX"; i++) { if ((num(one(R[i], 70)) & 16) === 16) continue; V.push({ p: [num(one(R[i], 10)), num(one(R[i], 20))], b: num(one(R[i], 42)) }); }
      if (i < R.length && R[i].type !== "SEQEND") i--;
      if (V.length >= 2) into.push({ t: "poly", layer, closed, pts: withBulges(V, closed) });
    } else if (r.type === "CIRCLE") { const rad = num(one(r, 40)); into.push({ t: "poly", layer, closed: true, pts: arcPts(xs[0] ?? 0, ys[0] ?? 0, rad, rad, 0, 2 * Math.PI).slice(0, -1) }); }
    else if (r.type === "ARC") { const rad = num(one(r, 40)); into.push({ t: "poly", layer, closed: false, pts: arcPts(xs[0] ?? 0, ys[0] ?? 0, rad, rad, (num(one(r, 50)) * Math.PI) / 180, (num(one(r, 51)) * Math.PI) / 180) }); }
    else if (r.type === "ELLIPSE") {
      const mx = num(one(r, 11)), my = num(one(r, 21)), rx = Math.hypot(mx, my), ratio = num(one(r, 40)) || 1, a0 = num(one(r, 41)), a1 = one(r, 42) != null ? num(one(r, 42)) : 2 * Math.PI;
      const full = Math.abs(a1 - a0 - 2 * Math.PI) < 1e-6, P = arcPts(xs[0] ?? 0, ys[0] ?? 0, rx, rx * ratio, a0, a1, Math.atan2(my, mx));
      into.push({ t: "poly", layer, closed: full, pts: full ? P.slice(0, -1) : P });
    } else if (r.type === "SPLINE") {
      const fx = all(r, 11), fy = all(r, 21), P: Pt[] = (fx.length >= 2 ? fx.map((x, k) => [x, fy[k] ?? 0] as Pt) : xs.map((x, k) => [x, ys[k] ?? 0] as Pt));
      if (P.length >= 2) { spline = true; into.push({ t: "poly", layer, closed: (num(one(r, 70)) & 1) === 1, pts: P }); }
    } else if (r.type === "POINT") into.push({ t: "point", layer, p: [xs[0] ?? 0, ys[0] ?? 0] });
    else if (r.type === "TEXT" || r.type === "MTEXT") { const s = (one(r, 1) ?? "").trim(); if (s) into.push({ t: "text", layer, p: [xs[0] ?? 0, ys[0] ?? 0], s }); }
    else if (r.type === "INSERT") into.push({ t: "insert", layer, name: (one(r, 2) ?? "").toUpperCase(), p: [xs[0] ?? 0, ys[0] ?? 0], sx: one(r, 41) != null ? num(one(r, 41)) : 1, sy: one(r, 42) != null ? num(one(r, 42)) : 1, rot: (num(one(r, 50)) * Math.PI) / 180 });
  }
  const ents: Ent[] = [];
  let grp = 0;
  const place = (list: Raw[], f: (p: Pt) => Pt, g: number, depth: number) => {
    for (const e of list) {
      if (e.t === "insert") {
        const b = blocks.get(e.name); if (!b || depth > 4) continue;
        const c = Math.cos(e.rot), s = Math.sin(e.rot), ins = e;
        place(b, (p) => f([ins.p[0] + p[0] * ins.sx * c - p[1] * ins.sy * s, ins.p[1] + p[0] * ins.sx * s + p[1] * ins.sy * c]), depth === 0 ? ++grp : g, depth + 1);
      } else if (e.t === "poly") ents.push({ t: "poly", layer: e.layer, closed: e.closed, pts: e.pts.map(f), grp: g });
      else if (e.t === "point") ents.push({ t: "point", layer: e.layer, p: f(e.p), grp: g });
      else ents.push({ t: "text", layer: e.layer, p: f(e.p), s: e.s, grp: g });
    }
  };
  place(top, (p) => p, 0, 0);
  // ไฟล์ที่มีแต่บล็อก ไม่ได้วางลงพื้นที่ → ถือว่าแต่ละบล็อกคือ 1 ชิ้น (เรียงต่อกันทีหลัง)
  let stacked = false;
  if (!ents.some((e) => e.t === "poly")) { stacked = true; for (const [name, b] of blocks) { if (name.startsWith("*")) continue; place(b, (p) => p, ++grp, 1); } }
  return { ents, insunits, spline, stacked };
}

// ───────────────────────── 2) ต่อเส้นเป็นวง + หาชิ้น ─────────────────────────
type Role = "cut" | "sew" | "hole" | "inner" | "fold" | "notch" | "grain" | "skip";
const roleOf = (layer: string): Role => {
  const L = layer.trim();
  if (L === "SEW" || L === "14") return "sew";
  if (L === "HOLE") return "hole";
  if (L === "INNER" || L === "8") return "inner";
  if (L === "FOLD" || L === "6") return "fold";
  if (L === "NOTCH" || L === "4") return "notch";
  if (L === "GRAIN" || L === "7") return "grain";
  if (L === "STITCH" || L === "GLUE" || L === "SKIVE") return "inner";   // เส้นบอกงาน (รอบ F/G2) — อ่านกลับเป็นเส้นใน ไม่ใช่เส้นตัด
  if (L === "DIM") return "skip";
  if (L === "11") return "hole";
  if (L === "HW") return "skip";   // ตำแหน่งอะไหล่ในไฟล์ที่ระบบนี้ส่งออก — ไม่ใช่เส้นตัด
  if (L === "LABEL" || L === "15" || L === "2" || L === "3" || L === "5" || L === "13") return "skip";
  // CLO3D (DXF-AAMA) แถมสำเนาเส้นเดิมแบบแตกจุดโค้งไว้ในชั้น 84 (เส้นตัด) · 85 (เส้นใน) · 86 (ช่องเจาะ) · 87 (เส้นเย็บ)
  // อ่านเป็นเส้นตัด = ชิ้นซ้ำ 3 เท่า + สำเนากลายเป็นรูเจาะทับตัวเอง (พบ 2026-11-16 ไฟล์ leather bag จาก CLO 2025) → ใช้ชั้นหลัก 1/8/11/14
  if (L === "84" || L === "85" || L === "86" || L === "87") return "skip";
  return "cut";
};
const area = (P: Pt[]) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
const lenOf = (P: Pt[]) => { let l = 0; for (let i = 1; i < P.length; i++) l += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return l; };
/** ลูกศรทางผ้ายาวเกินชิ้น → ย่อให้อยู่ในชิ้น (ทิศเดิม · ผ่านกลางกรอบชิ้น · ยาว 70% ของความยาวชิ้นตามทิศนั้น) · อยู่ในชิ้นอยู่แล้ว = คงเดิม */
function fitGrain(gr: [Pt, Pt], outline: Pt[]): [Pt, Pt] {
  const dx = gr[1][0] - gr[0][0], dy = gr[1][1] - gr[0][1], L = Math.hypot(dx, dy);
  if (L < 1e-6 || outline.length < 3) return gr;
  const ux = dx / L, uy = dy / L, proj = outline.map((p) => p[0] * ux + p[1] * uy);
  const lo = Math.min(...proj), hi = Math.max(...proj), g0 = gr[0][0] * ux + gr[0][1] * uy, g1 = gr[1][0] * ux + gr[1][1] * uy;
  if (Math.min(g0, g1) >= lo - 1e-6 && Math.max(g0, g1) <= hi + 1e-6) return gr;
  const b = polyBox(outline), cx = b.x + b.w / 2, cy = b.y + b.h / 2, half = ((hi - lo) * 0.7) / 2, r = (v: number) => Math.round(v * 1000) / 1000;
  return [[r(cx - ux * half), r(cy - uy * half)], [r(cx + ux * half), r(cy + uy * half)]];
}

/** ต่อเส้นเปิดที่ปลายชนกันให้เป็นเส้นยาว/วงปิด (tol = ระยะที่ถือว่าเป็นจุดเดียวกัน) */
function chain(open: Pt[][], tol: number): { loops: Pt[][]; rest: Pt[][] } {
  const key = (p: Pt) => `${Math.round(p[0] / tol)}_${Math.round(p[1] / tol)}`;
  const ends = new Map<string, number[]>();
  open.forEach((P, i) => { for (const k of [key(P[0]), key(P[P.length - 1])]) (ends.get(k) ?? ends.set(k, []).get(k)!).push(i); });
  const used = new Array(open.length).fill(false), loops: Pt[][] = [], rest: Pt[][] = [];
  const grow = (C: Pt[], atEnd: boolean): boolean => {
    const tip = atEnd ? C[C.length - 1] : C[0], k = key(tip), j = (ends.get(k) ?? []).find((x) => !used[x]);
    if (j == null) return false;
    used[j] = true;
    const S = key(open[j][0]) === k ? open[j] : [...open[j]].reverse();
    if (atEnd) C.push(...S.slice(1)); else C.unshift(...[...S].reverse().slice(0, -1));
    return true;
  };
  open.forEach((P, i) => {
    if (used[i]) return;
    used[i] = true;
    const C = [...P];
    while (key(C[0]) !== key(C[C.length - 1]) && grow(C, true)) { /* ต่อท้าย */ }
    while (key(C[0]) !== key(C[C.length - 1]) && grow(C, false)) { /* ต่อหัว */ }
    if (C.length >= 4 && key(C[0]) === key(C[C.length - 1])) loops.push(C.slice(0, -1)); else rest.push(C);
  });
  return { loops, rest };
}

// ───────────────────────── 3) จุดถี่ ๆ → ขอบตรง / ขอบโค้ง ─────────────────────────
const CORNER = (30 * Math.PI) / 180;   // หักเกินนี้ = มุม (ไม่ใช่ส่วนของเส้นโค้ง)
const FIT_TOL = 0.04;                  // เส้นโค้งที่หาได้ ห่างจากจุดเดิมไม่เกินนี้ (ซม.)
const unit = (x: number, y: number): Pt => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
type Bez = [Pt, Pt, Pt, Pt];
const bezAt = (b: Bez, t: number): Pt => { const v = 1 - t; return [v * v * v * b[0][0] + 3 * v * v * t * b[1][0] + 3 * v * t * t * b[2][0] + t * t * t * b[3][0], v * v * v * b[0][1] + 3 * v * v * t * b[1][1] + 3 * v * t * t * b[2][1] + t * t * t * b[3][1]]; };

/** หาเส้นโค้ง (cubic) ที่ทับจุดของช่วง P โดยปลายสองข้างมีทิศ t1, t2 — ไม่พอดี = แบ่งช่วงแล้วหาใหม่ */
function fitRun(P: Pt[], t1: Pt, t2: Pt, depth = 0): Bez[] {
  const a = P[0], b = P[P.length - 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (P.length === 2 || d < 1e-6) return [[a, [a[0] + (b[0] - a[0]) / 3, a[1] + (b[1] - a[1]) / 3], [a[0] + ((b[0] - a[0]) * 2) / 3, a[1] + ((b[1] - a[1]) * 2) / 3], b]];
  let u = [0]; for (let i = 1; i < P.length; i++) u.push(u[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const tot = u[u.length - 1] || 1; u = u.map((v) => v / tot);
  // หาเส้นโค้งที่ใกล้จุดที่สุด (กำลังสองน้อยสุด) สำหรับตำแหน่ง u ของแต่ละจุด
  const gen = (U: number[]): Bez => {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
    for (let i = 0; i < P.length; i++) {
      const t = U[i], v = 1 - t, b0 = v * v * v, b1 = 3 * v * v * t, b2 = 3 * v * t * t, b3 = t * t * t;
      const a1: Pt = [t1[0] * b1, t1[1] * b1], a2: Pt = [t2[0] * b2, t2[1] * b2];
      const px = P[i][0] - (a[0] * (b0 + b1) + b[0] * (b2 + b3)), py = P[i][1] - (a[1] * (b0 + b1) + b[1] * (b2 + b3));
      c00 += a1[0] * a1[0] + a1[1] * a1[1]; c01 += a1[0] * a2[0] + a1[1] * a2[1]; c11 += a2[0] * a2[0] + a2[1] * a2[1];
      x0 += a1[0] * px + a1[1] * py; x1 += a2[0] * px + a2[1] * py;
    }
    const det = c00 * c11 - c01 * c01;
    let al = Math.abs(det) > 1e-12 ? (x0 * c11 - x1 * c01) / det : 0, ar = Math.abs(det) > 1e-12 ? (c00 * x1 - c01 * x0) / det : 0;
    if (!(al > d * 1e-3) || !(ar > d * 1e-3)) al = ar = d / 3;
    return [a, [a[0] + t1[0] * al, a[1] + t1[1] * al], [b[0] + t2[0] * ar, b[1] + t2[1] * ar], b];
  };
  const errOf = (z: Bez, U: number[]) => { let w = 0, k = Math.floor(P.length / 2); for (let i = 1; i < P.length - 1; i++) { const q = bezAt(z, U[i]), e = Math.hypot(q[0] - P[i][0], q[1] - P[i][1]); if (e > w) { w = e; k = i; } } return { w, k }; };
  // ขยับตำแหน่ง u ของแต่ละจุดให้ตรงกับจุดที่ใกล้ที่สุดบนเส้นโค้ง (นิวตัน 1 รอบ) — ทำซ้ำไม่กี่รอบก่อนยอมแบ่งช่วง
  const refine = (z: Bez, U: number[]) => U.map((t, i) => {
    const v = 1 - t, q = bezAt(z, t);
    const d1: Pt = [3 * (v * v * (z[1][0] - z[0][0]) + 2 * v * t * (z[2][0] - z[1][0]) + t * t * (z[3][0] - z[2][0])), 3 * (v * v * (z[1][1] - z[0][1]) + 2 * v * t * (z[2][1] - z[1][1]) + t * t * (z[3][1] - z[2][1]))];
    const d2: Pt = [6 * (v * (z[2][0] - 2 * z[1][0] + z[0][0]) + t * (z[3][0] - 2 * z[2][0] + z[1][0])), 6 * (v * (z[2][1] - 2 * z[1][1] + z[0][1]) + t * (z[3][1] - 2 * z[2][1] + z[1][1]))];
    const ex = q[0] - P[i][0], ey = q[1] - P[i][1], den = d1[0] * d1[0] + d1[1] * d1[1] + ex * d2[0] + ey * d2[1];
    return Math.abs(den) < 1e-12 ? t : Math.min(1, Math.max(0, t - (ex * d1[0] + ey * d1[1]) / den));
  });
  let bez = gen(u), { w: worst, k: at } = errOf(bez, u);
  for (let it = 0; it < 6 && worst > FIT_TOL && worst < FIT_TOL * 40; it++) { u = refine(bez, u); bez = gen(u); ({ w: worst, k: at } = errOf(bez, u)); }
  if (worst <= FIT_TOL || depth >= 5 || P.length < 4) return [bez];
  const tc = unit(P[at - 1][0] - P[at + 1][0], P[at - 1][1] - P[at + 1][1]);
  return [...fitRun(P.slice(0, at + 1), t1, tc, depth + 1), ...fitRun(P.slice(at), [-tc[0], -tc[1]], t2, depth + 1)];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const segDist = (p: Pt, a: Pt, b: Pt) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
/** เส้นโค้งที่หาได้ ไม่หลุดจากเส้นในไฟล์เกิน 0.6 มม. ตลอดทั้งเส้น (ไม่ใช่แค่ตรงจุด) */
const hugs = (B: Bez[], P: Pt[]) => B.every((b) => { for (let i = 1; i < 24; i++) { const q = bezAt(b, i / 24); let m = Infinity; for (let j = 1; j < P.length; j++) m = Math.min(m, segDist(q, P[j - 1], P[j])); if (m > 0.06) return false; } return true; });
type Edge = { b: Bez; straight: boolean };
const lineEdge = (a: Pt, b: Pt): Edge => ({ b: [a, a, b, b], straight: true });
/**
 * ช่วงระหว่างมุม → ขอบ: หาโค้งก่อน · โค้งหลุดจากเส้นในไฟล์ (เส้นตรงยาวต่อกับโค้งมุมเล็ก ไม่มีจุดระหว่างทางให้ตรวจ
 *   — Kelly 20 โป่งออก 5 มม. · 2026-12-22) → แยกเส้นตรงยาวเป็นขอบตรง หาโค้งเฉพาะช่วงที่เหลือ · ยังหลุดอีก = ใช้เส้นตรงตามจุดในไฟล์
 */
function fitEdges(run: Pt[], t1: Pt, t2: Pt): Edge[] {
  if (run.length === 2) return [lineEdge(run[0], run[1])];
  const B = fitRun(run, t1, t2);
  if (hugs(B, run)) return B.map((b) => ({ b, straight: false }));
  const out: Edge[] = [], long = (i: number) => Math.hypot(run[i + 1][0] - run[i][0], run[i + 1][1] - run[i][1]) > 1;
  const dir = (i: number, sg: 1 | -1): Pt => unit((run[i + 1][0] - run[i][0]) * sg, (run[i + 1][1] - run[i][1]) * sg);
  for (let i = 0; i < run.length - 1;) {
    if (long(i)) { out.push(lineEdge(run[i], run[i + 1])); i++; continue; }
    let e = i; while (e < run.length - 1 && !long(e)) e++;
    const part = run.slice(i, e + 1), C = part.length > 2 ? fitRun(part, i > 0 ? dir(i - 1, 1) : t1, e < run.length - 1 ? dir(e, -1) : t2) : [];
    if (C.length && hugs(C, part)) out.push(...C.map((b) => ({ b, straight: false }))); else for (let j = 1; j < part.length; j++) out.push(lineEdge(part[j - 1], part[j]));
    i = e;
  }
  return out;
}
/** วงปิด (จุดเป็น ซม.) → รูปทรงของตัววาด: สี่เหลี่ยมตรงแกน = สี่เหลี่ยม · อื่น ๆ = เส้นทางที่มุมเป็นจุดมุม และช่วงโค้งเป็นขอบโค้ง */
export function loopShape(loop: Pt[]): Shape | null {
  // ตัดจุดซ้ำ + จุดที่อยู่บนเส้นตรงเดียวกัน
  let P = loop.filter((q, i) => { const p = loop[(i + loop.length - 1) % loop.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) > 1e-4; });
  P = P.filter((q, i) => { const p = P[(i + P.length - 1) % P.length], n = P[(i + 1) % P.length]; return Math.abs((q[0] - p[0]) * (n[1] - q[1]) - (q[1] - p[1]) * (n[0] - q[0])) > 1e-6 * Math.max(1, Math.hypot(n[0] - p[0], n[1] - p[1])); });
  if (P.length < 3) return null;
  const bx = polyBox(P);
  if (P.length === 4 && P.every(([x, y]) => (Math.abs(x - bx.x) < 1e-3 || Math.abs(x - bx.x - bx.w) < 1e-3) && (Math.abs(y - bx.y) < 1e-3 || Math.abs(y - bx.y - bx.h) < 1e-3))) return { k: "rect", x: r3(bx.x), y: r3(bx.y), w: r3(bx.w), h: r3(bx.h) };
  const n = P.length, turn = (i: number) => { const p = P[(i + n - 1) % n], q = P[i], x = P[(i + 1) % n]; return Math.abs(Math.atan2((q[0] - p[0]) * (x[1] - q[1]) - (q[1] - p[1]) * (x[0] - q[0]), (q[0] - p[0]) * (x[0] - q[0]) + (q[1] - p[1]) * (x[1] - q[1]))); };
  let corners = P.map((_, i) => i).filter((i) => turn(i) > CORNER);
  const smooth = corners.length === 0;
  if (smooth) corners = [0, Math.floor(n / 4), Math.floor(n / 2), Math.floor((3 * n) / 4)].filter((v, i, A) => A.indexOf(v) === i);   // วงโค้งล้วน (วงกลม/วงรี) = แบ่ง 4 ช่วง
  const nodes: PNode[] = [];
  corners.forEach((c, k) => {
    const e = corners[(k + 1) % corners.length], run: Pt[] = [];
    for (let i = c; ; i = (i + 1) % n) { run.push(P[i]); if (i === e && run.length > 1) break; }
    const tan = (i: number, dir: 1 | -1): Pt => (smooth ? unit((P[(i + 1) % n][0] - P[(i + n - 1) % n][0]) * dir, (P[(i + 1) % n][1] - P[(i + n - 1) % n][1]) * dir) : dir > 0 ? unit(run[1][0] - run[0][0], run[1][1] - run[0][1]) : unit(run[run.length - 2][0] - run[run.length - 1][0], run[run.length - 2][1] - run[run.length - 1][1]));
    const B = fitEdges(run, tan(c, 1), tan(e, -1));
    B.forEach(({ b, straight }, j) => {
      if (j === 0 && k === 0) nodes.push({ x: r3(b[0][0]), y: r3(b[0][1]) });
      const from = nodes[nodes.length - 1];
      if (!straight) { from.ox = r3(b[1][0] - b[0][0]); from.oy = r3(b[1][1] - b[0][1]); }
      const last = k === corners.length - 1 && j === B.length - 1, to: PNode = last ? nodes[0] : { x: r3(b[3][0]), y: r3(b[3][1]) };
      if (!straight) { to.ix = r3(b[2][0] - b[3][0]); to.iy = r3(b[2][1] - b[3][1]); }
      if (!last) nodes.push(to);
    });
  });
  return nodes.length >= 2 ? { k: "path", nodes } : null;
}

// ───────────────────────── 4) รวมเป็นชิ้น ─────────────────────────
/** หน่วยจากหัวไฟล์ DXF ($INSUNITS: 1 = นิ้ว · 4 = มม. · 5 = ซม.) — ไม่มี/ไม่รู้จัก = null */
const unitOf = (ins: number | null): DxfUnit | null => (ins === 1 ? "inch" : ins === 4 ? "mm" : ins === 5 ? "cm" : null);

/** อ่านไฟล์ DXF เป็นชิ้นแพทเทิร์น — unit ไม่ส่ง = ใช้หน่วยจากหัวไฟล์ (ไม่มี = มม.) · อ่านไม่ได้ / ไม่มีวงปิดเลย = null */
export function parseDxfPattern(text: string, unit?: DxfUnit): DxfImport | null {
  if (!/(^|\n)\s*0\s*\r?\n\s*SECTION/i.test(text)) return null;
  const { ents, insunits, spline, stacked } = readEntities(text);
  const detected = unitOf(insunits), use = unit ?? detected ?? "mm", k = DXF_UNIT_CM[use];
  if (!ents.length) return null;
  const notes = new Set<DxfNote>();
  if (spline) notes.add("spline");
  const tol = 0.02;                                                // ปลายเส้นห่างกันไม่เกิน 0.2 มม. = จุดเดียวกัน
  // ไฟล์ที่มีแต่บล็อก (ไม่ได้วางลงพื้นที่) ทุกชิ้นกองอยู่ที่จุดเดียวกัน → เรียงต่อกันทางขวา ห่างกัน 3 ซม.
  const shift = new Map<number, Pt>();
  if (stacked) {
    let cur = 0;
    for (const g of [...new Set(ents.map((e) => e.grp))]) {
      let a = Infinity, b = -Infinity, top = Infinity;
      for (const e of ents) if (e.grp === g && e.t === "poly") for (const p of e.pts) { a = Math.min(a, p[0] * k); b = Math.max(b, p[0] * k); top = Math.min(top, -p[1] * k); }
      if (a === Infinity) continue;
      shift.set(g, [cur - a, -top]); cur += b - a + 3;
    }
  }
  let off: Pt = [0, 0];
  const cm = (p: Pt): Pt => [p[0] * k + off[0], -p[1] * k + off[1]];   // หน่วยของไฟล์ → ซม. · แกน y ของ DXF ชี้ขึ้น → กลับให้ชี้ลงแบบกระดาน
  type Found = { cut: Pt[]; sew: Pt[] | null; holes: Pt[][]; inner: { pts: Pt[]; kind: InnerLine["kind"] }[]; notch: Pt[]; grain: Pt[][]; texts: string[]; grp: number };
  const found: Found[] = [];
  const groups = [...new Set(ents.map((e) => e.grp))];
  for (const g of groups) {
    const E = ents.filter((e) => e.grp === g);
    off = shift.get(g) ?? [0, 0];
    const loops: Record<"cut" | "sew" | "hole", Pt[][]> = { cut: [], sew: [], hole: [] }, openOf: Record<"cut" | "sew" | "hole", Pt[][]> = { cut: [], sew: [], hole: [] };
    const inner: Found["inner"] = [], notch: Pt[] = [], grain: Pt[][] = [];
    for (const e of E) {
      const role = roleOf(e.layer);
      if (e.t === "point") { if (role === "notch") notch.push(cm(e.p)); continue; }
      if (e.t !== "poly" || role === "skip") continue;
      const P = e.pts.map(cm);
      if (role === "notch") { notch.push(P[0]); continue; }
      if (role === "grain") { grain.push(P); continue; }
      if (role === "inner" || role === "fold") { inner.push({ pts: e.closed ? [...P, P[0]] : P, kind: role === "fold" ? "fold" : "mark" }); continue; }
      if (e.closed && P.length >= 3) loops[role].push(P); else if (P.length >= 2) openOf[role].push(P);
    }
    for (const r of ["cut", "sew", "hole"] as const) {
      const c = chain(openOf[r], tol);
      loops[r].push(...c.loops);
      // เส้นเปิดในชั้นเส้นตัด/ไม่รู้จัก = เส้นใน (ถ้าอยู่ในชิ้น) · ชั้นอื่นที่ต่อไม่ครบวง = ข้าม
      for (const P of c.rest) { if (r === "cut" && lenOf(P) > 0.3) inner.push({ pts: P, kind: "mark" }); else if (lenOf(P) > 0.3) notes.add("open"); }
    }
    let outer = loops.cut.filter((P) => !loops.cut.some((Q) => Q !== P && area(Q) > area(P) && pointInPolygon(P[0], Q)));
    if (!outer.length && loops.sew.length) { outer = loops.sew.filter((P) => !loops.sew.some((Q) => Q !== P && area(Q) > area(P) && pointInPolygon(P[0], Q))); notes.add("nocut"); }
    const texts = E.filter((e): e is Extract<Ent, { t: "text" }> => e.t === "text");
    for (const O of outer) {
      const inside = (p: Pt) => pointInPolygon(p, O);
      // เส้นเย็บทับเส้นตัดพอดี (งานหนังตัดชนขอบ ไม่มีเผื่อ) — จุดอยู่บนขอบพอดี ตรวจ "อยู่ข้างใน" ไม่ผ่าน → นับกรอบเท่ากันด้วย
      const ob = polyBox(O), same = (S: Pt[]) => { const b = polyBox(S); return Math.abs(b.x - ob.x) < 0.05 && Math.abs(b.y - ob.y) < 0.05 && Math.abs(b.w - ob.w) < 0.05 && Math.abs(b.h - ob.h) < 0.05; };
      let sew = loops.sew.filter((S) => S !== O && (inside(S[0]) || same(S))).sort((a, b) => area(b) - area(a))[0] ?? null;
      let holes = [...loops.cut, ...loops.hole].filter((H) => H !== O && inside(H[0]));
      // ไม่มีชั้นเส้นเย็บ แต่มีวงข้างในที่ใหญ่เกือบเท่าเส้นตัด (เกิน 70%) = เส้นเย็บที่อยู่ชั้นเดียวกับเส้นตัด
      if (!sew) { const big = holes.filter((H) => area(H) > area(O) * 0.7).sort((a, b) => area(b) - area(a))[0]; if (big) { sew = big; holes = holes.filter((H) => H !== big); } }
      found.push({
        cut: O, sew, holes, grp: g,
        inner: inner.filter((l) => inside(l.pts[Math.floor(l.pts.length / 2)])),
        notch: notch.filter((p) => { const pr = projectOnOutline(sew ?? O, p); return pr.d < 2.5; }),
        // ลูกศรทางผ้าที่ยาวกว่าชิ้น (CLO ใช้ 18 ซม. ทุกชิ้น) ปลายทั้งสองอยู่นอกชิ้น → นับถ้าจุดกลางอยู่ในชิ้น หรือบล็อกนี้มีชิ้นเดียว
        grain: grain.filter((P) => { const a = P[0], b = P[P.length - 1]; return inside(a) || inside(b) || inside([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) || (g !== 0 && outer.length === 1); }),
        texts: texts.filter((t) => g !== 0 || inside(cm(t.p))).map((t) => t.s),
      });
    }
  }
  if (!found.length) return null;
  // บล็อกที่ไม่ได้ถูกวาง (ทุกชิ้นกองที่จุดเดียวกัน) → เรียงต่อกันทางขวา
  let x0 = Infinity, y0 = Infinity;
  for (const f of found) { const b = polyBox(f.cut); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); }
  let n = 0, width = 0, height = 0;
  const pieces: DxfPiece[] = [];
  for (const f of found) {
    const base = f.sew ?? f.cut, sh = (p: Pt): Pt => [r3(p[0] - x0), r3(p[1] - y0)];
    const shape = loopShape(base.map(sh));
    if (!shape) continue;
    const cb = polyBox(f.cut), sb = polyBox(base);
    let allow = 0;
    if (f.sew) { const ax = (cb.w - sb.w) / 2, ay = (cb.h - sb.h) / 2; allow = Math.min(MAX_ALLOW, Math.max(0, Math.round(Math.min(ax, ay) * 10) / 10)); if (Math.abs(ax - ay) > 0.15) notes.add("uneven"); }
    const name = f.texts.map((s) => /piece\s*name\s*:\s*(.+)/i.exec(s)?.[1]?.trim()).find(Boolean) ?? "";
    const qty = f.texts.map((s) => /quantity\s*:\s*(\d+)/i.exec(s)?.[1] ?? /\sx(\d+)\s*$/i.exec(s)?.[1]).find(Boolean);
    const mat = f.texts.map((s) => /(?:material|fabric(?:\s*name)?|วัสดุ|ผ้า)\s*:\s*(.+)/i.exec(s)?.[1]?.trim()).find(Boolean) ?? "";
    const g = f.grain.sort((a, b) => lenOf(b) - lenOf(a))[0];
    const outline = base.map(sh);
    pieces.push({
      name: name.slice(0, 60), count: Math.min(999, Math.max(1, Number(qty) || 1)), shape, allow,
      holes: f.holes.map((H) => loopShape(H.map(sh))).filter((s): s is Shape => !!s).slice(0, 40),
      inner: f.inner.slice(0, 40).map((l, i) => ({ id: `dx${n}i${i}`, kind: l.kind, pts: l.pts.slice(0, 60).map(sh) })),
      notches: f.notch.map((p) => projectOnOutline(outline, sh(p)).at).slice(0, 100),
      grain: g && g.length >= 2 ? fitGrain([sh(g[0]), sh(g[g.length - 1])], outline) : null,
      at: [r3(sb.x - x0), r3(sb.y - y0)], w: Math.round(sb.w * 10) / 10, h: Math.round(sb.h * 10) / 10,
      edges: shape.k === "rect" ? 4 : shape.k === "ellipse" ? 1 : shape.nodes.length,
      ...(!f.sew && !notes.has("nocut") ? { cutOnly: true } : {}),
      ...(mat ? { material: mat.slice(0, 80) } : {}),
    });
    width = Math.max(width, cb.x - x0 + cb.w); height = Math.max(height, cb.y - y0 + cb.h);
    n++;
  }
  if (!pieces.length) return null;
  pieces.sort((a, b) => a.at[1] - b.at[1] || a.at[0] - b.at[0]);
  return { pieces, unit: use, detected, notes: [...notes], width: Math.round(width * 10) / 10, height: Math.round(height * 10) / 10 };
}

/**
 * ชิ้นที่มีแต่เส้นตัด (รอบ H): ผู้ใช้บอกว่าเส้นในไฟล์คืออะไร
 *   "cut"  = เส้นตัด (รวมเผื่อเย็บแล้ว) → หดเข้า a ซม. เป็นเส้นเย็บ + ตั้งเผื่อ a (ขนาดตัดเท่าเดิม)
 *   "sew"  = เส้นเย็บ → ตั้งเผื่อ a ออกนอก (ชิ้นตัดใหญ่ขึ้น)
 *   "none" = ใช้ตามเดิม ไม่มีเผื่อ
 *   ชิ้นที่หดไม่ได้ (เล็ก/แคบเกิน) คงเดิม และนับไว้ใน skipped
 */
export function applyCutOnly(pieces: DxfPiece[], mode: "cut" | "sew" | "none", a: number): { pieces: DxfPiece[]; skipped: number } {
  if (mode === "none" || !(a > 0)) return { pieces, skipped: 0 };
  let skipped = 0;
  const out = pieces.map((p) => {
    if (!p.cutOnly) return p;
    if (mode === "sew") return { ...p, allow: Math.min(MAX_ALLOW, r3(a)), cutOnly: false };
    const inner = offsetShape(p.shape, -a);
    if (!inner) { skipped++; return p; }
    const b = shapeBox(inner), outline = flattenShape(inner);
    return { ...p, shape: inner, allow: Math.min(MAX_ALLOW, r3(a)), at: [r3(p.at[0] + a), r3(p.at[1] + a)] as [number, number], w: Math.round(b.w * 10) / 10, h: Math.round(b.h * 10) / 10,
      notches: p.notches.map((q) => projectOnOutline(outline, q).at), edges: inner.k === "rect" ? 4 : inner.k === "ellipse" ? 1 : inner.nodes.length, cutOnly: false };
  });
  return { pieces: out, skipped };
}

// ═════════════════════════ 5) DXF ทั่วไป → ภาพวาด (Vector Editor เซสชัน 1 · สเปก 24.1 นำเข้า) ═════════════════════════
//   ใช้ตัวแตกไฟล์ (readRecords) ตัวเดียวกับแพทเทิร์น — ห้ามสร้างตัวอ่าน DXF ตัวที่ 2
//   ต่างจากแบบแพทเทิร์น: เก็บ "ทุกเส้นตามเลเยอร์" ไม่หาชิ้น · โค้งเก็บเป็นโค้งจริงใน SVG (ARC/CIRCLE/bulge/ELLIPSE = คำสั่ง A ·
//   SPLINE = เบซิเยร์จากการแทรกปม ไม่แตกเป็นเส้นสั้น ๆ) · ข้อความ TEXT/MTEXT · บล็อก (INSERT) ใส่ transform ทั้งก้อน
//   หน่วย: $INSUNITS (1 นิ้ว · 2 ฟุต · 4 มม. · 5 ซม. · 6 เมตร) · 0/ไม่มี = ต้องถามผู้ใช้ (unitMm = null)
//   ตรวจ: เส้นที่ปลายเกือบชนกัน (ช่องว่างเล็ก ๆ — dxfGaps) · เส้นซ้ำ · ไฟล์ไบนารี (อ่านไม่ได้ → แจ้ง)

export type DxfMatrix = [number, number, number, number, number, number];
export type DxfDrawEntity = { layer: string; d: string; color: string | null; m: DxfMatrix | null; closed: boolean; kind: string };
export type DxfDrawText = { layer: string; x: number; y: number; h: number; rot: number; s: string; color: string | null };
export type DxfDrawing = {
  entities: DxfDrawEntity[]; texts: DxfDrawText[];
  layers: { name: string; color: string }[];
  /** มม. ต่อ 1 หน่วยของไฟล์ ตามหัวไฟล์ · null = ไฟล์ไม่บอก (ต้องถาม) */
  unitMm: number | null;
  box: { minX: number; minY: number; maxX: number; maxY: number } | null;
  /** ปลายของเส้นเปิด (หลัง transform · หน่วยไฟล์) — ใช้หาช่องว่าง */
  ends: Pt[];
  duplicates: number; splines: number; skipped: number;
};

const INSUNITS_MM: Record<number, number> = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000 };
/** สี ACI พื้นฐาน (1-9) · 7 = ดำ/ขาว → ดำ · อื่น ๆ = ดำ */
const ACI: Record<number, string> = { 1: "#ff0000", 2: "#ffff00", 3: "#00ff00", 4: "#00ffff", 5: "#0000ff", 6: "#ff00ff", 7: "#000000", 8: "#808080", 9: "#c0c0c0" };
export const aciColor = (n: number | null | undefined): string | null => (n == null || n === 0 || n === 256 ? null : ACI[Math.abs(n)] ?? "#000000");
const f6 = (v: number) => { const r = Math.round(v * 1e6) / 1e6; return Object.is(r, -0) ? "0" : String(r); };
const mul = (A: DxfMatrix, B: DxfMatrix): DxfMatrix => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
const apply = (m: DxfMatrix | null, p: Pt): Pt => (m ? [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]] : p);
const isIdentity = (m: DxfMatrix) => m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
const MIRROR_X: DxfMatrix = [-1, 0, 0, 1, 0, 0];   // ระบบพิกัดวัตถุ (OCS) ที่ extrusion ชี้ลง (0,0,-1) = กลับแกน x

/** ส่วนโค้งตาม bulge → คำสั่ง A ของ SVG (พิกัดของไฟล์ y ชี้ขึ้น: bulge บวก = ทวนเข็ม = sweep 1) */
function bulgeArc(a: Pt, b: Pt, bulge: number): string {
  const th = 4 * Math.atan(bulge), d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (Math.abs(bulge) < 1e-9 || !(d > 1e-12)) return `L${f6(b[0])} ${f6(b[1])}`;
  const r = Math.abs(d / (2 * Math.sin(th / 2)));
  return `A${f6(r)} ${f6(r)} 0 ${Math.abs(th) > Math.PI ? 1 : 0} ${bulge > 0 ? 1 : 0} ${f6(b[0])} ${f6(b[1])}`;
}
function polyD(V: { p: Pt; b: number }[], closed: boolean): string {
  let d = `M${f6(V[0].p[0])} ${f6(V[0].p[1])}`;
  for (let i = 1; i < V.length; i++) d += bulgeArc(V[i - 1].p, V[i].p, V[i - 1].b);
  if (closed) { const last = V[V.length - 1]; if (last.b) d += bulgeArc(last.p, V[0].p, last.b); d += "Z"; }
  return d;
}

/** B-spline → เบซิเยร์ (แทรกปมแบบ Boehm จนทุกปมซ้ำ p ครั้ง) · คืน null = ทำไม่ได้ (ปลายไม่หนีบ / ดีกรี > 3) */
export function bsplineToBezier(p: number, knots: number[], ctrl: Pt[]): Pt[][] | null {
  if (p < 1 || p > 3 || ctrl.length < p + 1 || knots.length !== ctrl.length + p + 1) return null;
  const eq = (x: number, y: number) => Math.abs(x - y) < 1e-10;
  const U = knots.slice(), P = ctrl.map((q) => [q[0], q[1]] as Pt);
  for (let i = 1; i <= p; i++) if (!eq(U[i], U[0]) || !eq(U[U.length - 1 - i], U[U.length - 1])) return null;   // ปลายไม่หนีบ
  const insert = (u: number) => {
    let k = p; while (k + 1 < U.length - p - 1 && U[k + 1] <= u + 1e-12) k++;
    const Q: Pt[] = [];
    for (let i = 0; i <= P.length; i++) {
      if (i <= k - p) Q.push(P[i]);
      else if (i > k) Q.push(P[i - 1]);
      else { const den = U[i + p] - U[i], al = den > 1e-14 ? (u - U[i]) / den : 0; Q.push([(1 - al) * P[i - 1][0] + al * P[i][0], (1 - al) * P[i - 1][1] + al * P[i][1]]); }
    }
    U.splice(k + 1, 0, u); P.splice(0, P.length, ...Q);
  };
  const inner = [...new Set(U.slice(p + 1, U.length - p - 1).map((u) => Math.round(u * 1e10) / 1e10))];
  for (const u of inner) { let mult = U.filter((x) => eq(x, u)).length; while (mult < p) { insert(u); mult++; } }
  const segs: Pt[][] = [];
  for (let i = 0; i + p < P.length; i += p) segs.push(P.slice(i, i + p + 1));
  return segs;
}
/** จุดบนเส้น B-spline (มีน้ำหนักได้) แบบ de Boor — ใช้ตอนแปลงเป็นเบซิเยร์ไม่ได้ */
function deBoor(p: number, U: number[], P: Pt[], W: number[], t: number): Pt {
  let k = p; while (k < P.length - 1 && U[k + 1] <= t) k++;
  const d = Array.from({ length: p + 1 }, (_, j) => { const w = W[j + k - p] ?? 1; const q = P[j + k - p]; return [q[0] * w, q[1] * w, w]; });
  for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
    const i = j + k - p, den = U[i + p - r + 1] - U[i], al = den > 1e-14 ? (t - U[i]) / den : 0;
    for (let c = 0; c < 3; c++) d[j][c] = (1 - al) * d[j - 1][c] + al * d[j][c];
  }
  return [d[p][0] / d[p][2], d[p][1] / d[p][2]];
}

/** เส้นโค้งผ่านจุดที่กำหนด (fit points) → เบซิเยร์ (Catmull-Rom) */
function fitPointsD(F: Pt[], closed: boolean): string {
  let d = `M${f6(F[0][0])} ${f6(F[0][1])}`;
  const n = F.length, at = (i: number) => (closed ? F[(i + n) % n] : F[Math.max(0, Math.min(n - 1, i))]);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    d += `C${f6(p1[0] + (p2[0] - p0[0]) / 6)} ${f6(p1[1] + (p2[1] - p0[1]) / 6)} ${f6(p2[0] - (p3[0] - p1[0]) / 6)} ${f6(p2[1] - (p3[1] - p1[1]) / 6)} ${f6(p2[0])} ${f6(p2[1])}`;
  }
  return closed ? `${d}Z` : d;
}

/** MTEXT: ตัดรหัสจัดรูปแบบ (\P ขึ้นบรรทัด · {\fArial;…} · \H2; ฯลฯ) */
export function mtextPlain(s: string): string {
  return s.replace(/\\P/g, "\n").replace(/\\[fFhHwWqQaAcCtTpP][^;]*;/g, "").replace(/\\[LlOoKk]/g, "").replace(/\\S([^;]*);/g, "$1").replace(/[{}]/g, "").replace(/\\\\/g, "\\").trim();
}

/** อ่าน DXF แบบข้อความเป็นภาพวาด · ไฟล์ไบนารี / ไม่ใช่ DXF = null */
export function parseDxfDrawing(text: string): DxfDrawing | null {
  if (text.startsWith("AutoCAD Binary DXF")) return null;
  if (!/(^|\n)\s*0\s*\r?\n\s*SECTION/i.test(text)) return null;
  const R = readRecords(text);
  type Item = { layer: string; color: string | null; kind: string; d?: string; closed?: boolean; pts?: Pt[]; ocs?: boolean; text?: Omit<DxfDrawText, "layer" | "color"> } | { insert: string; layer: string; m: DxfMatrix; color: string | null };
  const blocks = new Map<string, { base: Pt; items: Item[] }>();
  const top: Item[] = [];
  const layerColor = new Map<string, string>();
  let section = "", table = "", block: { base: Pt; items: Item[] } | null = null, insunits: number | null = null, splines = 0, skipped = 0;
  for (let i = 0; i < R.length; i++) {
    const r = R[i];
    if (r.type === "SECTION") { section = (one(r, 2) ?? "").toUpperCase(); if (section === "HEADER") { const k = r.g.findIndex(([c, v]) => c === 9 && v.toUpperCase() === "$INSUNITS"); if (k >= 0) insunits = num(r.g.slice(k + 1).find(([c]) => c === 70)?.[1]); } continue; }
    if (r.type === "ENDSEC") { section = ""; continue; }
    if (section === "TABLES") {
      if (r.type === "TABLE") table = (one(r, 2) ?? "").toUpperCase();
      else if (r.type === "LAYER" && table === "LAYER") { const nm = one(r, 2) ?? "0"; layerColor.set(nm.toUpperCase(), aciColor(Math.abs(num(one(r, 62)) || 7)) ?? "#000000"); }
      continue;
    }
    if (r.type === "BLOCK") { block = { base: [num(one(r, 10)), num(one(r, 20))], items: [] }; blocks.set((one(r, 2) ?? "").toUpperCase(), block); continue; }
    if (r.type === "ENDBLK") { block = null; continue; }
    const into = block?.items ?? (section === "ENTITIES" ? top : null);
    if (!into) continue;
    const layer = one(r, 8) ?? "0";
    const t420 = one(r, 420);
    const color = t420 != null ? `#${(Number(t420) & 0xffffff).toString(16).padStart(6, "0")}` : aciColor(one(r, 62) != null ? num(one(r, 62)) : null);
    const ocs = num(one(r, 230)) < 0;
    const xs = all(r, 10), ys = all(r, 20);
    const P = (k: number): Pt => [xs[k] ?? 0, ys[k] ?? 0];
    if (r.type === "LINE") { const b: Pt = [num(one(r, 11)), num(one(r, 21))]; into.push({ layer, color, kind: "line", d: `M${f6(xs[0] ?? 0)} ${f6(ys[0] ?? 0)}L${f6(b[0])} ${f6(b[1])}`, closed: false, pts: [P(0), b] }); }
    else if (r.type === "LWPOLYLINE") {
      const V: { p: Pt; b: number }[] = [];
      for (const [c, v] of r.g) { if (c === 10) V.push({ p: [num(v), 0], b: 0 }); else if (c === 20 && V.length) V[V.length - 1].p[1] = num(v); else if (c === 42 && V.length) V[V.length - 1].b = num(v); }
      const closed = (num(one(r, 70)) & 1) === 1;
      if (V.length >= 2) into.push({ layer, color, kind: "polyline", d: polyD(V, closed), closed, pts: withBulges(V, closed), ocs });
    } else if (r.type === "POLYLINE") {
      const flags = num(one(r, 70)), closed = (flags & 1) === 1, V: { p: Pt; b: number }[] = [];
      for (i++; i < R.length && R[i].type === "VERTEX"; i++) { if ((num(one(R[i], 70)) & 16) === 16) continue; V.push({ p: [num(one(R[i], 10)), num(one(R[i], 20))], b: num(one(R[i], 42)) }); }
      if (i < R.length && R[i].type !== "SEQEND") i--;
      if (V.length >= 2) into.push({ layer, color, kind: "polyline", d: polyD(V, closed), closed, pts: withBulges(V, closed), ocs: ocs && (flags & 8) === 0 });
    } else if (r.type === "CIRCLE") {
      const c = P(0), rad = num(one(r, 40));
      if (rad > 0) into.push({ layer, color, kind: "circle", d: `M${f6(c[0] + rad)} ${f6(c[1])}A${f6(rad)} ${f6(rad)} 0 1 1 ${f6(c[0] - rad)} ${f6(c[1])}A${f6(rad)} ${f6(rad)} 0 1 1 ${f6(c[0] + rad)} ${f6(c[1])}Z`, closed: true, pts: arcPts(c[0], c[1], rad, rad, 0, 2 * Math.PI), ocs });
    } else if (r.type === "ARC") {
      const c = P(0), rad = num(one(r, 40)), a0 = (num(one(r, 50)) * Math.PI) / 180, a1 = (num(one(r, 51)) * Math.PI) / 180;
      let sw = a1 - a0; while (sw <= 0) sw += 2 * Math.PI;
      const s: Pt = [c[0] + rad * Math.cos(a0), c[1] + rad * Math.sin(a0)], e: Pt = [c[0] + rad * Math.cos(a1), c[1] + rad * Math.sin(a1)];
      if (rad > 0) into.push({ layer, color, kind: "arc", d: `M${f6(s[0])} ${f6(s[1])}A${f6(rad)} ${f6(rad)} 0 ${sw > Math.PI ? 1 : 0} 1 ${f6(e[0])} ${f6(e[1])}`, closed: false, pts: arcPts(c[0], c[1], rad, rad, a0, a1), ocs });
    } else if (r.type === "ELLIPSE") {
      const c = P(0), mx = num(one(r, 11)), my = num(one(r, 21)), ratio = num(one(r, 40)) || 1, t0 = num(one(r, 41)), t1 = one(r, 42) != null ? num(one(r, 42)) : 2 * Math.PI;
      const dir = ocs ? -1 : 1, rx = Math.hypot(mx, my), ry = rx * ratio, rot = (Math.atan2(my, mx) * 180) / Math.PI;
      const at = (t: number): Pt => [c[0] + mx * Math.cos(t) - dir * my * ratio * Math.sin(t), c[1] + my * Math.cos(t) + dir * mx * ratio * Math.sin(t)];
      let sw = t1 - t0; while (sw <= 1e-12) sw += 2 * Math.PI;
      const full = Math.abs(sw - 2 * Math.PI) < 1e-6, sweep = dir > 0 ? 1 : 0, A = (p: Pt, large: number) => `A${f6(rx)} ${f6(ry)} ${f6(rot)} ${large} ${sweep} ${f6(p[0])} ${f6(p[1])}`;
      const s = at(t0), pts = Array.from({ length: 33 }, (_, k) => at(t0 + (sw * k) / 32));
      if (rx > 0) into.push({ layer, color, kind: "ellipse", d: full ? `M${f6(s[0])} ${f6(s[1])}${A(at(t0 + Math.PI), 1)}${A(s, 1)}Z` : `M${f6(s[0])} ${f6(s[1])}${A(at(t1), sw > Math.PI ? 1 : 0)}`, closed: full, pts });
    } else if (r.type === "SPLINE") {
      splines++;
      const deg = num(one(r, 71)) || 3, flags = num(one(r, 70)), closed = (flags & 1) === 1;
      const U = all(r, 40), W = all(r, 41), C: Pt[] = xs.map((x, k) => [x, ys[k] ?? 0]);
      const F: Pt[] = all(r, 11).map((x, k) => [x, all(r, 21)[k] ?? 0]);
      const rational = W.length > 0 && W.some((w) => Math.abs(w - W[0]) > 1e-9);
      const segs = !rational && C.length ? bsplineToBezier(deg, U, C) : null;
      let d = "", pts: Pt[] = [];
      if (segs && segs.length) {
        d = `M${f6(segs[0][0][0])} ${f6(segs[0][0][1])}`;
        for (const s of segs) { const q = s.slice(1).map((p) => `${f6(p[0])} ${f6(p[1])}`).join(" "); d += (deg === 1 ? "L" : deg === 2 ? "Q" : "C") + q; pts.push(...s); }
      } else if (C.length > deg && U.length === C.length + deg + 1) {
        const lo = U[deg], hi = U[U.length - deg - 1], n = Math.max(16, (C.length - deg) * 16);
        pts = Array.from({ length: n + 1 }, (_, k) => deBoor(deg, U, C, W, lo + ((hi - lo) * k) / n - (k === n ? 1e-9 : 0)));
        d = pts.map((p, k) => `${k ? "L" : "M"}${f6(p[0])} ${f6(p[1])}`).join("");
      } else if (F.length >= 2) { d = fitPointsD(F, closed); pts = F; }
      else if (C.length >= 2) { pts = C; d = C.map((p, k) => `${k ? "L" : "M"}${f6(p[0])} ${f6(p[1])}`).join(""); }
      if (d) into.push({ layer, color, kind: "spline", d: closed && !d.endsWith("Z") ? `${d}Z` : d, closed, pts });
    } else if (r.type === "TEXT" || r.type === "MTEXT") {
      const raw = r.type === "MTEXT" ? mtextPlain(r.g.filter(([c]) => c === 3 || c === 1).map(([, v]) => v).join("")) : (one(r, 1) ?? "").trim();
      if (raw) into.push({ layer, color, kind: "text", text: { x: xs[0] ?? 0, y: ys[0] ?? 0, h: num(one(r, 40)) || 2.5, rot: num(one(r, 50)), s: raw }, pts: [P(0)] });
    } else if (r.type === "INSERT") {
      const ins: Pt = P(0), sx = one(r, 41) != null ? num(one(r, 41)) : 1, sy = one(r, 42) != null ? num(one(r, 42)) : 1, rot = (num(one(r, 50)) * Math.PI) / 180;
      const c = Math.cos(rot), s = Math.sin(rot);
      into.push({ insert: (one(r, 2) ?? "").toUpperCase(), layer, color, m: [c * sx, s * sx, -s * sy, c * sy, ins[0], ins[1]] });
    } else if (r.type !== "SEQEND" && r.type !== "VERTEX" && r.type !== "ATTRIB" && r.type !== "ATTDEF") skipped++;
  }

  const entities: DxfDrawEntity[] = [], texts: DxfDrawText[] = [], ends: Pt[] = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (p: Pt) => { if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; };
  const place = (list: Item[], m: DxfMatrix | null, inheritLayer: string | null, inheritColor: string | null, depth: number) => {
    for (const it of list) {
      // เลเยอร์ "0" ในบล็อก = ใช้เลเยอร์ของ INSERT · สี BYBLOCK = สีของ INSERT
      const layer = inheritLayer && it.layer === "0" ? inheritLayer : it.layer;
      const color = it.color ?? inheritColor;
      if ("insert" in it) {
        const b = blocks.get(it.insert); if (!b || depth > 6) continue;
        const local = mul(it.m, [1, 0, 0, 1, -b.base[0], -b.base[1]]);
        place(b.items, m ? mul(m, local) : local, layer, color, depth + 1);
        continue;
      }
      const mm = it.ocs ? (m ? mul(m, MIRROR_X) : MIRROR_X) : m;
      for (const p of it.pts ?? []) grow(apply(mm, p));
      if (it.text) { const p = apply(mm, [it.text.x, it.text.y]); texts.push({ layer, color, ...it.text, x: p[0], y: p[1], h: it.text.h * (mm ? Math.hypot(mm[0], mm[1]) : 1) }); continue; }
      if (!it.d) continue;
      entities.push({ layer, d: it.d, color, m: mm && !isIdentity(mm) ? mm : null, closed: !!it.closed, kind: it.kind });
      if (!it.closed && it.pts && it.pts.length >= 2) { ends.push(apply(mm, it.pts[0]), apply(mm, it.pts[it.pts.length - 1])); }
    }
  };
  place(top, null, null, null, 0);
  if (!entities.length && !texts.length) {
    // ไฟล์ที่มีแต่บล็อก ไม่ได้วางลงพื้นที่ → แสดงทุกบล็อกที่จุดเดิม
    for (const [name, b] of blocks) if (!name.startsWith("*")) place(b.items, null, null, null, 1);
  }
  // เส้นซ้ำ: เลเยอร์ + รูป + ตำแหน่งเดียวกัน
  const seen = new Set<string>(); let duplicates = 0;
  for (const e of entities) { const k = `${e.layer}|${e.d}|${e.m?.join(",") ?? ""}`; if (seen.has(k)) duplicates++; else seen.add(k); }
  const names = [...new Set([...entities.map((e) => e.layer), ...texts.map((t) => t.layer)])];
  return {
    entities, texts, ends, duplicates, splines, skipped,
    layers: names.map((name) => ({ name, color: layerColor.get(name.toUpperCase()) ?? "#000000" })),
    unitMm: insunits != null ? INSUNITS_MM[insunits] ?? null : null,
    box: minX === Infinity ? null : { minX, minY, maxX, maxY },
  };
}

/** ปลายเส้นที่ห่างกันไม่เกิน tol (หน่วยไฟล์) แต่ไม่ชนกันพอดี = ช่องว่างที่ควรเชื่อม → จุดกึ่งกลางของแต่ละช่องว่าง */
export function dxfGaps(ends: Pt[], tol: number): Pt[] {
  if (!(tol > 0) || ends.length < 2) return [];
  const eps = tol * 1e-3, cell = tol, grid = new Map<string, number[]>();
  const key = (x: number, y: number) => `${Math.floor(x / cell)}_${Math.floor(y / cell)}`;
  ends.forEach((p, i) => { const k = key(p[0], p[1]); (grid.get(k) ?? grid.set(k, []).get(k)!).push(i); });
  // ปลายที่ชนกับปลายอื่นพอดีแล้ว = ต่อกันแล้ว ไม่นับ
  const joined = new Array(ends.length).fill(false);
  const near = (i: number, f: (j: number, d: number) => void) => {
    const [x, y] = ends[i], cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const j of grid.get(`${cx + dx}_${cy + dy}`) ?? []) {
      if (j === i || (i ^ 1) === j) continue;   // ปลายอีกข้างของเส้นเดียวกัน
      f(j, Math.hypot(ends[j][0] - x, ends[j][1] - y));
    }
  };
  ends.forEach((_, i) => near(i, (_j, d) => { if (d <= eps) joined[i] = true; }));
  const out: Pt[] = [], used = new Set<number>();
  ends.forEach((p, i) => {
    if (joined[i] || used.has(i)) return;
    let best = -1, bd = Infinity;
    near(i, (j, d) => { if (!joined[j] && !used.has(j) && d > eps && d <= tol && d < bd) { best = j; bd = d; } });
    if (best >= 0) { used.add(i); used.add(best); out.push([(p[0] + ends[best][0]) / 2, (p[1] + ends[best][1]) / 2]); }
  });
  return out;
}

const escXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/**
 * ภาพวาด DXF → SVG หน่วยมิลลิเมตร (viewBox = มม. · width/height = มม. ขนาดจริง)
 *   แต่ละเลเยอร์ = <g data-layer> · เส้นอยู่ในกลุ่มกลับแกน y (DXF y ชี้ขึ้น) · ข้อความวางนอกกลุ่มกลับแกน (ตัวอักษรไม่กลับหัว)
 *   unitMm = มม. ต่อหน่วยไฟล์ (จากหัวไฟล์ หรือที่ผู้ใช้เลือก)
 */
export function dxfDrawingToSvg(dr: DxfDrawing, unitMm: number): string {
  const b = dr.box ?? { minX: 0, minY: 0, maxX: 100, maxY: 100 };
  const k = unitMm, W = Math.max(1e-3, (b.maxX - b.minX) * k), H = Math.max(1e-3, (b.maxY - b.minY) * k);
  const flip = `matrix(${f6(k)},0,0,${f6(-k)},${f6(-b.minX * k)},${f6(b.maxY * k)})`;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${f6(W)}mm" height="${f6(H)}mm" viewBox="0 0 ${f6(W)} ${f6(H)}">`;
  for (const L of dr.layers) {
    const ents = dr.entities.filter((e) => e.layer === L.name), txt = dr.texts.filter((t) => t.layer === L.name);
    if (!ents.length && !txt.length) continue;
    out += `<g data-layer="${escXml(L.name)}" inkscape:label="${escXml(L.name)}" inkscape:groupmode="layer" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape">`;
    if (ents.length) {
      out += `<g transform="${flip}" fill="none" stroke="${L.color}">`;
      for (const e of ents) out += `<path d="${e.d}"${e.m ? ` transform="matrix(${e.m.map(f6).join(",")})"` : ""}${e.color ? ` stroke="${e.color}"` : ""} stroke-width="1" vector-effect="non-scaling-stroke"/>`;
      out += "</g>";
    }
    for (const t of txt) {
      const x = (t.x - b.minX) * k, y = (b.maxY - t.y) * k;
      const lines = t.s.split("\n");
      out += `<text x="${f6(x)}" y="${f6(y)}" font-size="${f6(t.h * k)}" fill="${t.color ?? L.color}"${t.rot ? ` transform="rotate(${f6(-t.rot)} ${f6(x)} ${f6(y)})"` : ""}>${lines.length === 1 ? escXml(lines[0]) : lines.map((ln, i) => `<tspan x="${f6(x)}" dy="${i ? f6(t.h * k * 1.2) : 0}">${escXml(ln)}</tspan>`).join("")}</text>`;
    }
    out += "</g>";
  }
  return `${out}</svg>`;
}
