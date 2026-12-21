/**
 * 📦 ตระกูลกล่อง "ทรงปลอก" (รอบ 2 · เจ้าของเลือก 2026-12-20) — ปีกกาว | ผนัง n แผ่น | ฝาหัว/ท้ายแบบต่าง ๆ
 *   ใช้ร่วม 13 แบบ: 0204 · 0203 · ก้นล็อกลูกฟูก · ปลอกสวม · ฝาเสียบสลับ (RTE) · ก้นล็อก 1-2-3 · ก้นล็อกอัตโนมัติ · ฝากาว ·
 *                   หน้าต่าง/หูแขวน (ตัวเสริมของกล่องฝาเสียบ) · กล่องหิ้ว (gable) · กล่องตั้งโชว์ฉีกหน้า · กล่องหกเหลี่ยม
 *   ฝาแต่ละด้าน (EndCfg.kind): flaps ปีกพับ · tuck ฝาเสียบ+ลิ้นกันฝุ่น · lock123 ก้นล็อกพับเกี่ยว · auto ก้นล็อกอัตโนมัติ (กาวสำเร็จ) ·
 *                              gable หลังคาจั่ว+หูหิ้ว · none เปิดโล่ง
 *   สูตรเขียนเองจากทรงมาตรฐาน FEFCO/ECMA (ไม่ได้คัดลอกไฟล์/ภาพจากที่อื่น) · หน่วย มม. วัดแนวกึ่งกลางรอยพับ
 *   ผนัง 4 แผ่น: หน้า W | ข้างขวา D | หลัง W | ข้างซ้าย D (เหมือน rsc.ts) · ผนัง 6 แผ่น: ด้านละ W
 *   ⚠️ ห้ามเรียกค่าจาก @/lib/box-studio นอกฟังก์ชัน (ไฟล์อ้างถึงกันไปมา)
 */
import { apply4, baseKitDoc, mul4, paramOf, round, type BoxDoc, type FieldDef, type Generated, type Issue, type Mat4, type Pt } from "@/lib/box-studio";
import { buildPart, foldMatrices, makePhases, phaseAt, Q, rect, rotAxis, sceneOf, type LineKind, type PanelSpec, type Vec3 } from "./fold-kit";
import type { BoxTemplate, FlatDim, FlatHandle, TemplateToggle } from "./types";
import { DIVIDER_FIELDS, dividerChecks, dividerParts, dividerSceneByCode, type DividerSpec } from "./divider";

export type EndKind = "flaps" | "tuck" | "lock123" | "auto" | "gable" | "none";
export type EndCfg = {
  kind: EndKind;
  /** flaps: ความสูงปีกนอก (บนผนังกว้าง W) / ปีกใน (บนผนังข้าง D) */
  major?: (d: BoxDoc) => number;
  minor?: (d: BoxDoc) => number;
  /** flaps: ปีกในเป็นลิ้นกันฝุ่นมุมเฉียง (ฝากาว) */
  minorDust?: boolean;
  /** flaps: ปีกนอกแผ่นแรกเป็นแผ่นทากาว (ฝากาวปิดผนึก) */
  glueMajor?: boolean;
  /** tuck: ผนังที่ฝาติด (index) */
  lidWall?: number;
};
export type TubeCfg = {
  id: string; th: string; en: string; hintTh: string; hintEn: string; code: string | null; category: string; icon: string; popular?: number;
  /** จำนวนผนัง (4 = สี่เหลี่ยม · 6 = หกเหลี่ยม) */
  n: 4 | 6;
  top: EndCfg; bottom: EndCfg;
  /** ขนาด/วัสดุตั้งต้น */
  size: { W: number; D: number; H: number; t: number; G: number; slot: number; material: string };
  /** ช่องเฉพาะแบบเพิ่ม + ค่าเริ่ม */
  extra?: { field: FieldDef; value: number }[];
  /** ตัวเสริม: เจาะหน้าต่างผนังหน้า / หูแขวน (ต้องมีฝาบนเป็นฝาเสียบ) / เส้นปรุฉีกหน้า */
  addons?: { window?: boolean; hang?: boolean; tear?: boolean; /** แผ่นกั้นไขว้คำนวณจากกล่อง (ค่าเริ่ม: เปิดให้เลือกได้เมื่อผนัง 4 ด้านและมีฝาบน) */ divider?: boolean };
  /** ค่าเริ่มของสวิตช์ */
  flags?: Record<string, boolean>;
  presets?: BoxTemplate["presets"];
  steps?: string[];
};

const SQ3 = Math.sqrt(3);
const WALL4 = [["front", "หน้า", "Front"], ["right", "ข้างขวา", "Right side"], ["back", "หลัง", "Back"], ["left", "ข้างซ้าย", "Left side"]] as const;
const wallId = (n: number, i: number) => (n === 4 ? WALL4[i][0] : `w${i}`);
const wallTh = (n: number, i: number) => (n === 4 ? WALL4[i][1] : `ผนัง ${i + 1}`);
const wallEn = (n: number, i: number) => (n === 4 ? WALL4[i][2] : `Wall ${i + 1}`);
const isMajor = (n: number, i: number) => n === 4 && i % 2 === 0;

const corrugated = (d: BoxDoc) => d.parameters.t >= 1;
const flag = (d: BoxDoc, k: string) => !!d.options.flags[k];
const pv = (d: BoxDoc, k: string) => paramOf(d.parameters, k);

