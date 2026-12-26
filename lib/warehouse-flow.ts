/**
 * 🧵 Workflow การผลิตบนผังคลัง 3D (โหมด "Workflow" ใน /inventory/layout) — ตัวคำนวณล้วน ไม่แตะจอ/ฐานข้อมูล
 *   - เส้นทางเดินจริง: อ้อมผนัง/เสา/ชั้นวาง/โต๊ะ ลอดประตูและช่องโล่ง · ข้ามชั้นทางบันได/ลิฟต์ · ข้ามตึกออกทางประตู
 *   - คอขวด = ขั้นที่ทำได้น้อยสุดต่อชั่วโมง (60 × คน ÷ นาทีต่อใบ) · ขั้นที่ยังไม่กรอกนาที = ไม่เดาให้
 *   - จุดแออัด = ช่วงทางเดินที่หลายเส้นใช้ร่วมกัน · จุดตัด = เส้นทางสองช่วงตัดกัน
 *   - ช่วยจัดผัง: หาที่ว่างที่เดินรวมสั้นสุด (ไม่ย้ายขั้นที่ล็อก ไม่ย้ายข้ามชั้น)
 * ระยะหน่วยเมตร · พิกัดเดียวกับผังชั้น (มุมบนซ้ายของพื้น = 0,0) · คู่มือ docs/warehouse-flow.md
 */
import {
  canPlace, floorNeighbor, isOpening, isRaisedWallItem, partsOnFloor, rectsOverlap, stairHoles, structureBlockers,
  type WhBuilding, type WhFloor, type WhFloorPart, type WhLayoutTree,
} from "@/lib/warehouse-layout";
import { SEAT_KINDS, type SeatKind } from "@/lib/warehouse-catalog";
import { cleanColors, isFlowMachine, seatRects, type FlowColors, type FlowLook } from "@/lib/warehouse-flow-station";
import { linksOf, nextOf, prevOf, tidySteps } from "@/lib/warehouse-flow-graph";
import type { PersonChibi } from "@/lib/avatar-parts";

export type FlowKind = "material" | "cut" | "prep" | "hardware" | "sew" | "assemble" | "qc" | "pack" | "other";
export const FLOW_KINDS: Record<FlowKind, { label: string; label_en: string; icon: string }> = {
  material: { label: "เบิกวัสดุ", label_en: "Materials", icon: "i:package" },
  cut: { label: "ตัด", label_en: "Cutting", icon: "i:scissors" },
  prep: { label: "เตรียม/ปาด", label_en: "Prep / skiving", icon: "i:tool" },
  hardware: { label: "ติดอะไหล่", label_en: "Hardware", icon: "i:hammer" },
  sew: { label: "เย็บชิ้นส่วน", label_en: "Sew parts", icon: "i:needle-thread" },
  assemble: { label: "ประกอบ", label_en: "Assembly", icon: "i:puzzle" },
  qc: { label: "QC", label_en: "QC", icon: "i:clipboard-check" },
  pack: { label: "แพ็ค", label_en: "Packing", icon: "i:box" },
  other: { label: "อื่น ๆ", label_en: "Other", icon: "i:circle-dot" },
};
const KIND_KEYS = Object.keys(FLOW_KINDS) as FlowKind[];

export type FlowStep = {
  id: string; name: string; name_en: string; kind: FlowKind;
  floor_id: string; pos_x: number; pos_y: number; width: number; depth: number;
  /** นาทีต่อใบ (คนเดียวทำ 1 ใบ) · null = ยังไม่กรอก */
  minutes: number | null;
  workers: number;
  /** แผนก/โต๊ะที่ทำขั้นนี้ (departments.id) → ใช้ดึงงานค้างจากใบจ่ายงาน */
  department_ids: string[];
  /** ล็อกตำแหน่ง (ย้ายไม่ได้จริง เช่น โต๊ะตัดใหญ่) → "ช่วยจัดผัง" ไม่ย้าย */
  locked: boolean;
  /** เครื่อง/โต๊ะ (key ใน FLOW_MACHINES) · null = ตามประเภทงาน */
  machine: string | null;
  /** ด้านที่คนอยู่ 0-3 · null = ยังไม่เคยหมุน (เลือกด้านให้เอง) */
  rot: number | null;
  /** พนักงานประจำขั้น (employees.id) — 1 คนอยู่ได้ขั้นเดียวในเส้นทาง */
  employee_ids: string[];
  /** ผูกกับของที่วางในผังจริง (erp_wh items.id) → ใช้ที่/ขนาดของชิ้นนั้น */
  item_id: string | null;
  /** งานไปต่อที่ขั้นไหน (หลายขั้น = แยกทำพร้อมกัน) · null ทั้งชุด = ทำต่อกันตามลำดับ */
  next: string[] | null;
  /** นั่งทำ / ยืนทำ · null = ตามเครื่อง */
  sit: boolean | null;
  /** แบบเก้าอี้ (ว่าง = มีพนักพิง) · ผูกกับเครื่องในผัง = ตามเครื่องนั้นเสมอ */
  seat?: SeatKind | null;
  /** สีที่ตั้งเอง (โต๊ะ · ตัวเครื่อง · เก้าอี้) */
  colors: FlowColors | null;
};
export type WhFlow = {
  id: string; site_id: string; name: string; name_en: string;
  kind: "live" | "draft" | "version"; live_id: string | null;
  steps: FlowStep[]; sort: number; updated_at: string; updated_by_name: string | null;
};
export type FlowDeptLoad = { department_id: string; pieces: number; orders: number };
export type FlowDept = { id: string; name: string; name_en: string | null };
/** look3d = ตัวละคร 3D ที่ใช้แทน · null = ยังไม่มีตัว 3D (ใช้จิบิ 2D) */
export type FlowPerson = { id: string; name: string; nickname: string | null; code: string | null; department_id: string | null; chibi: PersonChibi | null; look3d: FlowLook | null };
export type FlowResponse = { people: FlowPerson[]; flows: WhFlow[]; trash: WhFlow[]; loads: FlowDeptLoad[]; departments: FlowDept[]; canEdit: boolean };

