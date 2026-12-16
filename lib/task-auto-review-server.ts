/**
 * 🤖 กฎ "ความพร้อม 8/8 → ย้ายไปรอตรวจ" — ฝั่ง server (ห้าม import จากหน้าจอ)
 *   ตัดสิน = lib/task-auto-review · ความพร้อม = lib/task-readiness-server computeTaskReadiness (ตัวเดียวกับการ์ด ไม่นับข้อลงร้าน)
 *   ย้ายสถานะ = lib/creative-task-update-server updateCreativeTask (ตัวเดียวกับคนกดบนเว็บ → แจ้งผู้ตรวจ + ลงประวัติให้เอง)
 *   เรียกจาก: POST /api/creative-tasks/[id]/readiness (ลิ้นชักงานคิดแถบใหม่) · บันทึก Parent/SKU (master-v2 PATCH, saveProductFields)
 *            · เติมผลเบื้องหลัง fillMissingReadiness · ตรวจรายวัน /api/cron/task-ready-discord (09:00) → runAutoReviewSweep
 */
import { loadReviewFlow } from "@/lib/task-review-card-server";
import { anyReviewFlow, reviewFlowFor, type TaskReviewFlow } from "@/lib/task-review-flow";
import { after } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { updateCreativeTask } from "@/lib/creative-task-update-server";
import { computeTaskReadiness, loadReadinessRules } from "@/lib/task-readiness-server";
import { syncTaskProgressStage } from "@/lib/task-progress-stage-server";
import { isProgressStage } from "@/lib/task-review-flow";
import { AUTO_REVIEW_FROM, AUTO_REVIEW_KEY, AUTO_REVIEW_NOTE, AUTO_REVIEW_TO, AUTO_REVIEW_WATCH, cleanAutoReviewSettings, decideAutoReview, type AutoReviewSettings } from "@/lib/task-auto-review";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rules = Awaited<ReturnType<typeof loadReadinessRules>>;
const SYSTEM_ACTOR = { id: null, email: "ระบบอัตโนมัติ (ความพร้อม 8/8)" };
const WATCH = [...AUTO_REVIEW_FROM, AUTO_REVIEW_WATCH];

export async function loadAutoReviewSettings(admin: Admin): Promise<AutoReviewSettings & { flow?: TaskReviewFlow }> {
  const [{ data }, flow] = await Promise.all([admin.from("ui_config").select("value").eq("key", AUTO_REVIEW_KEY).maybeSingle(), loadReviewFlow(admin)]);
  const s = cleanAutoReviewSettings((data as { value?: unknown } | null)?.value);
  // ส่งงานแบบกดปุ่ม (เจ้าของเลือก 2026-12-14 ข้อ 7) = ไม่ย้ายไปรอตรวจเอง · ป้าย "พร้อมส่งตรวจ" บนการ์ดยังขึ้นตามเดิม
  // ตั้งแยกประเภทงานได้ (ข้อ 4) → เปิดทั้งก้อนถ้ามีประเภทไหนย้ายเอง แล้วเช็กรายงานใน autoReviewTask
  return { ...s, enabled: s.enabled && anyReviewFlow(flow, (f) => f.auto_move), flow };
}

export type AutoReviewResult = { taskId: string; moved: boolean; reason?: string; error?: string };

/** ตรวจ 1 งาน: คิดความพร้อมข้อหลัก → จดผล (readiness_core_ok) → ย้ายถ้าครบ */
export async function autoReviewTask(admin: Admin, taskId: string, ctx?: { settings?: AutoReviewSettings & { flow?: TaskReviewFlow }; rules?: Rules }): Promise<AutoReviewResult> {
  const { data } = await admin.from("erp_creative_tasks").select("id, task_no, title, status, task_type, is_active, readiness_core_ok, auto_review_at").eq("id", taskId).maybeSingle();
  const t = data as { id: string; task_no: string | null; title: string | null; status: string; task_type: string | null; is_active: boolean | null; readiness_core_ok: boolean | null; auto_review_at: string | null } | null;
  if (!t || t.is_active === false || !WATCH.includes(t.status)) return { taskId, moved: false, reason: "skip" };
  const readiness = await computeTaskReadiness(admin, { id: t.id, task_type: t.task_type }, ctx?.rules);
  const coreOk = readiness ? readiness.total > 0 && readiness.done >= readiness.total : null;
  // ความพร้อมตก → ล้าง auto_review_at (รอบหน้าที่ครบอีกครั้งจะย้ายได้ใหม่)
  const patch: Record<string, unknown> = {};
  if (coreOk !== t.readiness_core_ok) patch.readiness_core_ok = coreOk;
  if (coreOk !== true && t.auto_review_at) patch.auto_review_at = null;
  if (Object.keys(patch).length) await admin.from("erp_creative_tasks").update(patch).eq("id", t.id);
  // 🪜 กำลังทำ ↔ รายละเอียดครบ ↔ ลงร้านครบ (เจ้าของเลือก 2026-12-16) — ใช้ผลชุด ① ที่เพิ่งคิด
  if (isProgressStage(t.status)) { try { await syncTaskProgressStage(admin, t.id, coreOk); } catch { /* ตรวจรายวันเก็บตก */ } }

  const settings = ctx?.settings ?? await loadAutoReviewSettings(admin);
  const enabled = settings.enabled && (!settings.flow || reviewFlowFor(settings.flow, t.task_type).auto_move);
  const d = decideAutoReview({ enabled, status: t.status, readiness, autoMovedAt: coreOk === true ? t.auto_review_at : null });
  if (d.action === "none") return { taskId, moved: false, reason: d.reason };

  const r = await updateCreativeTask(admin, t.id, { action: "transition", to: AUTO_REVIEW_TO, force: d.force, comment: null }, SYSTEM_ACTOR, () => true);
  if (!r.ok) return { taskId, moved: false, error: r.error };
  await admin.from("erp_creative_tasks").update({ auto_review_at: new Date().toISOString() }).eq("id", t.id);
  await writeAudit(admin, {
    action: "task_auto_review", entityType: "creative_task", entityId: t.id, actorId: null, actorName: SYSTEM_ACTOR.email,
    metadata: { task_no: t.task_no, title: t.title, note: AUTO_REVIEW_NOTE, readiness: `${readiness?.done}/${readiness?.total}`, forced: d.force, changes: { status: { old: t.status, new: AUTO_REVIEW_TO } } },
  });
  return { taskId, moved: true };
}