/** ฝาบนเป็นฝาเสียบที่ติดผนังไหน (หูแขวนย้ายฝามาติดผนังหน้า แล้วยืดผนังหลังเป็นหู) */
function lidWallOf(cfg: TubeCfg, d: BoxDoc, top: boolean): number {
  const e = top ? cfg.top : cfg.bottom;
  const base = e.lidWall ?? (top ? 2 : 0);
  if (!hangOn(cfg, d)) return base;
  return top ? 0 : (cfg.bottom.kind === "tuck" ? 2 : base);
}
const hangOn = (cfg: TubeCfg, d: BoxDoc) => !!cfg.addons?.hang && cfg.top.kind === "tuck" && cfg.n === 4 && flag(d, "hang");
const winOn = (cfg: TubeCfg, d: BoxDoc) => !!cfg.addons?.window && flag(d, "win");
const tearOn = (cfg: TubeCfg, d: BoxDoc) => !!cfg.addons?.tear;
const divAllowed = (cfg: TubeCfg) => cfg.n === 4 && cfg.top.kind !== "none" && cfg.addons?.divider !== false;
const divOn = (cfg: TubeCfg, d: BoxDoc) => divAllowed(cfg) && flag(d, "div");
/** แผ่นกั้นไขว้พอดีช่องด้านในกล่อง (ข้อเสนอ 5) */
const divSpec = (d: BoxDoc): DividerSpec => {
  const p = d.parameters;
  return { L: round(p.W - p.t, 2), Wd: round(p.D - p.t, 2), Hd: round(p.H - 2 * p.t - 1, 2), t: p.t, cols: pv(d, "cols"), rows: pv(d, "rows"), clear: pv(d, "clear") };
};

/** ตำแหน่งผนังบนกระดาษ */
export function tubeLayout(cfg: TubeCfg, d: BoxDoc) {
  const p = d.parameters, n = cfg.n;
  const ws = n === 4 ? [p.W, p.D, p.W, p.D] : Array.from({ length: n }, () => p.W);
  const xs = [p.G];
  for (const w of ws) xs.push(xs[xs.length - 1] + w);
  const topH = endReach(cfg, d, true), botH = endReach(cfg, d, false);
  const hang = hangOn(cfg, d) ? pv(d, "hangH") : 0;
  const yT = round(Math.max(topH, hang), 4);   // ปัดให้ตรงกับจุดของแผงฝา (ฝาหกเหลี่ยมมี √3)
  return { p, n, ws, xs, yT, yB: round(yT + p.H, 4), hang, topH, botH };
}
/** ระยะไกลสุดที่ฝาด้านหนึ่งยื่นจากขอบผนัง */
function endReach(cfg: TubeCfg, d: BoxDoc, top: boolean): number {
  const e = top ? cfg.top : cfg.bottom, p = d.parameters;
  switch (e.kind) {
    case "none": return 0;
    case "flaps": return Math.max(e.major?.(d) ?? p.D / 2, e.minor?.(d) ?? p.D / 2);
    case "tuck": return cfg.n === 4 ? p.D + pv(d, "tongue") : SQ3 * p.W + pv(d, "tongue");
    case "lock123": return p.D / 2 + lockTongue(d);
    case "auto": return Math.max(autoMajor(d), autoMinor(d));
    case "gable": return pv(d, "roofR") + pv(d, "handleH");
  }
}
const lockTongue = (d: BoxDoc) => round(d.parameters.D * 0.2, 2);
const autoMajor = (d: BoxDoc) => round(d.parameters.D * 0.75, 2);
const autoMinor = (d: BoxDoc) => round(d.parameters.W * 0.5, 2);
const dustH = (d: BoxDoc, n: number) => (n === 4 ? round(Math.min(d.parameters.W * 0.45, d.parameters.D * 0.9), 2) : round(d.parameters.W * 0.5, 2));
/** รูยูโรแขวน (ช่องยาวปลายมน) กว้าง w สูง h กึ่งกลาง (cx, cy) */
export function slotHole(cx: number, cy: number, w: number, h: number, seg = 8): Pt[] {
  const r = h / 2, out: Pt[] = [];
  for (let i = 0; i <= seg; i++) { const a = -Math.PI / 2 + (Math.PI * i) / seg; out.push([round(cx + w / 2 - r + r * Math.cos(a), 4), round(cy + r * Math.sin(a), 4)]); }
  for (let i = 0; i <= seg; i++) { const a = Math.PI / 2 + (Math.PI * i) / seg; out.push([round(cx - w / 2 + r + r * Math.cos(a), 4), round(cy + r * Math.sin(a), 4)]); }
  return out;
}

type FoldSpec = { ph: string; a: number; lift?: number };
type EndOut = { panels: PanelSpec[]; fold: Record<string, FoldSpec>; phases: [string, number, string, string][]; pre: [string, number, string, string][] };

