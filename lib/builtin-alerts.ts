/**
 * 🔔 ทะเบียน "แจ้งเตือนที่ระบบทำอยู่แล้ว" (โค้ดส่งเอง ไม่ใช่กฎที่ผู้ใช้ตั้ง) ของ งาน · โพสต์คอนเทนต์ · ตั๋ว Pattern
 *   เจ้าของเลือก 2026-12-14 แบบ A (จัดตามเหตุการณ์) + ข้อ 1-5 — รวมมาเปิด/ปิดในป๊อป ตั้งค่า Workflow แท็บ กฎทั้งหมด
 *   ⚠️ ไม่มีที่เก็บใหม่: สวิตช์แต่ละตัวชี้ไปที่เก็บเดิม (เปิด/ปิดที่นี่ = หน้าเดิมเห็นตรงกัน)
 *     bell     = lib/bell-switch (china_app_settings bell_disabled_events) · เขียนผ่าน POST /api/admin/bell-switches
 *     line     = line_config.disabled_events · เขียนผ่าน POST /api/admin/line-console { event, enabled }
 *     discord  = discord_event_rules (+การ์ดรูป parent_photo) · เขียนผ่าน PATCH /api/admin/discord/events
 *     ready    = task_ready_discord_alert · PATCH /api/admin/discord/task-ready-alert
 *     review   = ui_config task_review_flow channel (discord ↔ app) · PUT /api/creative-tasks/review-flow
 *   สถานะสด = GET /api/creative-tasks/builtin-alerts · หน้าจอ = components/task-workflow/builtin-alerts.tsx
 *   เพิ่มแจ้งเตือนในโค้ดใหม่ของงาน/โพสต์/Pattern → เพิ่มที่นี่ด้วย (เทสต์เช็กว่า bell event ปิดได้จริงในทะเบียน flow-map-notify)
 */
import type { DiscordEventKey } from "@/lib/discord-events";

export type BuiltinFlow = "task" | "post" | "pt";
export type BuiltinSwitch =
  | { kind: "bell"; events: string[] }
  | { kind: "line"; event: string }
  | { kind: "discord"; key: DiscordEventKey }
  | { kind: "ready" }
  | { kind: "review" };
export type BuiltinChannel = { ch: "bell" | "line" | "discord"; to: string; to_en: string; sw: BuiltinSwitch; /** แก้ข้อความ/ห้อง/กลุ่ม ที่หน้านี้ */ edit?: string; note?: string; note_en?: string };
export type BuiltinAlert = { id: string; flow: BuiltinFlow; th: string; en: string; channels: BuiltinChannel[] };

const LINE_EDIT = "/tasks/settings?tab=line", DISCORD_EDIT = "/admin/discord", BELL_EDIT = "/master/flow-map";
const bell = (to: string, to_en: string, events: string[], note?: [string, string]): BuiltinChannel => ({ ch: "bell", to, to_en, sw: { kind: "bell", events }, edit: BELL_EDIT, note: note?.[0], note_en: note?.[1] });
const disc = (key: DiscordEventKey, to = "ห้องที่ตั้งไว้", to_en = "Set channel"): BuiltinChannel => ({ ch: "discord", to, to_en, sw: { kind: "discord", key }, edit: DISCORD_EDIT });

