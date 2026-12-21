/**
 * 📦 แผ่นกั้นไขว้แยก (รอบ 2 · เจ้าของเลือก 2026-12-20 · ข้อเสนอ 5)
 *   แผ่นยาว (ตามความยาว W) ร่องจากบนลงครึ่ง · แผ่นสั้น (ตามความกว้าง D) ร่องจากล่างขึ้นครึ่ง → สอดไขว้เป็นช่อง cols × rows
 *   ใช้ 2 ทาง: (1) แบบเดี่ยว "แผ่นกั้นไขว้" กรอกขนาดด้านในกล่อง (2) ตัวเสริมของกล่องทรงปลอก (สวิตช์ "ใส่แผ่นกั้นไขว้") คำนวณจากกล่องที่ทำอยู่
 *   ชิ้นไม่มีรอยพับ → แผงต่อช่อง (ให้ใส่ลาย/เลือกได้ทีละช่อง) · ชิ้นเดียวกันตัดหลายแผ่น = perSet
 *   ⚠️ ห้ามเรียกค่าจาก @/lib/box-studio นอกฟังก์ชัน
 */
import { baseKitDoc, mul4, paramOf, round, rotX4, tr4, trayGeo, trayMatrices, trayPart, type BoxDoc, type FieldDef, type Generated, type Issue, type Mat4, type Part, type Pt, type ScenePiece } from "@/lib/box-studio";
import { makePhases, phaseAt, Q, sceneOf } from "./fold-kit";
import type { BoxTemplate, FlatDim } from "./types";

export type DividerSpec = {
  /** ช่องด้านในที่แผ่นกั้นต้องพอดี (ยาว × กว้าง) และความสูงแผ่น */
  L: number; Wd: number; Hd: number; t: number;
  cols: number; rows: number;
  /** เว้นจากผนังกล่องแต่ละปลาย */
  clear: number;
  /** ตำแหน่งศูนย์แผ่นสั้นตามความยาว / แผ่นยาวตามความกว้าง (มม. จากผนังในซ้าย/หน้า) — ไม่ใส่ = แบ่งเท่า (ช่องไม่เท่ากัน 2026-12-21) */
  xs?: number[]; zs?: number[];
  /** รัศมีรอยเว้านิ้วที่ขอบบนกลางแต่ละช่อง (0 = ไม่มี) */
  finger?: number;
};

/** ตำแหน่งศูนย์แผ่นกั้นแบ่งเท่า (หักความหนาแผ่นให้ช่องกว้างเท่ากันจริง) */
export function equalCenters(span: number, cells: number, t: number): number[] {
  const n = Math.max(1, Math.round(cells)), cell = (span - (n - 1) * t) / n;
  return Array.from({ length: n - 1 }, (_, i) => round((i + 1) * cell + i * t + t / 2, 2));
}
/** ตำแหน่งที่ใช้จริง: ตำแหน่งที่ลากไว้ถ้าจำนวนตรง ไม่งั้นแบ่งเท่า */
export function dividerCenters(s: DividerSpec): { xs: number[]; zs: number[] } {
  const ok = (v: number[] | undefined, n: number, span: number) => !!v && v.length === n - 1 && v.every((x, i) => Number.isFinite(x) && x > 0 && x < span && (i === 0 || x > v[i - 1]));
  return {
    xs: ok(s.xs, s.cols, s.L) ? s.xs!.map((x) => round(x, 2)) : equalCenters(s.L, s.cols, s.t),
    zs: ok(s.zs, s.rows, s.Wd) ? s.zs!.map((x) => round(x, 2)) : equalCenters(s.Wd, s.rows, s.t),
  };
}
/** ขนาดช่องจริง (หักความหนาแผ่น) ตามแนวหนึ่ง */
export function cellWidths(span: number, centers: number[], t: number): number[] {
  const edges = [0, ...centers, span];
  return edges.slice(1).map((e, i) => round(e - edges[i] - (i > 0 ? t / 2 : 0) - (i < centers.length ? t / 2 : 0), 2));
}