/** สร้างแผงฝาด้านหนึ่ง */
function buildEnd(cfg: TubeCfg, d: BoxDoc, top: boolean, L: ReturnType<typeof tubeLayout>): EndOut {
  const e = top ? cfg.top : cfg.bottom, { p, n, xs } = L;
  const s = pv(d, "slot"), t = p.t;
  const y0 = top ? L.yT : L.yB, dir = top ? -1 : 1, E = top ? "t" : "b", side = top ? "บน" : "ล่าง", sideEn = top ? "Top" : "Bottom";
  const out: EndOut = { panels: [], fold: {}, phases: [], pre: [] };
  const map = (i: number, pts: [number, number][]): Pt[] => pts.map(([u, v]) => [round(xs[i] + u, 4), round(y0 + dir * v, 4)]);
  const add = (i: number, id: string, th: string, en: string, pts: [number, number][], f: FoldSpec, extra: Partial<PanelSpec> = {}) => {
    out.panels.push({ id, th, en, poly: map(i, pts), ...extra });
    out.fold[id] = f;
  };
  const W = (i: number) => L.ws[i];
  const ph = (k: string) => `${E}${k}`;

  if (e.kind === "none") return out;

  if (e.kind === "flaps") {
    const maj = e.major?.(d) ?? p.D / 2, min = e.minor?.(d) ?? p.D / 2;
    const overlap = maj > p.D / 2 + 0.5;
    out.phases.push([ph("min"), 1.5, `พับปีกใน${side}`, `Fold the ${sideEn.toLowerCase()} minor flaps`], [ph("maj"), 1.5, `พับปีกนอก${side} ปิด${top ? "ฝา" : "ก้น"}`, `Fold the ${sideEn.toLowerCase()} major flaps to close`]);
    for (let i = 0; i < n; i++) {
      const w = W(i), major = isMajor(n, i), h = major ? maj : min;
      if (h <= 0) continue;
      const id = `${E}-${wallId(n, i)}`;
      const kind = major ? ["ปีกนอก", "major flap"] : ["ปีกใน", "minor flap"];
      let pts: [number, number][] = [[s / 2, 0], [s / 2, h], [w - s / 2, h], [w - s / 2, 0]];
      if (!major && e.minorDust) { const c = Math.min(h * 0.45, (w - s) * 0.3); pts = [[s / 2, 0], [s / 2, h - c], [s / 2 + c, h], [w - s / 2 - c, h], [w - s / 2, h - c], [w - s / 2, 0]]; }
      add(i, id, `${kind[0]}${side} (${wallTh(n, i)})`, `${sideEn} ${kind[1]} (${wallEn(n, i)})`, pts,
        { ph: ph(major ? "maj" : "min"), a: -Q, lift: major ? (overlap && i === 2 ? t : 0) : -t },
        { glue: !!(e.glueMajor && major && i === 0) });
    }
    return out;
  }

  if (e.kind === "tuck") {
    const lw = lidWallOf(cfg, d, top), tg = pv(d, "tongue"), w = W(lw);
    const dh = dustH(d, n);
    out.phases.push([ph("d"), 1, `พับลิ้นกันฝุ่น${side}`, `Fold the ${sideEn.toLowerCase()} dust flaps`], [ph("l"), 1.5, `ปิดฝา${side}`, `Close the ${sideEn.toLowerCase()} lid`], [ph("g"), 1, `เสียบลิ้นฝา${side}`, `Tuck the ${sideEn.toLowerCase()} tongue`]);
    const lidId = `${E}-${wallId(n, lw)}`, tgId = `${lidId}-tg`;
    const depth = n === 4 ? p.D : SQ3 * w;
    const lidPts: [number, number][] = n === 4 ? [[0, 0], [0, depth], [w, depth], [w, 0]] : [[0, 0], [-w / 2, depth / 2], [0, depth], [w, depth], [w * 1.5, depth / 2], [w, 0]];
    add(lw, lidId, `ฝา${side}`, `${sideEn} lid`, lidPts, { ph: ph("l"), a: -Q });
    const sh = Math.min(t * 2 + 1, w * 0.1), c = Math.min(tg * 0.5, w * 0.2);
    add(lw, tgId, `ลิ้นเสียบฝา${side}`, `${sideEn} tuck tongue`, [[sh, depth], [sh + c, depth + tg], [w - sh - c, depth + tg], [w - sh, depth]], { ph: ph("g"), a: -Q, lift: -t });
    const dustWalls = n === 4 ? [1, 3] : [2, 3, -2].map((k) => (lw + k + n) % n);   // หกเหลี่ยม: ฝายื่นทับเหนือผนัง ±1 → ไม่มีลิ้นที่นั่น
    for (const i of dustWalls) {
      const ww = W(i);
      const k = n === 4 ? Math.min(dh * 0.5, (ww - s) * 0.3) : dh / SQ3;
      const pts: [number, number][] = n === 4
        ? [[s / 2, 0], [s / 2, dh * 0.35], [s / 2 + k, dh], [ww - s / 2 - k, dh], [ww - s / 2, 0]]
        : [[s / 2, 0], [s / 2 + k, dh], [ww - s / 2 - k, dh], [ww - s / 2, 0]];
      add(i, `${E}-${wallId(n, i)}`, `ลิ้นกันฝุ่น${side} (${wallTh(n, i)})`, `${sideEn} dust flap (${wallEn(n, i)})`, pts, { ph: ph("d"), a: -Q, lift: -t });
    }
    return out;
  }

  if (e.kind === "lock123") {
    const k = lockTongue(d), h = p.D / 2, hs = round(p.W * 0.45, 2);
    out.phases.push([ph("1"), 1, "1 · พับปีกข้างทั้งสองเข้า", "1 · Fold both side flaps in"], [ph("2"), 1, "2 · พับปีกหลังทับ", "2 · Fold the back flap over"], [ph("3"), 1, "3 · พับปีกหน้า เสียบลิ้นล็อก", "3 · Fold the front flap, lock the tongue"]);
    const w0 = W(0), w2 = W(2);
    add(0, `${E}-front`, `ปีกล็อก 3 (หน้า)`, "Lock flap 3 (front)", [[s / 2, 0], [s / 2, h], [w0 * 0.35, h], [w0 * 0.38, h + k], [w0 * 0.62, h + k], [w0 * 0.65, h], [w0 - s / 2, h], [w0 - s / 2, 0]], { ph: ph("3"), a: -Q, lift: t });
    add(2, `${E}-back`, `ปีกล็อก 2 (หลัง)`, "Lock flap 2 (back)", [[s / 2, 0], [s / 2, h], [w2 * 0.34, h], [w2 * 0.34, h - k], [w2 * 0.66, h - k], [w2 * 0.66, h], [w2 - s / 2, h], [w2 - s / 2, 0]], { ph: ph("2"), a: -Q });
    for (const i of [1, 3]) {
      const ww = W(i);
      add(i, `${E}-${wallId(n, i)}`, `ปีกล็อก 1 (${wallTh(n, i)})`, `Lock flap 1 (${wallEn(n, i)})`, [[s / 2, 0], [s / 2 + ww * 0.1, hs], [ww * 0.55, hs], [ww * 0.6, hs * 0.6], [ww - s / 2, 0]], { ph: ph("1"), a: -Q, lift: -t });
    }
    return out;
  }

  if (e.kind === "auto") {
    out.pre.push([ph("pre"), 1, "ทากาวก้นล็อก (โรงงานทำมาแล้ว)", "Glue the crash-lock bottom (factory)"]);
    out.phases.push([ph("m"), 2, "ดันกล่องกางออก ก้นล็อกเอง", "Push the box open — the bottom locks itself"]);
    for (let i = 0; i < n; i++) {
      const w = W(i), h = isMajor(n, i) ? autoMajor(d) : autoMinor(d), id = `${E}-${wallId(n, i)}`;
      const m = round(Math.max(w * 0.5, w - s / 2 - h), 4);
      add(i, id, `ปีกก้นล็อก (${wallTh(n, i)})`, `Crash-lock flap (${wallEn(n, i)})`, [[s / 2, 0], [s / 2, h], [m, h], [w - s / 2, 0]], { ph: ph("m"), a: -Q, lift: i % 2 ? -t : 0 });
      add(i, `${id}-gl`, `ส่วนทากาว (${wallTh(n, i)})`, `Glue tab (${wallEn(n, i)})`, [[w - s / 2, 0], [m, h], [w - s / 2, h * 0.4]], { ph: ph("pre"), a: -Math.PI, lift: -t }, { glue: true });
    }
    return out;
  }

  // gable: หลังคาบนผนังหน้า/หลัง + หูหิ้ว · ผนังข้างเป็นจั่วพับจีบ (สามเหลี่ยมกลาง + สามเหลี่ยมข้าง 2)
  const r = pv(d, "roofR"), hh = pv(d, "handleH");
  out.phases.push([ph("r"), 2, "พับจั่ว ประกบหูหิ้ว", "Fold the gable, bring the handles together"]);
  for (const i of [0, 2]) {
    const w = W(i), id = `${E}-${wallId(n, i)}`;
    const hw = Math.min(pv(d, "handleW"), w - 2 * Math.max(10, p.minWeb * 3)), hht = Math.min(hh * 0.45, 25);
    add(i, id, `หลังคา (${wallTh(n, i)})`, `Roof (${wallEn(n, i)})`, [[0, 0], [0, r], [w, r], [w, 0]], { ph: ph("r"), a: 0 });
    add(i, `${id}-h`, `หูหิ้ว (${wallTh(n, i)})`, `Handle (${wallEn(n, i)})`, [[0, r], [0, r + hh], [w, r + hh], [w, r]], { ph: ph("r"), a: 0 },
      { holes: [slotHole(xs[i] + w / 2, y0 + dir * (r + hh * 0.5), hw, hht)] });
  }
  for (const i of [1, 3]) {
    const w = W(i), id = `${E}-${wallId(n, i)}`;
    add(i, id, `จั่วกลาง (${wallTh(n, i)})`, `Gable centre (${wallEn(n, i)})`, [[0, 0], [w / 2, r], [w, 0]], { ph: ph("r"), a: 0 });
    add(i, `${id}-a`, `จั่วพับ (${wallTh(n, i)})`, `Gable fold (${wallEn(n, i)})`, [[0, 0], [0, r], [w / 2, r]], { ph: ph("r"), a: 0, lift: -t });
    add(i, `${id}-b`, `จั่วพับ (${wallTh(n, i)})`, `Gable fold (${wallEn(n, i)})`, [[w, 0], [w / 2, r], [w, r]], { ph: ph("r"), a: 0, lift: -t });
  }
  return out;
}

