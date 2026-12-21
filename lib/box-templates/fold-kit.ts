/**
 * 📦 Box Studio — เครื่องมือสร้างแบบกล่องใหม่ (ใช้ในไฟล์แบบของคลัง lib/box-templates/*)
 *   buildPart   : วางแผง (สี่เหลี่ยม/รูปหลายเหลี่ยม) ให้ขอบชนกัน → ได้เส้นตัดรอบนอก + รอยพับระหว่างแผง + ปีกกาว ให้เอง
 *   foldMatrices: ต้นไม้การพับจากรอยพับ — แผงลูกหมุนรอบรอยพับกับแผงแม่ (มุมบวก = พับขึ้นจากกระดาษ) · ทิศหมุนเลือกให้เอง
 *   sceneOf     : เมทริกซ์แผง → ชิ้นฉาก 3D (ScenePiece) ให้ fold-3d / ใส่ลาย ใช้ต่อ
 *   phaseAt     : ความคืบหน้าของขั้นพับ · rotX/about/rotAxis : เมทริกซ์ช่วย
 * พิกัด: กระดาษ X ขวา Y ลง · 3D X ขวา Y ขึ้น Z หน้า · แผ่นราบ (x, y) = 3D (x, 0, y) · หนาไปทาง +Y
 * ⚠️ ห้ามเรียกค่าจาก @/lib/box-studio นอกฟังก์ชัน (ไฟล์อ้างถึงกันไปมา)
 */
import { I4, mul4, polyBounds, round, tr4, type Crease, type Mat4, type Panel, type Part, type PartCode, type Pt, type SceneTone, type ScenePiece } from "@/lib/box-studio";
import type { Phase } from "./types";

export type PanelSpec = { id: string; th: string; en: string; poly: Pt[]; glue?: boolean; holes?: Pt[][] };
export type LineKind = "perf" | "half" | "cut";
export const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

const K = (p: Pt) => `${round(p[0], 5)},${round(p[1], 5)}`;
const area = (pts: Pt[]) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const onSegStrict = (p: Pt, a: Pt, b: Pt) => {
  const e = 1e-6, cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(cross) > e * Math.max(1, Math.hypot(b[0] - a[0], b[1] - a[1]))) return false;
  const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]), len2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2;
  return dot > e && dot < len2 - e;
};
const collinear = (a: Pt, b: Pt, c: Pt) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-6;
function simplify(loop: Pt[]): Pt[] {
  let pts = loop.slice();
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[i], c = pts[(i + 1) % pts.length];
      if (collinear(a, b, c)) { pts.splice(i, 1); changed = true; break; }
    }
  }
  return pts;
}

/**
 * แผงที่ขอบชนกัน → ชิ้น 1 ชิ้น
 *   ขอบที่ 2 แผงใช้ร่วมกัน = รอยพับ (ยกเว้นคู่ใน cutBetween = รอยกรีดทะลุ) · ขอบที่ไม่มีใครใช้ร่วม = เส้นตัดรอบนอก/ช่องเจาะ
 *   root = แผงที่ไม่ขยับตอนพับ (แม่ของต้นไม้การพับ) · รอยพับเก็บ panels = [แผงแม่, แผงลูก]
 */
