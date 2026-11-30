/**
 * 🧩 ใช้แม่แบบงาน (Template) ตอนสร้างงาน — ฝั่งเซิร์ฟเวอร์ (pure + ตัวโหลด)
 *   กติกาเดียวกับหน้าสร้างงาน (app/tasks/create-task-modal → applyTemplate):
 *   ประเภทงาน/ความสำคัญ/ร้าน/แบรนด์/รายละเอียด/ผู้ตรวจ/วันส่ง (+due_offset_days) จากแม่แบบ · งานย่อย (ข้ามชนิดที่โหมดใหม่ไม่ต้องมี)
 *   · งานย่อยที่แม่แบบไม่ได้ใส่คน = ใส่ผู้รับผิดชอบงานหลักให้ · คอนเทนต์พ่วง · แม่แบบบังคับ Parent SKU
 *   ⚠️ งานเรียงพิมพ์ (งานย่อย arrange_print) ต้องเลือกรูป/ขนาดในหน้าเว็บ → ไม่รองรับที่นี่
 * ใช้ที่: ประตู Claude create_task (lib/mcp/erp-task-tools-server)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { templateShownInWizard } from "@/lib/task-template-visibility";
import type { CreateTaskBody } from "@/lib/creative-task-create-server";

type Admin = ReturnType<typeof supabaseAdmin>;

// ── โหมดทำงานสินค้า (ตัวเดียวกับ app/tasks/product-edit-mode — ย้ายส่วน pure มาไว้ที่นี่) ──
export const PRODUCT_MODE_KEY = "tasks_product_edit_mode";
export type ProductEditMode = "legacy" | "direct";
export type ProductModeCfg = { types: Record<string, { mode: ProductEditMode; since: string | null; skip_subtasks?: string[] }> };
export const DEFAULT_SKIP_SUBTASKS = ["images", "description_image", "description_text"];
export function isDirectType(cfg: ProductModeCfg | null, taskType: string | null | undefined): boolean {
  return !!cfg && !!taskType && cfg.types[taskType]?.mode === "direct";
}
export function skippedSubtaskTypes(cfg: ProductModeCfg | null, taskType: string | null | undefined): string[] {
  if (!isDirectType(cfg, taskType)) return [];
  return cfg!.types[taskType as string].skip_subtasks ?? DEFAULT_SKIP_SUBTASKS;
}

export type TaskTemplateRow = {
  id: string; name: string; task_type: string | null; default_priority: string | null; brand_id: string | null; description: string | null;
  platforms: string[] | null; steps: { title: string; description?: string | null; required_before_next?: boolean; assignee_ids?: string[]; type?: string | null; config?: Record<string, unknown> }[] | null;
  content_items: { title: string; post_type?: string | null; platforms?: string[]; assignee_id?: string | null; assignee_ids?: string[] }[] | null;
  default_reviewer_id: string | null; default_reviewer_ids: string[] | null; due_offset_days: number | null; require_parent_sku: boolean | null;
  wizard_visibility: string | null; no_brand_only: boolean | null; is_active: boolean | null;
};
const TPL_COLS = "id, name, task_type, default_priority, brand_id, description, platforms, steps, content_items, default_reviewer_id, default_reviewer_ids, due_offset_days, require_parent_sku, wizard_visibility, no_brand_only, is_active";

export async function loadTemplateContext(admin: Admin): Promise<{ templates: TaskTemplateRow[]; modeCfg: ProductModeCfg; defaultReviewers: string[] }> {
  const [{ data: tp }, { data: mode }, { data: rv }] = await Promise.all([
    admin.from("erp_creative_task_templates").select(TPL_COLS).eq("is_active", true).order("name").limit(200),
    admin.from("ui_config").select("value").eq("key", PRODUCT_MODE_KEY).maybeSingle(),
    admin.from("ui_config").select("value").eq("key", "creative_default_reviewers").maybeSingle(),
  ]);
  const mv = (mode as { value?: { types?: ProductModeCfg["types"] } } | null)?.value;
  const rvs = ((rv as { value?: { reviewers?: { id: string }[] } } | null)?.value?.reviewers ?? []).map((r) => r?.id).filter((x): x is string => !!x);
  return { templates: (tp ?? []) as TaskTemplateRow[], modeCfg: { types: mv?.types ?? {} }, defaultReviewers: rvs };
}

/** แม่แบบที่โชว์ในหน้าสร้างงานสำหรับแบรนด์นี้ (กติกาเดียวกับหน้าเว็บ) */
export const templatesFor = (all: TaskTemplateRow[], brandId: string | null) => all.filter((t) => templateShownInWizard(t, brandId));

