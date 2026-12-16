/**
 * 🪜 ขยับสถานะย่อยในช่วง "กำลังดำเนินการ" ให้เอง — ฝั่ง server (ห้าม import จากหน้าจอ)
 *   เจ้าของเลือก 2026-12-16 แบบ A + ข้อ 1-4: กำลังทำ → รายละเอียดครบ → ลงร้านครบ (ไปและกลับอัตโนมัติ)
 *   ตัดสิน = lib/task-review-flow progressStageFor (ส่วนคิดล้วน มีเทสต์)
 *   เรียกจาก: autoReviewTask (ทุกครั้งที่แก้สินค้า/เปิดงาน/ตรวจรายวัน — รู้ผลชุด ① สด ๆ)
 *            · saveTaskListing (ผลชุด ② เปลี่ยน) · updateCreativeTask (มีคนย้ายเข้า "กำลังทำ" เช่น ต้องแก้ → แก้ต่อ)
 *   เขียนสถานะตรง (ไม่ผ่านเส้นทาง workflow — เป็นสถานะคำนวณ ไม่ใช่คนตัดสิน) + ลงประวัติทุกครั้ง (changes)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { progressStageFor } from "@/lib/task-review-flow";

type Admin = ReturnType<typeof supabaseAdmin>;
const SYSTEM_NAME = "ระบบอัตโนมัติ (สถานะย่อยกำลังทำ)";

export type StageSyncResult = { taskId: string; from?: string; to?: string; moved: boolean };

/**
 * เช็ก 1 งานแล้วขยับถ้าต้อง
 *  coreOk = ผลชุด ① ที่เพิ่งคิดสด (ไม่ส่ง = ใช้ readiness_core_ok ที่จดไว้ ไม่มีก็ดู readiness_done/total)
 */
export async function syncTaskProgressStage(admin: Admin, taskId: string, coreOk?: boolean | null): Promise<StageSyncResult> {
  const { data } = await admin.from("erp_creative_tasks")
    .select("id, task_no, title, status, is_active, readiness_core_ok, readiness_done, readiness_total, listing_done, listing_total, listing_at")
    .eq("id", taskId).maybeSingle();
  const t = data as {
    id: string; task_no: string | null; title: string | null; status: string; is_active: boolean | null;
    readiness_core_ok: boolean | null; readiness_done: number | null; readiness_total: number | null;
    listing_done: number | null; listing_total: number | null; listing_at: string | null;
  } | null;
  if (!t || t.is_active === false) return { taskId, moved: false };
  const core = coreOk !== undefined ? coreOk
    : t.readiness_core_ok ?? (t.readiness_total != null && t.readiness_total > 0 ? Number(t.readiness_done ?? 0) >= t.readiness_total : null);
  const to = progressStageFor({ status: t.status, coreOk: core, listing_done: t.listing_done, listing_total: t.listing_total, listing_at: t.listing_at });
  if (!to) return { taskId, moved: false };
  // เขียนแบบมีเงื่อนไขสถานะเดิม — กันชนกับคนที่เพิ่งกดเปลี่ยนสถานะพร้อมกัน
  const { data: upd, error } = await admin.from("erp_creative_tasks")
    .update({ status: to, updated_at: new Date().toISOString() }).eq("id", t.id).eq("status", t.status).select("id");
  if (error || !(upd ?? []).length) return { taskId, moved: false };
  await writeAudit(admin, {
    action: `status:${t.status}→${to}`, entityType: "creative_task", entityId: t.id, actorId: null, actorName: SYSTEM_NAME,
    metadata: {
      task_no: t.task_no, title: t.title, auto: "progress_stage",
      listing: t.listing_total != null ? `${t.listing_done ?? 0}/${t.listing_total}` : null,
      changes: { status: { old: t.status, new: to } },
    },
  });
  return { taskId, from: t.status, to, moved: true };
}

/** เช็กหลายงาน (ข้ามงานที่พัง ไม่ล้มทั้งชุด) */
export async function syncTaskProgressStages(admin: Admin, taskIds: string[]): Promise<StageSyncResult[]> {
  const out: StageSyncResult[] = [];
  for (const id of [...new Set(taskIds.filter(Boolean))]) {
    try { out.push(await syncTaskProgressStage(admin, id)); } catch { out.push({ taskId: id, moved: false }); }
  }
  return out;
}
