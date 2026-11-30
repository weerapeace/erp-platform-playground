/**
 * 🧩 เครื่องมือ start_job — เริ่ม "งานที่ Claude ทำได้" ที่ตั้งไว้ในหน้า /account/ai-connect (แท็บงาน)
 *   คืนแผนช่อง (ทำ / ถามก่อน / ข้าม) ของงานนั้นกับสินค้าชิ้นนั้น + ชุดแม่แบบ (Theme) + กล่องติ๊กในแชต (MCP Apps ui://erp/job-checklist)
 *   กติกา lib/ai-connect-jobs · โหลด/คิดแผน lib/ai-connect-jobs-server · ถูกเรียกจาก runTool (lib/mcp/erp-tools-server · audit เดียว)
 */
import { appBaseUrl } from "@/lib/app-url";
import type { AiConnectCtx } from "@/lib/ai-connect-server";
import { getFieldAccessForRole } from "@/lib/field-permissions";
import { loadJobs, planJobForProduct } from "@/lib/ai-connect-jobs-server";
import { JOB_GROUPS, JOB_OVERWRITES, jobBrief, matchJob } from "@/lib/ai-connect-jobs";
import { JOB_CHECKLIST_URI } from "@/lib/mcp/job-checklist-view";
import { looksSpoken, spokenToCode } from "@/lib/voice-code";
import { searchParentSkus } from "@/lib/parent-sku-search-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean };
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const JOB_TOOLS = [
  {
    name: "start_job",
    title: "Start an ERP job (owner-configured)",
    description: "Start one of the jobs the owner configured in the ERP (whoami.jobs — e.g. 'ทำรายละเอียดสินค้า' / 'เติมสเปกจากรูป' / 'แปลเป็นอังกฤษ'). Call this FIRST when the user's request matches a job name or shortcut, e.g. 'ทำรายละเอียด KCPB018'. Returns which fields this job may write / must ask about / must not touch for that product (already-filled fields follow the job's overwrite rule), the description theme to follow, and shows the user a checklist to tick in apps that support it.",
    inputSchema: {
      type: "object",
      properties: {
        job: { type: "string", description: "Job name or shortcut as the user typed it" },
        code: { type: "string", description: "Product (Parent SKU) code, e.g. KCPB018" },
        id: { type: "string", description: "Product id (uuid) if known" },
      },
      required: ["job"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    _meta: { ui: { resourceUri: JOB_CHECKLIST_URI }, "ui/resourceUri": JOB_CHECKLIST_URI },
  },
] as const;
export type JobToolName = (typeof JOB_TOOLS)[number]["name"];
export const isJobTool = (v: string): v is JobToolName => JOB_TOOLS.some((t) => t.name === v);

async function resolveParent(ctx: AiConnectCtx, a: Record<string, unknown>): Promise<string | null> {
  const id = typeof a.id === "string" ? a.id.trim() : "";
  if (UUID.test(id)) return id;
  const raw = (typeof a.code === "string" ? a.code : id).trim();
  const code = ((looksSpoken(raw) ? spokenToCode(raw) : null) ?? raw).replace(/[%_]/g, "");   // พูดรหัสด้วยเสียงได้
  if (!code) return null;
  const { data } = await ctx.admin.from("parent_skus_v2").select("id").ilike("code", code).not("is_active", "is", false).limit(1);
  const hit = ((data ?? []) as { id: string }[])[0]?.id;
  if (hit) return hit;
  return (await searchParentSkus(ctx.admin, code, 3)).find((h) => (h.matched_sku ?? "").toLowerCase() === code.toLowerCase())?.id ?? null;   // รหัส SKU ลูก
}

export async function runJobTool(ctx: AiConnectCtx, _name: JobToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.view")) return err("This account has no permission to view products (products.view).");
  const jobs = await loadJobs(ctx.admin);
  if (!jobs.length) return err("No jobs are configured in the ERP yet. Work normally with get_product / save_product_text, or ask an admin to add jobs at /account/ai-connect.");
  const job = matchJob(jobs, String(args.job ?? ""));
  if (!job) {
    return { content: [{ type: "text", text: JSON.stringify({ error: "No job matched that name.", jobs: jobs.map(jobBrief), next: "Ask the user which job they mean (numbered list), then call start_job again." }, null, 1) }], isError: true };
  }
  const parentId = await resolveParent(ctx, args);
  if (!parentId) return err(`Product not found for job "${job.name}". Use find_products to get the code, then call start_job again.`);

  const uiLang = ctx.lang === "th" ? "th" : "en";
  const [plan, access] = await Promise.all([
    planJobForProduct(ctx.admin, job, parentId, uiLang),
    getFieldAccessForRole(ctx.admin, "parent_skus_v2", ctx.user.role),
  ]);
  if (!plan) return err("Product not found.");
  const hidden = new Set(access.hiddenCols);
  const noPerm = uiLang === "th" ? "ไม่มีสิทธิ์ช่องนี้" : "no permission for this field";
  const items = plan.items.map((it) => (hidden.has(it.key) ? { ...it, action: "skip" as const, checked: false, note: noPerm } : it));
  const ow = JOB_OVERWRITES.find((o) => o.key === job.overwrite)!;
  const pick = (a: string) => items.filter((it) => it.action === a).map((it) => ({ field: it.key, label: it.label, note: it.note }));

  const forModel = {
    job: { name: job.name, description: job.description || undefined },
    product: { ...plan.product, erp_link: `${appBaseUrl()}/master/parent-skus?open=${plan.product.id}` },
    save_mode: ctx.mode,
    already_filled_rule: `${job.overwrite} — ${ow.hint}`,
    applied_overrides: plan.applied.length ? plan.applied : undefined,
    fields: { write: pick("do"), ask_user_first: pick("ask"), do_not_touch: pick("skip").map((x) => x.field) },
    description_theme: plan.theme ? { name: plan.theme.name, instruction: plan.theme.instruction } : undefined,
    how_to_run: [
      "1. Show the user the fields as a short numbered list grouped as 'write' and 'ask first' (apps that support it also show a checklist box above — the user may tick it and press Start, which sends you a message ending with [fields: …]). Wait for their choice; default = the 'write' + 'ask_user_first' fields.",
      "2. Then call get_product and get_product_images (look at the photos yourself — spec sizes are often in the gallery images).",
      "3. Write only the chosen fields. For 'ask_user_first' fields ask before filling (pick lists: get_field_options; numbers only from spec photos — never guess). Never change do_not_touch fields.",
      "4. Preview old → new per field, save only after a clear yes: text fields with save_product_text, spec/pick-list fields and child SKU colors (sku_color_th → color_th, sku_color → color) with save_product_fields.",
    ],
  };
  const structured = {
    job: { id: job.id, name: job.name },
    product: plan.product,
    lang: uiLang,
    overwrite_label: ow.th === "เติมเฉพาะช่องว่าง" && uiLang === "en" ? "fills empty fields only" : uiLang === "en" ? (job.overwrite === "ask" ? "asks before overwriting" : "may overwrite") : ow.th,
    theme: plan.theme?.name ?? null,
    applied: plan.applied,
    groups: JOB_GROUPS.map((g) => ({ key: g.key, label: uiLang === "en" ? g.en : g.th })),
    items: items.map(({ key, label, group, action, checked, note }) => ({ key, label, group, action, checked, note })),
  };
  return { content: [{ type: "text", text: JSON.stringify(forModel, null, 1) }], structuredContent: structured };
}
