/**
 * 📤 ส่งงาน → อนุมัติ / ขอแก้ (ความพร้อม 2 ชุด) — ส่วนคิดล้วน (หน้าเว็บ / เซิร์ฟเวอร์ / เทสต์ ใช้ร่วม)
 *   เจ้าของเลือก 2026-12-14 (ข้อเสนอ 1-11):
 *     ชุด ① รายละเอียด = ความพร้อมเดิม (รูป ราคา ชื่อสี รายละเอียด …) → ครบแล้วพนักงานกด "ส่งงาน" = เข้าขั้น "รอตรวจ" เดิม
 *     ส่งการ์ดเข้า Discord มีปุ่ม อนุมัติ / ขอแก้ (กล่องพิมพ์เหตุผล) / เปิดในระบบ — ใช้บอทเดิม (app/api/discord/interactions)
 *     อนุมัติ → สถานะ "อนุมัติแล้ว" = ปลดล็อกชุด ② ลงแพลตฟอร์ม · ขอแก้ → "ต้องแก้" + เหตุผล → แก้แล้วกดส่งงานใหม่
 *     คนอนุมัติ = ผู้ตรวจ/ผู้อนุมัติที่ตั้งในงาน · ไม่ได้ตั้ง = คนที่มีสิทธิ์อนุมัติงาน (หัวหน้า) · อนุมัติงานตัวเองไม่ได้
 *     ไม่มีใครตอบเกิน N ชม. (ตั้งได้ · เริ่ม 24) → เตือนซ้ำใน Discord 1 ครั้ง + ป้ายบนการ์ด · ไม่อนุมัติให้เอง
 *     เลิกย้ายไปรอตรวจเองอัตโนมัติ (auto_move=false) — ให้คนกดส่งงานเอง กันส่งซ้ำ 2 ทาง
 *   ⚠️ เปลี่ยนลำดับ 2026-12-14 (เจ้าของเลือกแบบ A + ข้อ 1-5): ลงร้านครบก่อนค่อยส่งตรวจ — หัวหน้าตรวจทีเดียวทั้ง 2 ชุด
 *     ① ครบ แต่ ② ยังไม่ครบ = ยังอยู่ "กำลังทำ" + ป้าย "รอลงสินค้า / Waiting for listing" (waitingListing) · ชุด ② ไม่ล็อกรออนุมัติแล้ว
 *     เข้า "รอตรวจ" ได้เมื่อร้านครบ (ร้านที่ "ข้าม" = ครบ) — ด่านฝั่งเซิร์ฟเวอร์ lib/creative-task-update-server (ทุกทาง: เว็บ/LINE/Claude/ย้ายเอง)
 *   ค่าตั้ง = ui_config TASK_REVIEW_FLOW_KEY · หน้าตั้ง = ป๊อป "ตั้งค่า Workflow" (/tasks) กดกล่อง "รอตรวจ" (components/task-workflow/review-flow-card) · API /api/creative-tasks/review-flow
 *     by_type = ค่าเฉพาะประเภทงาน ทับค่าหลัก (reviewFlowFor)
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
  /** ค่าเฉพาะประเภทงาน (key ประเภทงาน → ค่าที่ทับค่าหลัก) — เจ้าของเลือก 2026-12-14 ข้อ 4 · ไม่มี = ใช้ค่าหลัก */
  by_type?: Record<string, ReviewFlowOverride>;
};
export type ReviewFlowOverride = Partial<Pick<TaskReviewFlow, "channel" | "remind_hours" | "auto_move">>;
export const DEFAULT_REVIEW_FLOW: TaskReviewFlow = { channel: "discord", remind_hours: 24, auto_move: false };
export const REVIEW_CHANNELS: { key: ReviewChannel; label: string; label_en: string }[] = [
  { key: "discord", label: "Discord (กดอนุมัติ/ขอแก้ในการ์ด)", label_en: "Discord (approve / request changes in the card)" },
  { key: "app", label: "ในระบบอย่างเดียว", label_en: "In the ERP only" },
];

