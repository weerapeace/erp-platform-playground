/**
 * ผังพนักงาน (/payroll/board) — ตรรกะล้วน (ไม่มี React / ไม่ยิง API) แยกไว้ให้เทสต์ได้
 *
 *   ร่างการเปลี่ยนแปลง (draft) = ของที่ผู้ใช้ลาก/ตั้งไว้แต่ยังไม่กด "บันทึก"
 *     moves: พนักงาน → แผนกใหม่ (เก็บเฉพาะที่ต่างจากของจริง)
 *     heads: แผนก → หัวหน้าคนใหม่ (null = ไม่มีหัวหน้า) (เก็บเฉพาะที่ต่างจากของจริง)
 *   ผังองค์กร: เรียงแผนกตามที่จัดไว้ (dept_order) · ตัดแถวตามความกว้าง · จำนวนคอลัมน์ตัวละครต่อกล่อง
 */

import type { AvatarMoodState } from "@/lib/avatar-parts";
import type { Pic3d } from "@/lib/avatar3d-pic";

export const NO_DEPT = "__none__";

export type BoardView = "org" | "canvas" | "columns";

export type BoardCard = {
  id: string; employee_code: string; nickname: string; full_name: string;
  contract_type: string; contract_type_th: string;
  employment_status: string; department_id: string; position_id: string; position_name: string;
  /** null = ผู้ใช้ไม่มีสิทธิ์เห็นเงินเดือน (API ตัดออกให้แล้ว) */
  base_salary: number | null;
  is_supervisor: boolean; head_of_department: string | null;
  supervisor_id: string | null; supervisor_name: string;
  recurring_count: number; warning_count: number; photo_key: string | null;
  avatar_config: Record<string, unknown> | null; gender: string | null;
  /** อารมณ์วันนี้ (เจ้าตัวตั้งที่การ์ดโปรไฟล์ · หมดอายุเที่ยงคืน) */
  mood?: AvatarMoodState | null;
  /** ใช้ตัวละคร 3D เป็นรูปโปรไฟล์ → ผังโชว์รูปครึ่งตัวนี้แทนจิบิ */
  pic3d?: Pic3d | null;
};

/** name_en = ชื่อแผนกภาษาอังกฤษ (ว่าง = ใช้ชื่อไทย) */
export type BoardZone = { key: string; name: string; name_en?: string; muted: boolean; manager_employee_id: string | null };

export type BoardDraft = {
  /** employee_id → แผนกที่ย้ายไป (NO_DEPT = ไม่ระบุแผนก) */
  moves: Record<string, string>;
  /** department_id → employee_id ของหัวหน้าใหม่ (null = ไม่มีหัวหน้า) */
  heads: Record<string, string | null>;
};

export const EMPTY_DRAFT: BoardDraft = { moves: {}, heads: {} };

/** แผนกของการ์ดตามของจริงในฐานข้อมูล */
export const serverZoneOf = (c: Pick<BoardCard, "department_id">, zoneKeys: ReadonlySet<string>): string =>
  c.department_id && zoneKeys.has(c.department_id) ? c.department_id : NO_DEPT;

/** แผนกของการ์ดหลังรวมร่าง */
export const zoneOf = (c: Pick<BoardCard, "id" | "department_id">, draft: BoardDraft, zoneKeys: ReadonlySet<string>): string =>
  draft.moves[c.id] ?? serverZoneOf(c, zoneKeys);

/** หัวหน้าของแผนกหลังรวมร่าง (id หรือ null) */
export function headOf(zone: BoardZone, draft: BoardDraft): string | null {
  if (zone.key === NO_DEPT) return null;
  return Object.prototype.hasOwnProperty.call(draft.heads, zone.key) ? draft.heads[zone.key] : zone.manager_employee_id;
}

/** จัดการ์ดเข้าแผนกตามร่าง (ลำดับในแต่ละแผนกตามลำดับการ์ดที่ส่งมา) */
export function groupByZone(cards: BoardCard[], zones: BoardZone[], draft: BoardDraft): Record<string, BoardCard[]> {
  const keys = new Set(zones.map((z) => z.key));
  const out: Record<string, BoardCard[]> = {};
  for (const z of zones) out[z.key] = [];
  for (const c of cards) {
    const k = zoneOf(c, draft, keys);
    (out[k] ??= []).push(c);
  }
  return out;
}

/**
 * ร่าง "ย้าย" — ย้ายกลับแผนกเดิม = ลบออกจากร่าง
 * คนที่เป็นหัวหน้าแผนกเดิมอยู่ → ปลดหัวหน้าแผนกนั้นในร่างด้วย (คนย้ายออกไปแล้วเป็นหัวหน้าต่อไม่ได้)
 */
