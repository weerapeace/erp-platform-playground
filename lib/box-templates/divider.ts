/**
 * 📦 แผ่นกั้นไขว้แยก (รอบ 2 · เจ้าของเลือก 2026-12-20 · ข้อเสนอ 5)
 *   แผ่นยาว (ตามความยาว W) ร่องจากบนลงครึ่ง · แผ่นสั้น (ตามความกว้าง D) ร่องจากล่างขึ้นครึ่ง → สอดไขว้เป็นช่อง cols × rows
 *   ใช้ 2 ทาง: (1) แบบเดี่ยว "แผ่นกั้นไขว้" กรอกขนาดด้านในกล่อง (2) ตัวเสริมของกล่องทรงปลอก (สวิตช์ "ใส่แผ่นกั้นไขว้") คำนวณจากกล่องที่ทำอยู่
 *   ชิ้นไม่มีรอยพับ → แผงต่อช่อง (ให้ใส่ลาย/เลือกได้ทีละช่อง) · ชิ้นเดียวกันตัดหลายแผ่น = perSet
 *   ⚠️ ห้ามเรียกค่าจาก @/lib/box-studio นอกฟังก์ชัน
 */
import { baseKitDoc, mul4, paramOf, round, rotX4, tr4, type BoxDoc, type FieldDef, type Generated, type Issue, type Mat4, type Part, type Pt, type ScenePiece } from "@/lib/box-studio";
import { makePhases, phaseAt, Q, sceneOf } from "./fold-kit";
import type { BoxTemplate, FlatDim } from "./types";

export type DividerSpec = {
  /** ช่องด้านในที่แผ่นกั้นต้องพอดี (ยาว × กว้าง) และความสูงแผ่น */
  L: number; Wd: number; Hd: number; t: number;
  cols: number; rows: number;
  /** เว้นจากผนังกล่องแต่ละปลาย */
  clear: number;
};
const PV = (d: BoxDoc, k: string) => paramOf(d.parameters, k);

/** แผ่นกั้นยาว (code ตามที่ส่งมา) + แผ่นสั้น — คืนเฉพาะชิ้นที่มีจำนวน > 0 */
export function dividerParts(s: DividerSpec, codes: { long: string; short: string } = { long: "divider", short: "divider-x" }): Part[] {
  const out: Part[] = [];
  const sw = round(Math.max(s.t + 0.5, 1), 2);
  const mk = (code: string, th: string, en: string, len: number, span: number, cuts: number, fromTop: boolean, count: number): Part => {
    // ร่องตำแหน่ง i × span/cuts จากผนังกล่อง (ลบระยะเว้นปลาย)
    const xs = Array.from({ length: cuts - 1 }, (_, i) => round(((i + 1) * span) / cuts - s.clear, 2));
    const H = s.Hd, half = round(H / 2 + 0.5, 2);
    const outline: Pt[] = [];
    if (fromTop) {
      outline.push([0, 0]);
      for (const x of xs) outline.push([x - sw / 2, 0], [x - sw / 2, half], [x + sw / 2, half], [x + sw / 2, 0]);
      outline.push([len, 0], [len, H], [0, H]);
    } else {
      outline.push([0, 0], [len, 0], [len, H]);
      for (const x of [...xs].reverse()) outline.push([x + sw / 2, H], [x + sw / 2, H - half], [x - sw / 2, H - half], [x - sw / 2, H]);
      outline.push([0, H]);
    }
    const edges = [0, ...xs, len];
    const panels = edges.slice(1).map((x1, i) => ({ id: `c${i + 1}`, th: `ช่อง ${i + 1}`, en: `Cell ${i + 1}`, poly: [[edges[i], 0], [x1, 0], [x1, H], [edges[i], H]] as Pt[] }));
    return { code, th, en, outline, creases: [], glue: [], panels, w: round(len, 2), h: round(H, 2), perSet: count, flute: { th: "ลอนตั้ง (ขนานความสูง)", en: "Vertical flute" } };
  };
  const nl = s.rows - 1, ns = s.cols - 1;
  if (nl > 0) out.push(mk(codes.long, `แผ่นกั้นยาว ×${nl}`, `Long divider ×${nl}`, round(s.L - 2 * s.clear, 2), s.L, s.cols, true, nl));
  if (ns > 0) out.push(mk(codes.short, `แผ่นกั้นสั้น ×${ns}`, `Short divider ×${ns}`, round(s.Wd - 2 * s.clear, 2), s.Wd, s.rows, false, ns));
  return out;
}

const F = {
  cols: { key: "cols", th: "จำนวนช่องตามความยาว", en: "Cells along length", group: "cells" },
  rows: { key: "rows", th: "จำนวนช่องตามความกว้าง", en: "Cells along width", group: "cells" },
  clear: { key: "clear", th: "เว้นจากผนังกล่อง", en: "Gap to box wall", group: "cells", hint: "ต่อปลาย · ให้สอดลงกล่องได้" },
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
  if (s.Hd < s.t * 6) err("H", `แผ่นกั้นเตี้ยเกินไป (ต้องมากกว่า ${round(s.t * 6, 2)} มม.)`, `Divider is too low (> ${round(s.t * 6, 2)} mm)`);
}