export function buildPart(o: {
  code: PartCode; th: string; en: string; panels: PanelSpec[]; root: string; perSet?: number; flute?: { th: string; en: string }; note?: string;
  cutBetween?: [string, string][]; lines?: { kind: LineKind; a: Pt; b: Pt }[]; holes?: Pt[][]; material?: Part["material"];
}): Part {
  const panels = o.panels.map((p) => ({ ...p, poly: area(p.poly) < 0 ? p.poly.slice().reverse() : p.poly.slice() }));
  const verts = new Map<string, Pt>();
  for (const p of panels) for (const v of p.poly) verts.set(K(v), v);
  const allV = [...verts.values()];
  type E = { a: Pt; b: Pt; panel: string };
  const edges: E[] = [];
  for (const p of panels) p.poly.forEach((a, i) => {
    const b = p.poly[(i + 1) % p.poly.length];
    const mids = allV.filter((v) => onSegStrict(v, a, b)).sort((u, v) => Math.hypot(u[0] - a[0], u[1] - a[1]) - Math.hypot(v[0] - a[0], v[1] - a[1]));
    const chain = [a, ...mids, b];
    for (let j = 0; j < chain.length - 1; j++) edges.push({ a: chain[j], b: chain[j + 1], panel: p.id });
  });
  const byKey = new Map<string, E>();
  for (const e of edges) byKey.set(`${K(e.a)}>${K(e.b)}`, e);
  const cutPairs = new Set((o.cutBetween ?? []).flatMap(([x, y]) => [`${x}|${y}`, `${y}|${x}`]));
  const shared = new Map<string, [Pt, Pt][]>();   // "a|b" → ส่วนรอยพับ
  const slits: [Pt, Pt][] = [];
  const outer: E[] = [];
  for (const e of edges) {
    const twin = byKey.get(`${K(e.b)}>${K(e.a)}`);
    if (!twin) { outer.push(e); continue; }
    if (e.panel > twin.panel) continue;   // นับคู่ครั้งเดียว
    const pair = `${e.panel}|${twin.panel}`;
    if (cutPairs.has(pair)) { slits.push([e.a, e.b]); continue; }
    (shared.get(pair) ?? shared.set(pair, []).get(pair)!).push([e.a, e.b]);
  }
  // ต่อขอบนอกเป็นวง
  const next = new Map<string, E>();
  for (const e of outer) next.set(K(e.a), e);
  const used = new Set<E>();
  const loops: Pt[][] = [];
  for (const e0 of outer) {
    if (used.has(e0)) continue;
    const loop: Pt[] = [];
    let e: E | undefined = e0;
    while (e && !used.has(e)) { used.add(e); loop.push(e.a); e = next.get(K(e.b)); }
    if (loop.length >= 3) loops.push(simplify(loop));
  }
  loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  const outline = loops[0] ?? [];
  const innerHoles = loops.slice(1).filter((l) => area(l) < 0).map((l) => l.slice().reverse());
  // ต้นไม้การพับ (หาแม่จากรอยพับ เริ่มที่ root)
  const adj = new Map<string, string[]>();
  for (const pair of shared.keys()) { const [x, y] = pair.split("|"); adj.set(x, [...(adj.get(x) ?? []), y]); adj.set(y, [...(adj.get(y) ?? []), x]); }
  const parent = new Map<string, string | null>([[o.root, null]]);
  const queue = [o.root];
  while (queue.length) { const cur = queue.shift()!; for (const n of adj.get(cur) ?? []) if (!parent.has(n)) { parent.set(n, cur); queue.push(n); } }
  const creases: Crease[] = [];
  for (const [pair, segs] of shared) {
    const [x, y] = pair.split("|");
    const [pa, ch] = parent.get(y) === x ? [x, y] : [y, x];
    // รวมส่วนที่ต่อกันเป็นเส้นเดียว
    const pts = segs.flat();
    const d: Pt = [segs[0][1][0] - segs[0][0][0], segs[0][1][1] - segs[0][0][1]];
    const proj = (p: Pt) => p[0] * d[0] + p[1] * d[1];
    pts.sort((u, v) => proj(u) - proj(v));
    creases.push({ id: `${pa}-${ch}`, a: pts[0], b: pts[pts.length - 1], panels: [pa, ch] });
  }
  const outPanels: Panel[] = panels.map((p) => ({ id: p.id, th: p.th, en: p.en, poly: p.poly, parent: parent.get(p.id) ?? undefined, holes: p.holes }));
  const holes = [...innerHoles, ...(o.holes ?? []), ...panels.flatMap((p) => p.holes ?? [])];
  const b = polyBounds(outline);
  const part: Part = {
    code: o.code, th: o.th, en: o.en, outline, creases, glue: panels.filter((p) => p.glue).map((p) => p.poly), panels: outPanels,
    w: round(b.w, 3), h: round(b.h, 3), perSet: o.perSet ?? 1, flute: o.flute ?? { th: "ลอนตั้ง", en: "Vertical" }, note: o.note,
  };
  if (holes.length) part.holes = holes;
  const lines = [...slits.map(([a, bb]) => ({ kind: "cut" as const, a, b: bb })), ...(o.lines ?? [])];
  if (lines.length) part.lines = lines;
  if (o.material) part.material = o.material;
  return part;
}