export const MAX_STEPS = 30;
export const STEP_W = 1.8, STEP_D = 1;
type Tree = WhLayoutTree;
type Pt = { x: number; y: number };
const r2 = (v: number) => Math.round(v * 100) / 100;

// ── ทำความสะอาดข้อมูลก่อนบันทึก (ใช้ทั้งจอและ API) ──
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return v == null || v === "" || !Number.isFinite(n) ? d : Math.max(lo, Math.min(hi, n)); };
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ids = (v: unknown, max: number): string[] => (Array.isArray(v) ? [...new Set(v.map(String).filter((x) => UUID.test(x)))].slice(0, max) : []);
/** คืน null = ข้อมูลใช้ไม่ได้ (ไม่มี id/ชั้น) */
export function cleanStep(v: unknown): FlowStep | null {
  const s = (v ?? {}) as Record<string, unknown>;
  if (!UUID.test(String(s.id)) || !UUID.test(String(s.floor_id))) return null;
  const kind = KIND_KEYS.includes(s.kind as FlowKind) ? (s.kind as FlowKind) : "other";
  const m = s.minutes == null || s.minutes === "" ? null : Number(s.minutes);
  return {
    id: String(s.id), floor_id: String(s.floor_id), kind,
    name: text(s.name, 60) || FLOW_KINDS[kind].label, name_en: text(s.name_en, 60),
    pos_x: r2(num(s.pos_x, 0, 500, 0)), pos_y: r2(num(s.pos_y, 0, 500, 0)), width: r2(num(s.width, 0.5, 20, STEP_W)), depth: r2(num(s.depth, 0.5, 20, STEP_D)),
    minutes: m != null && Number.isFinite(m) && m > 0 ? Math.min(1000, r2(m)) : null,
    workers: Math.max(Math.round(num(s.workers, 1, 100, 1)), ids(s.employee_ids, 100).length),
    department_ids: ids(s.department_ids, 20),
    locked: s.locked === true,
    machine: isFlowMachine(s.machine) ? s.machine : null,
    rot: [0, 1, 2, 3].includes(s.rot as number) ? (s.rot as number) : null,
    employee_ids: ids(s.employee_ids, 100),
    item_id: UUID.test(String(s.item_id)) ? String(s.item_id) : null,
    next: Array.isArray(s.next) ? ids(s.next, MAX_STEPS) : null,
    sit: typeof s.sit === "boolean" ? s.sit : null,
    seat: SEAT_KINDS.includes(s.seat as SeatKind) ? (s.seat as SeatKind) : null,
    colors: cleanColors(s.colors),
  };
}
export function cleanSteps(v: unknown): FlowStep[] {
  const seen = new Set<string>(), used = new Set<string>();   // คน/ของในผัง 1 ชิ้น อยู่ได้ขั้นเดียว
  const once = (x: string) => !used.has(x) && !!used.add(x);
  return tidySteps((Array.isArray(v) ? v : []).slice(0, MAX_STEPS).map(cleanStep).filter((s): s is FlowStep => !!s && !seen.has(s.id) && !!seen.add(s.id))
    .map((s) => ({ ...s, employee_ids: s.employee_ids.filter(once), item_id: s.item_id && once(s.item_id) ? s.item_id : null })));
}

// ── กำลังผลิต / คอขวด ──
/** ใบต่อชั่วโมงของขั้นนี้ · null = ยังไม่กรอกนาที */
export const stepRate = (s: Pick<FlowStep, "minutes" | "workers">): number | null => (s.minutes ? (60 * s.workers) / s.minutes : null);
export type FlowCapacity = {
  /** ใบ/ชม. ของทั้งไลน์ (ขั้นที่ช้าสุดในขั้นที่กรอกแล้ว) */ rate: number | null;
  /** ขั้นที่ช้าสุด (เสมอกัน = หลายขั้น) */ bottlenecks: string[];
  /** ขั้นที่ยังไม่กรอกนาที */ missing: string[];
  /** เพิ่มคอขวดอีก 1 คน → ทั้งไลน์ได้กี่ใบ/ชม. (คอขวดขั้นเดียวเท่านั้น) */ plusOne: number | null;
  tone: Record<string, "bad" | "warn" | "ok" | "none">;
};
export function flowCapacity(steps: FlowStep[]): FlowCapacity {
  const rated = steps.map((s) => ({ s, r: stepRate(s) })), known = rated.filter((x): x is { s: FlowStep; r: number } => x.r != null);
  const rate = known.length ? Math.min(...known.map((x) => x.r)) : null;
  const slow = rate == null ? [] : known.filter((x) => x.r <= rate + 1e-6);
  let plusOne: number | null = null;
  if (slow.length === 1) { const s = slow[0].s; plusOne = Math.min(...known.map((x) => (x.s === s ? stepRate({ ...s, workers: s.workers + 1 })! : x.r))); }
  const tone: FlowCapacity["tone"] = {};
  // ขั้นเดียวที่กรอก = ยังเทียบกันไม่ได้ จึงไม่ตีตราว่าเป็นคอขวด
  for (const { s, r } of rated) tone[s.id] = r == null || rate == null ? "none" : known.length < 2 ? "ok" : r <= rate + 1e-6 ? "bad" : r < rate * 1.35 ? "warn" : "ok";
  return { rate, bottlenecks: known.length < 2 ? [] : slow.map((x) => x.s.id), missing: rated.filter((x) => x.r == null).map((x) => x.s.id), plusOne: known.length < 2 ? null : plusOne, tone };
}
/** งานค้างต่อขั้น (ชิ้น) จากแผนกที่ผูกไว้ · ไม่ผูก = null */
export function stepLoad(s: FlowStep, loads: FlowDeptLoad[]): { pieces: number; orders: number; hours: number | null } | null {
  if (!s.department_ids.length) return null;
  const rows = loads.filter((l) => s.department_ids.includes(l.department_id));
  const pieces = rows.reduce((a, l) => a + l.pieces, 0), r = stepRate(s);
  return { pieces, orders: rows.reduce((a, l) => a + l.orders, 0), hours: r ? pieces / r : null };
}

