/**
 * 🧭 ตั้งค่า Workflow งาน (Task) — กติกาล้วน ไม่มี React / DB (เจ้าของเลือก 2026-12-14: ป๊อปอัป + ข้อ 1, 2, 3, 5)
 *   ผังสถานะ = erp_creative_statuses + erp_creative_status_transitions (ตั้งได้ที่ /tasks/settings?tab=status)
 *   ตัวเลขบนกล่อง = งานที่ยังเปิดอยู่ (is_active) ต่อสถานะ + เกินกำหนด · ตัวเลขบนลูกศร = ย้ายขั้นใน 60 วัน (จาก audit_logs)
 *   ใช้ที่: app/api/creative-tasks/workflow (นับ) · components/task-workflow (ผัง) · เทสต์ lib/__tests__/task-workflow.test.ts
 */

export const TASK_WORKFLOW_MOVE_DAYS = 60;

export type TwStatus = { key: string; label: string; label_en: string | null; color: string | null; sort_order: number; is_terminal: boolean; is_approval_gate: boolean; is_active: boolean };
export type TwTransition = { from_key: string; to_key: string; label: string | null; kind: string | null };
export type TwCount = { n: number; overdue: number };
export type TwMove = { from: string; to: string; n: number };
export type TwData = { statuses: TwStatus[]; transitions: TwTransition[]; counts: Record<string, TwCount>; moves: TwMove[]; days: number; today: string };
export type TwTask = { id: string; task_no: string | null; title: string; due_date: string | null; overdue_days: number; assignee: string | null };

