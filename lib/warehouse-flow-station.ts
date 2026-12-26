/**
 * 🪡 จุดงานใน Workflow = เครื่อง/โต๊ะ + ที่ประจำของคน (รอบ 2 · 2026-12-24) — ตัวคำนวณล้วน
 *   - เครื่องแบบ "คนละเครื่อง" (จักร ปาด ตอก ปั๊ม) = 1 คน 1 เครื่อง เรียงแถวละไม่เกิน 4 · โต๊ะใหญ่ (ตัด ทากาว QC แพ็ค) = ใช้ร่วมกัน
 *   - กรอบของจุดงาน (width × depth) = ทั้งแถว · rot = ด้านที่คนอยู่ (0 หน้า +y · 1 ซ้าย −x · 2 หลัง −y · 3 ขวา +x — กติกาเดียวกับของในผัง)
 *   - ขั้นที่ผูกกับของในผัง (item_id) ใช้ตำแหน่ง/ขนาด/การหมุนของชิ้นนั้นเสมอ
 */
import { CHAIR_COLOR, WH_CAT_BY_KEY, type WhCatItem } from "@/lib/warehouse-catalog";
import { isRaisedWallItem, type WhFloorItem, type WhLayoutTree } from "@/lib/warehouse-layout";
import type { FlowKind, FlowStep } from "@/lib/warehouse-flow";

/** เครื่อง/โต๊ะที่เลือกให้จุดงานได้ · each = 1 คน 1 เครื่อง */
export const FLOW_MACHINES: { key: string; each: boolean }[] = [
  { key: "mc-walk", each: true }, { key: "mc-cylinder", each: true }, { key: "desk-sewing", each: true }, { key: "mc-cloth", each: true }, { key: "mc-post", each: true }, { key: "mc-over", each: true }, { key: "mc-skive", each: true }, { key: "mc-press", each: true }, { key: "mc-eyelet", each: true },
  { key: "mc-glue", each: false }, { key: "mc-gluer", each: true }, { key: "mc-pattern", each: true }, { key: "mc-gluebench", each: true }, { key: "desk-cut", each: false }, { key: "desk-qc", each: false }, { key: "desk-pack", each: false }, { key: "shelf-roll", each: false },
];
/** ยังไม่เลือกเครื่อง = วาดตามประเภทงาน */
export const KIND_MACHINE: Record<FlowKind, string> = { material: "shelf-roll", cut: "desk-cut", prep: "mc-skive", hardware: "mc-eyelet", sew: "desk-sewing", assemble: "mc-glue", qc: "desk-qc", pack: "desk-pack", other: "desk-pack" };
const EACH = new Map(FLOW_MACHINES.map((m) => [m.key, m.each]));
export const isFlowMachine = (key: unknown): key is string => typeof key === "string" && EACH.has(key);
export const machineOf = (s: Pick<FlowStep, "machine" | "kind">): WhCatItem => WH_CAT_BY_KEY[isFlowMachine(s.machine) ? s.machine : KIND_MACHINE[s.kind]];
export const isEach = (s: Pick<FlowStep, "machine" | "kind">): boolean => EACH.get(machineOf(s).key) ?? false;