/** ตรวจหลายงาน (โหลดค่าตั้ง/ข้อเช็กครั้งเดียว) */
export async function autoReviewTasks(admin: Admin, taskIds: string[]): Promise<AutoReviewResult[]> {
  const ids = [...new Set(taskIds.filter(Boolean))];
  if (!ids.length) return [];
  const [settings, rules] = await Promise.all([loadAutoReviewSettings(admin), loadReadinessRules(admin)]);
  const out: AutoReviewResult[] = [];
  for (const id of ids) {
    try { out.push(await autoReviewTask(admin, id, { settings, rules })); }
    catch (e) { out.push({ taskId: id, moved: false, error: (e as Error).message }); }
  }
  return out;
}

/** งานที่ผูกกับ Parent เหล่านี้ (ผ่านตารางผูก Parent / SKU / ช่องเดี่ยวเดิม) และยังอยู่ในสถานะที่เฝ้า */
export async function tasksForParents(admin: Admin, parentIds: string[]): Promise<string[]> {
  const pids = [...new Set(parentIds.filter(Boolean))];
  if (!pids.length) return [];
  const [m2m, legacy, skuRows] = await Promise.all([
    admin.from("erp_creative_task_parent_skus").select("task_id").in("parent_sku_id", pids),
    admin.from("erp_creative_tasks").select("id").in("parent_sku_id", pids),
    admin.from("skus_v2").select("id").in("parent_sku_id", pids).limit(500),
  ]);
  const skuIds = ((skuRows.data ?? []) as { id: string }[]).map((x) => x.id);
  const viaSku = skuIds.length ? await admin.from("erp_creative_task_skus").select("task_id").in("sku_id", skuIds) : { data: [] };
  const ids = new Set<string>([
    ...((m2m.data ?? []) as { task_id: string }[]).map((x) => x.task_id),
    ...((legacy.data ?? []) as { id: string }[]).map((x) => x.id),
    ...((viaSku.data ?? []) as { task_id: string }[]).map((x) => x.task_id),
  ]);
  if (!ids.size) return [];
  const { data } = await admin.from("erp_creative_tasks").select("id").in("id", [...ids]).eq("is_active", true).in("status", WATCH);
  return ((data ?? []) as { id: string }[]).map((x) => x.id);
}

/** หลังบันทึกสินค้า: ตรวจงานที่ผูกอยู่เบื้องหลัง (ไม่ขวางการบันทึก) · table = parent_skus_v2 | skus_v2 */
export function autoReviewAfterProductSave(table: string, ids: string[]): void {
  if ((table !== "parent_skus_v2" && table !== "skus_v2") || !ids.length || ids.length > 50) return;
  after(async () => {
    try {
      const admin = supabaseAdmin();
      let parentIds = ids;
      if (table === "skus_v2") {
        const { data } = await admin.from("skus_v2").select("parent_sku_id").in("id", ids);
        parentIds = ((data ?? []) as { parent_sku_id: string | null }[]).map((x) => x.parent_sku_id ?? "").filter(Boolean);
      }
      await autoReviewTasks(admin, await tasksForParents(admin, parentIds));
    } catch (e) { console.warn("[task-auto-review] after save", (e as Error).message); }
  });
}

/** เติมผลให้งานที่ยังไม่เคยเช็ก (readiness_core_ok ว่าง) ทีละ limit งาน — เรียกเบื้องหลังจากรายการงาน
 *  งานที่ไม่ผูกสินค้าจะได้ค่า null ต่อไป → จำกัดด้วย readiness_total (เคยคิดแถบแล้วและมีข้อเช็ก) กันวนเช็กซ้ำทุกรอบ */
export async function fillMissingAutoReview(admin: Admin, limit = 6): Promise<number> {
  const { data } = await admin.from("erp_creative_tasks").select("id").eq("is_active", true).in("status", WATCH).is("readiness_core_ok", null).gt("readiness_total", 0).order("updated_at", { ascending: false }).limit(limit);
  const ids = ((data ?? []) as { id: string }[]).map((x) => x.id);
  if (ids.length) await autoReviewTasks(admin, ids);
  return ids.length;
}

/** ตรวจรายวัน (ตาข่ายกันพลาด): ทุกงานที่ยังไม่ปิดในสถานะที่เฝ้า */
export async function runAutoReviewSweep(admin: Admin): Promise<{ checked: number; moved: number; errors: number }> {
  const { data } = await admin.from("erp_creative_tasks").select("id").eq("is_active", true).in("status", WATCH).limit(400);
  const res = await autoReviewTasks(admin, ((data ?? []) as { id: string }[]).map((x) => x.id));
  return { checked: res.length, moved: res.filter((r) => r.moved).length, errors: res.filter((r) => r.error).length };
}