/** เสนอจำนวนช่องจากของที่จะใส่ (ชิ้นละช่อง · เผื่อหลวม gap มม.) — หมุนของได้ · เลือกช่องน้อยสุดที่พอ แล้วช่องใหญ่สุด */
export function suggestCells(L: number, Wd: number, t: number, item: { a: number; b: number; n: number }, gap = 2): { cols: number; rows: number; fits: boolean; cellL: number; cellW: number } | null {
  if (!(item.a > 0 && item.b > 0 && item.n >= 1)) return null;
  const n = Math.round(item.n);
  let best: { cols: number; rows: number; fits: boolean; cellL: number; cellW: number; score: number } | null = null;
  for (const [a, b] of [[item.a, item.b], [item.b, item.a]]) {
    const maxC = Math.max(1, Math.floor((L + t) / (a + gap + t))), maxR = Math.max(1, Math.floor((Wd + t) / (b + gap + t)));
    for (let c = 1; c <= Math.min(12, maxC); c++) for (let r = 1; r <= Math.min(12, maxR); r++) {
      if (c * r < Math.max(2, n)) continue;
      const cellL = (L - (c - 1) * t) / c, cellW = (Wd - (r - 1) * t) / r;
      const score = c * r * 1e6 - Math.min(cellL - a, cellW - b);
      if (!best || score < best.score) best = { cols: c, rows: r, fits: true, cellL: round(cellL, 1), cellW: round(cellW, 1), score };
    }
    if (!best) {
      const c = Math.min(12, maxC), r = Math.min(12, maxR);
      if (c * r >= 1) { const cand = { cols: c, rows: r, fits: false, cellL: round((L - (c - 1) * t) / c, 1), cellW: round((Wd - (r - 1) * t) / r, 1), score: Infinity }; best = cand; }
    }
  }
  if (!best) return null;
  const { score: _s, ...out } = best; void _s;
  return out;
}

/** รอยเว้านิ้วครึ่งวงกลม ลงจากขอบบน (y=0) กลางช่อง */
function fingerArc(cx: number, R: number): Pt[] {
  const N = 10;
  return Array.from({ length: N + 1 }, (_, i) => { const a = Math.PI - (i * Math.PI) / N; return [round(cx + R * Math.cos(a), 3), round(R * Math.sin(a), 3)] as Pt; });
}
const PV = (d: BoxDoc, k: string) => paramOf(d.parameters, k);

/** แผ่นกั้นยาว (code ตามที่ส่งมา) + แผ่นสั้น — คืนเฉพาะชิ้นที่มีจำนวน > 0 */
export function dividerParts(s: DividerSpec, codes: { long: string; short: string } = { long: "divider", short: "divider-x" }): Part[] {
  const out: Part[] = [];
  const sw = round(Math.max(s.t + 0.5, 1), 2);
  const cen = dividerCenters(s);
  const mk = (code: string, th: string, en: string, len: number, centers: number[], fromTop: boolean, count: number): Part => {
    // ร่องที่ศูนย์แผ่นที่สอดไขว้ (วัดจากผนังกล่อง → ลบระยะเว้นปลาย)
    const xs = centers.map((c) => round(c - s.clear, 2));
    const H = s.Hd, half = round(H / 2 + 0.5, 2);
    // รอยเว้านิ้วกลางแต่ละช่อง (ขอบบน) — ช่องแคบ/แผ่นเตี้ยเกินข้าม
    const R = s.finger && s.finger > 0 ? Math.min(s.finger, H * 0.4) : 0;
    const bounds = [0, ...xs.map((x) => x), len];
    const notches = R ? bounds.slice(1).map((b1, i) => {
      const a = bounds[i] + (i > 0 ? sw / 2 : 0), b = b1 - (i < xs.length ? sw / 2 : 0);
      return b - a >= 2 * R + 6 ? round((a + b) / 2, 3) : null;
    }).filter((x): x is number => x !== null) : [];
    type Feat = { x: number; pts: Pt[] };
    const feats: Feat[] = notches.map((cx) => ({ x: cx, pts: fingerArc(cx, R) }));
    if (fromTop) for (const x of xs) feats.push({ x, pts: [[x - sw / 2, 0], [x - sw / 2, half], [x + sw / 2, half], [x + sw / 2, 0]] });
    feats.sort((p, q) => p.x - q.x);
    const outline: Pt[] = [[0, 0]];
    for (const f of feats) outline.push(...f.pts);
    outline.push([len, 0], [len, H]);
    if (!fromTop) for (const x of [...xs].reverse()) outline.push([x + sw / 2, H], [x + sw / 2, H - half], [x - sw / 2, H - half], [x - sw / 2, H]);
    outline.push([0, H]);
    const edges = [0, ...xs, len];
    const panels = edges.slice(1).map((x1, i) => ({ id: `c${i + 1}`, th: `ช่อง ${i + 1}`, en: `Cell ${i + 1}`, poly: [[edges[i], 0], [x1, 0], [x1, H], [edges[i], H]] as Pt[] }));
    return { code, th, en, outline, creases: [], glue: [], panels, w: round(len, 2), h: round(H, 2), perSet: count, flute: { th: "ลอนตั้ง (ขนานความสูง)", en: "Vertical flute" } };
  };
  const nl = s.rows - 1, ns = s.cols - 1;
  if (nl > 0) out.push(mk(codes.long, `แผ่นกั้นยาว ×${nl}`, `Long divider ×${nl}`, round(s.L - 2 * s.clear, 2), cen.xs, true, nl));
  if (ns > 0) out.push(mk(codes.short, `แผ่นกั้นสั้น ×${ns}`, `Short divider ×${ns}`, round(s.Wd - 2 * s.clear, 2), cen.zs, false, ns));
  return out;
}