export const BUILTIN_ALERTS: BuiltinAlert[] = [
  // ── งาน (Task) ──
  { id: "task_new", flow: "task", th: "สร้างงานใหม่", en: "New task", channels: [
    bell("ผู้รับผิดชอบทุกคน", "All assignees", ["task_assigned"], ["สวิตช์เดียวกับ “มอบงาน”", "Same switch as “Assigned”"]),
    { ch: "line", to: "กลุ่มครีเอทีฟ", to_en: "Creative group", sw: { kind: "line", event: "new_task" }, edit: LINE_EDIT },
    disc("task_created"),
  ] },
  { id: "task_assign", flow: "task", th: "มอบงาน / เพิ่มคนทำ", en: "Assigned / people added", channels: [bell("คนที่ถูกเพิ่ม", "People added", ["task_assigned"])] },
  { id: "task_review", flow: "task", th: "ส่งตรวจ (รอตรวจ)", en: "Sent for review", channels: [
    bell("ผู้ตรวจ", "Reviewers", ["task_need_review"]),
    { ch: "discord", to: "การ์ดอนุมัติ/ขอแก้", to_en: "Approve / changes card", sw: { kind: "review" }, edit: DISCORD_EDIT, note: "ตั้งละเอียดที่กล่อง “รอตรวจ” ในผัง", note_en: "More settings on the “Review” box in the chart" },
  ] },
  { id: "task_result", flow: "task", th: "อนุมัติ / ไม่ผ่าน / ให้แก้", en: "Approved / rejected / changes", channels: [bell("คนทำ", "Assignee", ["task_approve", "task_reject", "task_revise"])] },
  { id: "task_due", flow: "task", th: "ใกล้ครบกำหนด / เกินกำหนด", en: "Due soon / overdue", channels: [bell("คนทำ (สรุปวันละครั้ง 09:00)", "Assignees (daily digest 09:00)", ["task_due_soon", "task_overdue"])] },
  { id: "task_mention", flow: "task", th: "ถูกแท็กในความเห็น", en: "Mentioned in a comment", channels: [bell("คนที่ถูกแท็ก", "Person mentioned", ["task_mention"])] },
  { id: "task_sub", flow: "task", th: "งานย่อย: มอบ / ขอเข้าร่วม / ส่งงาน", en: "Subtasks: assigned / joined / submitted", channels: [
    bell("คนทำ · คนสร้างงาน · ผู้ตรวจ", "Assignee · creator · reviewer", ["subtask_assigned", "subtask_self_join", "subtask_submitted"]),
    { ch: "line", to: "กลุ่มครีเอทีฟ (ส่งงานย่อย)", to_en: "Creative group (submitted)", sw: { kind: "line", event: "subtask_submitted" }, edit: LINE_EDIT },
  ] },
  { id: "task_ready", flow: "task", th: "09:00 งานพร้อมลงแพลตฟอร์ม", en: "09:00 tasks ready to list", channels: [{ ch: "discord", to: "ห้องที่ตั้งไว้", to_en: "Set channel", sw: { kind: "ready" }, edit: DISCORD_EDIT }] },
  { id: "task_photo", flow: "task", th: "อัปรูปใหม่แต่รายละเอียดยังไม่ครบ", en: "New photo, details not done", channels: [disc("parent_photo")] },
  { id: "task_desc_done", flow: "task", th: "ทำรายละเอียดสินค้าเสร็จ", en: "Product details done", channels: [disc("desc_done")] },
  { id: "task_listed", flow: "task", th: "ลงสินค้าบนแพลตฟอร์มแล้ว", en: "Product listed", channels: [disc("product_posted")] },
  // ── โพสต์คอนเทนต์ ──
  { id: "post_assign", flow: "post", th: "มอบคอนเทนต์/แผนให้คนทำ", en: "Content assigned", channels: [bell("คนที่ถูกมอบ", "Person assigned", ["content_assigned"])] },
  { id: "post_due", flow: "post", th: "ปฏิทิน: ใกล้ถึงวันโพสต์", en: "Calendar: post date coming", channels: [disc("calendar_due")] },
  { id: "post_done", flow: "post", th: "ปฏิทิน: โพสต์แล้ว", en: "Calendar: posted", channels: [disc("calendar_posted")] },
  { id: "post_album", flow: "post", th: "Content: อัปอัลบั้ม", en: "Content: album uploaded", channels: [disc("content_album")] },
  { id: "post_failed", flow: "post", th: "โพสต์โซเชียลล้ม / การเชื่อมต่อหมดอายุ", en: "Social post failed / connection expired", channels: [disc("social_post_failed")] },
  // ── ตั๋ว Pattern ──
  { id: "pt_submit", flow: "pt", th: "ช่างส่งงาน (รออนุมัติ)", en: "Maker submitted (waiting approval)", channels: [bell("ผู้สั่ง", "Requester", ["pattern.submitted"])] },
  { id: "pt_result", flow: "pt", th: "อนุมัติ / ส่งกลับแก้ / ย้อนอนุมัติ", en: "Approved / sent back / unapproved", channels: [bell("ช่าง", "Maker", ["pattern.approved", "pattern.sent_back", "pattern.unapproved"])] },
];

/** สถานะสดของสวิตช์ (จาก GET) */
export type BuiltinState = {
  bellOff: Record<string, boolean>;
  lineOff: Record<string, boolean>;
  /** กลุ่ม LINE ครีเอทีฟ/หลัก ตั้งแล้วไหม */
  lineReady: boolean;
  discord: Record<string, { on: boolean; channel: string | null; channel_id: string | null }>;
  ready: { on: boolean; channel: string | null; channel_id: string | null };
  review: { on: boolean };
  /** ปิด Discord / LINE ทั้งระบบ (erp_report_channels) */
  discordAll: boolean;
  lineAll: boolean;
};

/** สวิตช์นี้เปิดอยู่ไหม */
export function builtinOn(sw: BuiltinSwitch, s: BuiltinState): boolean {
  switch (sw.kind) {
    case "bell": return sw.events.some((e) => !s.bellOff[e]);
    case "line": return !s.lineOff[sw.event];
    case "discord": return !!s.discord[sw.key]?.on;
    case "ready": return s.ready.on;
    case "review": return s.review.on;
  }
}
/** เปิดได้ไหม (ยังไม่ได้ตั้งห้อง = ต้องไปตั้งที่หน้า Discord ก่อน) */
export function builtinNeedsSetup(sw: BuiltinSwitch, s: BuiltinState): boolean {
  if (sw.kind === "discord") return !s.discord[sw.key]?.channel_id;
  if (sw.kind === "ready") return !s.ready.channel_id;
  if (sw.kind === "line") return !s.lineReady;
  return false;
}
export const builtinFor = (flow: BuiltinFlow) => BUILTIN_ALERTS.filter((a) => a.flow === flow);
