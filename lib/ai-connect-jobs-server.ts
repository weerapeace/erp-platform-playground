/**
 * 🧩 งานที่ Claude ทำได้ — ฝั่งเซิร์ฟเวอร์ (โหลดงาน · ชุดแม่แบบ · แผนช่องของสินค้าชิ้นหนึ่ง)
 * กติกาอยู่ใน lib/ai-connect-jobs (pure) · ใช้ที่ /api/ai-connect/jobs + เครื่องมือ start_job (lib/mcp/erp-job-tools-server)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { DRAFT_SETUP_KEY, normalizeSetup, templateFor, templateInstruction, type DraftSetup } from "@/lib/ai-draft-setup";
import { loadProductWritingFacts } from "@/lib/product-writing-context-server";
import { AI_PARENT_EXTRA_FIELDS, AI_TEXT_FIELDS } from "@/lib/ai-connect";
import {
  SKU_JOB_FIELDS, buildJobPlan, cleanFieldStates, resolveJobFields,
  type AiJob, type JobOverride, type JobOverwrite, type PlanItem,
} from "@/lib/ai-connect-jobs";

type Admin = ReturnType<typeof supabaseAdmin>;

export const JOB_COLS = "id, name, description, shortcuts, fields, overwrite, theme_id, overrides, sort_order, archived_at, updated_at, updated_by_name";

export function rowToJob(r: Record<string, unknown>): AiJob {
  return {
    id: String(r.id), name: String(r.name ?? ""), description: String(r.description ?? ""),
    shortcuts: Array.isArray(r.shortcuts) ? (r.shortcuts as unknown[]).map(String) : [],
    fields: cleanFieldStates(r.fields, true),
    overwrite: (r.overwrite === "ask" || r.overwrite === "all" ? r.overwrite : "empty") as JobOverwrite,
    theme_id: (r.theme_id as string | null) ?? null,
    overrides: Array.isArray(r.overrides) ? (r.overrides as JobOverride[]) : [],
    sort_order: Number(r.sort_order) || 0,
    archived_at: (r.archived_at as string | null) ?? null, updated_at: (r.updated_at as string | null) ?? null,
    updated_by_name: (r.updated_by_name as string | null) ?? null,
  };
}

/** งานทั้งหมด (archived = รวมถังขยะ) เรียงตามลำดับ */
export async function loadJobs(admin: Admin, opts: { archived?: boolean } = {}): Promise<AiJob[]> {
  let q = admin.from("erp_ai_connect_jobs").select(JOB_COLS).order("sort_order", { ascending: true }).order("created_at", { ascending: true }).limit(100);
  if (!opts.archived) q = q.is("archived_at", null);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map(rowToJob);
}

/** ชุดแม่แบบ (Theme) ตัวเดียวกับปุ่ม AI ในหน้า ERP */
export async function loadDraftSetup(admin: Admin): Promise<DraftSetup> {
  const { data } = await admin.from("ui_config").select("value").eq("key", DRAFT_SETUP_KEY).maybeSingle();
  return normalizeSetup((data as { value?: unknown } | null)?.value ?? null);
}

const filled = (v: unknown): boolean => {
  if (v === null || v === undefined) return false;
  if (typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v) && v > 0;
  const s = String(v).trim();
  return !!s && s !== "none";
};

export type JobPlanResult = {
  product: { id: string; code: string | null; name: string | null };
  items: PlanItem[];
  applied: string[];
  theme: { id: string; name: string; instruction: string } | null;
  sku_count: number;
};

/** แผนช่องของงานนี้กับสินค้าชิ้นนี้ · null = ไม่พบสินค้า */
export async function planJobForProduct(admin: Admin, job: AiJob, parentId: string, lang: "th" | "en"): Promise<JobPlanResult | null> {
  const [wf, setup] = await Promise.all([loadProductWritingFacts(admin, parentId), loadDraftSetup(admin)]);
  if (!wf) return null;
  const p = wf.p as Record<string, unknown>;
  const has: Record<string, boolean> = {};
  for (const f of AI_TEXT_FIELDS) has[f.key] = filled(p[f.key]);
  for (const f of AI_PARENT_EXTRA_FIELDS) has[f.key] = filled(p[f.key]);
  // สี SKU ลูก: "มีค่า" ก็ต่อเมื่อทุกตัวมีสีแล้ว (ตัวไหนว่าง = ยังต้องเติม)
  for (const f of SKU_JOB_FIELDS) has[f.key] = wf.skus.length > 0 && wf.skus.every((k) => filled(k[f.col]));
  const { fields, applied } = resolveJobFields(job, { brandId: wf.brandId, ruleIds: wf.ruleIds });
  let items = buildJobPlan(fields, job.overwrite, has, lang);
  if (!wf.skus.length) items = items.map((it) => (it.group === "sku" ? { ...it, action: "skip", checked: false, note: lang === "en" ? "no child SKUs" : "ไม่มี SKU ลูก" } : it));
  const live = setup.templates.filter((t) => !t.archived);
  const tpl = (job.theme_id ? live.find((t) => t.id === job.theme_id) : null) ?? templateFor(setup, wf.brandId);
  return {
    product: { id: wf.p.id, code: wf.p.code, name: wf.p.name_th },
    items, applied,
    theme: tpl ? { id: tpl.id, name: tpl.name, instruction: templateInstruction(tpl) } : null,
    sku_count: wf.skus.length,
  };
}