function generateTube(cfg: TubeCfg, d: BoxDoc): Generated {
  const L = tubeLayout(cfg, d), { p, n, xs, yT, yB } = L;
  const c = Math.min(p.G * 0.6, p.H / 4);
  const panels: PanelSpec[] = [{ id: "glue", th: "ปีกกาว", en: "Glue flap", poly: [[0, yT + c], [p.G, yT], [p.G, yB], [0, yB - c]], glue: true }];
  for (let i = 0; i < n; i++) {
    const id = wallId(n, i);
    const ext = L.hang && i === 2 ? L.hang : 0;
    const holes: Pt[][] = [];
    if (i === 0 && winOn(cfg, d)) holes.push(rect(xs[0] + pv(d, "winSide"), yT + pv(d, "winTop"), xs[1] - pv(d, "winSide"), yB - pv(d, "winBottom")));
    if (ext) holes.push(slotHole((xs[2] + xs[3]) / 2, yT - ext * 0.6, Math.min(32, (xs[3] - xs[2]) * 0.6), Math.min(9, ext * 0.3)));
    panels.push({ id, th: wallTh(n, i), en: wallEn(n, i), poly: rect(xs[i], yT - ext, xs[i + 1], yB), ...(holes.length ? { holes } : {}) });
  }
  const tEnd = buildEnd(cfg, d, true, L), bEnd = buildEnd(cfg, d, false, L);
  panels.push(...tEnd.panels, ...bEnd.panels);
  const lines: { kind: LineKind; a: Pt; b: Pt }[] = [];
  if (tearOn(cfg, d) && n === 4) {
    const yf = yB - pv(d, "tearF"), yb = yB - pv(d, "tearB");
    lines.push(
      { kind: "perf", a: [xs[0], yf], b: [xs[1], yf] },
      { kind: "perf", a: [xs[1], yf], b: [xs[2], yb] },
      { kind: "perf", a: [xs[3], yb], b: [xs[4], yf] },
    );
    if (yf > yT + c && yf < yB - c) lines.push({ kind: "perf", a: [0, yf], b: [p.G, yf] });
  }
  const body = buildPart({
    code: "body", th: "ตัวกล่อง", en: "Box body", root: wallId(n, 0), panels,
    flute: corrugated(d) ? { th: "ลอนตั้ง (ขนานความสูง)", en: "Vertical (along height)" } : { th: "เกรนตามความสูง", en: "Grain along height" },
    ...(lines.length ? { lines } : {}),
  });
  const parts = [body];
  if (winOn(cfg, d) && flag(d, "film")) {
    const ov = pv(d, "filmOverlap");
    const fw = xs[1] - xs[0] - 2 * pv(d, "winSide") + 2 * ov, fh = p.H - pv(d, "winTop") - pv(d, "winBottom") + 2 * ov;
    parts.push(buildPart({ code: "film", th: "แผ่นใสติดหน้าต่าง", en: "Window film", root: "film", panels: [{ id: "film", th: "แผ่นใส", en: "Film", poly: rect(0, 0, round(fw, 2), round(fh, 2)) }], material: { th: "แผ่นใส PET 0.3 มม.", en: "Clear PET 0.3 mm", thickness: 0.3 } }));
  }
  if (divOn(cfg, d)) parts.push(...dividerParts(divSpec(d)));
  const env = envelopeOf(cfg, d);
  return {
    parts, body,
    geo: { x0: xs[0], x1: xs[1], y0: yT, y1: yB, cx: (xs[0] + xs[1]) / 2, cy: (yT + yB) / 2 },
    slots: null, divider: null, envelope: env,
    inner: n === 4 ? [round(p.W - p.t, 2), round(p.D - p.t, 2)] : [round(SQ3 * p.W - p.t, 2), round(SQ3 * p.W - p.t, 2)],
    piecesPerSet: parts.length,
  };
}
function envelopeOf(cfg: TubeCfg, d: BoxDoc): [number, number, number] {
  const p = d.parameters;
  let h = p.H + 2 * p.t;
  if (hangOn(cfg, d)) h += pv(d, "hangH");
  if (cfg.top.kind === "gable") { const r = pv(d, "roofR"); h += Math.sqrt(Math.max(0, r * r - (p.D / 2) ** 2)) + pv(d, "handleH") - p.t; }
  if (cfg.n === 6) return [round(2 * p.W + p.t, 2), round(SQ3 * p.W + p.t, 2), round(h, 2)];
  return [round(p.W + p.t, 2), round(p.D + p.t, 2), round(h, 2)];
}