// ── ตารางพื้น (ช่องละ 25 ซม.) สำหรับหาทางเดิน ──
export type Box = { pos_x: number; pos_y: number; width: number; depth: number };
export const CELL = 0.25;
const BODY = 0.12;   // เผื่อตัวคนข้างละ 12 ซม. (ประตู 80 ซม. ยังผ่านได้)
export type Grid = { cols: number; rows: number; blocked: Uint8Array };

/** สิ่งที่เดินผ่านไม่ได้ในชั้นนี้ (ประตู/ช่องโล่ง = ผ่านได้) */
export function walkBlockers(tree: Tree, floorId: string): Box[] {
  const b = buildingOf(tree, floorId); if (!b) return [];
  const parts = partsOnFloor(tree, floorId), out: Box[] = [];
  const opens = parts.filter((p) => isOpening(p.kind) && p.kind !== "window");
  for (const w of parts.filter((p) => p.kind === "wall")) {
    const horiz = w.width >= w.depth, a = horiz ? w.pos_x : w.pos_y, z = a + (horiz ? w.width : w.depth);
    let spans: [number, number][] = [[a, z]];
    for (const p of opens) {
      // ผนังที่วาดซ้อนแนวเดียวกันหลายแผ่น: ประตูเจาะทะลุทุกแผ่น
      if ((p.width >= p.depth) !== horiz || !rectsOverlap(p, w)) continue;
      const s = horiz ? p.pos_x : p.pos_y, e = s + (horiz ? p.width : p.depth);
      spans = spans.flatMap(([x, y]): [number, number][] => (e <= x || s >= y ? [[x, y]] : [[x, s], [e, y]])).filter(([x, y]) => y - x > 0.01);
    }
    for (const [x, y] of spans) out.push(horiz ? { pos_x: x, pos_y: w.pos_y, width: y - x, depth: w.depth } : { pos_x: w.pos_x, pos_y: x, width: w.width, depth: y - x });
  }
  for (const p of parts) if (p.kind === "column") out.push(p);
  out.push(...structureBlockers([...parts.filter((p) => p.kind === "stairs"), ...stairHoles(tree, floorId)], b.width, b.depth));
  for (const r of tree.racks) if (r.floor_id === floorId && !r.parked) out.push(r);
  for (const x of tree.items ?? []) if (x.floor_id === floorId && !x.parked && !isRaisedWallItem(x) && x.elev < 1.9 && x.height > 0.05) out.push(x);
  for (const z of tree.zones) if (z.floor_id === floorId && z.kind === "nogo") out.push(z);
  return out;
}
export function makeGrid(W: number, D: number, blocks: Box[]): Grid {
  const cols = Math.max(1, Math.round(W / CELL)), rows = Math.max(1, Math.round(D / CELL)), blocked = new Uint8Array(cols * rows);
  for (const r of blocks) {
    const x0 = Math.max(0, Math.ceil((r.pos_x - BODY) / CELL - 0.5)), x1 = Math.min(cols - 1, Math.floor((r.pos_x + r.width + BODY) / CELL - 0.5));
    const y0 = Math.max(0, Math.ceil((r.pos_y - BODY) / CELL - 0.5)), y1 = Math.min(rows - 1, Math.floor((r.pos_y + r.depth + BODY) / CELL - 0.5));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) blocked[y * cols + x] = 1;
  }
  return { cols, rows, blocked };
}
const cellPt = (g: Grid, i: number): Pt => ({ x: (i % g.cols + 0.5) * CELL, y: (Math.floor(i / g.cols) + 0.5) * CELL });
/** ช่องว่างที่ใกล้จุดนี้สุด · -1 = ไม่มี */
export function nearestFree(g: Grid, p: Pt): number {
  let best = -1, bd = Infinity;
  for (let i = 0; i < g.blocked.length; i++) if (!g.blocked[i]) { const c = cellPt(g, i), d = (c.x - p.x) ** 2 + (c.y - p.y) ** 2; if (d < bd) { bd = d; best = i; } }
  return best;
}
/** ระยะเดินจากต้นทาง (หลายจุดได้) ไปทุกช่อง · prev = ไล่ทางย้อนกลับ */
export function distanceField(g: Grid, starts: number[]): { dist: Float64Array; prev: Int32Array } {
  const n = g.blocked.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1);
  const heap: [number, number][] = [];
  const push = (d: number, i: number) => { heap.push([d, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => {
    const t = heap[0], l = heap.pop()!;
    if (heap.length) { heap[0] = l; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (b < heap.length && heap[b][0] < heap[m][0]) m = b; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } }
    return t;
  };
  for (const s of starts) if (s >= 0 && !g.blocked[s]) { dist[s] = 0; push(0, s); }
  while (heap.length) {
    const [d, i] = pop(); if (d > dist[i]) continue;
    const x = i % g.cols, y = (i - x) / g.cols;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= g.cols || ny >= g.rows) continue;
      const j = ny * g.cols + nx; if (g.blocked[j]) continue;
      if (dx && dy && (g.blocked[y * g.cols + nx] || g.blocked[ny * g.cols + x])) continue;   // ห้ามเฉือนมุม
      const nd = d + CELL * (dx && dy ? Math.SQRT2 : 1);
      if (nd < dist[j] - 1e-9) { dist[j] = nd; prev[j] = i; push(nd, j); }
    }
  }
  return { dist, prev };
}
function clearLine(g: Grid, a: Pt, b: Pt): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (CELL / 3)));
  for (let i = 0; i <= n; i++) {
    const x = Math.floor((a.x + ((b.x - a.x) * i) / n) / CELL), y = Math.floor((a.y + ((b.y - a.y) * i) / n) / CELL);
    if (x < 0 || y < 0 || x >= g.cols || y >= g.rows || g.blocked[y * g.cols + x]) return false;
  }
  return true;
}
export const lineLength = (p: Pt[]) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i].x, q.y - p[i].y), 0);
/** ทางเดินสั้นสุดบนชั้นเดียว · ไปไม่ถึง = null */
export function walkPath(g: Grid, a: Pt, b: Pt): Pt[] | null {
  const s = nearestFree(g, a), e = nearestFree(g, b); if (s < 0 || e < 0) return null;
  const { dist, prev } = distanceField(g, [s]); if (!Number.isFinite(dist[e])) return null;
  const raw: Pt[] = []; for (let i = e; i >= 0; i = prev[i]) raw.push(cellPt(g, i)); raw.reverse();
  // ดึงเส้นให้ตรง: ข้ามจุดที่มองทะลุถึงกันได้
  const out = [raw[0]]; let k = 0;
  while (k < raw.length - 1) { let j = raw.length - 1; while (j > k + 1 && !clearLine(g, raw[k], raw[j])) j--; out.push(raw[j]); k = j; }
  return [a, ...out, b].filter((p, i, l) => !i || Math.hypot(p.x - l[i - 1].x, p.y - l[i - 1].y) > 0.01);
}

