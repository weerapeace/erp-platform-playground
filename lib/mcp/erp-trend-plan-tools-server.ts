/**
 * 🧰 เครื่องมือประตู ERP — เทรนด์ + แผนงานประจำเดือน (สเปก 2026-12-06)
 *   list_trends / get_trend   = หน้าเทรนด์ /tasks/trends (erp_creative_trends) — สิทธิ์ tasks.view · อ่านอย่างเดียว
 *   list_content_plan         = รอบงานประจำเดือน (content_plan_recurring + occurrences) — tasks.view · อ่านอย่างเดียว (ไม่สร้างงานอัตโนมัติจากที่นี่)
 *   create_plan_task          = สร้างงาน WIP จากรอบหนึ่ง — ไม่ใส่ confirm = ดูตัวอย่าง · confirm=true หลังผู้ใช้ตกลง · undo=true ย้อนภายใน 24 ชม. (งานที่ตัวเองสร้าง)
 * ถูกเรียกจาก runTool (lib/mcp/erp-tools-server · audit เดียว) · ตรรกะรอบ = lib/content-plan-recurring-server (ชุดเดียวกับหน้าเว็บ)
 */
import { appBaseUrl } from "@/lib/app-url";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { decorateTrends, TREND_COLS } from "@/lib/creative-trends-server";
import { loadPlanOccurrences, loadPlanRules, createTaskForOccurrence, resetOccurrence, bkkToday } from "@/lib/content-plan-recurring-server";
import { addDaysKey, campaignDatesFor, occurrenceTaskTitle, OCC_STATUS_META, ruleLabel } from "@/lib/content-plan-recurring-rules";
import { imageUrl } from "@/lib/mcp/erp-content-tools-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const link = (p: string) => `${appBaseUrl()}${p}`;
const PLAN_LINK = "/tasks/content-calendar?cal=plan";

