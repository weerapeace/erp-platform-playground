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
import { DISCORD_EVENTS } from "@/lib/discord-events";
import { LINE_DM_EVENTS, LINE_SLOTS, LINE_SYSTEMS } from "@/lib/line-registry";

/** line = แจ้งเตือน LINE ฝ่ายอื่น (ผลิต · QC · จัดซื้อ · จีน · เว็บร้าน · แมว · ระบบ) — สร้างจากทะเบียน lib/line-registry อัตโนมัติ (เจ้าของสั่ง 2026-12-14)
 *  discord = Discord ทุกเหตุการณ์ทุกระบบ — สร้างจาก lib/discord-events อัตโนมัติ (โหมด "ทุกระบบ" หน้า Workflow · เจ้าของสั่ง 2026-12-15) */
export type BuiltinFlow = "task" | "post" | "pt" | "line" | "discord";
export type BuiltinSwitch =
  | { kind: "bell"; events: string[] }
  | { kind: "line"; event: string; /** กลุ่มปลายทาง (ไม่ใส่ = ครีเอทีฟ) */ slot?: string; fallbackMain?: boolean }
  | { kind: "discord"; key: DiscordEventKey }
  | { kind: "ready" }
  | { kind: "review" };
export type BuiltinChannel = { ch: "bell" | "line" | "discord"; to: string; to_en: string; sw: BuiltinSwitch; /** แก้ข้อความ/ห้อง/กลุ่ม ที่หน้านี้ */ edit?: string; note?: string; note_en?: string };
export type BuiltinAlert = { id: string; flow: BuiltinFlow; th: string; en: string; channels: BuiltinChannel[]; /** หัวข้อย่อย (เช่น ฝ่ายผลิต) · key = ระบบใน LINE_SYSTEMS (ลิงก์ ?line=<key> เลื่อนมาตรงนี้) */ group?: { key?: string; th: string; en: string };
  /** กล่องสถานะในผัง Workflow ที่ติดป้าย LINE ("@first" = สถานะแรกของงานใหม่) */ box?: string };

const LINE_EDIT = "/tasks/settings?tab=line", DISCORD_EDIT = "/admin/discord", BELL_EDIT = "/master/flow-map";
const bell = (to: string, to_en: string, events: string[], note?: [string, string]): BuiltinChannel => ({ ch: "bell", to, to_en, sw: { kind: "bell", events }, edit: BELL_EDIT, note: note?.[0], note_en: note?.[1] });
const disc = (key: DiscordEventKey, to = "ห้องที่ตั้งไว้", to_en = "Set channel"): BuiltinChannel => ({ ch: "discord", to, to_en, sw: { kind: "discord", key }, edit: DISCORD_EDIT });

/** ชื่ออังกฤษของระบบ/เหตุการณ์/กลุ่ม LINE (ทะเบียน LINE มีแค่ไทย) — ไม่มี = ใช้ไทย */
const LINE_EN: Record<string, string> = {
  production: "Production", qc: "QC", purchasing: "Purchasing", china: "China (payments)", webshop: "Web shop", cats: "Cats (misc.)", system: "System / admin",
  wo_dispatched: "Work sent to a table", wo_due_soon: "Work due soon / overdue", material_request: "Material request", bom_request: "BOM change request",
  qc_pending: "Work waiting for QC", qc_defect: "Defect found", pr_created: "New purchase request", pr_rejected: "Purchase request rejected",
  po_created: "Purchase order issued", goods_received: "Goods received", china_bill: "China bill", transfer: "Money transfer", rate: "Yuan rate",
  webshop_order: "New web order", webshop_slip: "Customer slip waiting check", webshop_return: "Return / exchange request",
  cat_reminder: "Vaccine / medicine / food reminders (08:00)", subscription_renewal: "Service renewal due (08:00)",
  debt_due: "Debt due 7/1/0 days (08:10 · off by default)", platform_connection_expiring: "Shop connection expiring (07:30)",
  fabric_lay: "Layout on fabric (customers)", lay_renew: "Customer asks for a new code", "slot:lay_customer": "Fabric layout group (none = personal LINE of bell receivers)",
  "slot:production": "Production group", "slot:qc": "QC group", "slot:purchase_request": "Purchase request group", "slot:purchase_order": "Purchase order group",
  "slot:goods_receipt": "Goods receipt group", "slot:bills": "China bills group", "slot:transfers": "Transfers / rate group", "slot:webshop": "Web shop group",
  "slot:cats": "Cats group", "slot:main": "Main group",
};
const LINE_BOTS_EDIT = "/admin/line?tab=bots";
/** เหตุการณ์ LINE ทุกตัวนอกครีเอทีฟ (ครีเอทีฟอยู่ในหมวดงานแล้ว) — เพิ่มเหตุการณ์ในทะเบียน LINE = โผล่ที่นี่เอง */
function lineOthers(): BuiltinAlert[] {
  return LINE_SYSTEMS.filter((s) => s.key !== "creative").flatMap((s) => s.events.map((e): BuiltinAlert => {
    const slotTh = e.slot === "main" ? "กลุ่มหลัก" : LINE_SLOTS[e.slot]?.label ?? e.slot;
    return {
      id: `line_${e.key}`, flow: "line", th: e.label, en: LINE_EN[e.key] ?? e.label, group: { key: s.key, th: s.label, en: LINE_EN[s.key] ?? s.label },
      channels: [{ ch: "line", to: slotTh, to_en: LINE_EN[`slot:${e.slot}`] ?? slotTh, sw: { kind: "line", event: e.key, slot: e.slot, fallbackMain: e.fallbackMain }, edit: LINE_BOTS_EDIT }],
    };
  }));
}

