/**
 * หน้าเล็ก "งานของฉัน" ในไลน์ (LIFF /a?me=tasks) — กติกากลาง (pure · ใช้ได้ทั้งหน้าเว็บ/เซิร์ฟเวอร์/เทสต์)
 * เจ้าของเลือก 2026-11-30: แบบ A + ข้อ 1 (ปุ่มเมนูล่าง) · 2 (ลิงก์แจ้งเตือนกลุ่ม) · 3 (ตีกลับพิมพ์เหตุผล + แนบรูป) · 4 (รับงาน/ติ๊กงานย่อย/ส่งตรวจ)
 *   - ล็อกอินด้วยไลน์ (id_token ทุกครั้ง) → บัญชี ERP ที่ผูกไลน์ → สิทธิ์เท่าบัญชีนั้น (lib/line-task-view-server)
 *   - ปุ่มเปลี่ยนสถานะ = เฉพาะเส้นทางที่ระบบอนุญาต (erp_creative_status_transitions) + สิทธิ์ของคนนั้น
 *   - ทำแล้วย้อนกลับได้ใน 10 นาที · ทุกอย่างลงประวัติ (ตัวแก้กลางเดียวกับหน้าเว็บ)
 * เจ้าของเลือก 2026-12-01 (ถามงานในกลุ่มไลน์): แบบ A การ์ดสั้น + ข้อ 1 แท็บ "ทั้งทีม" · 2 ตอบเฉพาะคำถามเรื่องงาน · 3 เฉพาะกลุ่มงาน Creative
 *   - คนในกลุ่มพิมพ์ "เหลืองานอะไรบ้าง" → บอทตอบการ์ดยอดรวม (ไม่มีชื่อ/รายละเอียดงาน) + ลิงก์หน้าเล็กแท็บทั้งทีม (lib/line-task-group-server)
 */
import { liffId } from "@/lib/liff-client";

export const LINE_TASK_PAGE = "tasks";
/** ย้อนการเปลี่ยนสถานะได้ภายในกี่นาที */
export const LINE_TASK_UNDO_MIN = 10;
/** ตีกลับ: แนบรูปได้สูงสุด */
export const LINE_TASK_MAX_PHOTOS = 4;

/** ลิงก์เปิดหน้าเล็ก (ผ่าน LIFF = รู้ตัวตนทันที ไม่ต้องล็อกอิน) · taskId = เปิดที่งานนั้นเลย · tab = แท็บที่เปิดก่อน */
export function taskLiffLink(taskId?: string | null, tab?: LineTaskTab): string {
  const q = new URLSearchParams({ me: LINE_TASK_PAGE });
  if (taskId) q.set("task", taskId);
  if (tab) q.set("tab", tab);
  return `https://liff.line.me/${liffId()}?${q.toString()}`;
}

export type LineTaskGate = "not_linked" | "wait_hr" | "no_perm" | "blocked";
export const LINE_TASK_GATE_TEXT: Record<LineTaskGate, { title: string; body: string }> = {
  not_linked: { title: "ยังไม่ได้ผูกไลน์กับบัญชี ERP", body: "เข้า ERP บนเว็บ → เมนูโปรไฟล์ → ผูก LINE (ครั้งเดียว) แล้วเปิดลิงก์นี้ใหม่" },
  wait_hr: { title: "รอฝ่ายบุคคลยืนยันตัวตน", body: "ผูกไลน์ด้วยรหัสพนักงานแล้ว แต่ HR ยังไม่ยืนยัน — ติดต่อ HR หรือผูกเองที่เมนูโปรไฟล์ในเว็บ ERP" },
  no_perm: { title: "บัญชีนี้ยังดูงานไม่ได้", body: "ต้องมีสิทธิ์ \"ดูงาน\" ใน ERP — ขอสิทธิ์จากผู้ดูแล" },
  blocked: { title: "บัญชีถูกระงับ", body: "ติดต่อผู้ดูแลระบบ" },
};

/* ─────────── รายการ ─────────── */

