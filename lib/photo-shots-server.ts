/**
 * เช็กลิสต์รูปถ่าย — ฝั่ง server (กติกา = lib/photo-shots)
 *  • loadShotLists     = รายการช็อตต่อหมวดกลาง (ui_config photo_shot_lists)
 *  • loadShotState     = ช็อตที่ถ่าย/ติ๊กแล้วของงาน (erp_record_tasks module creative_task_shots)
 * ใช้โดย /api/creative-tasks/[id]/photo-shots + ความพร้อมสินค้า (lib/task-readiness-server)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { cleanShotLists, SHOT_LISTS_KEY, SHOT_MODULE_KEY, type ShotLists, type ShotStateMap } from "@/lib/photo-shots";

type Db = ReturnType<typeof supabaseAdmin>;

export async function loadShotLists(admin: Db): Promise<ShotLists> {
  const { data } = await admin.from("ui_config").select("value").eq("key", SHOT_LISTS_KEY).maybeSingle();
  return cleanShotLists((data as { value?: unknown } | null)?.value ?? null);
}

export type ShotRow = { id: string; issue_key: string | null; status: string; metadata: Record<string, unknown> | null; resolved_by: string | null; resolved_at: string | null };

export async function loadShotRows(admin: Db, taskId: string): Promise<ShotRow[]> {
  const { data } = await admin.from("erp_record_tasks").select("id, issue_key, status, metadata, resolved_by, resolved_at")
    .eq("module_key", SHOT_MODULE_KEY).eq("record_type", "creative_task").eq("record_id", taskId);
  return (data ?? []) as ShotRow[];
}

export function shotStateFromRows(rows: ShotRow[]): ShotStateMap {
  const out: ShotStateMap = {};
  for (const r of rows) {
    if (!r.issue_key) continue;
    const keys = Array.isArray(r.metadata?.image_keys) ? (r.metadata!.image_keys as unknown[]).filter((k): k is string => typeof k === "string") : [];
    out[r.issue_key] = { done: r.status === "resolved", image_keys: keys, by: r.resolved_by, at: r.resolved_at };
  }
  return out;
}

export async function loadShotState(admin: Db, taskId: string): Promise<ShotStateMap> {
  return shotStateFromRows(await loadShotRows(admin, taskId));
}