const F = {
  cols: { key: "cols", th: "จำนวนช่องตามความยาว", en: "Cells along length", group: "cells" },
  rows: { key: "rows", th: "จำนวนช่องตามความกว้าง", en: "Cells along width", group: "cells" },
  clear: { key: "clear", th: "เว้นจากผนังกล่อง", en: "Gap to box wall", group: "cells", hint: "ต่อปลาย · ให้สอดลงกล่องได้" },
  finger: { key: "finger", th: "รอยเว้านิ้ว (รัศมี)", en: "Finger notch (radius)", group: "extras", hint: "0 = ไม่มี · เว้าครึ่งวงกลมที่ขอบบนกลางช่อง หยิบของง่าย", zeroOk: true },
  trayH: { key: "trayH", th: "ถาดชั้นบนสูง", en: "Top tray height", group: "extras", hint: "0 = ไม่มี · ถาดตื้นวางบนแผ่นกั้น ยกออกได้ (แผ่นกั้นเตี้ยลงให้เอง)", zeroOk: true },
} satisfies Record<string, FieldDef>;
export const DIVIDER_FIELDS = F;

/** ตรวจค่าช่องแผ่นกั้น (ใช้ทั้งแบบเดี่ยวและตัวเสริม) */
export function dividerChecks(s: DividerSpec, out: Issue[]) {
  const err = (field: string, th: string, en: string) => out.push({ level: "error", field, th, en });
  for (const k of ["cols", "rows"] as const) {
    if (!Number.isInteger(s[k]) || s[k] < 1 || s[k] > 12) err(k, "จำนวนช่องต้องเป็นจำนวนเต็ม 1-12", "Cell count must be a whole number 1–12");
  }
  if (s.cols * s.rows < 2) err("cols", "ต้องมีอย่างน้อย 2 ช่อง", "Needs at least 2 cells");
  const cell = Math.min(s.L / s.cols, s.Wd / s.rows);
  if (cell < s.t * 6) err("cols", `ช่องเล็กเกินไป (${round(cell, 1)} มม.) — ลดจำนวนช่อง`, `Cells are too small (${round(cell, 1)} mm) — use fewer cells`);
  if (s.clear < 0 || s.clear * 4 > Math.min(s.L, s.Wd) / Math.max(s.cols, s.rows)) err("clear", "ระยะเว้นผนังไม่สมเหตุผล", "Gap to wall is not sensible");
  if (s.finger && (s.finger < 4 || s.finger > 25)) err("finger", "รอยเว้านิ้ว 4-25 มม. (0 = ไม่มี)", "Finger notch 4–25 mm (0 = none)");
  const cw = [...cellWidths(s.L, dividerCenters(s).xs, s.t), ...cellWidths(s.Wd, dividerCenters(s).zs, s.t)];
  if (cw.some((w) => w < Math.max(10, s.t * 4))) err("cols", "มีช่องแคบเกินไป — ลากเส้นแบ่งให้ห่างกันขึ้น", "A cell is too narrow — drag the lines further apart");
  if (s.Hd < s.t * 6) err("H", `แผ่นกั้นเตี้ยเกินไป (ต้องมากกว่า ${round(s.t * 6, 2)} มม.)`, `Divider is too low (> ${round(s.t * 6, 2)} mm)`);
}

