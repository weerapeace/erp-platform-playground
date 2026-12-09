/**
 * Vector Editor เซสชัน 9 — ส่งออกไฟล์เครื่องตัด (pure · หน่วยมิลลิเมตร · แกน y ลง)
 *   ชิ้นงาน (CutItem) มี "ประเภทงาน" (ตัด / ขีดรอย / สลัก / เย็บ / บาก / เจาะ / ข้อความ) → แยกเลเยอร์ + สีตามโปรไฟล์เครื่อง
 *   DXF R12 (ASCII · หน่วย มม. · เลเยอร์ + สี ACI · เส้นปิดเป็น POLYLINE ปิด · รูเป็น CIRCLE) — เปิดได้แทบทุกโปรแกรมเครื่องตัด
 *   PDF ขนาดจริง 1:1 → cutPdfPage (คำนวณหน้า) + buildCutPdf ใน lib/vector-editor/cut-pdf.ts (ฝั่งหน้าเว็บ · jsPDF)
 *   เรียงลำดับตัด: ตามลำดับงานในโปรไฟล์ (เจาะ → บาก → ขีด/สลัก → เย็บ → ตัด) และในงานเดียวกัน "ชิ้นในตัดก่อนชิ้นนอก"
 *   ค่าสี/ชื่อเลเยอร์เริ่มต้น = ธรรมเนียมทั่วไป (แดง = ตัด, น้ำเงิน = ขีด, ดำ = สลัก) — ยังไม่ได้ข้อมูลเครื่องจริงของโรงงาน (สเปก 24.7) จึงตั้งเป็นโปรไฟล์แก้ได้
 * ใช้ของกลางเดิม: parsePathData (lib/block-print-svg — แปลง d เป็นคำสั่งเส้น รองรับโค้ง A) · dxfAscii (lib/pattern-sheet — ข้อความอังกฤษล้วน)
 */
import { parsePathData } from "@/lib/block-print-svg";
import { OP, eachOp } from "@/lib/block-print";
import { dxfAscii } from "@/lib/pattern-sheet";
import type { Pt } from "@/lib/pattern-shape";
import { apply, type Mat } from "./geometry";
import { collectDrawOps } from "./export";

export type CutJob = "cut" | "score" | "engrave" | "stitch" | "notch" | "punch" | "text";
export const CUT_JOBS: { key: CutJob; label: string }[] = [
  { key: "cut", label: "ตัดขาด" }, { key: "score", label: "ขีดรอย" }, { key: "engrave", label: "สลัก" },
  { key: "stitch", label: "เส้นเย็บ" }, { key: "notch", label: "บากรอย" }, { key: "punch", label: "เจาะรู" }, { key: "text", label: "ข้อความ/ตราประทับ" },
];

export type CutItem =
  | { job: CutJob; pts: Pt[]; closed: boolean }
  | { job: CutJob; circle: { c: Pt; r: number } }
  | { job: CutJob; text: { at: Pt; s: string; h: number } };

export type CutLayerSpec = { name: string; aci: number; color: string; export: boolean };
export type CutProfile = { key: string; name: string; layers: Record<CutJob, CutLayerSpec>; order: CutJob[] };

/** สี ACI มาตรฐาน 1-9 (ตรงกับตัวอ่าน DXF lib/pattern-dxf-import) */
export const ACI_RGB: Record<number, string> = { 1: "#ff0000", 2: "#ffff00", 3: "#00ff00", 4: "#00ffff", 5: "#0000ff", 6: "#ff00ff", 7: "#000000", 8: "#808080", 9: "#c0c0c0" };

export const DEFAULT_CUT_PROFILE: CutProfile = {
  key: "default", name: "ทั่วไป (แดง = ตัด · น้ำเงิน = ขีด · ดำ = สลัก)",
  layers: {
    cut: { name: "CUT", aci: 1, color: "#ff0000", export: true },
    score: { name: "SCORE", aci: 5, color: "#0000ff", export: true },
    engrave: { name: "ENGRAVE", aci: 7, color: "#000000", export: true },
    stitch: { name: "STITCH", aci: 3, color: "#00ff00", export: true },
    notch: { name: "NOTCH", aci: 6, color: "#ff00ff", export: true },
    punch: { name: "PUNCH", aci: 4, color: "#00ffff", export: true },
    text: { name: "TEXT", aci: 8, color: "#808080", export: true },
  },
  order: ["punch", "notch", "score", "engrave", "stitch", "text", "cut"],
};