export const TREND_PLAN_TOOLS = [
  {
    name: "list_trends",
    title: "Trends — list",
    description: "Trends saved in the ERP Trends page: title, what it is, how we will use it, platforms, seen date, valid-until date, brand, colours (hex), reference image links, erp_link. Default = only trends still valid (not archived, not past valid-until). Read only.",
    inputSchema: {
      type: "object",
      properties: {
        search: { type: "string", description: "Words in the title / description" },
        include_expired: { type: "boolean", description: "Also show archived or expired trends" },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "Default 20" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_trend",
    title: "One trend in detail",
    description: "Everything about one trend: what it is, how we will use it, where it was seen (platforms + source link), seen / valid-until dates, colours, all reference image links, erp_link.",
    inputSchema: {
      type: "object",
      properties: { trend: { type: "string", description: "Trend id, or words of its title" } },
      required: ["trend"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "list_content_plan",
    title: "Content plan — monthly recurring jobs",
    description: "Monthly recurring content jobs (e.g. payday banner on the 25th, double-digit day 12.12) and their rounds in a date range: campaign date, due date, status (planned / task created / done / skipped), linked task number, plus the job templates. Read only — creating a task is create_plan_task.",
    inputSchema: {
      type: "object",
      properties: {
        from: { type: "string", description: "YYYY-MM-DD (default today)" },
        to: { type: "string", description: "YYYY-MM-DD (default from + 45 days, max 120 days)" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "create_plan_task",
    title: "Create a WIP task from a plan round",
    description: "Turn one round of a monthly recurring job into a task on the WIP board (uses the job's template, assignee, brand; due = campaign date minus lead days). Call WITHOUT confirm first and show the preview; call again with confirm=true only after the user says yes. undo=true (within 24 h, tasks you created) removes the task and puts the round back to planned.",
    inputSchema: {
      type: "object",
      properties: {
        job: { type: "string", description: "Recurring job id or words of its name (from list_content_plan)" },
        campaign_date: { type: "string", description: "YYYY-MM-DD campaign date of the round" },
        confirm: { type: "boolean" },
        undo: { type: "boolean" },
      },
      required: ["job", "campaign_date"],
      additionalProperties: false,
    },
  },
] as const;

export type TrendPlanToolName = (typeof TREND_PLAN_TOOLS)[number]["name"];
export const isTrendPlanTool = (v: string): v is TrendPlanToolName => TREND_PLAN_TOOLS.some((t) => t.name === v);

type TrendRow = Awaited<ReturnType<typeof decorateTrends>>[number];
const trendOut = (t: TrendRow, full: boolean, themeNames?: Map<string, string>) => ({
  id: t.id, title: t.title, what_it_is: t.summary, how_we_use_it: t.how_to_use,
  platforms: t.platforms, source_url: full ? t.source_url : undefined,
  seen_on: t.start_date, valid_until: t.end_date, still_valid: t.is_valid, brand: t.brand_name,
  colors: t.colors, reference_images: (full ? t.ref_images : t.ref_images.slice(0, 2)).map((k) => imageUrl(k)).filter(Boolean),
  reference_image_count: t.ref_images.length,
  image_notes: full ? t.ref_images.map((k, i) => ({ image: i + 1, category: (t.ref_meta[k]?.themes ?? []).map((id) => themeNames?.get(id)).filter(Boolean).join(", ") || t.ref_meta[k]?.cat, note: t.ref_meta[k]?.note, source_link: t.ref_meta[k]?.link })).filter((x) => x.category || x.note || x.source_link) : undefined,
  erp_link: link(`/tasks/trends/${t.id}`),
});

export async function runTrendPlanTool(ctx: AiConnectCtx, name: TrendPlanToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.view")) return err("This account has no permission to view trends / the content plan (tasks.view).");

  if (name === "list_trends" || name === "get_trend") {
    const { data, error } = await ctx.admin.from("erp_creative_trends").select(TREND_COLS)
      .order("updated_at", { ascending: false }).limit(300);
    if (error) return err("Couldn't load trends. Try again in a moment.");
    const all = await decorateTrends(ctx.admin, (data ?? []) as Record<string, unknown>[]);
    if (name === "get_trend") {
      const q = str(args.trend, 120);
      if (!q) return err("Give a trend id or title words.");
      const hit = UUID.test(q) ? all.find((t) => t.id === q) : all.find((t) => t.title.toLowerCase().includes(q.toLowerCase()));
      if (!hit) return err(`No trend matches "${q}". Use list_trends to see them.`);
      // หมวดย่อยของรูป (ประเภท › หมวด) — โหลดไม่ได้ก็ยังตอบส่วนอื่น
      const { data: th } = await ctx.admin.from("erp_trend_themes").select("id, name, parent_id, is_active").limit(1000);
      const byId = new Map(((th ?? []) as { id: string; name: string; parent_id: string | null; is_active: boolean }[]).map((x) => [x.id, x]));
      const names = new Map([...byId.values()].flatMap((x) => { const p = x.parent_id ? byId.get(x.parent_id) : null; return x.is_active && p?.is_active ? [[x.id, `${p.name} › ${x.name}`] as [string, string]] : []; }));
      return json(trendOut(hit, true, names));
    }
    const q = str(args.search, 80).toLowerCase();
    const limit = Math.min(50, Math.max(1, Number(args.limit) || 20));
    const rows = all
      .filter((t) => (args.include_expired === true ? true : t.is_valid))
      .filter((t) => !q || `${t.title} ${t.summary ?? ""} ${t.how_to_use ?? ""}`.toLowerCase().includes(q))
      .sort((a, b) => String(b.start_date ?? b.updated_at).localeCompare(String(a.start_date ?? a.updated_at)));
    return json({ total: rows.length, trends: rows.slice(0, limit).map((t) => trendOut(t, false)), page_link: link("/tasks/trends") });
  }

  if (name === "list_content_plan") {
    const from = DATE.test(str(args.from, 10)) ? str(args.from, 10) : bkkToday();
    let to = DATE.test(str(args.to, 10)) ? str(args.to, 10) : addDaysKey(from, 45);
    if (to < from) return err("'to' must be on or after 'from'.");
    if (to > addDaysKey(from, 120)) to = addDaysKey(from, 120);
    const r = await loadPlanOccurrences(ctx.admin, from, to, { autoCreate: false });
    return json({
      from, to,
      rounds: r.occurrences.map((o) => ({
        job: o.name, job_id: o.recurring_id, campaign_date: o.campaign_date, due_date: o.due_date,
        status: o.status, status_label: OCC_STATUS_META[o.status].en, task_no: o.task_no,
        task_link: o.task_id ? link(`/tasks?task=${o.task_id}`) : null, auto_create: o.auto_create,
      })),
      jobs: r.rules.map((x) => ({ id: x.id, name: x.name, repeats: ruleLabel(x), due_days_before: x.lead_days, assignee: x.assignee_name ?? null, brand: x.brand_name ?? null, template: x.template_name ?? null, auto_create: x.auto_create })),
      page_link: link(PLAN_LINK),
      hint: "Status 'planned' rounds can become a task with create_plan_task (preview first).",
    });
  }

  // create_plan_task
  const jobQ = str(args.job, 120);
  const date = str(args.campaign_date, 10);
  if (!jobQ || !DATE.test(date)) return err("Give job (id or name) and campaign_date as YYYY-MM-DD.");
  const rules = await loadPlanRules(ctx.admin);
  const rule = UUID.test(jobQ) ? rules.find((r) => r.id === jobQ) : rules.find((r) => r.name.toLowerCase().includes(jobQ.toLowerCase()));
  if (!rule) return err(`No active recurring job matches "${jobQ}". Use list_content_plan.`);
  if (!campaignDatesFor(rule, date, date).length) return err(`${date} is not a round of "${rule.name}" (${ruleLabel(rule)}).`);
  const actor = { id: ctx.user.id, name: ctx.user.name };

  if (args.undo === true) {
    if (!ctx.can("tasks.create")) return err("This account has no permission (tasks.create).");
    const r = await resetOccurrence(ctx.admin, rule, date, actor, ctx.can("tasks.delete"));
    if (!r.ok) return err(r.error);
    return json({ ok: true, undone: true, removed_task: r.removed_task, message: r.removed_task ? `Task ${r.removed_task} removed; the round is back to planned.` : "The round is back to planned." });
  }

  if (!ctx.can("tasks.create")) return err("This account has no permission to create tasks (tasks.create).");
  const occ = (await loadPlanOccurrences(ctx.admin, date, date, { autoCreate: false, ruleIds: [rule.id] })).occurrences.find((o) => o.campaign_date === date);
  if (occ && (occ.status === "task_created" || occ.status === "done")) return err(`This round already has task ${occ.task_no ?? ""}${occ.task_id ? ` (${link(`/tasks?task=${occ.task_id}`)})` : ""}.`);
  const due = addDaysKey(date, -rule.lead_days);
  if (args.confirm !== true) {
    return json({
      preview: true,
      will_create: { title: occurrenceTaskTitle(rule, date), due_date: due, campaign_date: date, assignee: rule.assignee_name ?? null, brand: rule.brand_name ?? null, template: rule.template_name ?? null, note: rule.note },
      was_skipped: occ?.status === "skipped",
      next: "Show this to the user. Call again with confirm=true only after they say yes.",
    });
  }
  const r = await createTaskForOccurrence(ctx.admin, rule, date, ctx.user.id, { via: `ai_connect · ${viaLabel(ctx.token.client)}` });
  if (!r.ok) return err(r.error);
  return json({ ok: true, task_no: r.task_no, title: r.title, due_date: r.due_date, erp_link: link(`/tasks?task=${r.task_id}`), undo: "create_plan_task with undo=true within 24 h" });
}
