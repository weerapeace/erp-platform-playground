/**
 * Vector Editor เซสชัน 9 — เครื่องมืองานโรงงานเครื่องหนัง (pure · หน่วยมิลลิเมตร · แกน y ลง)
 *   เส้นเย็บ (Stitch) · เผื่อขอบ (Seam allowance) · บากรอย (Notch) · เจาะรู (Punch)
 *   รับเส้นขอบชิ้นงาน (จุดเรียงกัน) → คืนชิ้นงานใหม่เป็น CutItem พร้อมประเภทงาน (ตัด/เย็บ/บาก/เจาะ) ให้ส่งออก DXF/PDF แยกเลเยอร์ได้ทันที
 *   ใช้ของกลางเดิม: offsetPolygon / offsetPolygonBy (lib/pattern-shape — ตัวเดียวกับสตูดิโอแพทเทิร์น)
 *   ต่อเข้าผ้าใบ: FACTORY_TOOL_ACTIONS (ทะเบียน lib/vector-editor/registry.ts id stitch/notch/punch) — ดู docs/vector-editor/HANDOFF.md "เซสชัน 9"
 */
import { offsetPolygon, offsetPolygonBy, type AllowCorner, type Pt } from "@/lib/pattern-shape";
import type { CutItem } from "./cut-export";

export type { Pt };

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const rp = (p: Pt): Pt => [r3(p[0]), r3(p[1])];

/** พื้นที่มีเครื่องหมาย (แกน y ลง: บวก = ตามเข็ม) */
export function signedArea(P: Pt[]): number {
  let a = 0;
  for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

/** ความยาวเส้น (closed = นับช่วงปิดกลับจุดแรก) */
export function polyLength(P: Pt[], closed: boolean): number {
  let L = 0;
  const n = closed ? P.length : P.length - 1;
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % P.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  return L;
}

/** จุด + ทิศทาง (เวกเตอร์หน่วย) ที่ระยะ s ตามเส้น */
export function pointAt(P: Pt[], s: number, closed: boolean): { p: Pt; t: Pt; seg: number } {
  const n = closed ? P.length : P.length - 1;
  const total = polyLength(P, closed);
  let d = closed ? ((s % total) + total) % total : Math.max(0, Math.min(total, s));
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-12) continue;
    if (d <= l || i === n - 1) {
      const k = Math.min(1, d / l);
      return { p: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], t: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], seg: i };
    }
    d -= l;
  }
  return { p: P[0], t: [1, 0], seg: 0 };
}

/** เส้นตั้งฉากชี้ "เข้าในชิ้น" ของเส้นปิด ที่ทิศทาง t */
function inwardNormal(P: Pt[], t: Pt): Pt {
  const s = signedArea(P) > 0 ? 1 : -1;   // ตรงกับ offsetPolygon: นอก = (s·dy, −s·dx)
  return [-s * t[1], s * t[0]];
}

/** เลื่อนเส้นเปิดขนานไป d (บวก = ด้านขวาของทิศเดิน เมื่อแกน y ลง) · มุมต่อแบบ miter (แหลมเกิน 4d = ตัดเป็น 2 จุด) */
export function offsetOpen(P: Pt[], d: number): Pt[] {
  const pts = P.filter((p, i) => i === 0 || Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) > 1e-9);
  if (pts.length < 2 || !d) return pts;
  const seg = pts.slice(0, -1).map((a, i) => {
    const b = pts[i + 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const v: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const nrm: Pt = [-v[1], v[0]];
    return { a: [a[0] + nrm[0] * d, a[1] + nrm[1] * d] as Pt, b: [b[0] + nrm[0] * d, b[1] + nrm[1] * d] as Pt, v };
  });
  const out: Pt[] = [seg[0].a];
  for (let i = 1; i < seg.length; i++) {
    const s1 = seg[i - 1], s2 = seg[i];
    const den = s1.v[0] * s2.v[1] - s1.v[1] * s2.v[0];
    if (Math.abs(den) < 1e-9) { out.push(s2.a); continue; }
    const t = ((s2.a[0] - s1.a[0]) * s2.v[1] - (s2.a[1] - s1.a[1]) * s2.v[0]) / den;
    const q: Pt = [s1.a[0] + s1.v[0] * t, s1.a[1] + s1.v[1] * t];
    const v = pts[i];
    if (Math.hypot(q[0] - v[0], q[1] - v[1]) > Math.abs(d) * 4) out.push(s1.b, s2.a); else out.push(q);
  }
  out.push(seg[seg.length - 1].b);
  return out;
}

