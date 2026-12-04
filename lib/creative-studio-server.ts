/**
 * 🎨 Creative Studio — อ่านข้อมูลฝั่งเซิร์ฟเวอร์ (ใช้กับ /api/studio เท่านั้น)
 *   loadStudioProjects = รายการโปรเจกต์ + ชื่อแบรนด์ / สินค้า / ใบงาน / คนสร้าง (แปลง id → ชื่อในที่เดียว)
 *   loadStudioSizes    = ชุดขนาดแพลตฟอร์มจาก ui_config (ว่าง = ค่าเริ่มต้น)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { STUDIO_SIZES_KEY, STUDIO_TABLE, cleanSizes, isStudioStatus, sizesFromConfig, type StudioListRow, type StudioSize } from "@/lib/creative-studio";
import { STUDIO_REFS_TABLE, normalizeResult, type StudioRef } from "@/lib/creative-studio-refs";

type Row = {
  id: string; name: string; brand_id: string | null; sizes: unknown; parent_sku_ids: string[] | null;
  creative_task_id: string | null; status: string; cover_r2_key: string | null; note: string | null;
  created_by: string | null; updated_at: string; deleted_at: string | null;
};

const COLS = "id, name, brand_id, sizes, parent_sku_ids, creative_task_id, status, cover_r2_key, note, created_by, updated_at, deleted_at";

export async function loadStudioSizes(admin: SupabaseClient): Promise<StudioSize[]> {
  const { data } = await admin.from("ui_config").select("value").eq("key", STUDIO_SIZES_KEY).maybeSingle();
  return sizesFromConfig((data as { value?: unknown } | null)?.value);
}

export async function loadStudioProjects(admin: SupabaseClient, opts: { trash?: boolean; ids?: string[]; taskId?: string } = {}): Promise<StudioListRow[]> {
  let q = admin.from(STUDIO_TABLE).select(COLS).eq("is_active", !opts.trash);
  if (opts.ids) q = q.in("id", opts.ids);
  if (opts.taskId) q = q.eq("creative_task_id", opts.taskId);
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Row[];
  if (!rows.length) return [];

  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];
  const brandIds = uniq(rows.map((r) => r.brand_id));
  const skuIds = uniq(rows.flatMap((r) => r.parent_sku_ids ?? []));
  const taskIds = uniq(rows.map((r) => r.creative_task_id));
  const userIds = uniq(rows.map((r) => r.created_by));

  const [brands, skus, tasks, users] = await Promise.all([
    brandIds.length ? admin.from("brands").select("id, name").in("id", brandIds) : Promise.resolve({ data: [] }),
    skuIds.length ? admin.from("parent_skus_v2").select("id, code, name_th, cover_image_r2_key").in("id", skuIds) : Promise.resolve({ data: [] }),
    taskIds.length ? admin.from("erp_creative_tasks").select("id, task_no, title, cover_image_r2_key").in("id", taskIds) : Promise.resolve({ data: [] }),
    userIds.length ? admin.from("user_profiles").select("id, display_name, username").in("id", userIds) : Promise.resolve({ data: [] }),
  ]);
  const bMap = new Map(((brands.data ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const sMap = new Map(((skus.data ?? []) as { id: string; code: string | null; name_th: string | null; cover_image_r2_key: string | null }[])
    .map((s) => [s.id, { id: s.id, code: s.code ?? "", name: s.name_th ?? s.code ?? "", image_key: s.cover_image_r2_key }]));
  const tMap = new Map(((tasks.data ?? []) as { id: string; task_no: string | null; title: string | null; cover_image_r2_key: string | null }[])
    .map((t) => [t.id, t]));
  const uMap = new Map(((users.data ?? []) as { id: string; display_name: string | null; username: string | null }[])
    .map((u) => [u.id, u.display_name || u.username || null]));

  return rows.map((r) => {
    const products = (r.parent_sku_ids ?? []).map((id) => sMap.get(id)).filter((x): x is NonNullable<typeof x> => !!x);
    const task = r.creative_task_id ? tMap.get(r.creative_task_id) : undefined;
    const sz = cleanSizes(r.sizes, { allowEmpty: true });
    return {
      id: r.id, name: r.name, brand_id: r.brand_id, brand_name: r.brand_id ? bMap.get(r.brand_id) ?? null : null,
      status: isStudioStatus(r.status) ? r.status : "draft",
      sizes: sz.ok ? sz.sizes : [],
      products,
      creative_task: task ? { id: task.id, task_no: task.task_no, title: task.title ?? "" } : null,
      // รูปปก: ตั้งเอง → รูปสินค้าตัวแรก → รูปปกใบงาน
      cover_key: r.cover_r2_key || products.find((p) => p.image_key)?.image_key || task?.cover_image_r2_key || null,
      created_by: r.created_by, created_by_name: r.created_by ? uMap.get(r.created_by) ?? null : null,
      note: r.note, updated_at: r.updated_at, deleted_at: r.deleted_at,
    };
  });
}

// ── รอบ 2: รูปตัวอย่างของโปรเจกต์ (studio_references + คลังกลาง assets) ──

const REF_COLS = "id, project_id, asset_id, source_url, sort_order, ai_result, ai_model, ai_read_at, ai_edited_at, created_by, deleted_at, created_at";

/** รูปตัวอย่างของโปรเจกต์ (เรียงตาม sort_order) · trash = เฉพาะที่ลบเข้าถังขยะ · ids = เฉพาะแถวเหล่านี้ */
export async function loadStudioRefs(admin: SupabaseClient, projectId: string, opts: { trash?: boolean; ids?: string[] } = {}): Promise<StudioRef[]> {
  let q = admin.from(STUDIO_REFS_TABLE).select(REF_COLS).eq("project_id", projectId);
  if (opts.ids) q = q.in("id", opts.ids);
  else q = q.eq("is_active", !opts.trash);
  const { data } = await q.order("sort_order", { ascending: true }).order("created_at", { ascending: true }).limit(200);
  const rows = (data ?? []) as Record<string, unknown>[];
  const assetIds = [...new Set(rows.map((r) => r.asset_id as string))];
  const assets = new Map<string, { r2_key: string; title: string | null; width: number | null; height: number | null }>();
  if (assetIds.length) {
    const { data: a } = await admin.from("assets").select("id, r2_key, title, width, height").in("id", assetIds);
    for (const x of (a ?? []) as { id: string; r2_key: string; title: string | null; width: number | null; height: number | null }[]) assets.set(x.id, x);
  }
  return rows.map((r) => {
    const a = assets.get(r.asset_id as string);
    return {
      id: r.id as string, project_id: r.project_id as string, asset_id: r.asset_id as string,
      r2_key: a?.r2_key ?? null, title: a?.title ?? null, width: a?.width ?? null, height: a?.height ?? null,
      source_url: (r.source_url as string | null) ?? null, sort_order: Number(r.sort_order) || 0,
      ai_result: r.ai_result ? normalizeResult(r.ai_result) : null, ai_model: (r.ai_model as string | null) ?? null,
      ai_read_at: (r.ai_read_at as string | null) ?? null, ai_edited_at: (r.ai_edited_at as string | null) ?? null,
      created_by: (r.created_by as string | null) ?? null, deleted_at: (r.deleted_at as string | null) ?? null, created_at: r.created_at as string,
    };
  });
}