export type LineTaskTab = "team" | "review" | "mine" | "overdue";
export const LINE_TASK_TABS: { key: LineTaskTab; label: string }[] = [
  { key: "team", label: "ทั้งทีม" },
  { key: "review", label: "รอฉันตรวจ" },
  { key: "mine", label: "ฉันทำอยู่" },
  { key: "overdue", label: "เกินกำหนด" },
];

export type LineTaskItem = {
  id: string; task_no: string | null; title: string; status: string; status_label: string;
  due_date: string | null; task_type: string | null; cover_key: string | null; checks: number | null;
  group: "review" | "revision" | "assigned" | "team";
  /** ผู้รับผิดชอบ (แท็บทั้งทีม) */
  assignees?: string[];
};

export const isLineTaskTab = (v: unknown): v is LineTaskTab => LINE_TASK_TABS.some((t) => t.key === v);

/* ─────────── ถามในกลุ่มไลน์ ─────────── */

/** คำถามเรื่องงานที่บอทตอบในกลุ่ม (ข้อ 2: ตอบเฉพาะคำถามนี้ แชตอื่นในกลุ่มบอทเงียบ) — ข้อความสั้น ไม่เกิน 30 ตัวอักษร */
const GROUP_ASK = /(เหลืองาน|งานเหลือ|งานที่เหลือ|งานค้าง|ค้างงาน|งานที่ค้าง|งานยังไม่เสร็จ)/;
export function isTaskGroupAsk(text: unknown): boolean {
  if (typeof text !== "string") return false;
  const t = text.replace(/@\S+/g, "").replace(/[\s?？!.ๆ]+/g, "");
  return !!t && t.length <= 30 && GROUP_ASK.test(t);
}

export type TeamTaskCounts = { total: number; overdue: number; review: number; unassigned: number };

/** การ์ดตอบในกลุ่ม (แบบ A) — ยอดรวมของทีมเท่านั้น ไม่มีชื่องาน/ชื่อคน · ปุ่มเดียวเปิดหน้าเล็กแท็บทั้งทีม */
export function teamTaskCard(c: TeamTaskCounts, link: string): Record<string, unknown> {
  const chip = (text: string, bg: string, color: string) => ({
    type: "box", layout: "vertical", backgroundColor: bg, cornerRadius: "6px", paddingAll: "4px", paddingStart: "8px", paddingEnd: "8px", flex: 0,
    contents: [{ type: "text", text, size: "xs", color }],
  });
  const chips = [chip(`ทั้งหมด ${c.total}`, "#F1F5F9", "#334155")];
  if (c.overdue) chips.push(chip(`เกินกำหนด ${c.overdue}`, "#FFE4E6", "#BE123C"));
  if (c.review) chips.push(chip(`รอตรวจ ${c.review}`, "#FEF3C7", "#B45309"));
  if (c.unassigned) chips.push(chip(`ยังไม่มีคนรับ ${c.unassigned}`, "#E0E7FF", "#4338CA"));
  return {
    type: "flex",
    altText: c.total ? `งานที่ยังไม่เสร็จของทีม ${c.total} งาน — แตะดูรายการ` : "ตอนนี้ไม่มีงานค้างของทีม",
    contents: {
      type: "bubble", size: "kilo",
      body: {
        type: "box", layout: "vertical", spacing: "md",
        contents: [
          { type: "text", text: c.total ? "งานที่ยังไม่เสร็จของทีม" : "ตอนนี้ไม่มีงานค้างของทีม", weight: "bold", size: "md", wrap: true },
          ...(c.total ? [{ type: "box", layout: "horizontal", spacing: "sm", contents: chips.slice(0, 3) }] : []),
          ...(chips.length > 3 ? [{ type: "box", layout: "horizontal", spacing: "sm", contents: chips.slice(3) }] : []),
          { type: "text", text: "กดแล้วเห็นตามสิทธิ์ของคนที่กด", size: "xxs", color: "#94A3B8", wrap: true },
        ],
      },
      footer: {
        type: "box", layout: "vertical",
        contents: [{ type: "button", style: "link", height: "sm", action: { type: "uri", label: "ดูรายการงาน (มีรูป)", uri: link } }],
      },
    },
  };
}