// ── ทางเชื่อม: บันได/ลิฟต์ และประตูออกนอกตึก ──
export const buildingOf = (tree: Tree, floorId: string): WhBuilding | undefined => { const f = tree.floors.find((x) => x.id === floorId); return f && tree.buildings.find((b) => b.id === f.building_id); };
const mid = (r: Box): Pt => ({ x: r.pos_x + r.width / 2, y: r.pos_y + r.depth / 2 });
export const stepCenter = (s: FlowStep): Pt => mid(s);
export const floorsOf = (tree: Tree, bid: string): WhFloor[] => tree.floors.filter((f) => f.building_id === bid).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
export type Portal = { lower: Pt; upper: Pt; lift: boolean };
/** ทางขึ้นลงระหว่างชั้น lower กับชั้นถัดขึ้นไป */
export function portalsUp(tree: Tree, lowerId: string): Portal[] {
  const up = floorNeighbor(tree, lowerId, 1); if (!up) return [];
  const out: Portal[] = partsOnFloor(tree, lowerId).filter((p: WhFloorPart) => p.kind === "stairs").map((p) => ({ lower: mid(p), upper: mid(p), lift: false }));
  const zl = tree.zones.filter((z) => z.kind === "lift" && z.floor_id === lowerId), zu = tree.zones.filter((z) => z.kind === "lift" && z.floor_id === up.id);
  const used = new Set<string>();
  for (const z of zl) {
    const c = mid(z), m = zu.map((u) => ({ u, d: Math.hypot(mid(u).x - c.x, mid(u).y - c.y) })).filter((x) => x.d <= 3).sort((a, b) => a.d - b.d)[0];
    if (m) used.add(m.u.id);
    out.push({ lower: c, upper: m ? mid(m.u) : c, lift: z.style === "elevator" });
  }
  for (const z of zu) if (!used.has(z.id)) out.push({ lower: mid(z), upper: mid(z), lift: z.style === "elevator" });
  return out;
}
/** ประตูออกนอกตึกของชั้นล่างสุด (พิกัดในตึก) */
export function exitsOf(tree: Tree, b: WhBuilding): Pt[] {
  const g = floorsOf(tree, b.id)[0]; if (!g) return [];
  const parts = partsOnFloor(tree, g.id), walls = parts.filter((p) => p.kind === "wall");
  const onEdge = (p: Box) => p.pos_x < -0.01 || p.pos_y < -0.01 || p.pos_x + p.width > b.width + 0.01 || p.pos_y + p.depth > b.depth + 0.01;
  /** ช่องโล่งขอบตึกที่ถูกผนัง (เช่น กระจก) วาดทับ = เหลือเฉพาะช่วงที่เดินผ่านได้จริง */
  const openPart = (p: Box): Box | null => {
    const horiz = p.width >= p.depth, a = horiz ? p.pos_x : p.pos_y; let spans: [number, number][] = [[a, a + (horiz ? p.width : p.depth)]];
    for (const w of walls) { if (!rectsOverlap(p, w)) continue; const s = horiz ? w.pos_x : w.pos_y, e = s + (horiz ? w.width : w.depth); spans = spans.flatMap(([x, y]): [number, number][] => (e <= x || s >= y ? [[x, y]] : [[x, s], [e, y]])); }
    const [x, y] = spans.sort((m, n) => n[1] - n[0] - (m[1] - m[0]))[0] ?? [0, 0]; if (y - x < 0.6) return null;
    return horiz ? { ...p, pos_x: x, width: y - x } : { ...p, pos_y: x, depth: y - x };
  };
  const inside = (p: Pt): Pt => ({ x: Math.max(0.2, Math.min(b.width - 0.2, p.x)), y: Math.max(0.2, Math.min(b.depth - 0.2, p.y)) });
  return [
    ...parts.filter((p) => p.kind === "door" && onEdge(p)).map((p) => inside(mid(p))),
    ...parts.filter((p) => p.kind === "gap" && onEdge(p)).map(openPart).filter((p): p is Box => !!p).map((p) => inside(mid(p))),
    ...tree.zones.filter((z) => z.kind === "door" && z.floor_id === g.id).map((z) => inside(mid(z))),
  ];
}