/** แบ่งเส้นเป็นท่อนประ (ยาว on มม. เว้น off มม.) — เส้นเย็บที่เครื่องตัด/ขีดเห็นเป็นฝีเข็มจริง */
export function dashPolyline(P: Pt[], closed: boolean, on: number, off: number): Pt[][] {
  const ring = closed && P.length > 2 ? [...P, P[0]] : P;
  const out: Pt[][] = [];
  if (!(on > 0) || ring.length < 2) return out;
  const period = on + Math.max(0, off);
  let pos = 0;           // ระยะสะสมจากต้นเส้น
  let cur: Pt[] | null = null;
  for (let i = 0; i + 1 < ring.length; i++) {
    const a = ring[i], b = ring[i + 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-12) continue;
    let t = 0;
    while (t < l - 1e-9) {
      const phase = pos % period;
      const inOn = phase < on - 1e-9;
      const left = inOn ? on - phase : period - phase;
      const step = Math.min(left, l - t);
      const p0: Pt = [a[0] + ((b[0] - a[0]) * t) / l, a[1] + ((b[1] - a[1]) * t) / l];
      const p1: Pt = [a[0] + ((b[0] - a[0]) * (t + step)) / l, a[1] + ((b[1] - a[1]) * (t + step)) / l];
      if (inOn) { if (!cur) { cur = [rp(p0)]; out.push(cur); } cur.push(rp(p1)); }
      else cur = null;
      t += step; pos += step;
      if (inOn && step >= left - 1e-9) cur = null;
    }
  }
  return out.filter((d) => d.length >= 2);
}

// ───────────── Stitch line ─────────────
export type StitchOptions = {
  /** ระยะจากขอบเข้าในชิ้น (มม.) — เส้นเปิด: บวก = ด้านขวาของทิศเดิน */
  inset: number;
  /** ความยาวฝีเข็ม (มม.) */
  stitchLen: number;
  /** ช่องว่างระหว่างฝี (มม.) · ไม่ใส่ = เท่าฝีเข็มครึ่งหนึ่ง */
  gap?: number;
  /** เส้นเย็บคู่: ระยะห่างระหว่าง 2 แนว (มม.) */
  double?: number;
  /** true = คืนเป็นเส้นต่อเนื่อง (เส้นอ้างอิง) · false (ค่าเริ่ม) = แตกเป็นท่อนฝีเข็ม */
  continuous?: boolean;
};

export function stitchLine(outline: Pt[], closed: boolean, o: StitchOptions): CutItem[] {
  const gap = o.gap ?? Math.max(0.3, o.stitchLen / 2);
  const lines: Pt[][] = [];
  const lineAt = (d: number) => closed ? offsetPolygon(outline, -d) : offsetOpen(outline, d);
  lines.push(lineAt(o.inset));
  if (o.double && o.double > 0) lines.push(lineAt(o.inset + o.double));
  const out: CutItem[] = [];
  for (const L of lines) {
    if (o.continuous) out.push({ job: "stitch", pts: L.map(rp), closed });
    else for (const d of dashPolyline(L, closed, o.stitchLen, gap)) out.push({ job: "stitch", pts: d, closed: false });
  }
  return out;
}

// ───────────── Seam allowance ─────────────
/** เผื่อขอบ: เส้นขอบเดิม = เส้นเย็บ · คืนเส้นตัดที่ขยายออก (ค่าเดียว หรือแยกต่อด้าน: allowance[i] = ช่วงจากจุด i ไปจุดถัดไป) + เส้นเย็บเดิมแยกเลเยอร์ */
export function seamAllowance(outline: Pt[], allowance: number | number[], join: AllowCorner = "miter", keepSewLine = true): CutItem[] {
  if (outline.length < 3) return [];
  const cut = Array.isArray(allowance) ? offsetPolygonBy(outline, outline.map((_, i) => Math.max(0, allowance[i] ?? 0)), join) : offsetPolygon(outline, Math.max(0, allowance), join);
  const out: CutItem[] = [{ job: "cut", pts: cut.map(rp), closed: true }];
  if (keepSewLine) out.push({ job: "stitch", pts: outline.map(rp), closed: true });
  return out;
}