export function stageMove(draft: BoardDraft, card: BoardCard, to: string, zones: BoardZone[]): BoardDraft {
  const keys = new Set(zones.map((z) => z.key));
  const from = zoneOf(card, draft, keys);
  if (from === to || !keys.has(to)) return draft;
  const moves = { ...draft.moves };
  if (serverZoneOf(card, keys) === to) delete moves[card.id]; else moves[card.id] = to;
  let next: BoardDraft = { ...draft, moves };
  const fromZone = zones.find((z) => z.key === from);
  if (fromZone && headOf(fromZone, draft) === card.id) next = stageHead(next, fromZone, null);
  return next;
}

/** ร่าง "ตั้ง/ปลดหัวหน้า" — ตั้งกลับเป็นค่าเดิม = ลบออกจากร่าง */
export function stageHead(draft: BoardDraft, zone: BoardZone, employeeId: string | null): BoardDraft {
  if (zone.key === NO_DEPT) return draft;
  const heads = { ...draft.heads };
  if ((zone.manager_employee_id ?? null) === employeeId) delete heads[zone.key]; else heads[zone.key] = employeeId;
  return { ...draft, heads };
}

/** ลากใครไปวางช่องหัวหน้า = ย้ายเข้าแผนกนั้น (ถ้ายังไม่อยู่) + ตั้งเป็นหัวหน้า */
export function stageMakeHead(draft: BoardDraft, card: BoardCard, zoneKey: string, zones: BoardZone[]): BoardDraft {
  const zone = zones.find((z) => z.key === zoneKey);
  if (!zone || zone.key === NO_DEPT) return draft;
  const moved = stageMove(draft, card, zoneKey, zones);
  return stageHead(moved, zone, card.id);
}

export type DraftOps = {
  moves: { employee_id: string; from: string; to: string }[];
  heads: { department_id: string; before: string | null; after: string | null }[];
};

/** สิ่งที่ต้องบันทึกจริง (เทียบกับของจริงแล้ว) */
export function draftOps(draft: BoardDraft, cards: BoardCard[], zones: BoardZone[]): DraftOps {
  const keys = new Set(zones.map((z) => z.key));
  const moves: DraftOps["moves"] = [];
  for (const c of cards) {
    const to = draft.moves[c.id];
    if (to === undefined) continue;
    const from = serverZoneOf(c, keys);
    if (to !== from && keys.has(to)) moves.push({ employee_id: c.id, from, to });
  }
  const heads: DraftOps["heads"] = [];
  for (const z of zones) {
    if (!Object.prototype.hasOwnProperty.call(draft.heads, z.key) || z.key === NO_DEPT) continue;
    const after = draft.heads[z.key];
    const before = z.manager_employee_id ?? null;
    if (after !== before) heads.push({ department_id: z.key, before, after });
  }
  return { moves, heads };
}

export const draftSize = (ops: DraftOps) => ops.moves.length + ops.heads.length;

/** เรียงแผนกตามลำดับที่จัดไว้ · แผนกใหม่ที่ยังไม่อยู่ในลำดับต่อท้าย (ตามลำดับเดิม) · "ไม่ระบุแผนก" อยู่หน้าสุดถ้าไม่ได้จัด */
export function orderZones(zones: BoardZone[], order: readonly string[] | undefined): BoardZone[] {
  const pos = new Map((order ?? []).map((k, i) => [k, i]));
  const base = zones.map((z, i) => ({ z, i: z.key === NO_DEPT && !pos.has(NO_DEPT) ? -1 : i }));
  return base
    .sort((a, b) => {
      const pa = pos.get(a.z.key), pb = pos.get(b.z.key);
      if (pa !== undefined && pb !== undefined) return pa - pb;
      if (pa !== undefined) return -1;
      if (pb !== undefined) return 1;
      return a.i - b.i;
    })
    .map((x) => x.z);
}

/** ย้ายแผนก `from` ไปไว้ตำแหน่งของ `to` (ลากขวา = ไปหลัง to · ลากซ้าย = ไปหน้า to) */
export function moveInOrder(order: readonly string[], from: string, to: string): string[] {
  if (from === to) return [...order];
  const fi = order.indexOf(from), ti = order.indexOf(to);
  if (fi < 0 || ti < 0) return [...order];
  const next = order.filter((k) => k !== from);
  const at = next.indexOf(to) + (fi < ti ? 1 : 0);
  next.splice(at, 0, from);
  return next;
}

/** ขนาดช่องตัวละครในกล่องแผนก (หน่วยพิกเซลกระดาน) */
export const FIG = { cell: 64, width: 50, pad: 12, minCols: 2, maxCols: 5 } as const;