const num0 = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
/** ถาดชั้นบน: สูง trayH · ขนาดฐาน = ช่องในกล่องลบระยะเว้นและความหนา · วางบนแผ่นกั้น */
const trayOf = (d: BoxDoc) => {
  const p = d.parameters, h = num0(PV(d, "trayH")), c = PV(d, "clear");
  return h ? { h, W: round(p.W - 2 * c - p.t, 2), D: round(p.D - 2 * c - p.t, 2) } : null;
};
const specOf = (d: BoxDoc): DividerSpec => {
  const p = d.parameters, tray = trayOf(d);
  return {
    L: p.W, Wd: p.D, t: p.t, cols: PV(d, "cols"), rows: PV(d, "rows"), clear: PV(d, "clear"),
    Hd: tray ? round(p.H - tray.h - p.t - 1, 2) : p.H,
    xs: d.options.gridX, zs: d.options.gridZ, finger: num0(PV(d, "finger")),
  };
};
/** ถาดชั้นบน (ใช้สูตรถาดกลาง trayPart) + รูนิ้วยกที่ผนังหน้า */
function trayPartOf(d: BoxDoc) {
  const tr = trayOf(d); if (!tr) return null;
  const { x0, x1, y1 } = trayGeo(tr.W, tr.D, tr.h);
  const cx = (x0 + x1) / 2, cy = y1 + tr.h - Math.min(14, tr.h * 0.45), hw = 15, hh = Math.min(6, tr.h * 0.2);
  const hole: Pt[] = tr.h >= 25 ? [...Array.from({ length: 7 }, (_, i) => { const a = Math.PI / 2 + (i * Math.PI) / 6; return [round(cx - hw + hh + hh * Math.cos(a), 3), round(cy - hh * Math.sin(a), 3)] as Pt; }),
    ...Array.from({ length: 7 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 6; return [round(cx + hw - hh + hh * Math.cos(a), 3), round(cy - hh * Math.sin(a), 3)] as Pt; })] : [];
  return trayPart("tray", "ถาดชั้นบน (ยกออกได้)", "Top tray (lift-out)", tr.W, tr.D, tr.h, d.parameters, hole.length ? [hole] : [], `วางบนแผ่นกั้น · สูง ${tr.h} มม.${hole.length ? " · รูนิ้วยกที่ผนังหน้า" : ""}`);
}
const CODES = { long: "body", short: "divider" };
const phases = (d?: BoxDoc) => makePhases([["long", 1, "ตั้งแผ่นกั้นยาว (ร่องหงายขึ้น)", "Stand the long dividers (slots up)"], ["short", 1, "สอดแผ่นกั้นสั้นลงร่อง (ร่องคว่ำลง)", "Slide the short dividers down into the slots"],
  ...(d && trayOf(d) ? [["tray", 1, "พับถาดชั้นบน วางบนแผ่นกั้น", "Fold the top tray and rest it on the dividers"] as [string, number, string, string]] : [])]);

