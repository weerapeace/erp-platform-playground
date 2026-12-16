/**
 * ⚡ ระบบอัตโนมัติ — "เมื่อเอกสาร A เปลี่ยนสถานะ → ให้เอกสารที่เกี่ยวข้อง B เปลี่ยนตาม" (เจ้าของเลือก 2026-12-12 แบบ A + ข้อ 1-5)
 *   กติกาล้วน (pure) · ฝั่งเซิร์ฟเวอร์ = lib/automation-chain-server · หน้า /master/automation · เทสต์ lib/__tests__/automation-chain.test.ts
 *
 * หลัก:
 *   · เปลี่ยนสถานะผ่าน "ประตูสถานะเดิม" ของเอกสารนั้นเสมอ (ฟังก์ชัน DB *_transition / API เดิม) — ไม่แก้ช่อง status ตรง ๆ
 *   · แบบ "รอยืนยัน" (ค่าเริ่ม) = ขึ้นการ์ด คนกด "ยืนยัน" ใช้สิทธิ์ของตัวเอง
 *   · แบบ "ทำให้เลย" = ระบบทำในนามคนที่บันทึกกฎ (สิทธิ์คนนั้น) · ใช้ได้เฉพาะปลายทางที่ประตูเป็นฟังก์ชัน DB (auto: true)
 *   · "รอทุกใบ" = เปลี่ยนเมื่อเอกสาร A ทุกใบที่ผูกกับ B ใบเดียวกันถึงสถานะนั้นครบ (ใบที่ยกเลิกไม่นับ)
 *   · กันวน: ตอนบันทึก เตือนกฎที่อาจวนกัน (chainLoop) · ตอนทำงาน จำกัดความลึก CHAIN_LIMITS.depth + ใบเดียวกันไม่ทำซ้ำในรอบเดียว
 *   · กฎแบบใหม่ (2026-12-13): when[] (หรือ) · if {join, items[]} · then[] (เรียงลำดับ แต่ละอย่างเลือกรอยืนยัน/ทำเลย) — กฎแบบเดิมอ่านได้ (cleanChains แปลงให้)
 *   · เพิ่ม (2026-12-13 รอบ 2 · ข้อ A-E): time = เริ่มจากเวลา (ไม่เคลื่อนไหว X วัน / ทุกวันตามเวลา) · wait = รอก่อนทำ (ยกเลิกถ้าสถานะเปลี่ยน)
 *     limits = ทำครั้งเดียวต่อใบ / เฉพาะเวลาทำงาน / ทำไม่สำเร็จแจ้งเจ้าของกฎ · ให้ทำ "ตั้งค่าช่อง" (ผู้รับผิดชอบ/วันที่) · แบบสำเร็จ CHAIN_TEMPLATES
 */
import { EV_DOCS, EV_OPS, EV_CHANNELS, evCondPass, evStatusLabel, evSummary, cleanEvSpec, type EvDoc, type EvKind, type EvOp, type EvChannel, type EvWho, type EvRel, type EvSpec } from "./doc-events";

export type ChainDoc = "qt" | "so" | "iv" | "mo" | "dn" | "bn";
export type ChainMode = "confirm" | "auto";