// ───────────── Notch ─────────────
export type NotchStyle = "tick" | "v" | "hole";
export const NOTCH_STYLES: { key: NotchStyle; label: string }[] = [
  { key: "tick", label: "ขีดสั้น" }, { key: "v", label: "สามเหลี่ยม (V)" }, { key: "hole", label: "รู" },
];
export type NotchOptions = {
  style: NotchStyle;
  /** ความลึก/ขนาด (มม.) */
  size: number;
  /** ตำแหน่งตามเส้น (มม. จากจุดแรก) · ไม่ใส่ = กระจายเท่า ๆ กันตาม count */
  at?: number[];
  count?: number;
  /** ชื่อคู่จุด (เช่น A, B) — ลำดับตรงกับตำแหน่ง · ขึ้นเป็นข้อความเลเยอร์ text ใกล้รอยบาก */
  labels?: string[];
};

export function notchPositions(outline: Pt[], closed: boolean, o: Pick<NotchOptions, "at" | "count">): number[] {
  const L = polyLength(outline, closed);
  if (o.at?.length) return o.at.filter((s) => Number.isFinite(s)).map((s) => closed ? ((s % L) + L) % L : Math.max(0, Math.min(L, s)));
  const n = Math.max(1, Math.min(200, Math.round(o.count ?? 1)));
  return Array.from({ length: n }, (_, i) => closed ? (L * i) / n : (L * (i + 1)) / (n + 1));
}

export function notches(outline: Pt[], closed: boolean, o: NotchOptions): CutItem[] {
  const out: CutItem[] = [];
  const size = Math.max(0.2, o.size);
  notchPositions(outline, closed, o).forEach((s, i) => {
    const { p, t } = pointAt(outline, s, closed);
    const nIn: Pt = closed ? inwardNormal(outline, t) : [-t[1], t[0]];
    const tip: Pt = [p[0] + nIn[0] * size, p[1] + nIn[1] * size];
    if (o.style === "tick") out.push({ job: "notch", pts: [rp(p), rp(tip)], closed: false });
    else if (o.style === "v") {
      const w = size * 0.6;
      out.push({ job: "notch", pts: [rp([p[0] - t[0] * w, p[1] - t[1] * w]), rp(tip), rp([p[0] + t[0] * w, p[1] + t[1] * w])], closed: false });
    } else out.push({ job: "notch", circle: { c: rp(p), r: r3(size / 2) } });
    const label = o.labels?.[i];
    if (label) out.push({ job: "text", text: { at: rp([p[0] + nIn[0] * size * 2.2, p[1] + nIn[1] * size * 2.2]), s: label, h: Math.max(2, size * 1.2) } });
  });
  return out;
}

// ───────────── Punch ─────────────
export type PunchOptions = { diameter: number; spacing: number };

/** เจาะรูเป็นแถวจาก a ถึง b (รวมหัวท้าย) · ระยะห่างปรับให้ลงตัวพอดีความยาว */
export function punchRow(a: Pt, b: Pt, o: PunchOptions): CutItem[] {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const r = r3(Math.max(0.1, o.diameter) / 2);
  if (L < 1e-9) return [{ job: "punch", circle: { c: rp(a), r } }];
  const n = Math.max(1, Math.min(2000, Math.round(L / Math.max(0.5, o.spacing))));
  return Array.from({ length: n + 1 }, (_, i) => ({ job: "punch" as const, circle: { c: rp([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]), r } }));
}

/** เจาะรูตามแนวขอบ (ห่างขอบเข้าใน inset มม.) — รอบรูปปิด: ระยะห่างปรับให้รอบพอดี ไม่มีรูชนกันที่จุดเริ่ม */
export function punchAlong(outline: Pt[], closed: boolean, o: PunchOptions & { inset: number }): CutItem[] {
  const line = o.inset ? (closed ? offsetPolygon(outline, -o.inset) : offsetOpen(outline, o.inset)) : outline;
  const L = polyLength(line, closed);
  const r = r3(Math.max(0.1, o.diameter) / 2);
  if (L < 1e-9) return [];
  const n = Math.max(1, Math.min(5000, Math.round(L / Math.max(0.5, o.spacing))));
  const count = closed ? n : n + 1;
  return Array.from({ length: count }, (_, i) => ({ job: "punch" as const, circle: { c: rp(pointAt(line, (L * i) / n, closed).p), r } }));
}