function validateTube(cfg: TubeCfg, d: BoxDoc): Issue[] {
  const p = d.parameters, s = pv(d, "slot"), out: Issue[] = [];
  const err = (field: string, th: string, en: string) => out.push({ level: "error", field, th, en });
  const warn = (field: string, th: string, en: string) => out.push({ level: "warning", field, th, en });
  const keys = cfg.n === 4 ? (["W", "D", "H"] as const) : (["W", "H"] as const);
  for (const k of keys) if (p.t * 4 >= p[k]) err(k, `${k} เล็กเกินไปเมื่อเทียบกับความหนา (ต้องมากกว่า ${round(p.t * 4, 2)} มม.)`, `${k} is too small for this board (must be over ${round(p.t * 4, 2)} mm)`);
  if (s < p.t) err("slot", `ร่องระหว่างปีกต้องกว้างอย่างน้อยเท่าความหนา (${p.t} มม.)`, `Flap slot must be at least the board thickness (${p.t} mm)`);
  if (s * 4 >= Math.min(p.W, cfg.n === 4 ? p.D : p.W)) err("slot", "ร่องกว้างเกินไปเมื่อเทียบกับขนาดกล่อง", "Slot is too wide for this box");
  if (p.G * 2 > p.H) err("G", `ปีกกาวกว้างเกินครึ่งความสูง (${round(p.H / 2, 2)} มม.)`, `Glue flap is wider than half the height (${round(p.H / 2, 2)} mm)`);
  const minG = corrugated(d) ? 20 : 10;
  if (p.G < minG) warn("G", `ปีกกาวแคบกว่า ${minG} มม. อาจติดกาวไม่แน่น`, `Glue flaps under ${minG} mm may not hold`);
  for (const [e, side, sideEn] of [[cfg.top, "บน", "top"], [cfg.bottom, "ล่าง", "bottom"]] as const) {
    if (e.kind === "tuck") {
      const tg = pv(d, "tongue");
      if (tg < 8) warn("tongue", "ลิ้นเสียบสั้นกว่า 8 มม. ฝาอาจหลุดง่าย", "Tongue under 8 mm may pop open");
      if (tg >= p.H / 2) err("tongue", `ลิ้นเสียบยาวเกินครึ่งความสูงกล่อง (${round(p.H / 2, 2)} มม.)`, `Tongue is longer than half the box height (${round(p.H / 2, 2)} mm)`);
      if (cfg.n === 4 && p.D > p.H * 1.5) warn("D", `ฝา${side}ลึก ${p.D} มม. ยาวกว่าความสูงมาก — กล่องฝาเสียบเหมาะกับกล่องทรงสูง`, `The ${sideEn} lid (${p.D} mm) is long for this height — tuck boxes suit tall boxes`);
    }
    if (e.kind === "gable") {
      const r = pv(d, "roofR");
      if (r <= p.D / 2 + 5) err("roofR", `หลังคาจั่วต้องยาวกว่าครึ่งความลึก + 5 (${round(p.D / 2 + 5, 2)} มม.) ไม่งั้นหลังคาประกบกันไม่ได้`, `Roof must be longer than half the depth + 5 (${round(p.D / 2 + 5, 2)} mm) or it can't close`);
      const hh = pv(d, "handleH"), hw = pv(d, "handleW");
      if (hh < 20) err("handleH", "หูหิ้วสูงอย่างน้อย 20 มม.", "Handle must be at least 20 mm tall");
      if (hw >= p.W - 20) err("handleW", `ช่องมือจับต้องแคบกว่าความกว้างกล่อง − 20 (${round(p.W - 20, 2)} มม.)`, `Hand hole must be narrower than width − 20 (${round(p.W - 20, 2)} mm)`);
    }
  }
  if (winOn(cfg, d)) {
    const ws = pv(d, "winSide"), wt = pv(d, "winTop"), wb = pv(d, "winBottom");
    if (ws * 2 >= p.W - 10) err("winSide", "ขอบข้างหน้าต่างกว้างเกินไป (ช่องหน้าต่างแคบกว่า 10 มม.)", "Window side margins are too wide (window under 10 mm)");
    if (wt + wb >= p.H - 10) err("winTop", "ขอบบน+ล่างหน้าต่างรวมกันเกินความสูง (ช่องหน้าต่างเตี้ยกว่า 10 มม.)", "Window top + bottom margins leave under 10 mm");
    if (Math.min(ws, wt, wb) < 5) warn("winSide", "ขอบหน้าต่างแคบกว่า 5 มม. กระดาษรอบช่องอาจขาด", "Window margins under 5 mm may tear");
  }
  if (divOn(cfg, d)) dividerChecks(divSpec(d), out);
  if (hangOn(cfg, d) && pv(d, "hangH") < 20) err("hangH", "หูแขวนสูงอย่างน้อย 20 มม. (ต้องมีที่เจาะรู)", "Hang tab must be at least 20 mm (room for the hole)");
  if (tearOn(cfg, d)) {
    const f = pv(d, "tearF"), b = pv(d, "tearB");
    if (f >= p.H) err("tearF", `ความสูงหน้าที่เหลือต้องน้อยกว่าความสูงกล่อง (${p.H} มม.)`, `Remaining front height must be below the box height (${p.H} mm)`);
    if (b > p.H - 5) err("tearB", `ความสูงข้างที่เหลือต้องน้อยกว่าความสูงกล่อง − 5 (${p.H - 5} มม.)`, `Remaining side height must be below height − 5 (${p.H - 5} mm)`);
    if (b < f) warn("tearB", "ด้านข้างเหลือเตี้ยกว่าด้านหน้า — ปกติข้างจะสูงกว่าเพื่อพยุงของ", "Sides end lower than the front — sides are usually taller");
  }
  const L = tubeLayout(cfg, d);
  const w = L.xs[L.xs.length - 1], h = L.yB + L.botH;
  const limit = corrugated(d) ? 2400 : 1000;
  if (Math.max(w, h) > limit) warn("W", `แผ่นคลี่ใหญ่ ${round(w)} × ${round(h)} มม. — เช็กขนาดแผ่นที่ร้านมี`, `Blank is ${round(w)} × ${round(h)} mm — check the sheet sizes your supplier has`);
  return out;
}