/** วันนี้ (เวลาไทย) yyyy-mm-dd */
export const twToday = (now = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
/** เกินกำหนดกี่วัน (0 = ไม่เกิน) — งานที่จบแล้วไม่นับ */
export function overdueDays(due: string | null | undefined, today: string, terminal: boolean): number {
  if (terminal || !due) return 0;
  const d = Date.parse(`${due.slice(0, 10)}T00:00:00Z`), t = Date.parse(`${today}T00:00:00Z`);
  return Number.isFinite(d) && d < t ? Math.round((t - d) / 86400_000) : 0;
}

/** นับงานต่อสถานะ + เกินกำหนด */
export function countTasks(rows: { status: string | null; due_date: string | null }[], statuses: TwStatus[], today: string): Record<string, TwCount> {
  const term = new Set(statuses.filter((s) => s.is_terminal).map((s) => s.key));
  const out: Record<string, TwCount> = {};
  for (const r of rows) {
    const k = r.status ?? "";
    if (!k) continue;
    const c = (out[k] ??= { n: 0, overdue: 0 });
    c.n++;
    if (overdueDays(r.due_date, today, term.has(k)) > 0) c.overdue++;
  }
  return out;
}

/** แถวประวัติ 1 แถว → ย้ายจากไหนไปไหน (ไม่ใช่การย้ายสถานะ = null)
 *  แบบใหม่ action "status:a→b" · แบบอนุมัติ/ตีกลับ metadata.changes มีช่อง status */
export function parseMove(action: string, metadata: unknown): { from: string; to: string } | null {
  const m = /^status:([a-z_]+)→([a-z_]+)$/.exec(action);
  if (m) return m[1] === m[2] ? null : { from: m[1], to: m[2] };
  if (!/^task_(approve|reject|revise)$/.test(action)) return null;
  const ch = (metadata as { changes?: unknown } | null)?.changes;
  if (!Array.isArray(ch)) return null;
  const s = ch.find((x) => (x as { field?: unknown })?.field === "status") as { old?: unknown; new?: unknown } | undefined;
  if (s) return typeof s.old === "string" && typeof s.new === "string" && s.old !== s.new ? { from: s.old, to: s.new } : null;
  // ประวัติเก่า (ก่อน ~ต.ค. 2026) เก็บแค่ชื่อช่อง ["approval_status","status",…] ไม่มีค่าเดิม/ใหม่ → อนุมัติ/ตีกลับ ทำได้จากขั้นรอตรวจเท่านั้น
  if (ch.includes("status")) return action === "task_approve" ? { from: "need_review", to: "approved" } : action === "task_revise" ? { from: "need_review", to: "revision" } : null;
  return null;
}
/** รวมการย้าย → [{from,to,n}] เรียงมากไปน้อย */
export function countMoves(rows: { action: string; metadata: unknown }[]): TwMove[] {
  const map = new Map<string, TwMove>();
  for (const r of rows) {
    const mv = parseMove(r.action, r.metadata);
    if (!mv) continue;
    const k = `${mv.from}>${mv.to}`;
    const x = map.get(k) ?? { ...mv, n: 0 };
    x.n++; map.set(k, x);
  }
  return [...map.values()].sort((a, b) => b.n - a.n);
}

/** สถานะที่โชว์บนผัง: เปิดใช้อยู่ + สถานะที่ปิดแล้วแต่ยังมีงานค้าง · เรียงตาม sort_order */
export function shownStatuses(all: TwStatus[], counts: Record<string, TwCount>): TwStatus[] {
  return all.filter((s) => s.is_active || (counts[s.key]?.n ?? 0) > 0).sort((a, b) => a.sort_order - b.sort_order);
}

/** วางกล่อง: ทางหลัก = สถานะที่ไม่ใช่ทางแยก เรียงตาม sort_order เป็นแถวบน · ทางแยก (ยกเลิก/ต้องแก้/ติดปัญหา และสถานะที่ไม่มีเส้นเข้า-ออกในทางหลัก) อยู่แถวล่างใต้กล่องที่ส่งมา
 *  คืน row/col (ช่องตาราง) — หน้าจอแปลงเป็นพิกัดเอง (PC แนวนอน · มือถือแนวตั้ง) */
export type TwSlot = { key: string; row: 0 | 1; col: number };
const SIDE_KINDS = new Set(["revise", "reject", "block"]);
export function layoutStatuses(sts: TwStatus[], trs: TwTransition[]): TwSlot[] {
  const keys = new Set(sts.map((s) => s.key));
  const side = new Set<string>();
  for (const s of sts) {
    const ins = trs.filter((t) => t.to_key === s.key && keys.has(t.from_key));
    // ยกเลิก = ปลายทางที่จบงานแต่ไม่ได้ไปต่อ และทุกสถานะชี้มา · ต้องแก้/ติดปัญหา = เข้ามาด้วยเส้นชนิดตีกลับ/ติด
    if (s.key === "cancelled" || (ins.length > 0 && ins.every((t) => SIDE_KINDS.has(t.kind ?? "")))) side.add(s.key);
  }
  const main = sts.filter((s) => !side.has(s.key));
  const slots: TwSlot[] = main.map((s, i) => ({ key: s.key, row: 0, col: i }));
  const used = new Set<number>();
  for (const s of sts.filter((x) => side.has(x.key))) {
    // วางใต้กล่องต้นทางที่อยู่ทางหลักตัวแรก (ยกเลิก = ตรงกลาง) · ช่องชน = ขยับไปขวา
    const src = trs.find((t) => t.to_key === s.key && main.some((m) => m.key === t.from_key) && t.from_key !== s.key);
    let col = s.key === "cancelled" || !src ? Math.max(0, Math.floor((main.length - 1) / 2)) : main.findIndex((m) => m.key === src.from_key);
    if (col < 0) col = 0;
    while (used.has(col)) col++;
    used.add(col);
    slots.push({ key: s.key, row: 1, col });
  }
  return slots;
}

/** ป้ายสถานะตามภาษา (ไม่มีอังกฤษ = ไทย) */
export const twLabel = (s: Pick<TwStatus, "label" | "label_en"> | undefined, en: boolean, fallback = "") => (s ? (en && s.label_en ? s.label_en : s.label) : fallback);