// ───────────── ทะเบียนการทำงาน (ให้ผ้าใบเรียกตาม id ในทะเบียนเครื่องมือ) ─────────────
export type FactoryParam = { key: string; label: string; unit?: "mm"; min?: number; max?: number; step?: number; default: number | string | boolean; options?: { key: string; label: string }[] };
export type FactoryToolAction = {
  id: "stitch" | "notch" | "punch" | "seam";
  label: string;
  /** ค่าตั้งที่หน้าจอควรให้กรอก (ค่าเริ่มเป็นค่าที่โรงงานทั่วไปใช้ — ยังไม่ได้ข้อมูลเครื่องจริง สเปก 24.7) */
  params: FactoryParam[];
  /** ใช้กับเส้นขอบที่เลือก (หน่วยมม.) → ชิ้นใหม่ */
  apply: (outline: Pt[], closed: boolean, v: Record<string, number | string | boolean>) => CutItem[];
};

const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d);

export const FACTORY_TOOL_ACTIONS: FactoryToolAction[] = [
  {
    id: "stitch", label: "เส้นเย็บ (Stitch)",
    params: [
      { key: "inset", label: "ห่างขอบ", unit: "mm", min: 0, max: 50, step: 0.5, default: 3 },
      { key: "stitchLen", label: "ฝีเข็มยาว", unit: "mm", min: 0.5, max: 20, step: 0.5, default: 4 },
      { key: "gap", label: "เว้นช่อง", unit: "mm", min: 0, max: 20, step: 0.5, default: 2 },
      { key: "double", label: "เส้นคู่ ห่าง (0 = เส้นเดียว)", unit: "mm", min: 0, max: 30, step: 0.5, default: 0 },
      { key: "continuous", label: "เป็นเส้นอ้างอิงต่อเนื่อง (ไม่แตกฝี)", default: false },
    ],
    apply: (P, closed, v) => stitchLine(P, closed, { inset: num(v.inset, 3), stitchLen: num(v.stitchLen, 4), gap: num(v.gap, 2), double: num(v.double, 0), continuous: v.continuous === true }),
  },
  {
    id: "seam", label: "เผื่อขอบ (Seam allowance)",
    params: [
      { key: "allowance", label: "เผื่อขอบ", unit: "mm", min: 0, max: 50, step: 0.5, default: 5 },
      { key: "join", label: "มุม", default: "miter", options: [{ key: "miter", label: "แหลม" }, { key: "bevel", label: "ตัดมุม" }, { key: "round", label: "มน" }] },
    ],
    apply: (P, closed, v) => closed ? seamAllowance(P, num(v.allowance, 5), (v.join as AllowCorner) || "miter") : [],
  },
  {
    id: "notch", label: "บากรอยต่อ (Notch)",
    params: [
      { key: "style", label: "แบบ", default: "tick", options: NOTCH_STYLES },
      { key: "size", label: "ขนาด/ลึก", unit: "mm", min: 0.5, max: 20, step: 0.5, default: 3 },
      { key: "count", label: "จำนวน", min: 1, max: 200, step: 1, default: 4 },
      { key: "labels", label: "ชื่อคู่ (คั่นด้วย , เช่น A,B,A,B)", default: "" },
    ],
    apply: (P, closed, v) => notches(P, closed, { style: (v.style as NotchStyle) || "tick", size: num(v.size, 3), count: num(v.count, 4), labels: String(v.labels ?? "").split(",").map((s) => s.trim()).filter(Boolean) }),
  },
  {
    id: "punch", label: "เจาะรู (Punch)",
    params: [
      { key: "diameter", label: "ขนาดรู", unit: "mm", min: 0.3, max: 30, step: 0.1, default: 1.5 },
      { key: "spacing", label: "ระยะห่าง", unit: "mm", min: 0.5, max: 100, step: 0.5, default: 4 },
      { key: "inset", label: "ห่างขอบ", unit: "mm", min: 0, max: 50, step: 0.5, default: 3 },
    ],
    apply: (P, closed, v) => punchAlong(P, closed, { diameter: num(v.diameter, 1.5), spacing: num(v.spacing, 4), inset: num(v.inset, 3) }),
  },
];

export function factoryDefaults(a: FactoryToolAction): Record<string, number | string | boolean> {
  return Object.fromEntries(a.params.map((p) => [p.key, p.default]));
}
