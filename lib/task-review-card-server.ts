/**
 * 📤 การ์ดส่งตรวจงานใน Discord + เตือนเมื่อรอนาน (ฝั่งเซิร์ฟเวอร์) — กติกา/ค่าตั้ง = lib/task-review-flow
 *   ส่งการ์ด: งานเข้า "รอตรวจ" (ปุ่มส่งงาน หรือย้ายสถานะทางไหนก็ได้) → lib/creative-task-update-server เรียก sendTaskReviewCard
 *   ห้องที่ส่ง = เรื่อง "ส่งตรวจงาน" ในหน้าตั้งค่าแจ้ง Discord (/admin/discord) · ยังไม่ตั้ง = ใช้ห้องของเรื่อง "เพิ่มงานใน จัดการงาน"
 *   ปุ่มกด → app/api/discord/interactions → lib/task-review-actions-server
 *   เตือน: /api/cron/discord-events (ทุก 5 นาที) เรียก remindTaskReviews — รอเกิน N ชม. → เตือน 1 ครั้งต่อรอบส่งตรวจ (จดใน audit task_review_remind)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { absoluteUrl } from "@/lib/app-url";
import { discordReady, discordSend } from "@/lib/discord";
import { discordEventDef, renderDiscordTemplate, templateOf } from "@/lib/discord-events";
import { loadDiscordEventSettings } from "@/lib/discord-events-server";
import { loadReportChannels } from "@/lib/email-report/channels";
import { taskWaivedNote } from "@/lib/task-listing-check-server";

/** สวิตช์ "Discord ทั้งระบบ" (erp_report_channels) — ปิด = การ์ดส่งตรวจ/เตือนซ้ำ หยุดด้วย (เจ้าของเลือก 2026-12-14 ข้อ 2) · อ่านไม่ได้ = ถือว่าเปิด */
async function discordAllOn(admin: Admin): Promise<boolean> {
  try { return (await loadReportChannels(admin)).discord !== false; } catch { return true; }
}
import { anyReviewFlow, cleanReviewFlow, reviewCustomId, reviewFlowFor, reviewOverdue, REVIEW_STATUS, TASK_REVIEW_FLOW_KEY, type TaskReviewFlow } from "@/lib/task-review-flow";

type Admin = ReturnType<typeof supabaseAdmin>;

export async function loadReviewFlow(admin: Admin): Promise<TaskReviewFlow> {
  const { data } = await admin.from("ui_config").select("value").eq("key", TASK_REVIEW_FLOW_KEY).maybeSingle();
  return cleanReviewFlow((data as { value?: unknown } | null)?.value);
}

/** ห้อง Discord ของการ์ดส่งตรวจ (null = ยังไม่ได้ตั้งห้องไหนเลย / ปิดไว้) */
export async function reviewChannel(admin: Admin): Promise<{ id: string; name: string | null; template: string | null } | null> {
  const s = await loadDiscordEventSettings(admin);
  const own = s.rules.task_review;
  if (own?.enabled && own.channel_id) return { id: own.channel_id, name: own.channel_name, template: own.template };
  const fb = s.rules.task_created;
  if (fb?.enabled && fb.channel_id) return { id: fb.channel_id, name: fb.channel_name, template: null };
  return null;
}

type TaskRow = { id: string; task_no: string | null; title: string | null; status: string; task_type?: string | null; readiness_done: number | null; readiness_total: number | null; reviewer_id: string | null; approver_id: string | null };

async function names(admin: Admin, ids: (string | null | undefined)[]): Promise<string[]> {
  const uniq = [...new Set(ids.filter(Boolean) as string[])];
  if (!uniq.length) return [];
  const { data } = await admin.from("user_profiles").select("id, display_name, email").in("id", uniq);
  return ((data ?? []) as { id: string; display_name?: string | null; email?: string | null }[])
    .map((u) => u.display_name || (u.email ?? "").split("@")[0]).filter(Boolean);
}
async function reviewerNames(admin: Admin, t: TaskRow): Promise<string[]> {
  const { data } = await admin.from("erp_creative_task_reviewers").select("user_id").eq("task_id", t.id);
  return names(admin, [...((data ?? []) as { user_id: string }[]).map((r) => r.user_id), t.reviewer_id, t.approver_id]);
}