// ── นั่ง/ยืน · สี ──
/** นั่งทำเป็นค่าเริ่ม (ที่เหลือยืน) */
const SIT = new Set(["mc-walk", "mc-cloth", "mc-post", "mc-over", "desk-sewing", "mc-cylinder", "mc-skive", "mc-pattern", "desk-qc"]);
/** ความลึกที่ต้องเผื่อหน้าโต๊ะ (ม.): นั่ง = ถอยเก้าอี้ลุกได้ · ยืน = ตัวคน — seat = ส่วนที่คนนั่งอยู่จริง */
export const SIT_ZONE = 0.75, STAND_ZONE = 0.5, SEAT_DEPTH = 0.55;
/** ผูกกับเครื่องในผังที่ตั้งเก้าอี้ไว้แล้ว = ตามเครื่องนั้น */
export const seatFixed = (s: Partial<Pick<FlowStep, "item_id" | "seat">>): boolean => !!s.item_id && !!s.seat;
export const isSit = (s: Pick<FlowStep, "machine" | "kind" | "sit"> & Partial<Pick<FlowStep, "item_id" | "seat">>): boolean => seatFixed(s) ? s.seat !== "none" : s.sit ?? SIT.has(machineOf(s).key);
export type FlowColors = { top?: string; body?: string; chair?: string };
export { CHAIR_COLOR };
export const BODY_COLOR = "#F2F0EA";
/** ส่วนที่เปลี่ยนสีได้ของเครื่องแบบนี้ */
export const COLOR_PARTS: Record<string, ("top" | "body")[]> = { "mc-walk": ["top", "body"], "mc-cloth": ["top", "body"], "mc-post": ["top", "body"], "mc-over": ["top", "body"], "mc-gluer": ["body"], "mc-pattern": ["top", "body"], "mc-gluebench": ["top", "body"], "desk-sewing": ["top", "body"], "mc-cylinder": ["top", "body"], "mc-skive": ["top", "body"], "mc-press": ["body"], "mc-eyelet": ["body"] };
export const colorParts = (key: string): ("top" | "body")[] => COLOR_PARTS[key] ?? ["top"];
export function cleanColors(v: unknown): FlowColors | null {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, out: FlowColors = {};
  for (const k of ["top", "body", "chair"] as const) if (typeof o[k] === "string" && /^#[0-9a-f]{6}$/i.test(o[k] as string)) out[k] = (o[k] as string).toLowerCase();
  return Object.keys(out).length ? out : null;
}

const ROW_GAP = 0.8, PER_ROW = 4, MAX_SIZE = 20;
const r2 = (v: number) => Math.round(v * 100) / 100;
type Size = { width: number; depth: number };
const grid = (n: number) => { const rows = Math.max(1, Math.ceil(n / PER_ROW)); return { rows, cols: Math.ceil(n / rows) }; };
/** แปลงขนาดด้านหน้า (กว้าง × ลึก) เป็นกรอบบนผังตามการหมุน */
const turn = (w: number, d: number, rot: number): Size => { const a = r2(Math.min(MAX_SIZE, w)), b = r2(Math.min(MAX_SIZE, d)); return rot % 2 ? { width: b, depth: a } : { width: a, depth: b }; };

/** ด้านที่คนอยู่ · ขั้นเก่าที่ไม่เคยหมุน = เลือกด้านยาวที่ไม่ชนขอบตึก */
export function stepRot(s: Pick<FlowStep, "rot" | "pos_x" | "pos_y" | "width" | "depth">, floor?: { width: number; depth: number } | null): number {
  if (s.rot != null) return s.rot;
  if (s.width >= s.depth) return !floor || s.pos_y + s.depth + 0.6 <= floor.depth ? 0 : 2;
  return !floor || s.pos_x + s.width + 0.6 <= floor.width ? 3 : 1;
}
/** ขนาดจริงของเครื่องแบบนี้สำหรับ n คน */
export function naturalSize(key: string, workers: number, rot: number): Size {
  const m = WH_CAT_BY_KEY[key];
  if (EACH.get(key)) { const g = grid(workers); return turn(m.w * g.cols, m.d * g.rows + ROW_GAP * (g.rows - 1), rot); }
  return turn(Math.max(m.w, Math.ceil(workers / 2) * 0.6), m.d, rot);
}

export type StationRect = { x: number; y: number; w: number; d: number };
/** face: -1 = หันเข้าเครื่องจากด้านหน้า · 1 = ยืนฝั่งหลัง หันมาด้านหน้า */
export type StationSeat = { x: number; y: number; face: 1 | -1 };
export type Station = { machine: WhCatItem; each: boolean; W: number; D: number; units: StationRect[]; seats: StationSeat[] };
const MAX_SEATS = 24;
/** แบ่งกรอบจุดงานเป็นเครื่อง + ที่ประจำ (พิกัดในกรอบ ก่อนหมุน · คนอยู่ฝั่ง +y) */
export function stationLayout(s: Pick<FlowStep, "machine" | "kind" | "width" | "depth" | "workers" | "sit"> & Partial<Pick<FlowStep, "item_id" | "seat">>, rot: number): Station {
  const near = isSit(s) ? 0.34 : 0.28;   // ระยะจากขอบโต๊ะถึงกลางตัวคน
  const m = machineOf(s), each = isEach(s), odd = rot % 2 === 1, W = odd ? s.depth : s.width, D = odd ? s.width : s.depth;
  const n = Math.min(MAX_SEATS, Math.max(1, s.workers)), units: StationRect[] = [], seats: StationSeat[] = [];
  if (!each) {
    units.push({ x: 0, y: 0, w: W, d: D });
    const cap = Math.max(1, Math.floor(W / 0.55)), front = Math.min(n, cap), back = Math.min(n - front, cap), rest = n - front - back;
    for (let i = 0; i < front; i++) seats.push({ x: (W * (i + 0.5)) / front, y: D + near, face: -1 });
    for (let i = 0; i < back; i++) seats.push({ x: (W * (i + 0.5)) / back, y: -near, face: 1 });
    for (let i = 0; i < rest; i++) seats.push({ x: (W * (i + 0.5)) / rest, y: D + 0.85, face: -1 });
    return { machine: m, each, W, D, units, seats };
  }
  // เครื่องคนละตัว: กรอบเล็กกว่าที่ต้องใช้ = วาดเท่าที่วางได้ (เครื่องเล็กสุด 60% ของจริง)
  const perRow = Math.max(1, Math.floor(W / (m.w * 0.6) + 1e-6)), maxRows = Math.max(1, Math.floor((D + ROW_GAP) / (m.d * 0.6 + ROW_GAP) + 1e-6)), count = Math.min(n, perRow * maxRows);
  const rows = Math.max(Math.ceil(count / perRow), Math.min(maxRows, Math.ceil(count / PER_ROW))), cols = Math.ceil(count / rows), cw = W / cols, pitch = (D + ROW_GAP) / rows, ch = pitch - ROW_GAP;
  // ยังไม่ได้เลือกเครื่องเอง = ไม่ยืดเกินขนาดจริง
  const free = !isFlowMachine(s.machine), w = free ? Math.min(cw, m.w * 1.15) : cw, d = free ? Math.min(ch, m.d * 1.15) : ch;
  for (let i = 0; i < count; i++) { const r = Math.floor(i / cols), x = cw * (i % cols) + (cw - w) / 2, y = pitch * r + (ch - d) / 2; units.push({ x, y, w, d }); seats.push({ x: x + w / 2, y: y + d + near, face: -1 }); }
  const rest = n - count; for (let i = 0; i < rest; i++) seats.push({ x: (W * (i + 0.5)) / rest, y: D + 0.85, face: -1 });
  return { machine: m, each, W, D, units, seats };
}
/** จุดในกรอบ (ก่อนหมุน) → พิกัดบนผัง เทียบมุมกรอบ */
export const stationPoint = (W: number, D: number, rot: number, x: number, y: number) => rot === 1 ? { x: D - y, y: x } : rot === 2 ? { x: W - x, y: D - y } : rot === 3 ? { x: y, y: W - x } : { x, y };
/** ทิศในกรอบ (0, dy) → ทิศบนผัง */
export const stationDir = (rot: number, dy: number) => rot === 1 ? { x: -dy, y: 0 } : rot === 2 ? { x: 0, y: -dy } : rot === 3 ? { x: dy, y: 0 } : { x: 0, y: dy };

/** แถบพื้นหน้าโต๊ะบนผัง: zone = ที่เผื่อถอยเก้าอี้/ยืน · seat = เฉพาะที่มีเก้าอี้ตั้งอยู่ */
export function seatRects(s: FlowStep, floor: { width: number; depth: number } | null | undefined, what: "zone" | "seat"): { pos_x: number; pos_y: number; width: number; depth: number }[] {
  const sit = isSit(s); if (what === "seat" && !sit) return [];
  const rot = stepRot(s, floor), st = stationLayout(s, rot), d = what === "seat" ? SEAT_DEPTH : sit ? SIT_ZONE : STAND_ZONE;
  const strip = (y: number) => { const a = stationPoint(st.W, st.D, rot, 0, y), b = stationPoint(st.W, st.D, rot, st.W, y + d); return { pos_x: s.pos_x + Math.min(a.x, b.x), pos_y: s.pos_y + Math.min(a.y, b.y), width: Math.abs(a.x - b.x), depth: Math.abs(a.y - b.y) }; };
  return [strip(st.D), ...(st.seats.some((q) => q.face === 1) ? [strip(-d)] : [])];
}

/** จำนวนคนเปลี่ยน → ขนาดกรอบใหม่ (คงขนาดต่อเครื่องที่ยืดไว้) · null = ไม่ต้องเปลี่ยน */
export function sizeForWorkers(s: FlowStep, workers: number, rot: number): Size | null {
  if (s.item_id || !isFlowMachine(s.machine) || !isEach(s) || workers === s.workers) return null;
  const u = stationLayout(s, rot).units[0], g = grid(workers);
  return turn(u.w * g.cols, u.d * g.rows + ROW_GAP * (g.rows - 1), rot);
}

// ── ผูกกับของที่วางในผังจริง ──
/** ของชิ้นนี้ผูกเป็นจุดงานได้ไหม (ตั้งพื้น ไม่ใช่ของติดผนัง/ของชิ้นเล็ก) */
export const linkable = (x: WhFloorItem): boolean => !x.parked && !isRaisedWallItem(x) && x.elev < 0.05 && x.height > 0.3 && Math.max(x.width, x.depth) >= 0.45;
/** ขั้นที่ผูกไว้ → ใช้ที่/ขนาดของชิ้นจริง · ชิ้นถูกลบไปแล้ว = ปลดการผูก อยู่ที่เดิม */
export function resolveSteps(tree: WhLayoutTree, steps: FlowStep[]): FlowStep[] {
  if (!steps.some((s) => s.item_id)) return steps;
  const by = new Map((tree.items ?? []).filter((x) => !x.parked).map((x) => [x.id, x]));
  return steps.map((s) => {
    if (!s.item_id) return s;
    const x = by.get(s.item_id); if (!x) return { ...s, item_id: null };
    return { ...s, floor_id: x.floor_id, pos_x: x.pos_x, pos_y: x.pos_y, width: x.width, depth: x.depth, rot: ((x.rot % 4) + 4) % 4, machine: isFlowMachine(x.ref) ? x.ref : null, seat: x.bin_cfg?.seat ?? null };
  });
}

// ── คนประจำขั้น ──
/** ตั้งรายชื่อคนของขั้น: 1 คนอยู่ได้ขั้นเดียว (ย้ายมาจากขั้นเดิม) · ชื่อเกินจำนวนคน = เพิ่มจำนวนคนให้ · เอาชื่อออก = ที่นั่งยังอยู่ */
export function assignPeople(steps: FlowStep[], stepId: string, ids: string[]): { steps: FlowStep[]; moved: string[] } {
  const want = [...new Set(ids)].slice(0, 100), set = new Set(want), moved: string[] = [];
  const out = steps.map((s) => {
    if (s.id === stepId) return { ...s, employee_ids: want, workers: Math.max(s.workers, want.length) };
    const keep = s.employee_ids.filter((e) => !set.has(e)); if (keep.length === s.employee_ids.length) return s;
    moved.push(...s.employee_ids.filter((e) => set.has(e))); return { ...s, employee_ids: keep };
  });
  return { steps: out, moved };
}

/** ตัวละคร 3D ที่ถ่ายรอบตัวไว้ (public/flow-people · ดู docs/warehouse-flow.md) */
export const FLOW_LOOKS = ["soft", "jean", "office", "cafe", "camp", "cool"] as const;
export type FlowLook = (typeof FLOW_LOOKS)[number];
export function lookFor(id: string): FlowLook { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return FLOW_LOOKS[h % FLOW_LOOKS.length]; }
