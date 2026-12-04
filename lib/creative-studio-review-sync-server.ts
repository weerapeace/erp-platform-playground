/**
 * 🎨 Creative Studio รอบ 6 ข้อ 3 — สถานะแบบร่าง ⇄ งานย่อยในใบงาน Creative (ฝั่งเซิร์ฟเวอร์ · แยกไฟล์กัน import วน)
 *   งานย่อยที่ Studio สร้างมี config = { source: "studio", studio_draft_id, studio_project_id }
 *   คิวรอตรวจเดิม (/tasks/review) อนุมัติ/ขอแก้/ยกเลิกงานย่อย → updateCreativeSubtask เรียก syncDraftFromSubtask → แบบร่างเปลี่ยนตาม
 *   ฝั่งกลับ (กดในหน้า Studio) อยู่ lib/creative-studio-review-server.ts (ส่ง from_studio: true กันวนกลับ)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { STUDIO_DRAFTS_TABLE, type DraftStatus } from "@/lib/creative-studio-drafts";

export const STUDIO_SUBTASK_SOURCE = "studio";
/** สถานะงานย่อย → สถานะแบบร่าง */
export const SUBTASK_TO_DRAFT: Record<string, DraftStatus> = { submitted: "review", approved: "approved", revision_requested: "changes", canceled: "draft" };

export const studioDraftIdOf = (config: unknown): string | null => {
  const c = (config ?? {}) as Record<string, unknown>;
  return c.source === STUDIO_SUBTASK_SOURCE && typeof c.studio_draft_id === "string" ? c.studio_draft_id : null;
};

/** หลังงานย่อยเปลี่ยนสถานะ (จากคิวเดิม) → แบบร่างที่ผูกเปลี่ยนตาม · ไม่ใช่งานย่อยของ Studio = ไม่ทำอะไร */
export async function syncDraftFromSubtask(admin: SupabaseClient, row: Record<string, unknown>, actor: { id: string | null; email: string | null }): Promise<void> {
  const draftId = studioDraftIdOf(row.config);
  const to = SUBTASK_TO_DRAFT[String(row.status ?? "")];
  if (!draftId || !to) return;
  const { data: before } = await admin.from(STUDIO_DRAFTS_TABLE).select("id, status, project_id, name, version_no, kind").eq("id", draftId).maybeSingle();
  const b = before as Record<string, unknown> | null;
  if (!b || b.kind !== "draft" || b.status === to) return;
  const patch = { status: to };
  const { error } = await admin.from(STUDIO_DRAFTS_TABLE).update({ ...patch, updated_at: new Date().toISOString(), updated_by: actor.id }).eq("id", draftId);
  if (error) return;
  await writeAudit(admin, {
    action: "update", entityType: STUDIO_DRAFTS_TABLE, entityId: draftId, actorId: actor.id, actorName: actor.email,
    metadata: { project_id: b.project_id, name: b.name, version_no: b.version_no, via: "creative_subtask", subtask_id: row.id, ...auditChangeMeta(b, patch) },
  });
}