/** ส่งการ์ดส่งตรวจ (มีปุ่ม) — เงียบถ้าตั้งเป็น "ในระบบอย่างเดียว" / ยังไม่มีห้อง / บอทยังไม่พร้อม */
export async function sendTaskReviewCard(admin: Admin, taskId: string, actor: { id: string | null; email: string | null }): Promise<{ sent: boolean; why?: string }> {
  try {
    const flow = await loadReviewFlow(admin);
    if (!anyReviewFlow(flow, (f) => f.channel === "discord")) return { sent: false, why: "channel_app" };
    if (!discordReady().bot) return { sent: false, why: "bot_off" };
    if (!(await discordAllOn(admin))) return { sent: false, why: "discord_off" };
    const ch = await reviewChannel(admin);
    if (!ch) return { sent: false, why: "no_channel" };
    const { data } = await admin.from("erp_creative_tasks").select("id, task_no, title, status, task_type, readiness_done, readiness_total, reviewer_id, approver_id").eq("id", taskId).maybeSingle();
    const t = data as TaskRow | null;
    if (!t || t.status !== REVIEW_STATUS) return { sent: false, why: "not_review" };
    if (reviewFlowFor(flow, t.task_type).channel !== "discord") return { sent: false, why: "channel_app" };
    const [reviewers, byName, waived] = await Promise.all([reviewerNames(admin, t), names(admin, [actor.id]), taskWaivedNote(admin, t.id)]);
    const by = byName[0] || (actor.email ?? "").split("@")[0] || null;
    const link = absoluteUrl(`/tasks?task=${t.id}`) ?? "";
    const ready = t.readiness_total ? `${t.readiness_done ?? 0}/${t.readiness_total}` : "—";
    await discordSend(ch.id, {
      embeds: [{
        title: `📤 ส่งตรวจ: ${t.task_no ?? ""} ${t.title ?? ""}`.slice(0, 250), url: link || undefined, color: 0xf59e0b,
        description: [`ส่งโดย ${by || "—"}`, `ความพร้อมรายละเอียด ${ready}`, `ผู้ตรวจ ${reviewers.join(", ") || "หัวหน้า / ผู้มีสิทธิ์อนุมัติงาน"}`, ...(waived ? [`⚠️ ร้านที่กดผ่าน — ${waived}`] : [])].join("\n"),
        footer: { text: `ตรวจทีเดียวทั้ง 2 ชุด (รายละเอียด + ${waived ? "ลงร้าน" : "ลงร้านครบแล้ว"}) · ขอแก้ = ส่งกลับพร้อมเหตุผล` },
      }],
      components: [{ type: 1, components: [
        { type: 2, style: 3, label: "อนุมัติ", custom_id: reviewCustomId("a", t.id) },
        { type: 2, style: 4, label: "ขอแก้", custom_id: reviewCustomId("r", t.id) },
        ...(link ? [{ type: 2, style: 5, label: "เปิดในระบบ", url: link }] : []),
      ] }],
    });
    return { sent: true };
  } catch (e) {
    console.error("[task-review] card", e);
    return { sent: false, why: "error" };
  }
}