/** หาแม่แบบจากชื่อที่พูด/พิมพ์ (ตรงก่อน → มีคำนี้อยู่) */
export function matchTemplate(list: TaskTemplateRow[], q: string): { hit: TaskTemplateRow | null; similar: TaskTemplateRow[] } {
  const s = q.trim().toLowerCase();
  if (!s) return { hit: null, similar: [] };
  const exact = list.find((t) => t.name.trim().toLowerCase() === s);
  if (exact) return { hit: exact, similar: [] };
  const partial = list.filter((t) => t.name.toLowerCase().includes(s) || s.includes(t.name.toLowerCase()));
  return partial.length === 1 ? { hit: partial[0], similar: [] } : { hit: null, similar: partial };
}

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** รวมค่าจากแม่แบบเข้ากับค่าที่ผู้ใช้สั่ง (ค่าที่ผู้ใช้สั่งชนะ เว้นแต่ช่องที่หน้าเว็บให้แม่แบบเป็นคนกำหนด) */
export function bodyFromTemplate(
  tpl: TaskTemplateRow | null,
  input: { title: string; brand_id: string | null; assignee_ids: string[]; due_date: string | null; parent_sku_ids: string[]; task_type: string | null; priority: string; description: string | null },
  ctx: { modeCfg: ProductModeCfg; defaultReviewers: string[]; today: string },
): { body: CreateTaskBody; error?: string; subtasks: string[]; content: string[] } {
  const reviewers = tpl?.default_reviewer_ids?.length ? tpl.default_reviewer_ids : tpl?.default_reviewer_id ? [tpl.default_reviewer_id] : ctx.defaultReviewers;
  const taskType = tpl?.task_type ?? input.task_type;
  const due = input.due_date ?? (tpl?.due_offset_days != null ? addDays(ctx.today, tpl.due_offset_days) : null);
  if (tpl && (tpl.steps ?? []).some((s) => s.type === "arrange_print"))
    return { body: { title: input.title }, error: "This template is a print-arrangement job — create it in the ERP (it needs pictures and sizes picked on screen).", subtasks: [], content: [] };
  if (tpl?.require_parent_sku && !input.parent_sku_ids.length)
    return { body: { title: input.title }, error: `Template "${tpl.name}" needs at least one product (Parent SKU) — ask the user which product.`, subtasks: [], content: [] };
  const skip = skippedSubtaskTypes(ctx.modeCfg, taskType);
  const steps = (tpl?.steps ?? []).filter((s) => s?.title?.trim() && !skip.includes(s.type ?? "custom"));
  const content = (tpl?.content_items ?? []).filter((c) => c?.title?.trim());
  return {
    body: {
      title: input.title, description: input.description ?? tpl?.description ?? null, task_type: taskType,
      brand_id: tpl?.brand_id ?? input.brand_id, priority: tpl?.default_priority ?? input.priority,
      platforms: tpl?.platforms ?? [], assignee_ids: input.assignee_ids, assignee_id: input.assignee_ids[0] ?? null, reviewer_ids: reviewers,
      start_date: ctx.today, due_date: due, parent_sku_ids: input.parent_sku_ids, parent_sku_id: input.parent_sku_ids[0] ?? null,
      subtasks: steps.map((s) => ({
        title: s.title.trim(), description: s.description ?? null, required_before_next: !!s.required_before_next, type: s.type ?? "custom", config: s.config ?? {},
        assignee_ids: s.assignee_ids?.length ? s.assignee_ids : input.assignee_ids,
      })),
      content_items: content,
    },
    subtasks: steps.map((s) => s.title.trim()), content: content.map((c) => c.title.trim()),
  };
}