const HEX = /^#[0-9a-f]{6}$/i;
const layerName = (s: unknown, d: string) => { const t = dxfAscii(String(s ?? "")).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 31); return t && t !== "-" ? t : d; };

/** ตรวจ/ทำความสะอาดโปรไฟล์ (มาจากผู้ใช้/ฐานข้อมูล) — ขาดอะไรเติมจากค่าเริ่มต้น */
export function cleanCutProfile(raw: unknown): CutProfile {
  const d = DEFAULT_CUT_PROFILE;
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Partial<CutProfile> & { layers?: Partial<Record<CutJob, Partial<CutLayerSpec>>> };
  const layers = {} as Record<CutJob, CutLayerSpec>;
  for (const { key } of CUT_JOBS) {
    const s: Partial<CutLayerSpec> = r.layers?.[key] ?? {}, base = d.layers[key];
    const aci = Number.isInteger(s.aci) && (s.aci as number) >= 1 && (s.aci as number) <= 255 ? (s.aci as number) : base.aci;
    layers[key] = { name: layerName(s.name, base.name), aci, color: typeof s.color === "string" && HEX.test(s.color) ? s.color.toLowerCase() : (ACI_RGB[aci] ?? base.color), export: s.export !== false };
  }
  const seen = new Set<CutJob>();
  const order = (Array.isArray(r.order) ? r.order : []).filter((j): j is CutJob => CUT_JOBS.some((c) => c.key === j) && !seen.has(j) && !!seen.add(j));
  for (const j of d.order) if (!seen.has(j)) order.push(j);
  return { key: String(r.key ?? "custom").slice(0, 40) || "custom", name: String(r.name ?? "โปรไฟล์ของฉัน").slice(0, 80), layers, order };
}

const rgb = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

/** สีเส้น → ประเภทงาน (สีที่ใกล้ที่สุดในโปรไฟล์) · ไม่มีสี/อ่านไม่ออก = ตัด */
export function jobOfColor(color: string | null | undefined, profile: CutProfile = DEFAULT_CUT_PROFILE): CutJob {
  const c = normColor(color);
  if (!c) return "cut";
  const [r, g, b] = rgb(c);
  let best: CutJob = "cut", bd = Infinity;
  for (const { key } of CUT_JOBS) {
    if (key === "text") continue;
    const [R, G, B] = rgb(profile.layers[key].color);
    const dd = (R - r) ** 2 + (G - g) ** 2 + (B - b) ** 2;
    if (dd < bd) { bd = dd; best = key; }
  }
  return best;
}