// ─── เมทริกซ์ ───
export type Vec3 = [number, number, number];
/** หมุนรอบแกนผ่านจุด p ทิศ d (หน่วย) มุม a (Rodrigues · column-major) */
export function rotAxis(p: Vec3, d: Vec3, a: number): Mat4 {
  const [x, y, z] = d, c = Math.cos(a), s = Math.sin(a), C = 1 - c;
  const R: Mat4 = [
    c + x * x * C, y * x * C + z * s, z * x * C - y * s, 0,
    x * y * C - z * s, c + y * y * C, z * y * C + x * s, 0,
    x * z * C + y * s, y * z * C - x * s, c + z * z * C, 0,
    0, 0, 0, 1,
  ];
  return mul4(tr4(p[0], p[1], p[2]), mul4(R, tr4(-p[0], -p[1], -p[2])));
}
export const centroid = (pts: Pt[]): Pt => [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];

/**
 * เมทริกซ์ทุกแผงของชิ้นที่ระดับพับ — แผงลูกหมุนรอบรอยพับกับแม่ด้วยมุม angle(id) (เรเดียน · บวก = พับขึ้นไปทาง +Y)
 *   lift(id) = ขยับแผงตามแนวความหนาตอนพับเสร็จ (ลบ = ออกด้านนอก · ใช้กันแผงซ้อนกันตรงเดียว เช่น ปีกใหญ่ทับปีกเล็ก)
 *   place = เมทริกซ์วางทั้งชิ้นในโลก (คูณหน้าสุด)
 */
export function foldMatrices(part: Part, angle: (id: string) => number, o: { place?: Mat4; lift?: (id: string) => number } = {}): Record<string, Mat4> {
  const out: Record<string, Mat4> = {};
  const byId = new Map(part.panels.map((p) => [p.id, p]));
  const root = part.panels.find((p) => !p.parent);
  if (!root) return out;
  out[root.id] = o.place ?? I4();
  const kids = (id: string) => part.creases.filter((c) => c.panels[0] === id);
  const queue = [root.id];
  while (queue.length) {
    const pid = queue.shift()!;
    for (const c of kids(pid)) {
      const ch = c.panels[1], pn = byId.get(ch);
      if (!pn || out[ch]) continue;
      const P: Vec3 = [c.a[0], 0, c.a[1]];
      const len = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) || 1;
      let d: Vec3 = [(c.b[0] - c.a[0]) / len, 0, (c.b[1] - c.a[1]) / len];
      const m = centroid(pn.poly), v = [m[0] - c.a[0], m[1] - c.a[1]];
      if (d[2] * v[0] - d[0] * v[1] < 0) d = [-d[0], 0, -d[2]];
      const a = angle(ch);
      const lift = (o.lift?.(ch) ?? 0) * Math.min(1, Math.abs(a) / (Math.PI / 2));
      out[ch] = mul4(out[pid], mul4(rotAxis(P, d, a), tr4(0, lift, 0)));
      queue.push(ch);
    }
  }
  return out;
}

/** เมทริกซ์แผง → ชิ้นฉาก 3D */
export function sceneOf(part: Part, mats: Record<string, Mat4>, o: { thick: number; tone?: (panelId: string) => SceneTone; opacity?: number; explode?: (panelId: string) => Vec3 | null }): ScenePiece[] {
  return part.panels.filter((pn) => mats[pn.id]).map((pn) => {
    const e = o.explode?.(pn.id);
    const m = e ? mul4(tr4(e[0], e[1], e[2]), mats[pn.id]) : mats[pn.id];
    const glue = part.glue.some((g) => g === pn.poly);
    return {
      key: `${part.code}:${pn.id}`, pick: part.code === "body" ? pn.id : part.code, code: part.code, panel: pn.id,
      poly: pn.poly, holes: pn.holes ?? [], thick: o.thick, m, opacity: o.opacity ?? 1,
      tone: o.tone ? o.tone(pn.id) : glue ? "flap" : "body",
    };
  });
}

/** ความคืบหน้า 0..1 ของขั้น key ที่ระดับพับ pct (ไม่มีขั้นนี้ = 1) */
export function phaseAt(phases: Phase[], key: string, pct: number): number {
  const ph = phases.find((x) => x.key === key);
  if (!ph) return 1;
  if (pct <= ph.from) return 0;
  if (pct >= ph.to) return 1;
  return (pct - ph.from) / (ph.to - ph.from);
}
/** ขั้นพับจากรายการ [key, น้ำหนัก, ไทย, อังกฤษ] → ยืดเต็ม 0–100% */
export function makePhases(list: [string, number, string, string][]): Phase[] {
  const total = list.reduce((s, x) => s + x[1], 0) || 1;
  let at = 0;
  return list.map(([key, w, th, en]) => { const len = (w / total) * 100; const r = { key, from: at, to: at + len, th, en }; at += len; return r; });
}
export const Q = Math.PI / 2;
