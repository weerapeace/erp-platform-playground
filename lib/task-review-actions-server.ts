/**
 * 📤 ปุ่ม อนุมัติ / ขอแก้ ในการ์ดส่งตรวจของ Discord (ฝั่งเซิร์ฟเวอร์ · เรียกจาก app/api/discord/interactions · custom_id "trv:")
 *   ใช้ทางเดิมของระบบงาน: updateCreativeTask action approve / revise (สถานะ อนุมัติแล้ว / ต้องแก้ · ลง audit · แจ้งคนทำ)
 *   ใครกดได้ = lib/task-review-flow canReviewTask (สิทธิ์อนุมัติงาน · ผู้ตรวจที่ตั้งไว้ · ห้ามอนุมัติงานตัวเอง)
 *   คนกดต้องผูกบัญชี Discord กับ ERP แล้ว (ผู้เรียกเช็กให้) · ลง audit task_review_discord (ช่องทาง + เหตุผล)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { updateCreativeTask } from "@/lib/creative-task-update-server";
import { canReviewTask, REVIEW_DENY_TEXT, REVIEW_STATUS } from "@/lib/task-review-flow";
import { cardAfterAction, thaiStamp, type CardEmbed } from "@/lib/discord-card";

type Admin = ReturnType<typeof supabaseAdmin>;
export type ReviewMsg = { content?: string; embeds?: CardEmbed[]; components?: { type: number; components: Record<string, unknown>[] }[] };
export type ReviewResult = { ok: true; edit: ReturnType<typeof cardAfterAction> } | { ok: false; error: string };

export async function reviewFromDiscord(admin: Admin, me: { id: string; name: string }, taskId: string, act: "approve" | "revise", reason: string, msg: ReviewMsg): Promise<ReviewResult> {
  const { data } = await admin.from("erp_creative_tasks").select("id, task_no, title, status, assignee_id, reviewer_id, approver_id, is_active").eq("id", taskId).maybeSingle();
  const t = data as { id: string; task_no: string | null; title: string | null; status: string; assignee_id: string | null; reviewer_id: string | null; approver_id: string | null; is_active: boolean | null } | null;
  if (!t || t.is_active === false) return { ok: false, error: "ไม่พบงานนี้แล้ว (อาจถูกลบ)" };
  if (t.status !== REVIEW_STATUS) return { ok: false, error: "งานนี้ไม่ได้รอตรวจแล้ว (อาจมีคนกดไปแล้ว) — เปิดดูในระบบ" };
  if (act === "revise" && !reason.trim()) return { ok: false, error: "พิมพ์เหตุผลที่ขอแก้ก่อน" };

  const [{ data: revs }, { data: asg }, { data: canApprove }] = await Promise.all([
    admin.from("erp_creative_task_reviewers").select("user_id").eq("task_id", t.id),
    admin.from("erp_creative_task_assignees").select("user_id").eq("task_id", t.id),
    admin.rpc("erp_can_user", { p_user: me.id, p_permission: "tasks.approve" }),
  ]);
  const gate = canReviewTask({
    me: me.id, hasApprovePerm: canApprove === true,
    reviewerIds: [...((revs ?? []) as { user_id: string }[]).map((r) => r.user_id), t.reviewer_id, t.approver_id],
    assigneeIds: [...((asg ?? []) as { user_id: string }[]).map((r) => r.user_id), t.assignee_id],
  });
  if (!gate.ok) return { ok: false, error: REVIEW_DENY_TEXT[gate.reason] };

  const r = await updateCreativeTask(admin, t.id, { action: act, to: act === "approve" ? "approved" : "revision", comment: act === "revise" ? reason.trim().slice(0, 500) : null },
    { id: me.id, email: me.name }, () => true);
  if (!r.ok) return { ok: false, error: r.status === 400 ? "เปลี่ยนสถานะไม่ได้ (อาจมีคนเปลี่ยนไปแล้ว) — เปิดดูในระบบ" : "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" };
  await writeAudit(admin, {
    action: "task_review_discord", entityType: "creative_task", entityId: t.id, actorId: me.id, actorName: me.name,
    metadata: { via: "discord", task_no: t.task_no, title: t.title, result: act, reason: act === "revise" ? reason.trim().slice(0, 500) : null,
      changes: { status: { old: REVIEW_STATUS, new: act === "approve" ? "approved" : "revision" } } },
  });
  const line = act === "approve"
    ? `✓ อนุมัติโดย ${me.name} ${thaiStamp()} — ผ่านทั้งรายละเอียดและลงร้าน`
    : `↩ ขอแก้โดย ${me.name} ${thaiStamp()}: ${reason.trim().slice(0, 300)}`;
  return { ok: true, edit: cardAfterAction(msg, line, "trv:") };
}

/** กล่องพิมพ์เหตุผล "ขอแก้" */
export function reviseModal(customId: string) {
  return {
    custom_id: customId, title: "ขอแก้ — บอกเหตุผล",
    components: [{ type: 1, components: [{ type: 4, custom_id: "reason", style: 2, label: "ต้องแก้อะไร (พนักงานจะเห็นในงาน)", required: true, max_length: 500 }] }]
  };
}