// ── เส้นทางทั้งไลน์ ──
/** วินาทีต่อชั้น (ประมาณการ): บันได 20 · ลิฟต์ 40 (รวมรอ) · เดิน 1 ม./วินาที */
export const STAIR_SEC = 20, LIFT_SEC = 40, WALK_MPS = 1;
export type FlowSeg = { floor_id: string | null; pts: Pt[] };   // floor_id null = นอกตึก (พิกัดผังสาขา)
export type FlowLeg = {
  from: string; to: string; segs: FlowSeg[]; meters: number; seconds: number; floors: number;
  /** blocked = ทางเดินถูกขวาง · no_stairs = ไม่มีบันได/ลิฟต์ในผัง · no_exit = ไม่มีประตูออกในผัง (ระยะเป็นเส้นตรงโดยประมาณ) */
  warn: ("blocked" | "no_stairs" | "no_exit")[];
};
export type FlowRoute = {
  legs: FlowLeg[]; meters: number; seconds: number;
  crossings: (Pt & { floor_id: string | null })[];
  /** ทางเดินที่ใช้ร่วมกันตั้งแต่ 3 ช่วง */ busy: (Pt & { floor_id: string; legs: number })[];
};

export function flowRoute(tree: Tree, steps0: FlowStep[]): FlowRoute {
  const steps = steps0.filter((s) => buildingOf(tree, s.floor_id));
  const base = new Map<string, Box[]>();
  const blocksOf = (fid: string) => { let v = base.get(fid); if (!v) { v = walkBlockers(tree, fid); base.set(fid, v); } return v; };
  const legs: FlowLeg[] = [];
  // คนนั่งทำงานอยู่ = เดินอ้อมเก้าอี้ (แคบจนไปไม่ถึง = ยอมให้เบียดผ่าน)
  const chairs = new Map(steps.map((s) => [s.id, seatRects(s, buildingOf(tree, s.floor_id), "seat")])), byId = new Map(steps.map((s) => [s.id, s]));
  for (const link of linksOf(steps)) {
    const A = byId.get(link.from)!, B = byId.get(link.to)!, segs: FlowSeg[] = [], warn = new Set<FlowLeg["warn"][number]>();
    let seconds = 0, meters = 0, nFloors = 0;
    const walk = (fid: string, a: Pt, b: Pt) => {
      const bd = buildingOf(tree, fid)!, near = [A, B];
      // จุดงานอื่นในชั้นนี้ = เดินอ้อม
      const others = steps.filter((s) => s.floor_id === fid && !near.includes(s)), solid = [...blocksOf(fid), ...others];
      let p = walkPath(makeGrid(bd.width, bd.depth, [...solid, ...others.flatMap((s) => chairs.get(s.id)!)]), a, b) ?? walkPath(makeGrid(bd.width, bd.depth, solid), a, b); if (!p) { warn.add("blocked"); p = [a, b]; }
      const m = lineLength(p); meters += m; seconds += m / WALK_MPS; segs.push({ floor_id: fid, pts: p });
      return p;
    };
    /** เดินจากจุดนี้ในชั้น from ไปถึงชั้น to (ตึกเดียวกัน) · คืนจุดที่โผล่ */
    const climb = (from: string, to: string, at: Pt, goal: Pt): Pt => {
      const list = floorsOf(tree, buildingOf(tree, from)!.id); let k = list.findIndex((f) => f.id === from); const end = list.findIndex((f) => f.id === to);
      while (k !== end) {
        const up = end > k, ps = portalsUp(tree, list[up ? k : k - 1].id);
        nFloors++;
        if (!ps.length) { warn.add("no_stairs"); seconds += STAIR_SEC; }
        else {
          const last = Math.abs(end - k) === 1;
          const io = ps.map((p) => ({ in: up ? p.lower : p.upper, out: up ? p.upper : p.lower, lift: p.lift }));
          const cost = (p: (typeof io)[number]) => Math.hypot(p.in.x - at.x, p.in.y - at.y) + (last ? Math.hypot(p.out.x - goal.x, p.out.y - goal.y) : 0) + (p.lift ? LIFT_SEC : STAIR_SEC) * WALK_MPS;
          const p = io.sort((x, y) => cost(x) - cost(y))[0];
          walk(list[k].id, at, p.in); at = p.out; seconds += p.lift ? LIFT_SEC : STAIR_SEC;
        }
        k += up ? 1 : -1;
      }
      return at;
    };
    const ba = buildingOf(tree, A.floor_id)!, bb = buildingOf(tree, B.floor_id)!, ca = stepCenter(A), cb = stepCenter(B);
    if (ba.id === bb.id) walk(B.floor_id, climb(A.floor_id, B.floor_id, ca, cb), cb);
    else {
      const ga = floorsOf(tree, ba.id)[0], gb = floorsOf(tree, bb.id)[0];
      const edge = (b: WhBuilding, o: WhBuilding): Pt => ({ x: Math.max(0.2, Math.min(b.width - 0.2, o.pos_x + o.width / 2 - b.pos_x)), y: Math.max(0.2, Math.min(b.depth - 0.2, o.pos_y + o.depth / 2 - b.pos_y)) });
      let ea = exitsOf(tree, ba), eb = exitsOf(tree, bb);
      if (!ea.length) { warn.add("no_exit"); ea = [edge(ba, bb)]; }
      if (!eb.length) { warn.add("no_exit"); eb = [edge(bb, ba)]; }
      const out = (b: WhBuilding, p: Pt): Pt => ({ x: b.pos_x + p.x, y: b.pos_y + p.y });
      const cross = (p: Pt, q: Pt) => { const a = out(ba, p), b = out(bb, q); return Math.hypot(a.x - b.x, a.y - b.y); };
      const pair = ea.flatMap((p) => eb.map((q) => ({ p, q, d: cross(p, q) + (A.floor_id === ga.id ? Math.hypot(p.x - ca.x, p.y - ca.y) : 0) + (B.floor_id === gb.id ? Math.hypot(q.x - cb.x, q.y - cb.y) : 0) }))).sort((x, y) => x.d - y.d)[0];
      walk(ga.id, climb(A.floor_id, ga.id, ca, pair.p), pair.p);
      const m = cross(pair.p, pair.q); meters += m; seconds += m / WALK_MPS;
      segs.push({ floor_id: null, pts: [out(ba, pair.p), out(bb, pair.q)] });
      walk(B.floor_id, climb(gb.id, B.floor_id, pair.q, cb), cb);
    }
    legs.push({ from: A.id, to: B.id, segs, meters: r2(meters), seconds, floors: nFloors, warn: [...warn] });
  }
  return { legs, meters: r2(legs.reduce((a, l) => a + l.meters, 0)), seconds: legs.reduce((a, l) => a + l.seconds, 0), crossings: findCrossings(legs, steps), busy: findBusy(legs, steps) };
}
function hit(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, den = rx * sy - ry * sx; if (Math.abs(den) < 1e-9) return null;
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den, u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
  return t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999 ? { x: a.x + t * rx, y: a.y + t * ry } : null;
}
function findCrossings(legs: FlowLeg[], steps: FlowStep[]): FlowRoute["crossings"] {
  const out: FlowRoute["crossings"] = [];
  for (let i = 0; i < legs.length; i++) for (let j = i + 1; j < legs.length; j++) for (const p of legs[i].segs) for (const q of legs[j].segs) {
    if (p.floor_id !== q.floor_id) continue;
    // จุดงานที่ 2 ช่วงใช้ร่วมกัน (ต่อกัน · แยกจากกัน · มารวมกัน) ไม่นับเป็นทางตัด
    const joints = steps.filter((s) => s.floor_id === p.floor_id && [legs[i].from, legs[i].to].includes(s.id) && [legs[j].from, legs[j].to].includes(s.id)).map(stepCenter);
    for (let a = 1; a < p.pts.length; a++) for (let b = 1; b < q.pts.length; b++) {
      const h = hit(p.pts[a - 1], p.pts[a], q.pts[b - 1], q.pts[b]);
      if (!h || joints.some((c) => Math.hypot(h.x - c.x, h.y - c.y) < 1)) continue;
      if (!out.some((o) => o.floor_id === p.floor_id && Math.hypot(o.x - h.x, o.y - h.y) < 0.6)) out.push({ ...h, floor_id: p.floor_id });
    }
  }
  return out;
}
function findBusy(legs: FlowLeg[], steps: FlowStep[]): FlowRoute["busy"] {
  const use = new Map<string, Set<number>>();
  legs.forEach((l, i) => l.segs.forEach((s) => {
    if (!s.floor_id) return;
    for (let k = 1; k < s.pts.length; k++) {
      const a = s.pts[k - 1], b = s.pts[k], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.25));
      for (let t = 0; t <= n; t++) { const key = `${s.floor_id}|${Math.floor(a.x + ((b.x - a.x) * t) / n)}|${Math.floor(a.y + ((b.y - a.y) * t) / n)}`; let v = use.get(key); if (!v) { v = new Set(); use.set(key, v); } v.add(i); }
    }
  }));
  const out: FlowRoute["busy"] = [];
  for (const [key, v] of use) {
    if (v.size < 3) continue;
    const [floor_id, x, y] = key.split("|"), p = { x: Number(x) + 0.5, y: Number(y) + 0.5 };
    // รอบโต๊ะงานเอง 2 เส้นเข้า-ออกเป็นปกติ
    if (steps.some((s) => s.floor_id === floor_id && rectsOverlap(s, { pos_x: p.x - 0.5, pos_y: p.y - 0.5, width: 1, depth: 1 }))) continue;
    out.push({ ...p, floor_id, legs: v.size });
  }
  return out.sort((a, b) => b.legs - a.legs);
}