type St = { th: string; en: string };
export const CHAIN_DOCS: Record<ChainDoc, { th: string; en: string; table: string; noCol: string; href: string; statuses: Record<string, St> }> = {
  qt: { th: "ใบเสนอราคา", en: "Quotation", table: "erp_playground_quotations", noCol: "quote_number", href: "/quotations",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, sent: { th: "ส่งแล้ว", en: "Sent" }, accepted: { th: "ลูกค้าตอบรับ", en: "Accepted" }, rejected: { th: "ปฏิเสธ", en: "Rejected" }, expired: { th: "หมดอายุ", en: "Expired" }, converted: { th: "เปิดใบขายแล้ว", en: "Converted" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  so: { th: "ใบสั่งขาย", en: "Sales order", table: "so_orders", noCol: "order_no", href: "/sales/orders",
    statuses: { confirmed: { th: "ยืนยันแล้ว", en: "Confirmed" }, shipped: { th: "ส่งแล้ว", en: "Shipped" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  iv: { th: "ใบขาย (SO บัญชี)", en: "Sales invoice", table: "erp_playground_sales_orders", noCol: "so_number", href: "/sales-orders",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, confirmed: { th: "ยืนยันแล้ว", en: "Confirmed" }, in_production: { th: "กำลังผลิต", en: "In production" }, ready: { th: "พร้อมจัดส่ง", en: "Ready" }, shipped: { th: "จัดส่งแล้ว", en: "Shipped" }, completed: { th: "ปิดแล้ว", en: "Completed" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  mo: { th: "ใบสั่งผลิต", en: "Production order", table: "manufacturing_orders", noCol: "mo_no", href: "/master/mo-backlog",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, confirmed: { th: "ยืนยันแล้ว", en: "Confirmed" }, in_production: { th: "กำลังผลิต", en: "In production" }, ready: { th: "พร้อม", en: "Ready" }, done: { th: "ปิดงาน", en: "Done" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  dn: { th: "ใบส่งของ", en: "Delivery note", table: "erp_playground_delivery_notes", noCol: "dn_number", href: "/delivery-notes",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, delivered: { th: "ส่งแล้ว", en: "Delivered" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
  bn: { th: "ใบวางบิล", en: "Billing note", table: "erp_playground_billing_notes", noCol: "bill_number", href: "/billing-notes",
    statuses: { draft: { th: "ร่าง", en: "Draft" }, issued: { th: "วางบิลแล้ว", en: "Issued" }, paid: { th: "ชำระแล้ว", en: "Paid" }, cancelled: { th: "ยกเลิก", en: "Cancelled" } } },
};
export const CHAIN_DOC_KEYS = Object.keys(CHAIN_DOCS) as ChainDoc[];
export const isChainDoc = (v: unknown): v is ChainDoc => typeof v === "string" && v in CHAIN_DOCS;

/** ปลายทางที่ตั้งได้: สถานะ → คำสั่งของประตูเดิม · from = สถานะที่เปลี่ยนมาได้ · auto = ทำให้เลยได้ไหม · revert = ย้อนกลับได้ด้วยคำสั่ง revert */
export type ChainTarget = { action: string; from: string[]; auto: boolean; reason?: boolean; revert?: boolean; note?: St };
export const CHAIN_TARGETS: Record<ChainDoc, Record<string, ChainTarget>> = {
  qt: {
    sent: { action: "send", from: ["draft"], auto: true },
    accepted: { action: "accept", from: ["sent"], auto: true },
    rejected: { action: "reject", from: ["draft", "sent", "accepted"], auto: true, reason: true },
    expired: { action: "expire", from: ["sent"], auto: true },
    cancelled: { action: "cancel", from: ["draft"], auto: true },
  },
  iv: {
    in_production: { action: "start_production", from: ["confirmed"], auto: true },
    ready: { action: "mark_ready", from: ["in_production"], auto: true },
    shipped: { action: "ship", from: ["confirmed", "ready"], auto: false, note: { th: "ตัดสต็อกออก — ต้องคนยืนยัน", en: "Moves stock out — needs a person" } },
    completed: { action: "complete", from: ["shipped"], auto: true },
  },
  so: {
    shipped: { action: "ship", from: ["confirmed"], auto: false, note: { th: "ทำเครื่องหมายส่งแล้ว (ไม่ออกใบขาย) — ต้องคนยืนยัน", en: "Marks shipped (no invoice) — needs a person" } },
  },
  mo: {
    done: { action: "close", from: ["draft", "confirmed", "in_production", "ready"], auto: false, note: { th: "กฎปิดงานเดิมเช็กอีกชั้น (ช่างส่งคืนครบ)", en: "Close rules still apply (all work returned)" } },
  },
  dn: {
    delivered: { action: "deliver", from: ["draft"], auto: true, revert: true },
  },
  bn: {
    issued: { action: "issue", from: ["draft"], auto: true, revert: true },
    paid: { action: "pay", from: ["issued"], auto: true, revert: true },
  },
};
export const chainTarget = (doc: ChainDoc, status: string): ChainTarget | undefined => CHAIN_TARGETS[doc]?.[status];

/** เอกสารที่ผูกกันได้ (มีช่องเชื่อมในฐานข้อมูลจริง) — ใช้ทั้งสองทิศ */
export const CHAIN_LINKS: { a: ChainDoc; b: ChainDoc; th: string; en: string }[] = [
  { a: "mo", b: "so", th: "ใบสั่งผลิตของใบสั่งขาย", en: "Production orders of a sales order" },
  { a: "bn", b: "iv", th: "ใบวางบิลที่มีใบขายนี้", en: "Billing notes containing the invoice" },
  { a: "dn", b: "iv", th: "ใบส่งของของใบขาย", en: "Delivery notes of the invoice" },
  { a: "qt", b: "iv", th: "ใบเสนอราคาที่เปิดเป็นใบขาย", en: "Quotation converted to the invoice" },
  { a: "qt", b: "so", th: "ใบเสนอราคาของใบสั่งขาย", en: "Quotation of the sales order" },
  { a: "so", b: "iv", th: "ใบขายที่ออกจากใบสั่งขาย", en: "Invoice issued from the sales order" },
];
export const linked = (x: ChainDoc, y: ChainDoc): boolean => CHAIN_LINKS.some((l) => (l.a === x && l.b === y) || (l.a === y && l.b === x));
export const linkedDocs = (x: ChainDoc): ChainDoc[] => CHAIN_DOC_KEYS.filter((y) => y !== x && linked(x, y));

// ── กฎแบบใหม่ (v2 · เจ้าของเลือก 2026-12-13): เมื่อ (หลายเหตุการณ์ · หรือ) → ถ้า (หลายเงื่อนไข · และ/หรือ) → ให้ทำ (หลายอย่าง เรียงลำดับ) ──

/** เหตุการณ์ "เมื่อ" — ชุดเดียวกับป๊อปแจ้งเตือน (lib/doc-events · 17 ชนิดเอกสาร × สร้าง/แก้/สถานะ/ลบ/เกินกำหนด/แนบ/ความเห็น) */
export type ChainEvent = EvSpec;
/** เงื่อนไข "ถ้า": ช่องของใบนี้ (rel ว่าง) หรือช่องของใบที่ผูกกัน (rel = ชนิดใบ · ผ่านถ้ามีใบใดใบหนึ่งผ่าน) · siblings = ใบชนิดเดียวกันทุกใบที่ผูกกับใบ via เดียวกันถึงสถานะนี้ครบ (กฎ "รอทุกใบ" เดิม) */
export type ChainCond =
  | { type: "field"; rel?: ChainDoc; col: string; op: EvOp; value?: string }
  | { type: "siblings"; via: ChainDoc; status: string };
export type ChainIf = { join: "and" | "or"; items: ChainCond[] };
export type ChainPerson = { id: string; name: string; email?: string | null };
export const NOTIFY_CHANNELS: EvChannel[] = ["app", "line", "email", "discord", "tv"];
/** ให้ทำ — แต่ละอย่างเลือก "รอยืนยัน" (การ์ด) หรือ "ทำเลย" (ในนามคนตั้งกฎ) เอง */
export type ChainAction =
  | { id: string; type: "status"; mode: ChainMode; doc: ChainDoc; status: string }
  | { id: string; type: "notify"; mode: ChainMode; channels: EvChannel[]; who?: EvWho; users: ChainPerson[]; line?: string; title?: string; body?: string }
  | { id: string; type: "task"; mode: ChainMode; title: string; assignee?: ChainPerson; due_days: number }
  | { id: string; type: "note"; mode: ChainMode; text: string }
  | { id: string; type: "field"; mode: ChainMode; sets: ChainSet[] }
  | { id: string; type: "draft"; mode: ChainMode; make: DraftKind }
  | { id: string; type: "move"; mode: ChainMode; status: string };
/** เปลี่ยนสถานะ "ใบนี้เอง" (ไม่ใช่ใบที่ผูก) — ใช้ได้กับเอกสารที่มีด่านสถานะฝั่งเซิร์ฟเวอร์ (งาน = updateCreativeTask · เช็กเส้นทาง/สิทธิ์ของคนตั้งกฎ + ลงประวัติ)
 *  เจ้าของเลือก 2026-12-14 (ตั้งค่า Workflow งาน ข้อ 5) · สถานะจริงตั้งได้ในหน้า /tasks/settings?tab=status — ตรงนี้แค่ป้าย · ทางที่ย้ายได้ ด่านเช็กตอนทำ */
export const MOVE_DOCS: Partial<Record<EvDoc, { statuses: Record<string, St> }>> = {
  task: { statuses: {
    backlog: { th: "รอคิว", en: "Queue" }, ready: { th: "พร้อมทำ", en: "Ready" }, in_progress: { th: "กำลังทำ", en: "In progress" }, need_review: { th: "รอตรวจ", en: "In review" },
    revision: { th: "ต้องแก้", en: "Needs fix" }, approved: { th: "อนุมัติแล้ว", en: "Approved" }, done: { th: "เสร็จ", en: "Done" }, cancelled: { th: "ยกเลิก", en: "Cancelled" },
  } },
};
export const isMoveDoc = (d: unknown): boolean => typeof d === "string" && d in MOVE_DOCS;
export const moveStatusName = (doc: EvDoc, st: string, t: Tr = TH): string => { const x = MOVE_DOCS[doc]?.statuses[st]; return x ? t(x.th, x.en) : st; };
/** เปิดเอกสารร่าง: dn = ใบส่งของร่างจากใบขาย (ร่างเสมอ ไม่ตัดสต็อก · ย้อน = ยกเลิกใบร่าง) */
export type DraftKind = "dn";
/** เอกสารที่หาใบขายได้ (ใบขายเอง · ใบสั่งขาย · ใบเสนอราคา · ใบสั่งผลิต ผ่านใบสั่งขาย) */
export const DRAFT_SRC: EvDoc[] = ["iv", "so", "qt", "mo"];
export const DRAFT_KINDS: Record<DraftKind, { th: string; en: string; doc: ChainDoc }> = {
  dn: { th: "ใบส่งของร่าง (จากใบขาย)", en: "Draft delivery note (from the invoice)", doc: "dn" },
};
/** ตั้งค่าช่องของใบนี้: ช่องคน = user · ช่องวันที่ = days (วันนี้ + N วัน · เวลาไทย) — ช่องสถานะ/เงินตั้งไม่ได้ (สถานะต้องผ่านประตู) */
export type ChainSet = { col: string; user?: ChainPerson; days?: number };
export type ChainActType = ChainAction["type"];
export const CHAIN_ACT_TYPES: Record<ChainActType, { th: string; en: string; icon: string; color: string; undo: boolean }> = {
  status: { th: "เปลี่ยนสถานะใบที่ผูกกัน", en: "Change linked documents' status", icon: "i:arrows-exchange", color: "#7c3aed", undo: true },
  notify: { th: "แจ้งเตือน", en: "Notify", icon: "i:bell", color: "#f59e0b", undo: false },
  task: { th: "สร้างงาน", en: "Create a task", icon: "i:checklist", color: "#0284c7", undo: true },
  note: { th: "เพิ่มความเห็นในใบ", en: "Add a comment", icon: "i:message-circle", color: "#059669", undo: false },
  field: { th: "ตั้งค่าช่อง", en: "Set fields", icon: "i:user-check", color: "#0d9488", undo: true },
  draft: { th: "เปิดเอกสารร่าง", en: "Open a draft document", icon: "i:truck-delivery", color: "#4f46e5", undo: true },
  move: { th: "เปลี่ยนสถานะใบนี้", en: "Change this document's status", icon: "i:arrow-big-right", color: "#9333ea", undo: true },
};
/** ช่องที่ "ตั้งค่าช่อง" เลือกได้ของเอกสาร: ช่องคน + ช่องวันที่ (ไม่รวมสถานะ/เงิน) */
export const settableFields = (doc: EvDoc): [string, { th: string; en: string; type: "user" | "date" }][] =>
  Object.entries(EV_DOCS[doc].fields).filter(([, f]) => f.type === "user" || f.type === "date").map(([k, f]) => [k, { th: f.th, en: f.en, type: f.type as "user" | "date" }]);

/** เริ่มจากเวลา (แทน/ร่วมกับ "เมื่อ"): idle = ใบที่ไม่มีใครแก้เกิน X วัน (ยังไม่ปิด) · daily = ทุกวันเวลานี้ กับใบที่ยังไม่ปิด (เวลาไทย) */
export type ChainTime = { kind: "idle"; doc: EvDoc; days: number } | { kind: "daily"; doc: EvDoc; at: string };
/** รอก่อนทำ: นาที (0 = ทำทันที) · ยกเลิกถ้าระหว่างรอสถานะใบเปลี่ยน */
export type ChainWait = { minutes: number; cancel_if_changed: boolean };
/** ข้อจำกัด: ทำครั้งเดียวต่อใบ · ทำเฉพาะเวลาทำงาน (จ.-ส. 08:00-18:00 · นอกเวลา = เลื่อนไปเช้าวันทำงานถัดไป) · ทำไม่สำเร็จ แจ้งเจ้าของกฎในระบบ */
export type ChainLimitsOpt = { once?: boolean; work_hours?: boolean; notify_fail?: boolean };
export const WAIT_PRESETS: { minutes: number; th: string; en: string }[] = [
  { minutes: 0, th: "ทำทันที", en: "Right away" }, { minutes: 30, th: "รอ 30 นาที", en: "Wait 30 minutes" }, { minutes: 120, th: "รอ 2 ชั่วโมง", en: "Wait 2 hours" },
  { minutes: 480, th: "รอ 8 ชั่วโมง", en: "Wait 8 hours" }, { minutes: 1440, th: "รอ 1 วัน", en: "Wait 1 day" }, { minutes: 2880, th: "รอ 2 วัน", en: "Wait 2 days" }, { minutes: 4320, th: "รอ 3 วัน", en: "Wait 3 days" },
];
export const WORK_HOURS = { from: 8, to: 18, days: [1, 2, 3, 4, 5, 6] } as const;
const BKK = 7 * 3600_000;
/** อยู่ในเวลาทำงานไหม (เวลาไทย) */
export const inWorkHours = (now = Date.now()): boolean => { const d = new Date(now + BKK); const h = d.getUTCHours(); return (WORK_HOURS.days as readonly number[]).includes(d.getUTCDay()) && h >= WORK_HOURS.from && h < WORK_HOURS.to; };
/** เวลาเริ่มงานถัดไป (ms) — อยู่ในเวลาทำงานแล้ว = now */
export function nextWorkStart(now = Date.now()): number {
  if (inWorkHours(now)) return now;
  const d = new Date(now + BKK);
  for (let i = 0; i < 8; i++) {
    const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + i, WORK_HOURS.from) - BKK);
    if (day.getTime() > now && (WORK_HOURS.days as readonly number[]).includes(new Date(day.getTime() + BKK).getUTCDay())) return day.getTime();
  }
  return now;
}
/** ใบที่มีช่องความเห็นให้ระบบเขียนลงได้ */
export const NOTE_DOCS: Partial<Record<EvDoc, { table: string; idCol: string; extra?: Record<string, string> }>> = {
  ds: { table: "design_sheet_comments", idCol: "sheet_id" },
  task: { table: "erp_creative_comments", idCol: "task_id" },
  pt: { table: "erp_comments", idCol: "entity_id", extra: { entity_type: "pattern_tickets" } },
};

export type ChainRule = {
  id: string; title: string; title_en?: string; on: boolean;
  when: ChainEvent[];
  if: ChainIf;
  then: ChainAction[];
  /** คนที่บันทึกกฎ — "ทำเลย" ทำในนามคนนี้ (เซิร์ฟเวอร์ตั้งเอง ห้ามเชื่อค่าจากหน้าจอ) */
  owner?: { id: string; name: string };
  /** แปลงมาจากกฎแบบเดิม (เหตุผลภาษาคน) */
  converted?: string;
  time?: ChainTime; wait?: ChainWait; limits?: ChainLimitsOpt;
  updated_at?: string; deleted_at?: string;
};
export const CHAIN_LIMITS = { when: 6, conds: 10, then: 8, depth: 3 } as const;

const ID = /^[A-Za-z0-9_-]{4,40}$/;
const UUID = /^[0-9a-f-]{36}$/i;
const s = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
const person = (v: unknown): ChainPerson | undefined => {
  const o = (v ?? null) as Record<string, unknown> | null;
  return o && typeof o.id === "string" && UUID.test(o.id) && typeof o.name === "string" ? { id: o.id, name: o.name.slice(0, 80), ...(typeof o.email === "string" ? { email: o.email.slice(0, 120) } : {}) } : undefined;
};
export const newActId = () => `a${Math.random().toString(36).slice(2, 9)}`;

function cleanTime(v: unknown): ChainTime | undefined {
  const o = (v ?? null) as Record<string, unknown> | null;
  if (!o || !(typeof o.doc === "string" && o.doc in EV_DOCS)) return undefined;
  const doc = o.doc as EvDoc;
  if (o.kind === "idle") return { kind: "idle", doc, days: Math.max(1, Math.min(90, Math.round(Number(o.days) || 3))) };
  if (o.kind === "daily") { const at = typeof o.at === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(o.at) ? o.at : "08:00"; return { kind: "daily", doc, at }; }
  return undefined;
}
function cleanCond(v: unknown): ChainCond | null {
  const o = (v ?? {}) as Record<string, unknown>;
  if (o.type === "siblings") return isChainDoc(o.via) && typeof o.status === "string" ? { type: "siblings", via: o.via, status: o.status.slice(0, 30) } : null;
  const rel = isChainDoc(o.rel) ? o.rel : undefined, col = s(o.col, 60), op = o.op as EvOp;
  if (!col || !(op in EV_OPS)) return null;
  const value = s(o.value, 120);
  if (!EV_OPS[op].noValue && !value) return null;
  return { type: "field", ...(rel ? { rel } : {}), col, op, ...(value && !EV_OPS[op].noValue ? { value } : {}) };
}
function cleanAct(v: unknown): ChainAction | null {
  const o = (v ?? {}) as Record<string, unknown>;
  const id = typeof o.id === "string" && /^[A-Za-z0-9_-]{2,20}$/.test(o.id) ? o.id : newActId();
  const mode: ChainMode = o.mode === "auto" ? "auto" : "confirm";
  switch (o.type) {
    case "status": {
      const st = s(o.status, 30);
      return isChainDoc(o.doc) && st && chainTarget(o.doc, st) ? { id, type: "status", mode, doc: o.doc, status: st } : null;
    }
    case "notify": {
      const channels = Array.isArray(o.channels) ? [...new Set(o.channels.filter((c): c is EvChannel => NOTIFY_CHANNELS.includes(c as EvChannel)))] : [];
      const users = Array.isArray(o.users) ? o.users.map(person).filter((p): p is ChainPerson => !!p).slice(0, 30) : [];
      const w = (o.who ?? {}) as Record<string, unknown>;
      const rels = Array.isArray(w.rels) ? [...new Set(w.rels.filter((r): r is EvRel => r === "creator" || r === "owner" || r === "head" || r === "reviewer"))] : [];
      const roles = Array.isArray(w.roles) ? [...new Set(w.roles.filter((r): r is string => typeof r === "string" && /^[a-z_]{2,30}$/.test(r)))].slice(0, 10) : [];
      const depts = Array.isArray(w.depts) ? [...new Set(w.depts.filter((r): r is string => typeof r === "string" && UUID.test(r)))].slice(0, 20) : [];
      const who: EvWho | undefined = rels.length || roles.length || depts.length ? { ...(rels.length ? { rels } : {}), ...(roles.length ? { roles } : {}), ...(depts.length ? { depts } : {}) } : undefined;
      const line = s(o.line, 40), title = s(o.title, 200), body = s(o.body, 2000);
      return { id, type: "notify", mode, channels, users, ...(who ? { who } : {}), ...(line ? { line } : {}), ...(title ? { title } : {}), ...(body ? { body } : {}) };
    }
    case "task": {
      const a = person(o.assignee);
      return { id, type: "task", mode, title: s(o.title, 160) ?? "", ...(a ? { assignee: a } : {}), due_days: Math.max(0, Math.min(90, Math.round(Number(o.due_days) || 0))) };
    }
    case "note": return { id, type: "note", mode, text: s(o.text, 1000) ?? "" };
    case "field": {
      const sets = (Array.isArray(o.sets) ? o.sets : []).map((x): ChainSet | null => {
        const z = (x ?? {}) as Record<string, unknown>, col = s(z.col, 60);
        if (!col) return null;
        const u = person(z.user);
        if (u) return { col, user: u };
        const n = Number(z.days);
        return Number.isFinite(n) ? { col, days: Math.max(-30, Math.min(365, Math.round(n))) } : { col };
      }).filter((x): x is ChainSet => !!x).slice(0, 6);
      return { id, type: "field", mode, sets };
    }
    case "draft": return o.make === "dn" ? { id, type: "draft", mode, make: "dn" } : null;
    case "move": { const st = s(o.status, 30); return st && /^[a-z_]{2,30}$/.test(st) ? { id, type: "move", mode, status: st } : null; }
  }
  return null;
}

/** อ่านกฎ — กฎแบบเดิม (when/then เป็นก้อนเดียว) แปลงเป็นแบบใหม่ พร้อมเหตุผล */
export function cleanChains(raw: unknown, now = Date.now(), trashDays = 30): ChainRule[] {
  const out: ChainRule[] = [];
  for (const x of Array.isArray(raw) ? raw.slice(0, 100) : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    const id = typeof r.id === "string" && ID.test(r.id) ? r.id : null;
    if (!id) continue;
    const deleted = s(r.deleted_at, 40);
    if (deleted && now - Date.parse(deleted) > trashDays * 86400_000) continue;
    let when: ChainEvent[], iff: ChainIf, then: ChainAction[], converted = s(r.converted, 200);
    if (r.when && !Array.isArray(r.when)) {
      // แบบเดิม: { when:{doc,status}, all, then:{doc,status}, mode }
      const w = r.when as Record<string, unknown>, th = (r.then ?? {}) as Record<string, unknown>;
      const ws = s(w.status, 30), ts = s(th.status, 30);
      if (!isChainDoc(w.doc) || !isChainDoc(th.doc) || !ws || !(ws in CHAIN_DOCS[w.doc].statuses) || !ts || !chainTarget(th.doc, ts)) continue;
      when = [{ doc: w.doc, kind: "status", to: ws }];
      iff = { join: "and", items: r.all === true ? [{ type: "siblings", via: th.doc, status: ws }] : [] };
      then = [{ id: "a1", type: "status", mode: r.mode === "auto" ? "auto" : "confirm", doc: th.doc, status: ts }];
      converted = "แปลงจากกฎแบบเดิม (1 เหตุการณ์ → เปลี่ยนสถานะ 1 อย่าง) — ทำงานเหมือนเดิมทุกอย่าง";
    } else {
      when = (Array.isArray(r.when) ? r.when : []).map(cleanEvSpec).filter((e): e is ChainEvent => !!e).slice(0, CHAIN_LIMITS.when);
      const f = (r.if ?? {}) as Record<string, unknown>;
      iff = { join: f.join === "or" ? "or" : "and", items: (Array.isArray(f.items) ? f.items : []).map(cleanCond).filter((c): c is ChainCond => !!c).slice(0, CHAIN_LIMITS.conds) };
      then = (Array.isArray(r.then) ? r.then : []).map(cleanAct).filter((a): a is ChainAction => !!a).slice(0, CHAIN_LIMITS.then);
      const ids = new Set<string>();
      then = then.map((a) => { const aid = ids.has(a.id) ? newActId() : a.id; ids.add(aid); return { ...a, id: aid }; });
      if ((!when.length && !cleanTime(r.time)) || !then.length) continue;
    }
    const time = cleanTime(r.time);
    const w0 = (r.wait ?? null) as Record<string, unknown> | null;
    const wm = w0 ? Math.max(0, Math.min(60 * 24 * 14, Math.round(Number(w0.minutes) || 0))) : 0;
    const wait: ChainWait | undefined = wm > 0 ? { minutes: wm, cancel_if_changed: w0?.cancel_if_changed !== false } : undefined;
    const l0 = (r.limits ?? {}) as Record<string, unknown>;
    const limits: ChainLimitsOpt = { ...(l0.once === true ? { once: true } : {}), ...(l0.work_hours === true ? { work_hours: true } : {}), ...(l0.notify_fail === true ? { notify_fail: true } : {}) };
    const o = (r.owner ?? null) as Record<string, unknown> | null;
    const owner = o && typeof o.id === "string" && typeof o.name === "string" ? { id: o.id.slice(0, 60), name: o.name.slice(0, 80) } : undefined;
    out.push({
      id, title: s(r.title, 120) ?? "", ...(s(r.title_en, 120) ? { title_en: s(r.title_en, 120) } : {}), on: r.on === true,
      when, if: iff, then,
      ...(time ? { time } : {}), ...(wait ? { wait } : {}), ...(Object.keys(limits).length ? { limits } : {}),
      ...(owner ? { owner } : {}), ...(converted ? { converted } : {}),
      ...(s(r.updated_at, 40) ? { updated_at: s(r.updated_at, 40) } : {}), ...(deleted ? { deleted_at: deleted } : {}),
    });
  }
  return out;
}

type Tr = (th: string, en: string) => string;
const TH: Tr = (th) => th;
const stName = (doc: string, st: string, t: Tr) => { const x = isChainDoc(doc) ? CHAIN_DOCS[doc].statuses[st] : undefined; return x ? t(x.th, x.en) : evStatusLabel(st, t); };

export const eventLabel = (e: ChainEvent, t: Tr = TH): string => evSummary(e, t);
export function condLabel(c: ChainCond, whenDoc: EvDoc | undefined, t: Tr = TH): string {
  if (c.type === "siblings") {
    const W = whenDoc ? EV_DOCS[whenDoc] : null;
    return t(`${W?.th ?? "ใบ"}ทุกใบของ${CHAIN_DOCS[c.via].th}เดียวกัน “${stName(whenDoc ?? "", c.status, t)}” ครบ`, `All ${W?.en ?? "docs"} of the same ${CHAIN_DOCS[c.via].en} are “${stName(whenDoc ?? "", c.status, t)}”`);
  }
  const doc = c.rel ?? whenDoc, f = doc ? EV_DOCS[doc].fields[c.col] : undefined;
  const where = c.rel ? t(`${CHAIN_DOCS[c.rel].th}ที่ผูกกัน · `, `linked ${CHAIN_DOCS[c.rel].en} · `) : "";
  const val = EV_OPS[c.op].noValue ? "" : ` ${f?.type === "status" ? stName(doc ?? "", c.value ?? "", t) : c.value ?? ""}`;
  return `${where}${f ? t(f.th, f.en) : c.col} ${t(EV_OPS[c.op].th, EV_OPS[c.op].en)}${val}`;
}
export function actionLabel(a: ChainAction, t: Tr = TH): string {
  switch (a.type) {
    case "status": return t(`${CHAIN_DOCS[a.doc].th} → ${stName(a.doc, a.status, t)}`, `${CHAIN_DOCS[a.doc].en} → ${stName(a.doc, a.status, t)}`);
    case "notify": return t(`แจ้ง ${a.channels.map((c) => EV_CHANNELS[c].th).join("/") || "—"}`, `Notify ${a.channels.map((c) => EV_CHANNELS[c].en).join("/") || "—"}`);
    case "task": return t(`สร้างงาน “${a.title || "—"}”`, `Create task “${a.title || "—"}”`);
    case "note": return t("เพิ่มความเห็นในใบ", "Add a comment");
    case "field": return t(`ตั้งค่า ${a.sets.map((x) => setLabel(x, TH)).join(", ") || "—"}`, `Set ${a.sets.map((x) => setLabel(x, (_a, b) => b)).join(", ") || "—"}`);
    case "draft": return t(`เปิด${DRAFT_KINDS[a.make].th}`, `Open a ${DRAFT_KINDS[a.make].en.toLowerCase()}`);
    case "move": return t(`เปลี่ยนสถานะใบนี้ → ${moveStatusName("task", a.status, t)}`, `Move this to ${moveStatusName("task", a.status, t)}`);
  }
}
function setLabel(x: ChainSet, t: Tr): string {
  const doc = (Object.keys(EV_DOCS) as EvDoc[]).find((d) => EV_DOCS[d].fields[x.col]);
  const f = doc ? EV_DOCS[doc].fields[x.col] : undefined;
  const name = f ? t(f.th, f.en) : x.col;
  if (x.user) return `${name} = ${x.user.name}`;
  if (x.days != null) return `${name} = ${x.days >= 0 ? "+" : ""}${x.days} ${t("วัน", "days")}`;
  return name;
}
/** "เริ่มจากเวลา" เป็นประโยค */
export function timeLabel(tm: ChainTime, t: Tr = TH): string {
  const D = EV_DOCS[tm.doc];
  return tm.kind === "idle" ? t(`${D.th}ไม่มีความเคลื่อนไหว ${tm.days} วัน`, `${D.en} untouched for ${tm.days} days`) : t(`ทุกวัน ${tm.at} (${D.th}ที่ยังไม่ปิด)`, `Every day at ${tm.at} (open ${D.en.toLowerCase()})`);
}
/** ทุกอย่างที่ทำให้กฎเริ่ม (เหตุการณ์ + เวลา) */
export const startLabels = (r: Pick<ChainRule, "when" | "time">, t: Tr = TH): string[] => [...r.when.map((e) => eventLabel(e, t)), ...(r.time ? [timeLabel(r.time, t)] : [])];
/** ชื่อกฎ (ว่าง = สร้างจากเงื่อนไข) */
export function chainLabel(r: Pick<ChainRule, "when" | "then"> & { time?: ChainTime }, t: Tr = TH): string {
  const w = startLabels(r, t).join(t(" หรือ ", " or "));
  return `${w} → ${r.then.map((a) => actionLabel(a, t)).join(", ")}`;
}

// ── กันวน ──
type Out = { doc: string; kind: EvKind; status?: string };
/** สิ่งที่กฎนี้ทำแล้ว "อาจ" ทำให้เกิดเหตุการณ์ใหม่ */
export function chainOutputs(r: ChainRule): Out[] {
  const out: Out[] = [];
  for (const a of r.then) {
    if (a.type === "status") out.push({ doc: a.doc, kind: "status", status: a.status }, { doc: a.doc, kind: "update" });
    if (a.type === "task") out.push({ doc: "task", kind: "create" });
    if (a.type === "note") for (const w of r.when) if (NOTE_DOCS[w.doc]) out.push({ doc: w.doc, kind: "comment" });
    if (a.type === "field") for (const w of r.when) out.push({ doc: w.doc, kind: "update" });
    if (a.type === "draft") out.push({ doc: DRAFT_KINDS[a.make].doc, kind: "create" });
    if (a.type === "move") for (const w of r.when) out.push({ doc: w.doc, kind: "status", status: a.status }, { doc: w.doc, kind: "update" });
  }
  return out;
}
const triggers = (o: Out, w: ChainEvent) =>
  o.doc === w.doc && o.kind === w.kind && (o.kind !== "status" || !w.to || w.to === o.status) && (o.kind !== "update" || !w.fields?.length || w.fields.includes("status"));
/** วงวนระหว่างกฎที่เปิดอยู่ — คืนรายชื่อกฎในวง (ว่าง = ไม่วน) */
export function chainLoop(rules: ChainRule[]): ChainRule[] {
  const live = rules.filter((r) => r.on && !r.deleted_at);
  const next = new Map(live.map((r) => [r.id, live.filter((b) => chainOutputs(r).some((o) => b.when.some((w) => triggers(o, w))))]));
  for (const start of live) {
    const stack: [ChainRule, ChainRule[]][] = (next.get(start.id) ?? []).map((n) => [n, [start, n]]);
    const seen = new Set<string>();
    while (stack.length) {
      const [cur, path] = stack.pop()!;
      if (cur.id === start.id) return path.slice(0, -1);
      if (seen.has(cur.id)) continue;
      seen.add(cur.id);
      for (const n of next.get(cur.id) ?? []) stack.push([n, [...path, n]]);
    }
  }
  return [];
}
/** กฎแรกที่ทำให้วน หรือ null (ชื่อเดิม) */
export const chainCycle = (rules: ChainRule[]): ChainRule | null => chainLoop(rules)[0] ?? null;

/** ชนิดเอกสารของเหตุการณ์ "เมื่อ" ที่ผูกกับใบอื่นได้ */
export const chainDocsOf = (r: Pick<ChainRule, "when"> & { time?: ChainTime }): EvDoc[] => [...new Set([...r.when.map((w) => w.doc), ...(r.time ? [r.time.doc] : [])])];

/** ปัญหาของกฎ (ภาษาคน) · [] = พร้อมใช้ — เรื่องวนเป็นแค่คำเตือน (chainLoop) ระบบมีตัวกันตอนทำงานอีกชั้น */
export function chainProblems(r: ChainRule, _all: ChainRule[] = [], t: Tr = TH): string[] {
  const out: string[] = [];
  const docs = chainDocsOf(r);
  if (!r.when.length && !r.time) out.push(t("ยังไม่ได้เลือก “เมื่อ”", "Pick at least one “When”"));
  if (!r.then.length) out.push(t("ยังไม่ได้เลือก “ให้ทำ”", "Pick at least one action"));
  const notLinked = (x: ChainDoc) => docs.filter((d) => !isChainDoc(d) || d === x || !linked(d, x));
  for (const c of r.if.items) {
    if (c.type === "siblings") {
      const bad = notLinked(c.via);
      if (bad.length) out.push(t(`“ทุกใบครบ” ใช้ได้กับใบที่ผูกกับ${CHAIN_DOCS[c.via].th} — ${bad.map((d) => EV_DOCS[d].th).join(", ")} ไม่ได้ผูก`, `“All siblings” needs documents linked to ${CHAIN_DOCS[c.via].en}`));
    } else if (c.rel) {
      const bad = notLinked(c.rel);
      if (bad.length) out.push(t(`${bad.map((d) => EV_DOCS[d].th).join(", ")} ไม่ได้ผูกกับ${CHAIN_DOCS[c.rel].th}`, `${bad.map((d) => EV_DOCS[d].en).join(", ")} isn't linked to ${CHAIN_DOCS[c.rel].en}`));
      else if (!EV_DOCS[c.rel].fields[c.col]) out.push(t("เงื่อนไขมีช่องที่ไม่รู้จัก", "A condition uses an unknown field"));
    } else if (docs.some((d) => !EV_DOCS[d].fields[c.col])) out.push(t("ช่องในเงื่อนไขไม่มีในเอกสารบางชนิดที่เลือกไว้ใน “เมื่อ”", "A condition field isn't on every “When” document"));
  }
  for (const a of r.then) {
    if (a.type === "status") {
      const bad = notLinked(a.doc);
      if (bad.length) out.push(t(`เปลี่ยนสถานะ${CHAIN_DOCS[a.doc].th}: ${bad.map((d) => EV_DOCS[d].th).join(", ")} ไม่ได้ผูกกันในระบบ`, `Change ${CHAIN_DOCS[a.doc].en}: ${bad.map((d) => EV_DOCS[d].en).join(", ")} isn't linked`));
      const tg = chainTarget(a.doc, a.status);
      if (a.mode === "auto" && tg && !tg.auto) out.push(t(`${CHAIN_DOCS[a.doc].th} → ${stName(a.doc, a.status, t)} ต้องให้คนยืนยัน (ทำเลยไม่ได้)`, `${CHAIN_DOCS[a.doc].en} → ${stName(a.doc, a.status, t)} needs a person to confirm`));
    }
    if (a.type === "notify") {
      if (!a.channels.length) out.push(t("แจ้งเตือน: เลือกช่องทางอย่างน้อย 1", "Notify: pick a channel"));
      else if ((a.channels.includes("app") || a.channels.includes("email")) && !a.users.length && !a.who) out.push(t("แจ้งเตือน: ยังไม่ได้เลือกคนรับ", "Notify: pick recipients"));
    }
    if (a.type === "task" && !a.title) out.push(t("สร้างงาน: ใส่ชื่องาน", "Create task: add a title"));
    if (a.type === "field") {
      if (!a.sets.length) out.push(t("ตั้งค่าช่อง: เลือกอย่างน้อย 1 ช่อง", "Set fields: pick a field"));
      for (const x of a.sets) {
        const bad = docs.filter((d) => !settableFields(d).some(([k]) => k === x.col));
        if (bad.length) out.push(t(`ตั้งค่าช่อง: ${bad.map((d) => EV_DOCS[d].th).join(", ")} ไม่มีช่องนี้`, `Set fields: ${bad.map((d) => EV_DOCS[d].en).join(", ")} has no such field`));
        else if (!x.user && x.days == null) out.push(t("ตั้งค่าช่อง: ยังไม่ได้ใส่ค่า", "Set fields: add a value"));
      }
    }
    if (a.type === "draft") {
      const bad = docs.filter((d) => !DRAFT_SRC.includes(d));
      if (bad.length) out.push(t(`เปิดเอกสารร่าง: ${bad.map((d) => EV_DOCS[d].th).join(", ")} หาใบขายไม่ได้ — ใช้กับ ใบขาย/ใบสั่งขาย/ใบเสนอราคา/ใบสั่งผลิต`, `Draft: ${bad.map((d) => EV_DOCS[d].en).join(", ")} can't find an invoice — use invoice/sales order/quotation/production order`));
    }
    if (a.type === "move") {
      const all = docs;
      const bad = all.filter((d) => !isMoveDoc(d));
      if (!all.length || bad.length) out.push(t(`เปลี่ยนสถานะใบนี้: ใช้ได้กับ งาน (Task) เท่านั้น${bad.length ? ` — ${bad.map((d) => EV_DOCS[d].th).join(", ")} ยังไม่มีด่านสถานะ` : ""}`, `Change status: tasks only${bad.length ? ` — ${bad.map((d) => EV_DOCS[d].en).join(", ")} has no status gate yet` : ""}`));
      else if (!MOVE_DOCS.task?.statuses[a.status]) out.push(t("เปลี่ยนสถานะใบนี้: เลือกสถานะ", "Change status: pick a status"));
      if (r.when.some((w) => w.kind === "status" && w.to === a.status)) out.push(t("เปลี่ยนสถานะใบนี้: สถานะปลายทางซ้ำกับ “เมื่อ” (จะวนตัวเอง)", "Change status: target equals the trigger status (would loop)"));
    }
    if (a.type === "note") {
      if (!a.text) out.push(t("เพิ่มความเห็น: ใส่ข้อความ", "Comment: add text"));
      const bad = docs.filter((d) => !NOTE_DOCS[d]);
      if (bad.length) out.push(t(`เพิ่มความเห็น: ${bad.map((d) => EV_DOCS[d].th).join(", ")} ยังไม่มีช่องความเห็น`, `Comment: ${bad.map((d) => EV_DOCS[d].en).join(", ")} has no comments`));
    }
  }
  return out;
}

// ── เช็กเงื่อนไข (ข้อมูลเตรียมจากเซิร์ฟเวอร์) ──
export type ChainIfData = { row: Record<string, unknown>; rel: Partial<Record<ChainDoc, Record<string, unknown>[]>>; sib: Record<string, boolean> };
export const sibKey = (via: ChainDoc, status: string) => `${via}:${status}`;
/** ผ่านไหม + เงื่อนไขข้อไหนไม่ผ่าน (เลขลำดับ) · ไม่มีเงื่อนไข = ผ่าน */
export function evalIf(iff: ChainIf, d: ChainIfData, now = Date.now()): { pass: boolean; failed: number[] } {
  if (!iff.items.length) return { pass: true, failed: [] };
  const res = iff.items.map((c): boolean => {
    if (c.type === "siblings") return d.sib[sibKey(c.via, c.status)] === true;
    if (!c.rel) return evCondPass(c, d.row, now);
    return (d.rel[c.rel] ?? []).some((row) => evCondPass(c, row, now));
  });
  const failed = res.map((ok, i) => (ok ? -1 : i)).filter((i) => i >= 0);
  return { pass: iff.join === "or" ? res.some(Boolean) : res.every(Boolean), failed };
}
/** ใบที่ผูกกันที่เงื่อนไข/การกระทำต้องใช้ */
export const relDocsNeeded = (r: ChainRule): ChainDoc[] => [...new Set([...r.if.items.flatMap((c) => (c.type === "field" && c.rel ? [c.rel] : [])), ...r.then.flatMap((a) => (a.type === "status" ? [a.doc] : []))])];

/** คำขอไปประตูสถานะเดิม (หน้าจอเรียกด้วยสิทธิ์ของคนกด "ยืนยัน") */
export function chainRequests(doc: ChainDoc, status: string, ids: string[], reason?: string): { url: string; method: "POST" | "PATCH"; body: Record<string, unknown> }[] {
  const tg = chainTarget(doc, status);
  if (!tg || !ids.length) return [];
  const why = reason ?? "อัตโนมัติจากกฎ";
  const one = (base: string) => ids.map((id) => ({ url: `${base}/${encodeURIComponent(id)}/transition`, method: "POST" as const, body: { action: tg.action, ...(tg.reason ? { reason: why } : {}) } }));
  switch (doc) {
    case "qt": return one("/api/quotations");
    case "iv": return one("/api/sales-orders");
    case "dn": return one("/api/delivery-notes");
    case "bn": return one("/api/billing-notes");
    case "mo": return [{ url: "/api/mo/bulk-status", method: "POST", body: { ids, action: tg.action } }];
    case "so": return ids.map((id) => ({ url: `/api/so-orders/${encodeURIComponent(id)}`, method: "PATCH" as const, body: { action: tg.action } }));
  }
}

/** ฟังก์ชัน DB ของประตูสถานะ (แบบ "ทำให้เลย" ผ่าน erp_rpc_as_user) */
export const CHAIN_RPC: Partial<Record<ChainDoc, string>> = {
  qt: "erp_playground_quote_transition", iv: "erp_playground_so_transition",
  dn: "erp_playground_delivery_note_transition", bn: "erp_playground_billing_note_transition",
};

/** ที่ระบบทำเองอยู่แล้ว (ดูอย่างเดียว — ตั้งซ้ำไม่ต้อง) */
export const BUILTIN_AUTOMATIONS: { th: string; en: string; where: string; docs: EvDoc[] }[] = [
  { th: "บิลจีนจ่ายแล้ว → ใบสั่งซื้อเป็น “จ่ายแล้ว”", en: "China bill paid → purchase order marked paid", where: "ฐานข้อมูล (trigger)", docs: ["cb", "po"] },
  { th: "ช่างส่งคืนครบ + QC ผ่าน → ปิดใบสั่งผลิตเอง", en: "All work returned + QC passed → production order closes itself", where: "app/api/mo/auto-close.ts", docs: ["mo", "wo", "qc"] },
  { th: "ดึงใบเสนอราคาเข้าใบสั่งขาย → ใบเสนอราคาเป็น “เปิดใบขายแล้ว”", en: "Quotation pulled into a sales order → quotation marked converted", where: "app/api/so-orders", docs: ["qt", "so"] },
  { th: "เปิดใบสั่งขายที่ผูกใบสั่งผลิต → ใบสั่งผลิตเป็น “ยืนยันแล้ว”", en: "Sales order linked to production order → production order confirmed", where: "app/api/mo/route.ts", docs: ["so", "mo"] },
  { th: "รับของครบ → ใบสั่งซื้อเป็น “รับครบ”", en: "All goods received → purchase order fully received", where: "app/api/purchasing/goods-receipt", docs: ["gr", "po"] },
  { th: "ความพร้อมสินค้าครบ → งานที่รอคิว/กำลังทำ ย้ายไป “รอตรวจ” เอง (เปิด/ปิดในตั้งค่างาน · เช็กตอนบันทึกสินค้า + ทุกวัน 09:00)", en: "Product readiness complete → queued/in-progress tasks move to “In review” (switch in task settings · checked on product save + daily 09:00)", where: "lib/task-auto-review-server.ts", docs: ["task"] },
  { th: "เงื่อนไขก่อนเข้าสถานะ (ความพร้อมสินค้า/คอนเทนต์) — เตือนหรือห้ามย้าย ตามที่ตั้งในตั้งค่างาน", en: "Entry checks per status (product/content readiness) — warn or block, as set in task settings", where: "lib/task-status-gates.ts", docs: ["task"] },
  { th: "ยกเลิกใบสั่งผลิต → เตือนใบขอซื้อที่ยังผูกอยู่ (ไม่ยกเลิกเอง)", en: "Production order cancelled → warns linked purchase requests (no auto-cancel)", where: "app/api/mo/bulk-status", docs: ["mo", "pr"] },
];

// ── แบบสำเร็จ (ข้อ A) — กดเดียวได้กฎ แล้วค่อยแก้ · docs = ขึ้นในป๊อปขั้นงานของเอกสารนี้ (ว่าง = ทุกเอกสาร) ──
/** ประเภทงานสินค้า (ใหม่ / เพิ่มสี / แก้ไขสี) — อนุมัติแล้วยังต้องลงแพลตฟอร์มต่อ */
export const PRODUCT_TASK_TYPES = ["opt", "opt_1", "opt_2"];
export type ChainTemplate = { id: string; th: string; en: string; docs?: EvDoc[]; make: (doc: EvDoc) => Pick<ChainRule, "title" | "title_en" | "when" | "if" | "then"> & Partial<Pick<ChainRule, "time" | "wait" | "limits">> };
const nid = () => newActId();
export const CHAIN_TEMPLATES: ChainTemplate[] = [
  { id: "idle3", th: "ไม่มีความเคลื่อนไหว 3 วัน → แจ้งคนดูแล", en: "Untouched 3 days → tell the owner",
    make: (doc) => ({ title: `${EV_DOCS[doc].th}ค้าง 3 วัน → แจ้งคนดูแล`, title_en: `${EV_DOCS[doc].en} stuck 3 days → tell the owner`, when: [], time: { kind: "idle", doc, days: 3 }, if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: EV_DOCS[doc].ownerCol ? ["owner"] : ["creator"] }, title: `${EV_DOCS[doc].th} {เลขที่} ไม่มีความเคลื่อนไหว 3 วัน` }], limits: { once: true, work_hours: true } }) },
  { id: "overdue_task", th: "เกินกำหนด → สร้างงานตามเรื่อง", en: "Overdue → create a follow-up task",
    make: (doc) => ({ title: `${EV_DOCS[doc].th}เกินกำหนด → สร้างงานตาม`, title_en: `${EV_DOCS[doc].en} overdue → follow-up task`, when: [{ doc, kind: "overdue", days: 0, ...(EV_DOCS[doc].dueCols[0] ? { date_col: EV_DOCS[doc].dueCols[0] } : {}) }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "task", mode: "auto", title: "ตาม {เอกสาร} {เลขที่} (เกินกำหนด)", due_days: 1 }], limits: { once: true } }) },
  { id: "daily_remind", th: "ทุกเช้า 08:00 → แจ้งใบที่ยังค้าง", en: "Every morning 08:00 → remind open ones",
    make: (doc) => ({ title: `ทุกเช้า: เตือน${EV_DOCS[doc].th}ที่ยังไม่ปิด`, title_en: `Every morning: remind open ${EV_DOCS[doc].en.toLowerCase()}`, when: [], time: { kind: "daily", doc, at: "08:00" }, if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: EV_DOCS[doc].ownerCol ? ["owner"] : ["creator"] }, title: `${EV_DOCS[doc].th} {เลขที่} ยังไม่ปิด` }] }) },
  { id: "qt_expire", th: "ใบเสนอราคาเกินยืนราคา → แจ้งพนักงานขาย", en: "Quotation past validity → tell sales", docs: ["qt"],
    make: () => ({ title: "ใบเสนอราคาหมดยืนราคา → แจ้งพนักงานขาย", title_en: "Quotation expired → tell sales", when: [{ doc: "qt", kind: "overdue", days: 0, date_col: "valid_until" }], if: { join: "and", items: [{ type: "field", col: "status", op: "eq", value: "sent" }] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["creator"] }, title: "ใบเสนอราคา {เลขที่} เลยวันยืนราคาแล้ว" }], limits: { once: true } }) },
  { id: "mo_all_done", th: "ใบสั่งผลิตปิดครบทุกใบ → แจ้งฝ่ายขาย", en: "All production orders done → tell sales", docs: ["mo", "so"],
    make: () => ({ title: "ใบสั่งผลิตของใบสั่งขายปิดครบ → แจ้งฝ่ายขาย", title_en: "All production orders done → tell sales", when: [{ doc: "mo", kind: "status", to: "done" }], if: { join: "and", items: [{ type: "siblings", via: "so", status: "done" }] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["creator"] }, title: "ใบสั่งผลิตของใบสั่งขายปิดครบแล้ว ({เลขที่})" }] }) },
  { id: "dn_delivered", th: "ส่งของครบ → ใบขายเป็น “จัดส่งแล้ว” (รอยืนยัน)", en: "All delivered → invoice shipped (confirm)", docs: ["dn", "iv"],
    make: () => ({ title: "ใบส่งของส่งครบ → ใบขายจัดส่งแล้ว", title_en: "All delivery notes delivered → invoice shipped", when: [{ doc: "dn", kind: "status", to: "delivered" }], if: { join: "and", items: [{ type: "siblings", via: "iv", status: "delivered" }] },
      then: [{ id: nid(), type: "status", mode: "confirm", doc: "iv", status: "shipped" }] }) },
  { id: "iv_ready_dn", th: "ใบขายพร้อมจัดส่ง → เปิดใบส่งของร่าง", en: "Invoice ready to ship → draft delivery note", docs: ["iv"],
    make: () => ({ title: "ใบขายพร้อมจัดส่ง → เปิดใบส่งของร่าง", title_en: "Invoice ready → draft delivery note", when: [{ doc: "iv", kind: "status", to: "ready" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "draft", mode: "confirm", make: "dn" }], limits: { once: true } }) },
  { id: "mo_done_dn", th: "ใบสั่งผลิตเสร็จ → เปิดใบส่งของร่าง", en: "Production order done → draft delivery note", docs: ["mo"],
    make: () => ({ title: "ใบสั่งผลิตเสร็จ → เปิดใบส่งของร่าง", title_en: "Production order done → draft delivery note", when: [{ doc: "mo", kind: "status", to: "done" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "draft", mode: "confirm", make: "dn" }], limits: { once: true } }) },
  { id: "bn_paid", th: "ใบวางบิลชำระแล้ว → ใบขาย “ปิดแล้ว”", en: "Billing note paid → invoice completed", docs: ["bn", "iv"],
    make: () => ({ title: "ใบวางบิลชำระแล้ว → ปิดใบขาย", title_en: "Billing note paid → complete invoice", when: [{ doc: "bn", kind: "status", to: "paid" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "status", mode: "confirm", doc: "iv", status: "completed" }] }) },
  // งาน (Task) — เจ้าของเลือก 2026-12-14 (ตั้งค่า Workflow งาน ข้อ 3)
  { id: "task_review", th: "ส่งตรวจ → แจ้งคนตรวจ", en: "Sent for review → tell the reviewer", docs: ["task"],
    make: () => ({ title: "งานรอตรวจ → แจ้งคนตรวจ", title_en: "Task in review → tell the reviewer", when: [{ doc: "task", kind: "status", to: "need_review" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["reviewer"] }, title: "งาน {เลขที่} รอตรวจ" }] }) },
  { id: "task_revision", th: "ตีกลับแก้ → แจ้งคนทำ", en: "Sent back → tell the assignee", docs: ["task"],
    make: () => ({ title: "งานถูกตีกลับให้แก้ → แจ้งคนทำ", title_en: "Task sent back → tell the assignee", when: [{ doc: "task", kind: "status", to: "revision" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["owner"] }, title: "งาน {เลขที่} ถูกตีกลับให้แก้" }] }) },
  { id: "task_overdue_head", th: "เกินกำหนด → แจ้งหัวหน้า + คนทำ", en: "Overdue → tell the head and assignee", docs: ["task"],
    make: () => ({ title: "งานเกินกำหนด → แจ้งหัวหน้า + คนทำ", title_en: "Task overdue → tell the head and assignee", when: [{ doc: "task", kind: "overdue", days: 0, date_col: "due_date" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["head", "owner"] }, title: "งาน {เลขที่} เกินกำหนดแล้ว" }], limits: { once: true, work_hours: true } }) },
  // งานสินค้า (opt / opt_1 / opt_2) อนุมัติ = ปลดล็อกชุด ② ลงแพลตฟอร์ม ไม่ใช่จบงาน → กฎนี้ข้ามงานสินค้า (เจ้าของเลือก 2026-12-14 ข้อ 1 · lib/task-review-flow)
  { id: "task_approved_done", th: "อนุมัติแล้ว → ปิดงาน (งานทั่วไป ไม่รวมงานสินค้า · รอยืนยัน)", en: "Approved → mark done (general tasks, not product tasks · confirm)", docs: ["task"],
    make: () => ({ title: "งานทั่วไปอนุมัติแล้ว → ปิดงาน", title_en: "General task approved → mark done", when: [{ doc: "task", kind: "status", to: "approved" }],
      if: { join: "and", items: PRODUCT_TASK_TYPES.map((v) => ({ type: "field" as const, col: "task_type", op: "neq" as const, value: v })) },
      then: [{ id: nid(), type: "move", mode: "confirm", status: "done" }], limits: { once: true } }) },
  { id: "pt_review", th: "ส่งงาน (รออนุมัติ) → แจ้งคนขอ", en: "Submitted → tell the requester", docs: ["pt"],
    make: () => ({ title: "ตั๋ว Pattern รออนุมัติ → แจ้งคนขอ", title_en: "Pattern ticket waiting approval → tell the requester", when: [{ doc: "pt", kind: "status", to: "review" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["creator"] }, title: "ตั๋ว {เลขที่} ส่งงานแล้ว รออนุมัติ" }] }) },
  { id: "pt_fix", th: "ส่งกลับแก้ → แจ้งช่าง", en: "Sent back → tell the maker", docs: ["pt"],
    make: () => ({ title: "ตั๋ว Pattern ถูกส่งกลับแก้ → แจ้งช่าง", title_en: "Pattern ticket sent back → tell the maker", when: [{ doc: "pt", kind: "status", to: "fix" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["owner"] }, title: "ตั๋ว {เลขที่} ถูกส่งกลับให้แก้" }] }) },
  { id: "pt_overdue", th: "เกินกำหนด → แจ้งช่าง + คนขอ", en: "Overdue → tell the maker and requester", docs: ["pt"],
    make: () => ({ title: "ตั๋ว Pattern เกินกำหนด → แจ้งช่าง + คนขอ", title_en: "Pattern ticket overdue → tell the maker and requester", when: [{ doc: "pt", kind: "overdue", days: 0, date_col: "due_date" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["owner", "creator"] }, title: "ตั๋ว {เลขที่} เกินกำหนดแล้ว" }], limits: { once: true, work_hours: true } }) },
  { id: "post_ready", th: "พร้อมโพสต์ → แจ้งผู้รับผิดชอบ", en: "Ready → tell the assignee", docs: ["post"],
    make: () => ({ title: "โพสต์พร้อมลง → แจ้งผู้รับผิดชอบ", title_en: "Post ready → tell the assignee", when: [{ doc: "post", kind: "status", to: "ready" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["owner"] }, title: "โพสต์ {เลขที่} พร้อมลงแล้ว" }] }) },
  { id: "post_overdue", th: "เลยวันลงแต่ยังไม่โพสต์ → แจ้งผู้รับผิดชอบ + คนสร้าง", en: "Past post date, not posted → tell the assignee and creator", docs: ["post"],
    make: () => ({ title: "โพสต์เลยวันลง → แจ้งผู้รับผิดชอบ", title_en: "Post past its date → tell the assignee", when: [{ doc: "post", kind: "overdue", days: 0, date_col: "scheduled_at" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "notify", mode: "auto", channels: ["app"], users: [], who: { rels: ["owner", "creator"] }, title: "โพสต์ {เลขที่} เลยวันลงแล้วยังไม่ได้โพสต์" }], limits: { once: true, work_hours: true } }) },
  { id: "so_task", th: "ใบสั่งขายยืนยัน → สร้างงานเตรียมผลิต", en: "Sales order confirmed → prep task", docs: ["so"],
    make: () => ({ title: "ใบสั่งขายยืนยัน → สร้างงานเตรียมผลิต", title_en: "Sales order confirmed → prep task", when: [{ doc: "so", kind: "status", to: "confirmed" }], if: { join: "and", items: [] },
      then: [{ id: nid(), type: "task", mode: "auto", title: "เตรียมผลิต {เลขที่}", due_days: 1 }], limits: { once: true } }) },
];
/** แบบสำเร็จที่ใช้กับเอกสารนี้ได้ (เฉพาะที่ผ่าน chainProblems) */
export const templatesFor = (doc: EvDoc): ChainTemplate[] => CHAIN_TEMPLATES.filter((x) => (!x.docs || x.docs.includes(doc)) && (x.id !== "overdue_task" || EV_DOCS[doc].dueCols.length > 0));

/** ลิงก์ไปหน้าตั้งค่าอัตโนมัติ (เบา — หน้าที่แค่ต้องการลิงก์ไม่ต้องโหลดป๊อปกฎ) */
export const automationHref = (doc?: EvDoc, rule?: string) => {
  const q = [doc ? `doc=${doc}` : "", rule && rule !== "new" ? `rule=${rule}` : ""].filter(Boolean).join("&");
  return `/master/automation${q ? `?${q}` : ""}`;
};