/** จำนวนคอลัมน์ตัวละครในกล่อง — คนน้อยกล่องแคบ คนเยอะกล่องกว้าง (ไม่เกิน 5) */
export function nodeColumns(members: number): number {
  if (members <= 2) return 2;
  if (members <= 6) return 3;
  if (members <= 12) return 4;
  return FIG.maxCols;
}

export const nodeWidth = (members: number) => nodeColumns(members) * FIG.cell + FIG.pad * 2;

/** ตัดแถวกล่องแผนกตามความกว้างรวม (ไม่น้อยกว่า 1 กล่องต่อแถว) → index ต่อแถว */
export function packRows(widths: readonly number[], maxWidth: number, gap = 12): number[][] {
  const rows: number[][] = [];
  let cur: number[] = [], w = 0;
  widths.forEach((wd, i) => {
    const add = cur.length ? gap + wd : wd;
    if (cur.length && w + add > maxWidth) { rows.push(cur); cur = []; w = 0; }
    w += cur.length ? gap + wd : wd;
    cur.push(i);
  });
  if (cur.length) rows.push(cur);
  return rows;
}

export type CanvasPos = Record<string, { x: number; y: number }>;

/** ตัวเลขพิกัดกระดานที่ยอมรับ (กันค่าแปลก ๆ ลงฐานข้อมูล) */
export const clampCanvas = (v: number) => Math.round(Math.max(-2000, Math.min(20000, Number.isFinite(v) ? v : 0)));

/** ล้างค่าที่อ่านมาจากที่เก็บ: ลำดับแผนก + ตำแหน่งกรอบบนแคนวาส */
export function cleanLayout(v: { dept_order?: unknown; canvas_pos?: unknown }): { dept_order: string[]; canvas_pos: CanvasPos } {
  const dept_order = Array.isArray(v.dept_order)
    ? [...new Set(v.dept_order.filter((k): k is string => typeof k === "string" && k.length > 0 && k.length <= 64))].slice(0, 300)
    : [];
  const canvas_pos: CanvasPos = {};
  if (v.canvas_pos && typeof v.canvas_pos === "object" && !Array.isArray(v.canvas_pos)) {
    for (const [k, p] of Object.entries(v.canvas_pos as Record<string, unknown>).slice(0, 300)) {
      if (k.length > 64 || !p || typeof p !== "object") continue;
      const { x, y } = p as { x?: unknown; y?: unknown };
      if (typeof x === "number" && typeof y === "number") canvas_pos[k] = { x: clampCanvas(x), y: clampCanvas(y) };
    }
  }
  return { dept_order, canvas_pos };
}

/** ค้นหา: รหัส / ชื่อเล่น / ชื่อจริง (ว่าง = ตรงทุกคน) */
export function matchCard(c: Pick<BoardCard, "employee_code" | "nickname" | "full_name">, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return `${c.employee_code} ${c.nickname} ${c.full_name}`.toLowerCase().includes(s);
}

/** ซูมต่ำกว่านี้ = กล่องแผนกยุบเหลือสรุป (จำนวนคน · เงินเดือนรวม · หน้าคนซ้อนกัน) — ค่าเป็น px บนจอต่อ 1 px ของผัง (1 = ขนาดจริง) */
export const SUMMARY_ZOOM = 0.6;

type BoardSize = { w: number; h: number };

/**
 * ขนาดผังที่ใช้คิด "พอดีจอ" ของพื้นที่งานกลาง (WorkStage)
 *   โหมดสรุป (ซูมออกไกล) กล่องแผนกเตี้ยลง → ถ้าเอาขนาดนี้ไปคิดพอดีจอ จะซูมเด้งไปมา
 *   (เตี้ยลง → พอดีจอใหญ่ขึ้น → หลุดโหมดสรุป → สูงขึ้น → พอดีจอเล็กลง → กลับโหมดสรุป …)
 *   จึงยึดขนาดเต็มที่วัดไว้ล่าสุด (ไม่เล็กกว่าที่วาดอยู่จริง — ผังไม่ล้นกล่อง)
 */
export function boardFitSize(measured: BoardSize, measuredCollapsed: boolean, lastFull: BoardSize | undefined): BoardSize {
  if (!measuredCollapsed || !lastFull) return { w: measured.w, h: measured.h };
  return { w: Math.max(measured.w, lastFull.w), h: Math.max(measured.h, lastFull.h) };
}

