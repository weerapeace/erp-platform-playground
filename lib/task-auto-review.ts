/**
 * 🤖 กฎ "ความพร้อม 8/8 → ย้ายไปรอตรวจ" — ส่วนคิดล้วน (ใช้ได้ทั้งหน้าเว็บและ server · ไม่แตะฐานข้อมูล)
 *   เจ้าของสั่ง 2026-12-06 (สเปก 4-wip-board-redesign-and-auto-rule.md ข้อ 1)
 *   ตัวทำงานจริง = lib/task-auto-review-server · สวิตช์ = ui_config "task_auto_review" (หน้า /tasks/settings แท็บความพร้อมสินค้า)
 *   ความพร้อม = ตัวนับกลาง lib/task-readiness (ข้อเดียวกับการ์ดงาน ไม่นับข้อ "ลงครบทุก Platform")
 */
export const AUTO_REVIEW_KEY = "task_auto_review";
export type AutoReviewSettings = { enabled: boolean };
export const DEFAULT_AUTO_REVIEW: AutoReviewSettings = { enabled: true };

export function cleanAutoReviewSettings(v: unknown): AutoReviewSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { enabled: o.enabled !== false };
}

/** สถานะที่กฎย้ายได้ (ก่อนส่งตรวจ) · ไปข้างหน้าอย่างเดียว */
export const AUTO_REVIEW_FROM = ["backlog", "ready", "in_progress", "details_done", "listing_done"] as const;
export const AUTO_REVIEW_TO = "need_review";
/** สถานะที่ต้องโชว์ป้ายเตือนถ้าความพร้อมตก (ไม่ย้ายกลับเอง) */
export const AUTO_REVIEW_WATCH = AUTO_REVIEW_TO;

export type AutoReviewDecision =
  | { action: "none"; reason: "off" | "no_product" | "not_ready" | "wrong_status" | "already_moved" }
  | { action: "move"; force: boolean };

/**
 * ตัดสินว่าจะย้ายไหม
 *  readiness = null → งานยังไม่ผูกสินค้า (ไม่เคยแตะ)
 *  autoMovedAt ไม่ว่าง = เคยย้ายอัตโนมัติไปแล้วในช่วงที่ความพร้อมครบต่อเนื่อง → ไม่ย้ายซ้ำ (คนย้ายกลับ = ตั้งใจ)
 *  รอคิว/พร้อมทำ → ไม่มีเส้นทางตรงไปรอตรวจ → ย้ายแบบข้ามขั้นในนามระบบ (force)
 */
export function decideAutoReview(input: {
  enabled: boolean; status: string; readiness: { done: number; total: number } | null; autoMovedAt: string | null;
}): AutoReviewDecision {
  if (!input.enabled) return { action: "none", reason: "off" };
  if (!input.readiness || input.readiness.total <= 0) return { action: "none", reason: "no_product" };
  if (input.readiness.done < input.readiness.total) return { action: "none", reason: "not_ready" };
  if (!(AUTO_REVIEW_FROM as readonly string[]).includes(input.status)) return { action: "none", reason: "wrong_status" };
  if (input.autoMovedAt) return { action: "none", reason: "already_moved" };
  return { action: "move", force: !["in_progress", "details_done", "listing_done"].includes(input.status) };
}

/** ป้ายบนการ์ด: พร้อมส่งตรวจ (ยังไม่ย้าย เช่น ปิดกฎไว้) / ความพร้อมตกหลังเข้ารอตรวจ */
export function autoReviewBadge(t: { status: string; readiness_core_ok?: boolean | null }): "ready" | "dropped" | null {
  // รายละเอียดครบ = ร้านยังไม่ครบ → ยังไม่พร้อมส่ง (สถานะบอกอยู่แล้ว ไม่ต้องมีป้าย)
  if (t.readiness_core_ok === true && t.status !== "details_done" && (AUTO_REVIEW_FROM as readonly string[]).includes(t.status)) return "ready";
  if (t.readiness_core_ok === false && t.status === AUTO_REVIEW_WATCH) return "dropped";
  return null;
}

export const AUTO_REVIEW_NOTE = "ย้ายอัตโนมัติ: ความพร้อม 8/8";