const specOf = (d: BoxDoc): DividerSpec => ({ L: d.parameters.W, Wd: d.parameters.D, Hd: d.parameters.H, t: d.parameters.t, cols: PV(d, "cols"), rows: PV(d, "rows"), clear: PV(d, "clear") });
const CODES = { long: "body", short: "divider" };
const phases = () => makePhases([["long", 1, "ตั้งแผ่นกั้นยาว (ร่องหงายขึ้น)", "Stand the long dividers (slots up)"], ["short", 1, "สอดแผ่นกั้นสั้นลงร่อง (ร่องคว่ำลง)", "Slide the short dividers down into the slots"]]);

export const crossDivider: BoxTemplate = {
  id: "cross-divider", th: "แผ่นกั้นไขว้", en: "Cross divider",
  hintTh: "แผ่นกั้นสอดไขว้แบ่งช่องในกล่อง กรอกขนาดด้านในกล่อง + จำนวนช่อง", hintEn: "Interlocking dividers for a box — enter the box inside size and cell count",
  code: "≈ FEFCO 09xx", category: "tray", icon: "i:layout-grid",
  fields: { size: ["W", "D", "H"], material: ["t"], cells: ["cols", "rows", "clear"] },
  extraFields: [F.cols, F.rows, F.clear],
  groups: { cells: { th: "ช่องแบ่ง", en: "Cells", icon: "i:layout-grid" } },
  sizeAllow: { W: 1, D: 1, H: 0.5 },
  defaults: () => {
    const d = baseKitDoc("cross-divider", { cols: 3, rows: 3, clear: 1 });
    Object.assign(d.parameters, { W: 300, D: 200, H: 150, t: 3, G: 20 });
    d.parameters.F = d.parameters.H;
    d.material = "ลูกฟูก 3 ชั้น ลอน C";
    return d;
  },
  validate: (d) => { const out: Issue[] = []; dividerChecks(specOf(d), out); return out; },
  generate: (d): Generated => {
    const s = specOf(d), parts = dividerParts(s, CODES);
    if (parts[0] && parts[0].code !== "body") parts[0] = { ...parts[0], code: "body" };   // ชิ้นแรกต้องเป็น body เสมอ (ระบบกลาง)
    return {
      parts, body: parts[0], geo: { x0: 0, x1: parts[0]?.w ?? 0, y0: 0, y1: s.Hd, cx: (parts[0]?.w ?? 0) / 2, cy: s.Hd / 2 },
      slots: null, divider: null, envelope: [round(s.L - 2 * s.clear, 2), round(s.Wd - 2 * s.clear, 2), round(s.Hd, 2)],
      inner: [round(s.L / s.cols, 2), round(s.Wd / s.rows, 2)], piecesPerSet: parts.reduce((n, p) => n + p.perSet, 0),
    };
  },
  phases,
  scene: (d, g, pct) => {
    const s = specOf(d), ph = phases();
    return dividerSceneByCode(s, g.parts, "body", phaseAt(ph, "long", pct), phaseAt(ph, "short", pct));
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
      summary: `แผ่นกั้นไขว้ · ${d.material} หนา ${s.t} มม. · ช่องในกล่อง ${s.L} × ${s.Wd} มม. สูง ${s.Hd} มม. · ${s.cols} × ${s.rows} ช่อง (ช่องละ ~${round(s.L / s.cols, 1)} × ${round(s.Wd / s.rows, 1)} มม.)`,
      steps: ["1. ตัดตามเส้นแดง (ร่องตัดทะลุครึ่งแผ่น)", `2. ตั้งแผ่นยาว ${s.rows - 1} แผ่น ร่องหงายขึ้น`, `3. สอดแผ่นสั้น ${s.cols - 1} แผ่น ร่องคว่ำลง ไขว้กันจนสุด`, "4. วางทั้งชุดลงในกล่อง"].join("\n"),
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
  const stand: Mat4 = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  const standZ: Mat4 = [0, 0, 1, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  for (const part of parts) for (let i = 0; i < part.perSet; i++) {
    const at = long ? -s.Wd / 2 + ((i + 1) * s.Wd) / s.rows : -s.L / 2 + ((i + 1) * s.L) / s.cols;
    const m = long
      ? mul4(tr4(-part.w / 2, baseY, at), mul4(rotX4(-(1 - k) * Q), mul4(tr4(0, s.Hd, 0), stand)))
      : mul4(tr4(at, baseY + (1 - k) * s.Hd * 1.1, -part.w / 2), mul4(tr4(0, s.Hd, 0), standZ));
    const mats = Object.fromEntries(part.panels.map((pn) => [pn.id, m]));
    for (const pc of sceneOf(part, mats, { thick: s.t, tone: () => "divider" })) out.push({ ...pc, key: `${pc.key}#${i}`, pick: part.code });
  }
  return out;
}