// ── วางจุดงาน / ช่วยจัดผัง ──
export const STEP_GAP = 0.8;   // ทางเดินระหว่างจุดงาน
const grow = (r: Box, by: number): Box => ({ pos_x: r.pos_x - by, pos_y: r.pos_y - by, width: r.width + by * 2, depth: r.depth + by * 2 });
/** ลากวางด้วยมือ: อยู่ในพื้น ไม่ทับจุดงานอื่น ผนัง หรือบันได (วางทับโต๊ะ/เฟอร์นิเจอร์จริงได้ เพราะจุดงานคือโต๊ะตัวนั้นเอง) */
export function stepFits(tree: Tree, steps: FlowStep[], s: FlowStep): boolean {
  const b = buildingOf(tree, s.floor_id); if (!b) return false;
  const parts = partsOnFloor(tree, s.floor_id), walls = parts.filter((p) => p.kind === "wall" || p.kind === "column");
  const stairs = structureBlockers([...parts.filter((p) => p.kind === "stairs"), ...stairHoles(tree, s.floor_id)], b.width, b.depth);
  return canPlace(s, [...walls, ...stairs, ...steps.filter((o) => o.floor_id === s.floor_id && o.id !== s.id)], b.width, b.depth);
}
function solids(tree: Tree, fid: string): Box[] {
  const b = buildingOf(tree, fid)!;
  return [...walkBlockers(tree, fid), ...structureBlockers(partsOnFloor(tree, fid), b.width, b.depth), ...tree.zones.filter((z) => z.floor_id === fid && ["lift", "door"].includes(z.kind))];
}
function candidates(tree: Tree, s: FlowStep, solid: Box[], others: Box[]): Box[] {
  const b = buildingOf(tree, s.floor_id)!, out: Box[] = [];
  for (const [w, d] of s.width === s.depth ? [[s.width, s.depth]] : [[s.width, s.depth], [s.depth, s.width]])
    for (let y = 0; y <= b.depth - d + 1e-6; y += 0.5) for (let x = 0; x <= b.width - w + 1e-6; x += 0.5) {
      const r = { pos_x: x, pos_y: y, width: w, depth: d };
      if (!solid.some((o) => rectsOverlap(r, o)) && !others.some((o) => rectsOverlap(grow(r, STEP_GAP), o))) out.push(r);
    }
  return out;
}
/** ที่ว่างแรกของชั้นสำหรับจุดงานใหม่ (ใกล้ near) · ไม่มี = null */
export function freeSpot(tree: Tree, steps: FlowStep[], s: FlowStep, near?: Pt): Box | null {
  const b = buildingOf(tree, s.floor_id); if (!b) return null;
  const c = near ?? { x: b.width / 2, y: b.depth / 2 };
  const list = candidates(tree, s, solids(tree, s.floor_id), steps.filter((o) => o.floor_id === s.floor_id && o.id !== s.id));
  return list.sort((a, z) => Math.hypot(mid(a).x - c.x, mid(a).y - c.y) - Math.hypot(mid(z).x - c.x, mid(z).y - c.y))[0] ?? null;
}
/** ใส่ที่ใหม่ให้ขั้น · กรอบถูกสลับกว้าง/ลึก = หมุนเครื่องตาม */
export const withSpot = <T extends Pick<FlowStep, "width" | "depth" | "rot">>(s: T, r: Box): T & Box => ({ ...s, ...r, rot: s.rot != null && Math.abs(r.width - s.width) > 1e-6 ? (s.rot + 1) % 4 : s.rot });
/** ย้ายไม่ได้: ล็อกไว้ หรือผูกกับของในผังจริง */
export const isFixed = (s: FlowStep): boolean => s.locked || !!s.item_id;
/** พื้นที่ถอยเก้าอี้/ที่ยืนของขั้นไหนชนอะไร (เตือนอย่างเดียว ไม่ห้ามวาง) */
export type SeatClash = "edge" | "wall" | "item" | "step";
export function seatClashes(tree: Tree, steps0: FlowStep[]): Record<string, SeatClash[]> {
  const steps = steps0.filter((s) => buildingOf(tree, s.floor_id)), out: Record<string, SeatClash[]> = {};
  const zone = new Map(steps.map((s) => [s.id, seatRects(s, buildingOf(tree, s.floor_id), "zone").map((r) => grow(r, -0.05))]));
  const own = (s: FlowStep) => ({ pos_x: s.pos_x, pos_y: s.pos_y, width: s.width, depth: s.depth });
  for (const s of steps) {
    const b = buildingOf(tree, s.floor_id)!, z = zone.get(s.id)!, hits = (l: Box[]) => l.some((r) => z.some((q) => rectsOverlap(q, r))), f = new Set<SeatClash>();
    if (z.some((q) => q.pos_x < 0 || q.pos_y < 0 || q.pos_x + q.width > b.width || q.pos_y + q.depth > b.depth)) f.add("edge");
    const parts = partsOnFloor(tree, s.floor_id);
    if (hits([...parts.filter((p) => p.kind === "wall" || p.kind === "column"), ...structureBlockers([...parts.filter((p) => p.kind === "stairs"), ...stairHoles(tree, s.floor_id)], b.width, b.depth)])) f.add("wall");
    // ของที่จุดงานวางทับอยู่ = โต๊ะตัวนั้นเอง ไม่นับ
    if (hits([...tree.racks.filter((r) => r.floor_id === s.floor_id && !r.parked), ...(tree.items ?? []).filter((x) => x.floor_id === s.floor_id && !x.parked && x.id !== s.item_id && !isRaisedWallItem(x) && x.elev < 1.2 && x.height > 0.05)].filter((r) => !rectsOverlap(r, own(s))))) f.add("item");
    if (hits(steps.filter((o) => o.id !== s.id && o.floor_id === s.floor_id).flatMap((o) => [own(o), ...zone.get(o.id)!]))) f.add("step");
    if (f.size) out[s.id] = [...f];
  }
  return out;
}
export const routeScore = (r: FlowRoute) => r.seconds + r.crossings.length * 4 + r.busy.length * 2 + r.legs.filter((l) => l.warn.includes("blocked")).length * 200;
/** ช่วยจัดผัง: คืนชุดใหม่ที่ดีกว่าเดิม · null = ผังตอนนี้ดีสุดที่หาได้แล้ว */
export function arrangeSteps(tree: Tree, steps: FlowStep[]): FlowStep[] | null {
  if (steps.length < 2 || steps.some((s) => !buildingOf(tree, s.floor_id))) return null;
  const solid = new Map<string, Box[]>(), grid = new Map<string, Grid>();
  for (const fid of new Set(steps.map((s) => s.floor_id))) { const b = buildingOf(tree, fid)!; solid.set(fid, solids(tree, fid)); grid.set(fid, makeGrid(b.width, b.depth, walkBlockers(tree, fid))); }
  /** จุดที่ต้องเดินไปหาเพื่อนบ้าน มองจากชั้นนี้ (อยู่ชั้นอื่น = บันได/ประตู) */
  const targets = (fid: string, o: FlowStep): Pt[] => {
    if (o.floor_id === fid) return [stepCenter(o)];
    const b = buildingOf(tree, fid)!, bo = buildingOf(tree, o.floor_id)!, list = floorsOf(tree, b.id), k = list.findIndex((f) => f.id === fid), same = b.id === bo.id;
    const down = same ? list.findIndex((f) => f.id === o.floor_id) < k : k > 0;
    if (!same && k === 0) return exitsOf(tree, b);
    return down ? portalsUp(tree, list[k - 1].id).map((p) => p.upper) : portalsUp(tree, fid).map((p) => p.lower);
  };
  const fieldTo = (fid: string, o: FlowStep) => { const g = grid.get(fid)!, st = targets(fid, o).map((p) => nearestFree(g, p)); return st.length ? distanceField(g, st).dist : null; };
  const around = steps.map((s) => [...prevOf(steps, s.id), ...nextOf(steps, s.id)].map((id) => steps.findIndex((x) => x.id === id)));
  const best = (cur: FlowStep[], i: number, placed: (j: number) => boolean): FlowStep => {
    const s = cur[i]; if (isFixed(s)) return s;
    const g = grid.get(s.floor_id)!, near = around[i].filter(placed).map((j) => fieldTo(s.floor_id, cur[j])).filter((f): f is Float64Array => !!f);
    if (!near.length) return s;
    const others = cur.filter((o, j) => j !== i && o.floor_id === s.floor_id && (placed(j) || isFixed(o)));
    const cost = (r: Box) => { const c = nearestFreeNear(g, mid(r)); return c < 0 ? Infinity : near.reduce((a, f) => a + f[c], 0); };
    let win: Box | null = null, wc = Infinity;
    for (const r of candidates(tree, s, solid.get(s.floor_id)!, others)) { const c = cost(r); if (c < wc - 1e-6) { wc = c; win = r; } }
    return win ? withSpot(s, win) : s;
  };
  const improve = (start: FlowStep[]) => { let cur = start; for (let pass = 0; pass < 6; pass++) { let moved = false; for (let i = 0; i < cur.length; i++) { const n = best(cur, i, () => true); if (n.pos_x !== cur[i].pos_x || n.pos_y !== cur[i].pos_y || n.width !== cur[i].width) { cur = cur.map((x, j) => (j === i ? n : x)); moved = true; } } if (!moved) break; } return cur; };
  // เริ่มได้ 2 แบบ: จากผังตอนนี้ · วางใหม่ทีละขั้นต่อจากขั้นแรก
  let fresh = steps; for (let i = 1; i < steps.length; i++) { const n = best(fresh, i, (j) => j < i); fresh = fresh.map((x, j) => (j === i ? n : x)); }
  const valid = (l: FlowStep[]) => l.every((s) => isFixed(s) || (!solid.get(s.floor_id)!.some((o) => rectsOverlap(s, o)) && !l.some((o) => o.id !== s.id && o.floor_id === s.floor_id && rectsOverlap(s, o))));
  const now = routeScore(flowRoute(tree, steps));
  const win = [improve(steps), improve(fresh), fresh].filter(valid).map((l) => ({ l, v: routeScore(flowRoute(tree, l)) })).sort((a, b) => a.v - b.v)[0];
  return win && win.v < now - 0.5 ? win.l : null;
}
/** ช่องว่างใกล้จุดนี้ในระยะ 1.5 ม. (เร็วกว่า nearestFree เพราะเรียกถี่) */
function nearestFreeNear(g: Grid, p: Pt): number {
  const cx = Math.floor(p.x / CELL), cy = Math.floor(p.y / CELL);
  for (let r = 0; r <= 6; r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
    if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || x < 0 || y < 0 || x >= g.cols || y >= g.rows) continue;
    if (!g.blocked[y * g.cols + x]) return y * g.cols + x;
  }
  return -1;
}