const NAMED: Record<string, string> = { red: "#ff0000", blue: "#0000ff", black: "#000000", green: "#008000", lime: "#00ff00", magenta: "#ff00ff", fuchsia: "#ff00ff", cyan: "#00ffff", aqua: "#00ffff", yellow: "#ffff00", gray: "#808080", grey: "#808080" };
export function normColor(c: string | null | undefined): string | null {
  if (!c) return null;
  const s = c.trim().toLowerCase();
  if (s === "none" || s === "transparent") return null;
  if (NAMED[s]) return NAMED[s];
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  const m = /^rgba?\(\s*(\d+(?:\.\d+)?)%?\s*[, ]\s*(\d+(?:\.\d+)?)%?\s*[, ]\s*(\d+(?:\.\d+)?)%?/.exec(s);
  if (m) return `#${[m[1], m[2], m[3]].map((v) => Math.max(0, Math.min(255, Math.round(Number(v)))).toString(16).padStart(2, "0")).join("")}`;
  return null;
}

// ───────────── จาก SVG path → ชิ้นงาน ─────────────
/** คำสั่งเส้น (DrawOps) → เส้นตรงหลายท่อน แยกตามเส้นย่อย · โค้งแบ่งตามความคลาดเคลื่อน tol (หน่วยเดียวกับพิกัด) */
export function opsToPolylines(ops: number[], tol = 0.05): { pts: Pt[]; closed: boolean }[] {
  const out: { pts: Pt[]; closed: boolean }[] = [];
  let cur: Pt[] = [], p: Pt = [0, 0], start: Pt = [0, 0];
  const flush = (closed: boolean) => { if (cur.length >= 2) out.push({ pts: cur, closed }); cur = []; };
  const steps = (len: number) => Math.max(2, Math.min(256, Math.ceil(Math.sqrt(len / Math.max(1e-6, tol)) * 1.2)));
  eachOp(ops, (op, a) => {
    if (op === OP.M) { flush(false); p = [a[0], a[1]]; start = p; cur = [p]; }
    else if (op === OP.L) { p = [a[0], a[1]]; cur.push(p); }
    else if (op === OP.Q || op === OP.C) {
      const ctrl: Pt[] = op === OP.Q ? [p, [a[0], a[1]], [a[2], a[3]]] : [p, [a[0], a[1]], [a[2], a[3]], [a[4], a[5]]];
      let len = 0; for (let i = 1; i < ctrl.length; i++) len += Math.hypot(ctrl[i][0] - ctrl[i - 1][0], ctrl[i][1] - ctrl[i - 1][1]);
      const n = steps(len);
      for (let k = 1; k <= n; k++) {
        const t = k / n, u = 1 - t;
        cur.push(op === OP.Q
          ? [u * u * ctrl[0][0] + 2 * u * t * ctrl[1][0] + t * t * ctrl[2][0], u * u * ctrl[0][1] + 2 * u * t * ctrl[1][1] + t * t * ctrl[2][1]]
          : [u ** 3 * ctrl[0][0] + 3 * u * u * t * ctrl[1][0] + 3 * u * t * t * ctrl[2][0] + t ** 3 * ctrl[3][0], u ** 3 * ctrl[0][1] + 3 * u * u * t * ctrl[1][1] + 3 * u * t * t * ctrl[2][1] + t ** 3 * ctrl[3][1]]);
      }
      p = cur[cur.length - 1];
    } else if (op === OP.Z) {
      const last = cur[cur.length - 1];
      if (last && Math.hypot(last[0] - start[0], last[1] - start[1]) < 1e-9) cur.pop();
      flush(true); p = start; cur = [p];
    }
  });
  flush(false);
  return out.filter((x) => x.pts.length >= (x.closed ? 3 : 2));
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** d ของ path + เมทริกซ์ (พิกัดผ้าใบ) + มม.ต่อหน่วย → ชิ้นงาน (ความละเอียดโค้ง ~0.02 มม.) */
export function pathDToCutItems(d: string, job: CutJob, m: Mat = [1, 0, 0, 1, 0, 0], mmPerUnit = 1): CutItem[] {
  let ops: number[];
  try { ops = parsePathData(d); } catch { return []; }
  const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) * mmPerUnit || mmPerUnit;
  return opsToPolylines(ops, 0.02 / sc).map(({ pts, closed }) => ({
    job, closed,
    pts: pts.map(([x, y]) => { const [X, Y] = apply(m, x, y); return [r3(X * mmPerUnit), r3(Y * mmPerUnit)] as Pt; }),
  }));
}

// ───────────── กรอบ + ลำดับตัด ─────────────
export function cutItemsBox(items: CutItem[]): { x: number; y: number; w: number; h: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const it of items) {
    if ("pts" in it) for (const p of it.pts) add(p[0], p[1]);
    else if ("circle" in it) { add(it.circle.c[0] - it.circle.r, it.circle.c[1] - it.circle.r); add(it.circle.c[0] + it.circle.r, it.circle.c[1] + it.circle.r); }
    else add(it.text.at[0], it.text.at[1]);
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

function inside(pt: Pt, P: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
const anchorOf = (it: CutItem): Pt => ("pts" in it ? it.pts[0] : "circle" in it ? it.circle.c : it.text.at);

/** เรียงลำดับตัด: ตามลำดับงานในโปรไฟล์ · งานเดียวกัน = ชิ้นที่อยู่ลึก (ถูกรูปปิดอื่นล้อม) ก่อน — ชิ้นนอกตัดหลังสุด ชิ้นงานไม่หลุดก่อนตัดข้างใน */
export function sortForCutting(items: CutItem[], profile: CutProfile = DEFAULT_CUT_PROFILE): CutItem[] {
  const rings = items.filter((it): it is Extract<CutItem, { pts: Pt[] }> => "pts" in it && it.closed && it.pts.length >= 3);
  const depth = new Map<CutItem, number>();
  for (const it of items) {
    const a = anchorOf(it);
    depth.set(it, rings.reduce((n, r) => (r !== it && inside(a, r.pts) ? n + 1 : n), 0));
  }
  const rank = (j: CutJob) => { const i = profile.order.indexOf(j); return i < 0 ? 99 : i; };
  return items.map((it, i) => ({ it, i })).sort((A, B) => rank(A.it.job) - rank(B.it.job) || (depth.get(B.it) ?? 0) - (depth.get(A.it) ?? 0) || A.i - B.i).map((x) => x.it);
}

// ───────────── DXF ─────────────
const f3 = (v: number) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? "0" : String(r); };

export type CutDxfOptions = { profile?: CutProfile; /** ตราประทับ (เลขออเดอร์ ขนาด วันที่) — อักษรอังกฤษ วางใต้ชิ้นงาน ไม่ทับเส้นตัด */ stamp?: string; sort?: boolean };

/** DXF R12 (AC1009) หน่วยมม. · แกน y กลับขึ้น · ชิ้นงานเลื่อนให้มุมล่างซ้ายอยู่ 0,0 */
export function buildCutDxf(items: CutItem[], o: CutDxfOptions = {}): string {
  const profile = o.profile ?? DEFAULT_CUT_PROFILE;
  const use = (o.sort === false ? items : sortForCutting(items, profile)).filter((it) => profile.layers[it.job].export);
  const box = cutItemsBox(use) ?? { x: 0, y: 0, w: 0, h: 0 };
  const X = (x: number) => f3(x - box.x), Y = (y: number) => f3(box.y + box.h - y);
  const stampH = 3;
  const used = CUT_JOBS.map((c) => c.key).filter((j) => use.some((it) => it.job === j) || (j === "text" && o.stamp));
  const out: string[] = [];
  const P = (...a: (string | number)[]) => { for (const v of a) out.push(String(v)); };
  P(0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$INSUNITS", 70, 4, 9, "$MEASUREMENT", 70, 1,
    9, "$EXTMIN", 10, 0, 20, o.stamp ? -(stampH * 2.5) : 0, 30, 0, 9, "$EXTMAX", 10, f3(box.w), 20, f3(box.h), 30, 0, 0, "ENDSEC");
  P(0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LTYPE", 70, 1, 0, "LTYPE", 2, "CONTINUOUS", 70, 0, 3, "Solid line", 72, 65, 73, 0, 40, 0, 0, "ENDTAB");
  P(0, "TABLE", 2, "LAYER", 70, used.length + 1, 0, "LAYER", 2, "0", 70, 0, 62, 7, 6, "CONTINUOUS");
  for (const j of used) P(0, "LAYER", 2, profile.layers[j].name, 70, 0, 62, profile.layers[j].aci, 6, "CONTINUOUS");
  P(0, "ENDTAB", 0, "ENDSEC");
  P(0, "SECTION", 2, "ENTITIES");
  for (const it of use) {
    const L = profile.layers[it.job];
    if ("pts" in it) {
      P(0, "POLYLINE", 8, L.name, 62, L.aci, 66, 1, 10, 0, 20, 0, 30, 0, 70, it.closed ? 1 : 0);
      for (const p of it.pts) P(0, "VERTEX", 8, L.name, 10, X(p[0]), 20, Y(p[1]), 30, 0);
      P(0, "SEQEND", 8, L.name);
    } else if ("circle" in it) {
      P(0, "CIRCLE", 8, L.name, 62, L.aci, 10, X(it.circle.c[0]), 20, Y(it.circle.c[1]), 30, 0, 40, f3(it.circle.r));
    } else {
      P(0, "TEXT", 8, L.name, 62, L.aci, 10, X(it.text.at[0]), 20, Y(it.text.at[1]), 30, 0, 40, f3(it.text.h), 1, dxfAscii(it.text.s));
    }
  }
  if (o.stamp) { const L = profile.layers.text; P(0, "TEXT", 8, L.name, 62, L.aci, 10, 0, 20, f3(-stampH * 2), 30, 0, 40, stampH, 1, dxfAscii(o.stamp)); }
  P(0, "ENDSEC", 0, "EOF");
  return out.join("\n") + "\n";
}

// ───────────── PDF 1:1 (คำนวณหน้า · ตัววาดอยู่ cut-pdf.ts) ─────────────
export type CutPdfPage = { w: number; h: number; margin: number; layers: { job: CutJob; color: string; items: CutItem[] }[]; stamp: string | null };

/** หน้า PDF ขนาดพอดีงาน + ขอบ (มม.) · ชิ้นงานเลื่อนเข้าในขอบ · แยกชุดตามเลเยอร์เรียงตามลำดับตัด */
export function cutPdfPage(items: CutItem[], o: { profile?: CutProfile; margin?: number; stamp?: string } = {}): CutPdfPage {
  const profile = o.profile ?? DEFAULT_CUT_PROFILE;
  const margin = Math.max(0, o.margin ?? 10);
  const use = sortForCutting(items, profile).filter((it) => profile.layers[it.job].export);
  const box = cutItemsBox(use) ?? { x: 0, y: 0, w: 0, h: 0 };
  const dx = margin - box.x, dy = margin - box.y;
  const mv = (p: Pt): Pt => [r3(p[0] + dx), r3(p[1] + dy)];
  const moved: CutItem[] = use.map((it) => ("pts" in it ? { ...it, pts: it.pts.map(mv) } : "circle" in it ? { ...it, circle: { c: mv(it.circle.c), r: it.circle.r } } : { ...it, text: { ...it.text, at: mv(it.text.at) } }));
  const stampSpace = o.stamp ? 8 : 0;
  const layers = profile.order.map((job) => ({ job, color: profile.layers[job].color, items: moved.filter((it) => it.job === job) })).filter((l) => l.items.length);
  return { w: r3(box.w + margin * 2), h: r3(box.h + margin * 2 + stampSpace), margin, layers, stamp: o.stamp ? dxfAscii(o.stamp) : null };
}

// ───────────── ทั้งหน้า/ชิ้นที่เลือก → ชิ้นงานเครื่องตัด (ใช้ตัวอ่านฉากของเซสชัน 4) ─────────────
/**
 * SVG ของหน้า (scene.serialize()) → CutItem[] หน่วยมม. · ประเภทงานจากสีเส้น (ไม่มีเส้น = สีพื้น) เทียบโปรไฟล์
 *   ใช้ collectDrawOps (lib/vector-editor/export — transform/use/กลุ่ม/ชิ้นที่ซ่อน จัดการให้แล้ว) · รูปภาพข้าม (เครื่องตัดไม่ใช้)
 */
export function cutItemsFromSvg(svg: string, mmPerUnit: number, o: { profile?: CutProfile; onlyVids?: Iterable<string> | null } = {}): { items: CutItem[]; skippedImages: number; textCount: number } {
  const { ops, warnings } = collectDrawOps(svg, { onlyVids: o.onlyVids ?? null });
  const items: CutItem[] = [];
  let skippedImages = 0;
  const tol = 0.02 / (mmPerUnit || 1);
  for (const op of ops) {
    if (op.kind !== "path") { skippedImages++; continue; }
    const c = op.stroke ?? op.fill;
    if (!c || c.a <= 0) continue;
    const hex = `#${[c.r, c.g, c.b].map((v) => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, "0")).join("")}`;
    const job = jobOfColor(hex, o.profile);
    const flat: number[] = [];
    for (const s of op.segs) flat.push(s.op === "M" ? OP.M : s.op === "L" ? OP.L : s.op === "C" ? OP.C : OP.Z, ...s.p);
    for (const { pts, closed } of opsToPolylines(flat, tol)) items.push({ job, closed, pts: pts.map(([x, y]) => [r3(x * mmPerUnit), r3(y * mmPerUnit)] as Pt) });
  }
  return { items, skippedImages, textCount: warnings.text };
}