function phasesTube(cfg: TubeCfg, d: BoxDoc) {
  const L = tubeLayout(cfg, d);
  const t = buildEnd(cfg, d, true, L), b = buildEnd(cfg, d, false, L);
  return makePhases([
    ...t.pre, ...b.pre,
    ["walls", 3, "พับผนังเป็นปลอก ทากาวปีกกาว", "Fold the walls into a tube, glue the flap"],
    ...b.phases,
    ...(divOn(cfg, d) ? [["div", 2, "ใส่แผ่นกั้นไขว้ลงในกล่อง", "Put the cross divider in"]] as [string, number, string, string][] : []),
    ...t.phases,
  ]);
}

function sceneTube(cfg: TubeCfg, d: BoxDoc, g: Generated, pct: number, explode: number) {
  const ph = phasesTube(cfg, d), p = d.parameters, part = g.body, n = cfg.n;
  const L = tubeLayout(cfg, d), { xs, yB } = L;
  const folds: Record<string, FoldSpec> = { ...buildEnd(cfg, d, true, L).fold, ...buildEnd(cfg, d, false, L).fold };
  const wk = phaseAt(ph, "walls", pct), ext = (2 * Math.PI) / n;
  const r = cfg.top.kind === "gable" ? pv(d, "roofR") : 0;
  const alpha = r ? Math.asin(Math.min(1, p.D / 2 / r)) : 0;
  const ang = (id: string) => {
    if (id === wallId(n, 0)) return 0;
    if (id === "glue" || /^(right|back|left|w\d)$/.test(id)) return -ext * wk;
    const f = folds[id];
    if (!f) return 0;
    const k = phaseAt(ph, f.ph, pct);
    if (cfg.top.kind === "gable" && id.startsWith("t-")) {
      if (/^t-(front|back)$/.test(id)) return -alpha * k;
      if (/^t-(front|back)-h$/.test(id)) return alpha * k;
      if (/^t-(right|left)$/.test(id)) return -alpha * k;
      return -Math.PI * k;   // จั่วพับ (ลูกของหลังคา) พับซ้อนหลังหลังคาด้านใน
    }
    return f.a * k;
  };
  const stand: Mat4 = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  const zF = n === 4 ? p.D / 2 : (SQ3 / 2) * p.W;
  const place = mul4([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -(xs[0] + xs[1]) / 2, yB, zF - p.t, 1], stand);
  const lift = (id: string) => (id === "glue" ? -p.t : folds[id]?.lift ?? 0);
  const mats = foldMatrices(part, ang, { place, lift });
  if (cfg.top.kind === "gable") solveGableOrphans(part, mats);
  const divs = divOn(cfg, d) ? (() => { const k = phaseAt(ph, "div", pct); return dividerSceneByCode(divSpec(d), g.parts.filter((x) => x.code.startsWith("divider")), "divider", k, k, p.t); })() : [];
  return [...divs, ...sceneOf(part, mats, {
    thick: p.t,
    tone: (id) => (id === "glue" || id.includes("-") ? "flap" : "body"),
    explode: explode && n === 4 ? (id) => {
      const base = EXPLODE[id] ?? (id.startsWith("t-") ? [0, 1, 0] as Vec3 : id.startsWith("b-") ? [0, -1, 0] as Vec3 : null);
      return base ? [base[0] * explode, base[1] * explode, base[2] * explode] : null;
    } : undefined,
  })];
}
const EXPLODE: Record<string, Vec3> = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], glue: [-1, 0, 0.3] };

/**
 * จั่วพับที่อยู่ปลายแผ่น (ไม่มีหลังคาติด → ลูกของสามเหลี่ยมกลาง) — หมุนรอบรอยพับเฉียงจนมุมบนไปชนมุมบนของจั่วพับอีกแผ่น (ยอดจั่วเดียวกัน)
 * คำนวณใหม่ทุกครั้งจากเมทริกซ์ปัจจุบัน (ย้อนได้ ไม่สะสม)
 */
