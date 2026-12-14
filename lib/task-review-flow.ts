/**
 * 📤 ส่งงาน → อนุมัติ / ขอแก้ (ความพร้อม 2 ชุด) — ส่วนคิดล้วน (หน้าเว็บ / เซิร์ฟเวอร์ / เทสต์ ใช้ร่วม)
 *   เจ้าของเลือก 2026-12-14 (ข้อเสนอ 1-11):
 *     ชุด ① รายละเอียด = ความพร้อมเดิม (รูป ราคา ชื่อสี รายละเอียด …) → ครบแล้วพนักงานกด "ส่งงาน" = เข้าขั้น "รอตรวจ" เดิม
 *     ส่งการ์ดเข้า Discord มีปุ่ม อนุมัติ / ขอแก้ (กล่องพิมพ์เหตุผล) / เปิดในระบบ — ใช้บอทเดิม (app/api/discord/interactions)
 *     อนุมัติ → สถานะ "อนุมัติแล้ว" = ปลดล็อกชุด ② ลงแพลตฟอร์ม · ขอแก้ → "ต้องแก้" + เหตุผล → แก้แล้วกดส่งงานใหม่
 *     คนอนุมัติ = ผู้ตรวจ/ผู้อนุมัติที่ตั้งในงาน · ไม่ได้ตั้ง = คนที่มีสิทธิ์อนุมัติงาน (หัวหน้า) · อนุมัติงานตัวเองไม่ได้
 *     ไม่มีใครตอบเกิน N ชม. (ตั้งได้ · เริ่ม 24) → เตือนซ้ำใน Discord 1 ครั้ง + ป้ายบนการ์ด · ไม่อนุมัติให้เอง
 *     เลิกย้ายไปรอตรวจเองอัตโนมัติ (auto_move=false) — ให้คนกดส่งงานเอง กันส่งซ้ำ 2 ทาง
 *   ค่าตั้ง = ui_config TASK_REVIEW_FLOW_KEY (หน้าตั้งค่าเส้นทางงานจะมาเพิ่มช่องตั้งทีหลัง)
 */

export const TASK_REVIEW_FLOW_KEY = "task_review_flow";
export type ReviewChannel = "discord" | "app";
export type TaskReviewFlow = {
  /** ส่งตรวจไปทางไหน: discord = การ์ดมีปุ่มใน Discord (+ แจ้งในระบบตามเดิม) · app = ในระบบอย่างเดียว */
  channel: ReviewChannel;
  /** รอนานเกินกี่ชั่วโมงแล้วเตือนซ้ำ (0 = ไม่เตือน) */
  remind_hours: number;
  /** ความพร้อมครบแล้วย้ายไปรอตรวจเอง (แบบเดิม) — ค่าเริ่ม false = ให้กดส่งงานเอง */
  auto_move: boolean;
};
export const DEFAULT_REVIEW_FLOW: TaskReviewFlow = { channel: "discord", remind_hours: 24, auto_move: false };
export const REVIEW_CHANNELS: { key: ReviewChannel; label: string; label_en: string }[] = [
  { key: "discord", label: "Discord (กดอนุมัติ/ขอแก้ในการ์ด)", label_en: "Discord (approve / request changes in the card)" },
  { key: "app", label: "ในระบบอย่างเดียว", label_en: "In the ERP only" },
];

export function cleanReviewFlow(v: unknown): TaskReviewFlow {
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const h = Number(o.remind_hours);
  return {
    channel: o.channel === "app" ? "app" : "discord",
    remind_hours: Number.isFinite(h) && h >= 0 && h <= 24 * 14 ? Math.round(h) : DEFAULT_REVIEW_FLOW.remind_hours,
    auto_move: o.auto_move === true,
  };
}

/** สถานะที่ถือว่า "ชุด ① รายละเอียด อนุมัติแล้ว" → ปลดล็อกชุด ② ลงแพลตฟอร์ม */
export const DETAILS_APPROVED_STATUSES = ["approved", "scheduled", "published", "done"] as const;
export const detailsApproved = (status: string | null | undefined) => (DETAILS_APPROVED_STATUSES as readonly string[]).includes(String(status ?? ""));
/** สถานะที่ต้องรอผู้ตรวจ */
export const REVIEW_STATUS = "need_review";

/** กด "ส่งงาน" ได้จากสถานะไหน + เดินผ่านสถานะอะไรบ้าง (ตามเส้นทางเดิมในฐานข้อมูล: ต้องผ่าน "กำลังทำ" ก่อนส่งตรวจ) */
export function submitPath(status: string | null | undefined): string[] | null {
  switch (status) {
    case "in_progress": return [REVIEW_STATUS];
    case "backlog": case "ready": case "revision": case "blocked": return ["in_progress", REVIEW_STATUS];
    default: return null;
  }
}

/** ใครกดอนุมัติ/ขอแก้ได้ (ข้อเสนอ 8) */
export function canReviewTask(input: {
  me: string; hasApprovePerm: boolean; isAdmin?: boolean;
  reviewerIds: (string | null | undefined)[]; assigneeIds: (string | null | undefined)[];
}): { ok: true } | { ok: false; reason: "no_perm" | "own_work" | "not_reviewer" } {
  const reviewers = [...new Set(input.reviewerIds.filter(Boolean) as string[])];
  const assignees = new Set(input.assigneeIds.filter(Boolean) as string[]);
  if (!input.hasApprovePerm && !input.isAdmin) return { ok: false, reason: "no_perm" };
  // อนุมัติงานตัวเองไม่ได้ (คนที่เป็นผู้รับผิดชอบงานนี้)
  if (assignees.has(input.me)) return { ok: false, reason: "own_work" };
  if (reviewers.length && !reviewers.includes(input.me) && !input.isAdmin) return { ok: false, reason: "not_reviewer" };
  return { ok: true };
}
export const REVIEW_DENY_TEXT: Record<"no_perm" | "own_work" | "not_reviewer", string> = {
  no_perm: "บัญชี ERP ของคุณไม่มีสิทธิ์อนุมัติงาน (tasks.approve) — ติดต่อแอดมิน",
  own_work: "อนุมัติงานของตัวเองไม่ได้ — ให้ผู้ตรวจหรือหัวหน้ากด",
  not_reviewer: "งานนี้ตั้งผู้ตรวจไว้แล้ว — ให้ผู้ตรวจที่ตั้งไว้เป็นคนกด",
};

/** รออนุมัติเกินเวลาไหม (ไว้เตือนซ้ำ + ป้ายบนการ์ด) */
export function reviewOverdue(enteredAt: string | null | undefined, hours: number, now = Date.now()): boolean {
  if (!enteredAt || hours <= 0) return false;
  const t = Date.parse(enteredAt);
  return Number.isFinite(t) && now - t >= hours * 3600_000;
}

/** ปุ่มในการ์ด Discord: "trv:a:<taskId>" อนุมัติ · "trv:r:<taskId>" ขอแก้ (เด้งกล่องพิมพ์) · "trv:m:<taskId>" ส่งกล่องพิมพ์ */
export type ReviewAct = "a" | "r" | "m";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const reviewCustomId = (act: ReviewAct, taskId: string) => `trv:${act}:${taskId}`;
export function parseReviewCustomId(cid: string): { act: ReviewAct; taskId: string } | null {
  const m = /^trv:([arm]):(.+)$/.exec(cid || "");
  if (!m || !UUID.test(m[2])) return null;
  return { act: m[1] as ReviewAct, taskId: m[2] };
}