/** ชื่ออังกฤษเหตุการณ์ Discord (ทะเบียน Discord มีแค่ไทย) */
const DISCORD_EN: Record<string, string> = {
  task_created: "Task added", parent_photo: "Parent SKU photo uploaded", desc_done: "Product details done", product_posted: "Product listed",
  calendar_due: "Calendar: date coming", calendar_posted: "Calendar: posted", content_album: "Content: album uploaded", sample_images: "SAMPLE Images: album / photos added",
  tv_offline: "Factory TV offline / stale", customer_files: "Customer sent files in chat", social_post_failed: "Social post failed / connection expired",
  flow_rule: "Work-route rule (Discord)", task_review: "Sent for review (approve / changes buttons)",
};
/** Discord ทุกเหตุการณ์ (โหมดทุกระบบ) — ส่งตรวจงานใช้สวิตช์ช่องทางส่งตรวจ (review) */
function discordAll(): BuiltinAlert[] {
  return DISCORD_EVENTS.map((e): BuiltinAlert => ({
    id: `discord_${e.key}`, flow: "discord", th: e.label, en: DISCORD_EN[e.key] ?? e.label, group: { th: e.where, en: e.where },
    channels: [e.key === "task_review"
      ? { ch: "discord", to: "การ์ดอนุมัติ/ขอแก้", to_en: "Approve / changes card", sw: { kind: "review" }, edit: DISCORD_EDIT }
      : disc(e.key)],
  }));
}

/** LINE ส่วนตัวช่าง (ข้อ 8) — ส่งถึงตัวช่างที่ผูก LINE แล้ว ไม่ต้องตั้งกลุ่ม */
function lineDm(): BuiltinAlert[] {
  return LINE_DM_EVENTS.map((e): BuiltinAlert => ({ id: `line_${e.key}`, flow: "line", th: e.label, en: e.label_en, group: { th: "LINE ส่วนตัวช่าง", en: "Makers' personal LINE" },
    channels: [{ ch: "line", to: "ช่างที่ผูก LINE แล้ว", to_en: "Makers with LINE linked", sw: { kind: "line", event: e.key, slot: "dm" } }] }));
}