function solveGableOrphans(part: ReturnType<typeof buildPart>, mats: Record<string, Mat4>) {
  const byId = new Map(part.panels.map((p) => [p.id, p]));
  for (const pn of part.panels) {
    const m = /^t-(right|left)-(a|b)$/.exec(pn.id);
    if (!m || pn.parent !== `t-${m[1]}`) continue;
    const mid = byId.get(`t-${m[1]}`)!, sib = byId.get(`t-${m[1]}-${m[2] === "a" ? "b" : "a"}`);
    if (!sib || !mats[mid.id] || !mats[sib.id]) continue;
    const cr = part.creases.find((c) => c.panels[0] === mid.id && c.panels[1] === pn.id);
    if (!cr) continue;
    const minY = (pts: Pt[]) => Math.min(...pts.map((q) => q[1]));
    const topOf = (pts: Pt[]) => { const y = minY(pts); return pts.filter((q) => Math.abs(q[1] - y) < 1e-6); };
    // มุมบนด้านนอกของจั่วพับ (ไม่ใช่ยอดสามเหลี่ยมกลาง)
    const apexX = mid.poly.reduce((a, q) => (q[1] < a[1] ? q : a), mid.poly[0])[0];
    const own = topOf(pn.poly).find((q) => Math.abs(q[0] - apexX) > 1e-6);
    const sibTop = topOf(sib.poly).find((q) => Math.abs(q[0] - apexX) > 1e-6);
    if (!own || !sibTop) continue;
    const target = apply4(mats[sib.id], [sibTop[0], 0, sibTop[1]]);
    const P = apply4(mats[mid.id], [cr.a[0], 0, cr.a[1]]), B = apply4(mats[mid.id], [cr.b[0], 0, cr.b[1]]);
    const len = Math.hypot(B[0] - P[0], B[1] - P[1], B[2] - P[2]) || 1;
    const dv: Vec3 = [(B[0] - P[0]) / len, (B[1] - P[1]) / len, (B[2] - P[2]) / len];
    const at = (a: number) => mul4(rotAxis(P, dv, a), mats[mid.id]);
    const dist = (a: number) => { const q = apply4(at(a), [own[0], 0, own[1]]); return Math.hypot(q[0] - target[0], q[1] - target[1], q[2] - target[2]); };
    let best = 0, bd = dist(0);
    for (let i = -180; i <= 180; i += 2) { const a = (i * Math.PI) / 180, dd = dist(a); if (dd < bd) { bd = dd; best = a; } }
    for (let step = Math.PI / 180; step > 1e-5; step /= 2) for (const a of [best - step, best + step]) { const dd = dist(a); if (dd < bd) { bd = dd; best = a; } }
    mats[pn.id] = at(best);
  }
}

function dimsTube(cfg: TubeCfg, d: BoxDoc, g: Generated): FlatDim[] {
  const L = tubeLayout(cfg, d), { p, xs, yT, yB } = L, b = g.body;
  const out: FlatDim[] = [
    { a: [0, b.h], b: [b.w, b.h], off: 0, value: b.w, outer: true },
    { a: [b.w, 0], b: [b.w, b.h], off: 0, value: b.h, vertical: true, outer: true },
    { a: [xs[0], yT], b: [xs[1], yT], off: 14, label: "W", value: p.W },
    { a: [xs[0], yT], b: [xs[0], yB], off: 12, label: "H", value: p.H, vertical: true },
    { a: [0, (yT + yB) / 2], b: [xs[0], (yT + yB) / 2], off: 0, label: "G", value: p.G },
  ];
  if (cfg.n === 4) out.splice(3, 0, { a: [xs[1], yT], b: [xs[2], yT], off: 14, label: "D", value: p.D });
  return out;
}
function handlesTube(cfg: TubeCfg, d: BoxDoc): FlatHandle[] {
  const { xs, yT, yB } = tubeLayout(cfg, d);
  const out: FlatHandle[] = [
    { at: [xs[1], (yT + yB) / 2], key: "W", axis: "x", dir: 1 },
    { at: [(xs[0] + xs[1]) / 2, yB], key: "H", axis: "y", dir: 1 },
  ];
  if (cfg.n === 4) out.push({ at: [xs[2], (yT + yB) / 2], key: "D", axis: "x", dir: 1 });
  return out;
}

/** ช่องเฉพาะของแต่ละชนิดฝา/ตัวเสริม */
const F = {
  slot: { key: "slot", th: "ร่องระหว่างปีก", en: "Flap slot", group: "flaps", hint: "อย่างน้อยเท่าความหนากระดาษ" },
  tongue: { key: "tongue", th: "ลิ้นเสียบฝายาว", en: "Tuck tongue length", group: "flaps", hint: "ส่วนที่เสียบลงในกล่อง" },
  roofR: { key: "roofR", th: "หลังคาจั่วยาว", en: "Roof length", group: "gable", hint: "ต้องยาวกว่าครึ่งความลึก" },
  handleH: { key: "handleH", th: "หูหิ้วสูง", en: "Handle height", group: "gable" },
  handleW: { key: "handleW", th: "ช่องมือจับกว้าง", en: "Hand hole width", group: "gable" },
  hangH: { key: "hangH", th: "หูแขวนสูง", en: "Hang tab height", group: "hang", hint: "รูแขวนแบบยูโรเจาะให้กลางหู" },
  tearF: { key: "tearF", th: "หน้าเหลือสูง (หลังฉีก)", en: "Front height after tearing", group: "tear" },
  tearB: { key: "tearB", th: "ข้างเหลือสูง (ด้านหลัง)", en: "Side height at back after tearing", group: "tear" },
} satisfies Record<string, FieldDef>;