export const crossDivider: BoxTemplate = {
  id: "cross-divider", th: "แผ่นกั้นไขว้", en: "Cross divider",
  hintTh: "แผ่นกั้นสอดไขว้แบ่งช่องในกล่อง กรอกขนาดด้านในกล่อง + จำนวนช่อง", hintEn: "Interlocking dividers for a box — enter the box inside size and cell count",
  code: "≈ FEFCO 09xx", category: "tray", icon: "i:layout-grid",
  fields: { size: ["W", "D", "H"], material: ["t", "G"], cells: ["cols", "rows", "clear"], extras: ["finger", "trayH"] },
  extraFields: [F.cols, F.rows, F.clear, F.finger, F.trayH],
  groups: { cells: { th: "ช่องแบ่ง", en: "Cells", icon: "i:layout-grid" }, extras: { th: "หยิบง่าย · ชั้นบน", en: "Easy grip · top tray", icon: "i:hand-finger" } },
  // ขนาด = ด้านในของกล่องที่มีอยู่ ตรง ๆ (ไม่หักค่าเผื่อพับ — ระยะเว้นผนังอยู่ใน "เว้นจากผนังกล่อง")
  sizeAllow: { W: 0, D: 0, H: 0 },
  defaults: () => {
    const d = baseKitDoc("cross-divider", { cols: 3, rows: 3, clear: 1, finger: 0, trayH: 0 });
    Object.assign(d.parameters, { W: 300, D: 200, H: 150, t: 3, G: 20 });
    d.parameters.F = d.parameters.H;
    d.material = "ลูกฟูก 3 ชั้น ลอน C";
    return d;
  },
  validate: (d) => {
    const out: Issue[] = []; dividerChecks(specOf(d), out);
    const tr = trayOf(d);
    if (tr) {
      if (tr.h < 15) out.push({ level: "error", field: "trayH", th: "ถาดชั้นบนต้องสูงอย่างน้อย 15 มม. (0 = ไม่มี)", en: "Top tray must be at least 15 mm (0 = none)" });
      if (2 * d.parameters.G >= tr.D) out.push({ level: "error", field: "G", th: "ปีกกาวของถาดชั้นบนกว้างเกิน — ลด G", en: "Top tray glue flaps too wide — reduce G" });
      if (3 * d.parameters.r >= tr.h) out.push({ level: "warning", field: "trayH", th: "ถาดชั้นบนเตี้ยมากเทียบกับระยะหลบปีก", en: "Top tray is low compared with the flap relief" });
    }
    return out;
  },
  generate: (d): Generated => {
    const s = specOf(d), parts = dividerParts(s, CODES);
    if (parts[0] && parts[0].code !== "body") parts[0] = { ...parts[0], code: "body" };   // ชิ้นแรกต้องเป็น body เสมอ (ระบบกลาง)
    const tray = trayPartOf(d); if (tray) parts.push(tray);
    return {
      parts, body: parts[0], geo: { x0: 0, x1: parts[0]?.w ?? 0, y0: 0, y1: s.Hd, cx: (parts[0]?.w ?? 0) / 2, cy: s.Hd / 2 },
      slots: null, divider: null, envelope: [round(s.L - 2 * s.clear, 2), round(s.Wd - 2 * s.clear, 2), round(tray ? d.parameters.H - 1 : s.Hd, 2)],
      inner: [Math.min(...cellWidths(s.L, dividerCenters(s).xs, s.t)), Math.min(...cellWidths(s.Wd, dividerCenters(s).zs, s.t))], piecesPerSet: parts.reduce((n, p) => n + p.perSet, 0),
    };
  },
  phases,
  scene: (d, g, pct) => {
    const s = specOf(d), ph = phases(d);
    const out = dividerSceneByCode(s, g.parts.filter((p) => p.code !== "tray"), "body", phaseAt(ph, "long", pct), phaseAt(ph, "short", pct));
    const tray = g.parts.find((p) => p.code === "tray"), tr = trayOf(d);
    const kTray = tr ? phaseAt(ph, "tray", pct) : 0;
    if (tray && tr && kTray > 0) {   // ถาดโผล่เมื่อถึงขั้นของมัน (ไม่บังแผ่นกั้นตอนประกอบ)
      const k = kTray, geo = trayGeo(tr.W, tr.D, tr.h);
      const mats = trayMatrices(geo, s.t, { walls: k * Q, sides: k * Q, flaps: k * Q });
      const place = tr4(0, s.Hd + 0.5 + (1 - k) * Math.max(40, tr.h), 0);
      for (const pn of tray.panels) out.push({
        key: `tray:${pn.id}`, pick: "tray", code: "tray", panel: pn.id, poly: pn.poly, holes: pn.holes ?? [], thick: s.t, opacity: 1,
        tone: pn.id.startsWith("flap") ? "flap" : "lid", m: mul4(place, mul4(mats[pn.id], tr4(-geo.cx, 0, -geo.cy))),
      });
    }
    return out;
  },
  dims: (d, g) => {
    const b = g.body, out: FlatDim[] = [
      { a: [0, b.h], b: [b.w, b.h], off: 0, value: b.w, outer: true },
      { a: [b.w, 0], b: [b.w, b.h], off: 0, value: b.h, vertical: true, outer: true },
    ];
    return out;
  },
  handles: () => [],
  panelField: {},
  printable: (_d, g) => g.parts,
  guideTh: (d) => {
    const s = specOf(d);
    return {
      summary: `แผ่นกั้นไขว้ · ${d.material} หนา ${s.t} มม. · ช่องในกล่อง ${s.L} × ${s.Wd} มม. · แผ่นสูง ${s.Hd} มม. · ${s.cols} × ${s.rows} ช่อง (ช่องยาว ${cellWidths(s.L, dividerCenters(s).xs, s.t).join("/")} · กว้าง ${cellWidths(s.Wd, dividerCenters(s).zs, s.t).join("/")} มม.)${trayOf(d) ? ` · ถาดชั้นบนสูง ${trayOf(d)!.h} มม.` : ""}`,
      steps: ["1. ตัดตามเส้นแดง (ร่องตัดทะลุครึ่งแผ่น)", `2. ตั้งแผ่นยาว ${s.rows - 1} แผ่น ร่องหงายขึ้น`, `3. สอดแผ่นสั้น ${s.cols - 1} แผ่น ร่องคว่ำลง ไขว้กันจนสุด`, "4. วางทั้งชุดลงในกล่อง", ...(trayOf(d) ? ["5. พับถาดชั้นบน ทากาวปีก 4 มุม วางบนแผ่นกั้น"] : [])].join("\n"),
    };
  },
};