export const BUILTIN_ALERTS: BuiltinAlert[] = [
  // ── งาน (Task) ──
  { id: "task_new", flow: "task", box: "@first", th: "สร้างงานใหม่", en: "New task", channels: [
    bell("ผู้รับผิดชอบทุกคน", "All assignees", ["task_assigned"], ["สวิตช์เดียวกับ “มอบงาน”", "Same switch as “Assigned”"]),
    { ch: "line", to: "กลุ่มครีเอทีฟ", to_en: "Creative group", sw: { kind: "line", event: "new_task", slot: "creative", fallbackMain: true }, edit: LINE_EDIT },
    disc("task_created"),
  ] },
  { id: "task_assign", flow: "task", th: "มอบงาน / เพิ่มคนทำ", en: "Assigned / people added", channels: [bell("คนที่ถูกเพิ่ม", "People added", ["task_assigned"])] },
  { id: "task_review", flow: "task", box: "need_review", th: "ส่งตรวจ (กดส่งงาน)", en: "Sent for review (Submit)", channels: [
    bell("ผู้ตรวจ", "Reviewers", ["task_need_review"]),
    { ch: "line", to: "กลุ่มครีเอทีฟ", to_en: "Creative group", sw: { kind: "line", event: "task_submitted", slot: "creative", fallbackMain: true }, edit: LINE_EDIT },
    { ch: "discord", to: "การ์ดอนุมัติ/ขอแก้", to_en: "Approve / changes card", sw: { kind: "review" }, edit: DISCORD_EDIT, note: "ตั้งละเอียดที่กล่อง “รอตรวจ” ในผัง", note_en: "More settings on the “Review” box in the chart" },
  ] },
  { id: "task_result", flow: "task", th: "อนุมัติ / ไม่ผ่าน / ให้แก้", en: "Approved / rejected / changes", channels: [bell("คนทำ", "Assignee", ["task_approve", "task_reject", "task_revise"])] },
  { id: "task_due", flow: "task", th: "ใกล้ครบกำหนด / เกินกำหนด", en: "Due soon / overdue", channels: [bell("คนทำ (สรุปวันละครั้ง 09:00)", "Assignees (daily digest 09:00)", ["task_due_soon", "task_overdue"])] },
  { id: "task_mention", flow: "task", th: "ถูกแท็กในความเห็น", en: "Mentioned in a comment", channels: [bell("คนที่ถูกแท็ก", "Person mentioned", ["task_mention"])] },
  { id: "task_sub", flow: "task", box: "need_review", th: "งานย่อย: มอบ / ขอเข้าร่วม / ส่งงาน", en: "Subtasks: assigned / joined / submitted", channels: [
    bell("คนทำ · คนสร้างงาน · ผู้ตรวจ", "Assignee · creator · reviewer", ["subtask_assigned", "subtask_self_join", "subtask_submitted"]),
    { ch: "line", to: "กลุ่มครีเอทีฟ (ส่งงานย่อย)", to_en: "Creative group (submitted)", sw: { kind: "line", event: "subtask_submitted", slot: "creative", fallbackMain: true }, edit: LINE_EDIT },
  ] },
  { id: "task_ready", flow: "task", th: "09:00 งานพร้อมลงแพลตฟอร์ม", en: "09:00 tasks ready to list", channels: [{ ch: "discord", to: "ห้องที่ตั้งไว้", to_en: "Set channel", sw: { kind: "ready" }, edit: DISCORD_EDIT }] },
  { id: "task_photo", flow: "task", th: "อัปรูปใหม่แต่รายละเอียดยังไม่ครบ", en: "New photo, details not done", channels: [disc("parent_photo")] },
  { id: "task_desc_done", flow: "task", th: "ทำรายละเอียดสินค้าเสร็จ", en: "Product details done", channels: [disc("desc_done")] },
  { id: "task_listed", flow: "task", th: "ลงสินค้าบนแพลตฟอร์มแล้ว", en: "Product listed", channels: [disc("product_posted")] },
  { id: "task_size_ready", flow: "task", th: "ขนาดเทมเพลตที่ขอไว้พร้อมใช้", en: "Requested template size ready", channels: [bell("คนที่ขอ", "Person who asked", ["studio_size_ready"])] },
  // ── โพสต์คอนเทนต์ ──
  { id: "post_assign", flow: "post", th: "มอบคอนเทนต์/แผนให้คนทำ", en: "Content assigned", channels: [bell("คนที่ถูกมอบ", "Person assigned", ["content_assigned"])] },
  { id: "post_due", flow: "post", th: "ปฏิทิน: ใกล้ถึงวันโพสต์", en: "Calendar: post date coming", channels: [disc("calendar_due")] },
  { id: "post_done", flow: "post", th: "ปฏิทิน: โพสต์แล้ว", en: "Calendar: posted", channels: [disc("calendar_posted")] },
  { id: "post_album", flow: "post", th: "Content: อัปอัลบั้ม", en: "Content: album uploaded", channels: [disc("content_album")] },
  { id: "post_failed", flow: "post", th: "โพสต์โซเชียลล้ม / การเชื่อมต่อหมดอายุ", en: "Social post failed / connection expired", channels: [disc("social_post_failed")] },
  // ── ตั๋ว Pattern ──
  { id: "pt_submit", flow: "pt", th: "ช่างส่งงาน (รออนุมัติ)", en: "Maker submitted (waiting approval)", channels: [bell("ผู้สั่ง", "Requester", ["pattern.submitted"])] },
  { id: "pt_result", flow: "pt", th: "อนุมัติ / ส่งกลับแก้ / ย้อนอนุมัติ", en: "Approved / sent back / unapproved", channels: [bell("ช่าง", "Maker", ["pattern.approved", "pattern.sent_back", "pattern.unapproved"])] },
  ...lineOthers(),
  ...lineDm(),
  ...discordAll(),
];

/** สถานะสดของสวิตช์ (จาก GET) */
export type BuiltinState = {
  bellOff: Record<string, boolean>;
  lineOff: Record<string, boolean>;
  /** กลุ่ม LINE ที่ตั้งแล้ว (slot → true · "main" = กลุ่มหลัก) */
  lineSlots: Record<string, boolean>;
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
  if (sw.kind === "line") { const slot = sw.slot ?? "creative"; if (slot === "dm") return false; return !(s.lineSlots[slot] || ((sw.fallbackMain || slot === "main") && s.lineSlots.main)); }
  return false;
}
export const builtinFor = (flow: BuiltinFlow) => BUILTIN_ALERTS.filter((a) => a.flow === flow);

/** ป้าย LINE บนกล่องในผัง Workflow (ข้อ 3 · 2026-12-15): กล่อง → ชื่อเหตุการณ์ที่ส่ง LINE และเปิดอยู่
 *  firstKey = สถานะแรกของเส้นทาง (งานใหม่เริ่มที่นี่) · ปิดสวิตช์/ยังไม่ตั้งกลุ่ม = ไม่ติดป้าย */
export function builtinLineBoxes(flow: BuiltinFlow, s: BuiltinState, firstKey: string | null, en: boolean): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const a of builtinFor(flow)) {
    const box = a.box === "@first" ? firstKey : a.box;
    if (!box || !a.channels.some((c) => c.ch === "line" && builtinOn(c.sw, s) && !builtinNeedsSetup(c.sw, s))) continue;
    (out[box] ??= []).push(en ? a.en : a.th);
  }
  return out;
}