/** สร้างแบบตระกูลทรงปลอก */
export function makeTube(cfg: TubeCfg): BoxTemplate {
  const ends = [cfg.top.kind, cfg.bottom.kind];
  const flapKeys = ["slot", ...(ends.includes("tuck") ? ["tongue"] : [])];
  const extra: FieldDef[] = [F.slot, ...(ends.includes("tuck") ? [F.tongue] : [])];
  const fields: BoxTemplate["fields"] = { size: cfg.n === 4 ? ["W", "D", "H"] : ["W", "H"], material: ["t", "G"], flaps: flapKeys };
  const groups: NonNullable<BoxTemplate["groups"]> = { flaps: { th: "ปีก/ฝา", en: "Flaps & lids", icon: "i:stack" } };
  const toggles: TemplateToggle[] = [];
  if (cfg.top.kind === "gable") { fields.gable = ["roofR", "handleH", "handleW"]; extra.push(F.roofR, F.handleH, F.handleW); groups.gable = { th: "หลังคาจั่ว + หูหิ้ว", en: "Gable + handle", icon: "i:home" }; }
  if (cfg.addons?.window) {
    fields.window = ["winSide", "winTop", "winBottom", "filmOverlap"];
    toggles.push({ key: "flag:win", group: "window", th: "เจาะหน้าต่างผนังหน้า", en: "Cut a front window", hidesGroup: true }, { key: "flag:film", group: "window", th: "แผ่นใสเป็นชิ้นแยกในรายการ", en: "Clear film as a separate part", requires: "flag:win" });
  }
  if (cfg.addons?.hang) { fields.hang = ["hangH"]; extra.push(F.hangH); groups.hang = { th: "หูแขวน", en: "Hang tab", icon: "i:link" }; toggles.push({ key: "flag:hang", group: "hang", th: "มีหูแขวน (ย้ายฝาบนไปติดผนังหน้า)", en: "Hang tab (top lid moves to the front)", hidesGroup: true }); }
  if (cfg.addons?.tear) { fields.tear = ["tearF", "tearB"]; extra.push(F.tearF, F.tearB); groups.tear = { th: "เส้นปรุฉีก", en: "Tear-off line", icon: "i:scissors" }; }
  if (divAllowed(cfg)) {
    fields.cells = ["cols", "rows", "clear"]; extra.push(DIVIDER_FIELDS.cols, DIVIDER_FIELDS.rows, DIVIDER_FIELDS.clear);
    groups.cells = { th: "แผ่นกั้นไขว้", en: "Cross divider", icon: "i:layout-grid" };
    toggles.push({ key: "flag:div", group: "cells", th: "ใส่แผ่นกั้นไขว้ (คำนวณจากกล่องนี้)", en: "Add a cross divider (sized from this box)", hidesGroup: true });
  }
  for (const x of cfg.extra ?? []) { extra.push(x.field); (fields[x.field.group] ??= []).push(x.field.key); }
  const panelField: Record<string, string> = { front: "W", back: "W", right: "D", left: "D", glue: "G" };
  return {
    id: cfg.id, th: cfg.th, en: cfg.en, hintTh: cfg.hintTh, hintEn: cfg.hintEn, code: cfg.code, category: cfg.category, popular: cfg.popular, icon: cfg.icon,
    fields, extraFields: extra, groups, toggles: toggles.length ? toggles : undefined,
    sizeAllow: { W: 1, D: 1, H: ends.includes("none") ? (ends[0] === ends[1] ? 0 : 1) : 2 },
    defaults: () => {
      const z = cfg.size;
      const d = baseKitDoc(cfg.id, {
        slot: z.slot, tongue: Math.max(12, round(z.D * 0.35, 0)), roofR: round(z.D * 0.9, 0), handleH: 40, handleW: Math.min(90, round(z.W * 0.6, 0)),
        hangH: 35, cols: 3, rows: 2, clear: 1, tearF: round(z.H * 0.35, 0), tearB: round(z.H * 0.6, 0),
        ...Object.fromEntries((cfg.extra ?? []).map((x) => [x.field.key, x.value])),
      });
      Object.assign(d.parameters, { W: z.W, D: z.D, H: z.H, t: z.t, G: z.G });
      if (cfg.addons?.window) Object.assign(d.parameters, { winSide: Math.max(8, round(z.W * 0.15, 0)), winTop: round(z.H * 0.2, 0), winBottom: round(z.H * 0.25, 0), filmOverlap: 8 });
      d.parameters.F = d.parameters.H;
      d.material = z.material;
      d.options.flags = { win: false, film: true, hang: false, div: false, ...(cfg.flags ?? {}) };
      return d;
    },
    validate: (doc) => validateTube(cfg, doc),
    generate: (doc) => generateTube(cfg, doc),
    phases: (doc) => phasesTube(cfg, doc),
    scene: (doc, g, pct, explode = 0) => sceneTube(cfg, doc, g, pct, explode),
    dims: (doc, g) => dimsTube(cfg, doc, g),
    handles: (doc) => handlesTube(cfg, doc),
    panelField,
    presets: cfg.presets,
    guideTh: (doc) => {
      const p = doc.parameters;
      const size = cfg.n === 4 ? `ยาว ${p.W} × กว้าง ${p.D} × สูง ${p.H}` : `ด้านละ ${p.W} × สูง ${p.H}`;
      return {
        summary: `${cfg.th}${cfg.code ? ` (${cfg.code})` : ""} · ${doc.material} หนา ${p.t} มม. · ${size} มม. (วัดแนวกึ่งกลางรอยพับ)`,
        steps: [
          "1. ตัดตามเส้นแดง · กดรอยพับตามเส้นฟ้า" + (tearOn(cfg, doc) ? " · เส้นปรุ (จุด) ห้ามตัดขาด" : ""),
          "2. พับผนังเป็นปลอก ทากาวที่ปีกกาว ประกบด้านในผนังสุดท้าย",
          ...(cfg.steps ?? []),
        ].join("\n"),
      };
    },
  };
}