/* ─────────── ปุ่มเปลี่ยนสถานะ ─────────── */

export type TaskTransition = { from_key: string; to_key: string; label: string; kind: string; sort_order?: number };
export type TaskAction = { to: string; label: string; kind: string; needReason: boolean; tone: "success" | "danger" | "neutral" | "primary" };
const REVIEW = new Set(["approve", "reject", "revise"]);

/**
 * ปุ่มที่คนนี้กดได้จากสถานะปัจจุบัน — ตามเส้นทางในระบบ · การตัดสิน (อนุมัติ/ตีกลับ) ต้องมี tasks.approve · อื่น ๆ ต้องมี tasks.edit
 * งานที่มีงานย่อย: สถานะมาจากงานย่อย → ไม่โชว์ปุ่มตัดสินระดับงาน (ตัดสินที่งานย่อยแทน · เหมือนลิ้นชักงานบนเว็บ)
 */
export function taskActionsFor(transitions: TaskTransition[], from: string, perms: { edit: boolean; approve: boolean }, hasSubtasks: boolean, labelOf: (k: string) => string): TaskAction[] {
  return transitions
    .filter((t) => t.from_key === from && t.kind !== "block")
    .filter((t) => (REVIEW.has(t.kind) ? perms.approve && !hasSubtasks : perms.edit))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((t) => ({
      to: t.to_key,
      label: t.kind === "approve" ? "อนุมัติ" : t.kind === "revise" ? "ตีกลับให้แก้" : t.kind === "reject" ? "ไม่ผ่าน" : (t.label?.trim() || labelOf(t.to_key)),
      kind: t.kind,
      needReason: t.kind === "revise" || t.kind === "reject",
      tone: t.kind === "approve" ? "success" : (t.kind === "revise" || t.kind === "reject" || t.to_key === "cancelled") ? "danger" : t.to_key === "need_review" ? "primary" : "neutral",
    }));
}

/* ─────────── งานย่อย ─────────── */

export const SUBTASK_STATUS_TEXT: Record<string, string> = {
  todo: "ยังไม่เริ่ม", in_progress: "กำลังทำ", submitted: "ส่งตรวจแล้ว", revision_requested: "ต้องแก้",
  approved: "อนุมัติแล้ว", canceled: "ยกเลิก", posted: "โพสต์แล้ว", done: "เสร็จ",
};
export type SubtaskAction = { to: string; label: string; needReason: boolean; tone: TaskAction["tone"] };

/** ปุ่มงานย่อย (ข้อ 4) — คนทำ: เริ่ม/ส่งตรวจ · คนตรวจ: อนุมัติ/ขอแก้ · ตัวแก้กลางเช็กสิทธิ์ซ้ำอีกชั้นเสมอ */
export function subtaskActionsFor(status: string, who: { worker: boolean; reviewer: boolean }): SubtaskAction[] {
  const out: SubtaskAction[] = [];
  if (who.worker || !who.reviewer) {
    if (status === "todo" || status === "revision_requested") out.push({ to: "in_progress", label: "เริ่มทำ", needReason: false, tone: "neutral" });
    if (status === "todo" || status === "in_progress" || status === "revision_requested") out.push({ to: "submitted", label: "ส่งตรวจ", needReason: false, tone: "primary" });
  }
  if (who.reviewer && status === "submitted") {
    out.push({ to: "approved", label: "อนุมัติ", needReason: false, tone: "success" });
    out.push({ to: "revision_requested", label: "ขอแก้", needReason: true, tone: "danger" });
  }
  return out;
}

/** ข้อความเหตุผลตีกลับ — ตัดยาว · บังคับมีเมื่อปุ่มต้องการ */
export function cleanReason(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 500) : "";
}