/** เตือนงานที่รออนุมัติเกินเวลา (1 ครั้งต่อรอบที่ส่งตรวจ) */
export async function remindTaskReviews(admin: Admin, now = Date.now()): Promise<number> {
  const flow = await loadReviewFlow(admin);
  if (!anyReviewFlow(flow, (f) => f.channel === "discord" && f.remind_hours > 0) || !discordReady().bot || !(await discordAllOn(admin))) return 0;
  const ch = await reviewChannel(admin);
  if (!ch) return 0;
  const { data: rows } = await admin.from("erp_creative_tasks").select("id, task_no, title, status, task_type, readiness_done, readiness_total, reviewer_id, approver_id, updated_at")
    .eq("is_active", true).eq("status", REVIEW_STATUS).limit(200);
  const tasks = (rows ?? []) as (TaskRow & { updated_at: string | null })[];
  if (!tasks.length) return 0;
  const ids = tasks.map((t) => t.id);
  const since = new Date(now - 60 * 86400_000).toISOString();
  const { data: logs } = await admin.from("audit_logs").select("entity_id, action, created_at, metadata")
    .eq("entity_type", "creative_task").in("entity_id", ids).gte("created_at", since)
    .or("action.like.status:%→need_review,action.eq.task_review_remind").order("created_at", { ascending: true }).limit(2000);
  const entered = new Map<string, { at: string; by: string | null }>(), reminded = new Map<string, string>();
  for (const l of (logs ?? []) as { entity_id: string; action: string; created_at: string; metadata: { actor?: string | null } | null }[]) {
    if (l.action === "task_review_remind") reminded.set(l.entity_id, l.created_at);
    else entered.set(l.entity_id, { at: l.created_at, by: l.metadata?.actor ?? null });
  }
  const def = discordEventDef("task_review");
  if (!def) return 0;
  let sent = 0;
  for (const t of tasks) {
    const e = entered.get(t.id) ?? { at: t.updated_at ?? "", by: null };
    const tf = reviewFlowFor(flow, t.task_type);
    if (tf.channel !== "discord" || !reviewOverdue(e.at, tf.remind_hours, now)) continue;
    const r = reminded.get(t.id);
    if (r && r >= e.at) continue;   // รอบนี้เตือนไปแล้ว
    const link = absoluteUrl(`/tasks?task=${t.id}`) ?? "";
    const hours = Math.floor((now - Date.parse(e.at)) / 3600_000);
    const content = renderDiscordTemplate(templateOf(def, { template: ch.template }), {
      task_no: t.task_no ?? "", title: t.title ?? "", hours: String(hours), reviewers: (await reviewerNames(admin, t)).join(", ") || "หัวหน้า", by: (e.by ?? "").split("@")[0] || "—", link,
    });
    try {
      await discordSend(ch.id, { content: content.slice(0, 1900), components: [{ type: 1, components: [
        { type: 2, style: 3, label: "อนุมัติ", custom_id: reviewCustomId("a", t.id) },
        { type: 2, style: 4, label: "ขอแก้", custom_id: reviewCustomId("r", t.id) },
      ] }] });
      await writeAudit(admin, { action: "task_review_remind", entityType: "creative_task", entityId: t.id, actorId: null, actorName: "ระบบ",
        metadata: { task_no: t.task_no, title: t.title, hours, channel: ch.name } });
      sent++;
    } catch (err) { console.error("[task-review] remind", t.task_no, err); }
  }
  return sent;
}

/** ปุ่ม "ทดสอบส่งการ์ด" ในหน้าตั้งค่า — ส่งการ์ดตัวอย่าง (ปุ่มกดไม่ได้ ไม่ผูกงานจริง) ไปห้องเดียวกับการ์ดจริง */
export async function sendTestReviewCard(admin: Admin, by: string | null): Promise<{ sent: boolean; why?: string; channel?: string | null }> {
  if (!discordReady().bot) return { sent: false, why: "bot_off" };
  if (!(await discordAllOn(admin))) return { sent: false, why: "discord_off" };
  const ch = await reviewChannel(admin);
  if (!ch) return { sent: false, why: "no_channel" };
  try {
    await discordSend(ch.id, {
      embeds: [{
        title: "📤 ส่งตรวจ (ตัวอย่าง): CT-000000 งานทดสอบ", color: 0xf59e0b,
        description: [`ส่งโดย ${by || "—"} (กดทดสอบจากหน้าตั้งค่า)`, "ความพร้อมรายละเอียด 8/8", "ผู้ตรวจ หัวหน้า / ผู้มีสิทธิ์อนุมัติงาน"].join("\n"),
        footer: { text: "การ์ดตัวอย่าง — ปุ่มด้านล่างกดไม่ได้ · การ์ดจริงกดอนุมัติ/ขอแก้ได้" },
      }],
      components: [{ type: 1, components: [
        { type: 2, style: 3, label: "อนุมัติ", custom_id: "trv:test:a", disabled: true },
        { type: 2, style: 4, label: "ขอแก้", custom_id: "trv:test:r", disabled: true },
      ] }],
    });
    return { sent: true, channel: ch.name };
  } catch (e) {
    console.error("[task-review] test card", e);
    return { sent: false, why: "error" };
  }
}