/** ฉากแยกชิ้นยาว/สั้นจาก code (ใช้ทั้งแบบเดี่ยวและตัวเสริม) */
export function dividerSceneByCode(s: DividerSpec, parts: Part[], longCode: string, kLong: number, kShort: number, baseY = 0): ScenePiece[] {
  const longs = parts.filter((p) => p.code === longCode && s.rows > 1), shorts = parts.filter((p) => !longs.includes(p));
  return [...dividerPieces(s, longs, true, kLong, baseY), ...dividerPieces(s, shorts, false, kShort, baseY)];
}
function dividerPieces(s: DividerSpec, parts: Part[], long: boolean, k: number, baseY: number): ScenePiece[] {
  const out: ScenePiece[] = [];
  const cen = dividerCenters(s);
  const stand: Mat4 = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  const standZ: Mat4 = [0, 0, 1, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  for (const part of parts) for (let i = 0; i < part.perSet; i++) {
    const at = long ? -s.Wd / 2 + cen.zs[i] : -s.L / 2 + cen.xs[i];
    const m = long
      ? mul4(tr4(-part.w / 2, baseY, at), mul4(rotX4(-(1 - k) * Q), mul4(tr4(0, s.Hd, 0), stand)))
      : mul4(tr4(at, baseY + (1 - k) * s.Hd * 1.1, -part.w / 2), mul4(tr4(0, s.Hd, 0), standZ));
    const mats = Object.fromEntries(part.panels.map((pn) => [pn.id, m]));
    for (const pc of sceneOf(part, mats, { thick: s.t, tone: () => "divider" })) out.push({ ...pc, key: `${pc.key}#${i}`, pick: part.code });
  }
  return out;
}

/** ผังมองจากบนของแผ่นกั้นไขว้ (ใช้กับ GridTopView): ช่องใน = ขนาดด้านในกล่อง · เส้น = ตำแหน่งที่ใช้จริง */
export function crossDividerLines(d: BoxDoc): { inner: { W: number; D: number }; dt: number; lines: { x: number[]; z: number[] } } {
  const s = specOf(d), c = dividerCenters(s);
  return { inner: { W: s.L, D: s.Wd }, dt: s.t, lines: { x: c.xs, z: c.zs } };
}
/** ลากเส้นในผังแล้ว: จำนวนช่องตามจำนวนเส้น (เพิ่ม/เอาออกเส้น = เปลี่ยนจำนวนช่อง) */
export function crossDividerGridPatch(d: BoxDoc, patch: { gridX?: number[]; gridZ?: number[] }): BoxDoc {
  const cur = crossDividerLines(d).lines;
  const gx = patch.gridX ?? cur.x, gz = patch.gridZ ?? cur.z;
  return { ...d, parameters: { ...d.parameters, cols: gx.length + 1, rows: gz.length + 1 } as BoxDoc["parameters"], options: { ...d.options, gridX: gx, gridZ: gz } };
}