export const newStep = (id: string, floor_id: string, kind: FlowKind): FlowStep => ({
  id, name: FLOW_KINDS[kind].label, name_en: FLOW_KINDS[kind].label_en, kind, floor_id, pos_x: 0, pos_y: 0, width: STEP_W, depth: STEP_D,
  minutes: null, workers: 1, department_ids: [], locked: false, machine: null, rot: null, employee_ids: [], item_id: null, next: null, sit: null, colors: null,
});
/** ชุดขั้นตอนตั้งต้นของงานกระเป๋า — ใส่แค่ชื่อขั้น ไม่เดานาทีให้ (ต้องจับเวลาจริง) */
export const STARTER_KINDS: FlowKind[] = ["material", "cut", "prep", "hardware", "sew", "assemble", "qc", "pack"];
export function starterSteps(tree: Tree, floorId: string, newId: () => string): FlowStep[] {
  const out: FlowStep[] = [];
  for (const kind of STARTER_KINDS) {
    const s = newStep(newId(), floorId, kind);
    const last = out[out.length - 1], at = freeSpot(tree, out, s, last ? stepCenter(last) : { x: 0, y: 0 });
    if (!at) break;   // พื้นที่ไม่พอ = ใส่เท่าที่วางได้
    out.push(withSpot(s, at));
  }
  return out;
}
