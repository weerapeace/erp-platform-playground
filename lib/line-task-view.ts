/**
 * หน้าเล็ก "งานของฉัน" ในไลน์ (LIFF /a?me=tasks) — กติกากลาง (pure · ใช้ได้ทั้งหน้าเว็บ/เซิร์ฟเวอร์/เทสต์)
 * เจ้าของเลือก 2026-11-30: แบบ A + ข้อ 1 (ปุ่มเมนูล่าง) · 2 (ลิงก์แจ้งเตือนกลุ่ม) · 3 (ตีกลับพิมพ์เหตุผล + แนบรูป) · 4 (รับงาน/ติ๊กงานย่อย/ส่งตรวจ)
 *   - ล็อกอินด้วยไลน์ (id_token ทุกครั้ง) → บัญชี ERP ที่ผูกไลน์ → สิทธิ์เท่าบัญชีนั้น (lib/line-task-view-server)
 *   - ปุ่มเปลี่ยนสถานะ = เฉพาะเส้นทางที่ระบบอนุญาต (erp_creative_status_transitions) + สิทธิ์ของคนนั้น
 *   - ทำแล้วย้อนกลับได้ใน 10 นาที · ทุกอย่างลงประวัติ (ตัวแก้กลางเดียวกับหน้าเว็บ)
 */
import { liffId } from "@/lib/liff-client";

export const LINE_TASK_PAGE = "tasks";
/** ย้อนการเปลี่ยนสถานะได้ภายในกี่นาที */
export const LINE_TASK_UNDO_MIN = 10;
/** ตีกลับ: แนบรูปได้สูงสุด */
export const LINE_TASK_MAX_PHOTOS = 4;

/** ลิงก์เปิดหน้าเล็ก (ผ่าน LIFF = รู้ตัวตนทันที ไม่ต้องล็อกอิน) · taskId = เปิดที่งานนั้นเลย */
export function taskLiffLink(taskId?: string | null): string {
  const q = new URLSearchParams({ me: LINE_TASK_PAGE });
  if (taskId) q.set("task", taskId);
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

export type LineTaskTab = "review" | "mine" | "overdue";
export const LINE_TASK_TABS: { key: LineTaskTab; label: string }[] = [
  { key: "review", label: "รอฉันตรวจ" },
  { key: "mine", label: "ฉันทำอยู่" },
  { key: "overdue", label: "เกินกำหนด" },
];

export type LineTaskItem = {
  id: string; task_no: string | null; title: string; status: string; status_label: string;
  due_date: string | null; task_type: string | null; cover_key: string | null; checks: number | null;
  group: "review" | "revision" | "assigned";
};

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