const okHours = (h: number) => Number.isFinite(h) && h >= 0 && h <= 24 * 14;
export function cleanReviewFlow(v: unknown): TaskReviewFlow {
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const h = Number(o.remind_hours);
  const out: TaskReviewFlow = {
    channel: o.channel === "app" ? "app" : "discord",
    remind_hours: okHours(h) ? Math.round(h) : DEFAULT_REVIEW_FLOW.remind_hours,
    auto_move: o.auto_move === true,
  };
  const bt = o.by_type && typeof o.by_type === "object" && !Array.isArray(o.by_type) ? o.by_type as Record<string, unknown> : null;
  if (bt) {
    const by: Record<string, ReviewFlowOverride> = {};
    for (const [k, raw] of Object.entries(bt).slice(0, 100)) {
      if (!/^[a-z0-9_\-]{1,60}$/i.test(k) || !raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>, ov: ReviewFlowOverride = {};
      if (r.channel === "app" || r.channel === "discord") ov.channel = r.channel;
      if (r.remind_hours != null && okHours(Number(r.remind_hours))) ov.remind_hours = Math.round(Number(r.remind_hours));
      if (typeof r.auto_move === "boolean") ov.auto_move = r.auto_move;
      if (Object.keys(ov).length) by[k] = ov;
    }
    if (Object.keys(by).length) out.by_type = by;
  }
  return out;
}
/** ค่าที่ใช้จริงของงานประเภทนี้ (ค่าหลัก + ค่าเฉพาะประเภท) */
export function reviewFlowFor(flow: TaskReviewFlow, taskType: string | null | undefined): Omit<TaskReviewFlow, "by_type"> {
  const ov = taskType ? flow.by_type?.[taskType] : undefined;
  return { channel: ov?.channel ?? flow.channel, remind_hours: ov?.remind_hours ?? flow.remind_hours, auto_move: ov?.auto_move ?? flow.auto_move };
}
/** มีประเภทไหนส่ง Discord / ย้ายเองบ้างไหม (ไว้ข้ามงานทั้งก้อนเร็ว ๆ) */
export const anyReviewFlow = (flow: TaskReviewFlow, pick: (f: Omit<TaskReviewFlow, "by_type">) => boolean) =>
  pick(flow) || Object.keys(flow.by_type ?? {}).some((k) => pick(reviewFlowFor(flow, k)));

/** สถานะที่ถือว่า "ชุด ① รายละเอียด อนุมัติแล้ว" → ปลดล็อกชุด ② ลงแพลตฟอร์ม */
export const DETAILS_APPROVED_STATUSES = ["approved", "scheduled", "published", "done"] as const;
export const detailsApproved = (status: string | null | undefined) => (DETAILS_APPROVED_STATUSES as readonly string[]).includes(String(status ?? ""));
/** สถานะที่ต้องรอผู้ตรวจ */
export const REVIEW_STATUS = "need_review";

/** กด "ส่งงาน" ได้จากสถานะไหน + เดินผ่านสถานะอะไรบ้าง (ตามเส้นทางเดิมในฐานข้อมูล: ต้องผ่าน "กำลังทำ" ก่อนส่งตรวจ) */
export function submitPath(status: string | null | undefined): string[] | null {
  switch (status) {
    case "in_progress": case "details_done": case "listing_done": return [REVIEW_STATUS];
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

// ── 🏬 รอลงสินค้า (เจ้าของเลือก 2026-12-14 แบบ A) ──
/** สถานะก่อนส่งตรวจ ("กำลังดำเนินการ" บนบอร์ด) — ป้ายรอลงสินค้าขึ้นเฉพาะสถานะเหล่านี้ */
export const PRE_REVIEW_STATUSES = ["backlog", "ready", "in_progress", "details_done", "listing_done", "revision", "blocked"] as const;
export const WAIT_LISTING_LABEL = { th: "รอลงสินค้า", en: "Waiting for listing" } as const;
type ListingFacts = { status: string; readiness_done?: number | null; readiness_total?: number | null; listing_done?: number | null; listing_total?: number | null };
/** ① รายละเอียดครบ แต่ ② ลงร้านยังไม่ครบ → { done, total } · ไม่ใช่ = null */
export function waitingListing(t: ListingFacts): { done: number; total: number } | null {
  if (!(PRE_REVIEW_STATUSES as readonly string[]).includes(t.status)) return null;
  const rt = Number(t.readiness_total ?? 0), rd = Number(t.readiness_done ?? 0);
  const lt = Number(t.listing_total ?? 0), ld = Number(t.listing_done ?? 0);
  if (!(rt > 0 && rd >= rt) || !(lt > 0) || ld >= lt) return null;
  return { done: Math.max(0, ld), total: lt };
}
/** ข้อความตอนกันส่งตรวจ (ร้านที่ยังขาด) */
export function listingGateText(missing: string[]): { th: string; en: string } {
  const list = missing.join(", ");
  return { th: `ยังลงร้านไม่ครบ: ${list} — ลงให้ครบ หรือกด "ไม่ต้องอัปเดต" ที่ป้ายร้านก่อนส่งงาน`, en: `Not listed yet: ${list} — finish listing, or mark the shop as not needing an update, before submitting` };
}

// ── 🪜 สถานะย่อยในช่วง "กำลังดำเนินการ" (เจ้าของเลือก 2026-12-16 แบบ A + ข้อ 1-4) ──
//   กำลังทำ → รายละเอียดครบ (ชุด ① ครบ) → ลงร้านครบ (ชุด ② ครบ · ร้านที่ "ข้าม" = ครบ) → คนกด "ส่งงาน" → รอตรวจ
//   ระบบขยับให้เองทั้งไปและกลับ (ข้อ 1-2) · ตัวทำงาน = lib/task-progress-stage-server · ป้าย "รอลงสินค้า" แยกเลิกใช้บนการ์ด/หัวงาน (ข้อ 3)
export const DETAILS_DONE = "details_done";
export const LISTING_DONE = "listing_done";
/** 3 สถานะที่ระบบสลับกันเองตามความพร้อม (ทุกตัวนับเป็น "กำลังทำ") */
export const PROGRESS_STAGES = ["in_progress", DETAILS_DONE, LISTING_DONE] as const;
export const isProgressStage = (s: string | null | undefined) => (PROGRESS_STAGES as readonly string[]).includes(String(s ?? ""));
export type StageFacts = {
  status: string;
  /** ชุด ① ครบไหม (null = งานไม่ผูกสินค้า/ไม่มีข้อเช็ก) */
  coreOk: boolean | null;
  listing_done?: number | null; listing_total?: number | null;
  /** เคยเช็กร้านแล้วหรือยัง — เช็กแล้วแต่ไม่มีร้านให้ลง (total ว่าง) = ถือว่าลงครบ */
  listing_at?: string | null;
};
/** สถานะที่ควรเป็นตอนนี้ · null = ไม่ต้องเปลี่ยน (ไม่ใช่ 3 สถานะนี้ / ตรงอยู่แล้ว) */
export function progressStageFor(t: StageFacts): string | null {
  if (!isProgressStage(t.status)) return null;
  let want: string;
  if (t.coreOk !== true) want = "in_progress";
  else {
    const lt = Number(t.listing_total ?? 0), ld = Number(t.listing_done ?? 0);
    const listingKnown = lt > 0 || !!t.listing_at;
    if (!listingKnown) want = t.status === LISTING_DONE ? LISTING_DONE : DETAILS_DONE;   // ยังไม่รู้ผลร้าน → ไม่ถอยจากลงร้านครบ
    else want = lt === 0 || ld >= lt ? LISTING_DONE : DETAILS_DONE;
  }
  return want === t.status ? null : want;
}