/**
 * กล่องงานที่ส่งให้พื้นที่งานกลาง (WorkStage) — หน่วย = px ของผังก่อนซูม
 *   - เว้นซ้ายให้กล่องเครื่องมือลอย กว้าง gutterPx บนจอตอนพอดีจอ (ซูมออกแล้วผังไม่มุดใต้กล่อง)
 *   - "พอดีจอ" ไม่ขยายผังเกินขนาดจริง (ผังเล็ก = 100% เท่าเดิม) · ผังชิดบน (อ่านจากบนลงล่าง) กลางแนวนอน
 *   nat = ขนาดผัง (boardFitSize) · avail = ที่ว่างในจอตอนพอดีจอ (หักขอบแล้ว · ยังไม่รู้ = 0)
 *   คืน w,h = ขนาดกล่อง · x,y = ตำแหน่งผังในกล่อง · fit = px บนจอต่อ 1 px ของผังตอนพอดีจอ
 */
export function boardStageBox(nat: BoardSize, avail: BoardSize, gutterPx = 0): BoardSize & { x: number; y: number; fit: number } {
  if (!(nat.w > 0 && nat.h > 0)) return { w: Math.max(1, avail.w), h: Math.max(1, avail.h), x: 0, y: 0, fit: 1 };
  const g0 = Math.max(0, gutterPx);
  if (!(avail.w > 0 && avail.h > 0)) return { w: nat.w + g0, h: nat.h, x: g0, y: 0, fit: 1 };
  const g = Math.min(g0, avail.w / 3);                                   // จอแคบ = เว้นไม่เกิน 1/3 ของความกว้าง
  const fit = Math.min(1, (avail.w - g) / nat.w, avail.h / nat.h);
  const gu = g / fit;                                                    // ช่องเว้นเป็นหน่วยของผัง
  const w = avail.w / fit, h = avail.h / fit;                            // กล่อง = เต็มที่ว่างพอดีตอน 100%
  return { w, h, x: gu + (w - nat.w - gu) / 2, y: 0, fit };
}

/** ความสูงแถวตัวละคร (ตัว + ป้ายชื่อ) และส่วนหัว/ช่องหัวหน้าของกล่องแผนก — ใช้กะตำแหน่งเริ่มต้นบนแคนวาส */
export const NODE_EST = { rowH: 112, header: 60, headSlot: 140, pad: 20, emptyRow: 56 } as const;

/** กะความสูงกล่องแผนก (ไม่ต้องแม่น — แค่วางเริ่มต้นไม่ให้ทับกัน) */
export function estimateNodeHeight(members: number, hasHeadSlot: boolean): number {
  const rows = members > 0 ? Math.ceil(members / nodeColumns(members)) * NODE_EST.rowH : NODE_EST.emptyRow;
  return NODE_EST.header + (hasHeadSlot ? NODE_EST.headSlot : 0) + rows + NODE_EST.pad;
}

/** ตำแหน่งเริ่มต้นของกรอบแผนกบนแคนวาส — เรียงเป็นแถวตามลำดับแผนก (ตัดแถวตามความกว้าง) */
export function defaultCanvasPos(items: { key: string; members: number; headSlot: boolean }[], maxWidth: number, origin = { x: 72, y: 24 }, gap = 40): CanvasPos {
  const widths = items.map((i) => nodeWidth(i.members));
  const out: CanvasPos = {};
  let y = origin.y;
  for (const row of packRows(widths, maxWidth, gap)) {
    let x = origin.x, h = 0;
    for (const i of row) {
      out[items[i].key] = { x, y };
      x += widths[i] + gap;
      h = Math.max(h, estimateNodeHeight(items[i].members, items[i].headSlot));
    }
    y += h + gap;
  }
  return out;
}

/** หลังโหลดข้อมูลใหม่: ตัดร่างที่ไม่มีผลแล้ว (ตรงกับของจริงแล้ว / แผนก-คนหายไป) — ร่างที่ยังมีผลคงไว้ */
export function pruneDraft(draft: BoardDraft, cards: BoardCard[], zones: BoardZone[]): BoardDraft {
  const keys = new Set(zones.map((z) => z.key));
  const byId = new Map(cards.map((c) => [c.id, c]));
  const moves: Record<string, string> = {};
  for (const [id, to] of Object.entries(draft.moves)) {
    const c = byId.get(id);
    if (c && keys.has(to) && serverZoneOf(c, keys) !== to) moves[id] = to;
  }
  const heads: Record<string, string | null> = {};
  for (const [k, v] of Object.entries(draft.heads)) {
    const z = zones.find((x) => x.key === k);
    if (z && z.key !== NO_DEPT && (z.manager_employee_id ?? null) !== v && (v === null || byId.has(v))) heads[k] = v;
  }
  const same = Object.keys(moves).length === Object.keys(draft.moves).length && Object.keys(heads).length === Object.keys(draft.heads).length;
  return same ? draft : { moves, heads };
}
