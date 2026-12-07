/**
 * 🧰 เครื่องมือประตู ERP — แผนโปรโมท (หน้าวางแผนคอนเทนต์ /tasks/content-calendar?cal=plan) · สเปกภาคผนวก รอบ 6
 *   list_plan_items      อ่าน: แผนในช่วง/เดือน + ความคืบหน้าโพสต์/งาน + เลยกำหนด + ยังไม่มีโพสต์
 *   models_without_plan  อ่าน: รุ่นที่ยังไม่มีแผนโปรโมทในช่วงนั้น + ยอดขาย 30 วัน + สต็อก (ไม่มีต้นทุน)
 *   model_sales_stock    อ่าน: ยอดขาย/สต็อกรายรุ่น (ช่วยตัดสินใจ)
 *   create_plan_item     เขียน: แผน + โพสต์ร่างในปฏิทิน + งานทีม ในการยืนยันครั้งเดียว · ย้อนได้ทั้งชุด
 *   update_plan_item     เขียน: แก้แผน + เพิ่มโพสต์/งาน · ย้อนได้
 *   delete_plan_item     เขียน: ลบแบบเก็บไว้ (โพสต์/งานที่ผูกไว้ไม่ถูกลบ) · ย้อน = กู้คืน
 * ไม่ใส่ confirm = ดูตัวอย่าง · confirm=true หลังผู้ใช้ตกลง · undo="<แผน>" (24 ชม.) หรือ undo_last (3 ชม.)
 * audit: action ai_connect.plan (op create/update/delete + post_ids/task_ids ไว้ย้อน) · ตรรกะ = lib/content-plan-items-server (ทางเดียวกับหน้าเว็บ)
 * ถูกเรียกจาก runTool (lib/mcp/erp-tools-server · audit การเรียกเครื่องมือ)
 */
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit, auditDiff } from "@/lib/audit";
import { viaLabel, type AiConnectCtx } from "@/lib/ai-connect-server";
import { searchParentSkus } from "@/lib/parent-sku-search-server";
import { bodyFromTemplate, loadTemplateContext, matchTemplate, templatesFor } from "@/lib/task-template-apply";
import type { CreateTaskBody } from "@/lib/creative-task-create-server";
import { addDays, goalMeta, isDateKey, monthRange, pct, postGoal, statusFrom, statusMeta, type PlanStatus, type UpcomingItem } from "@/lib/content-plan-items";
import {
  bkkToday, cleanPlanPatch, createPlanPosts, createPlanRow, createPlanTask, findPlans, loadPlanItems, previewPlanPosts, setPlanActive, trashPlanBatch, updatePlanRow,
  type PlanItem,
} from "@/lib/content-plan-items-server";
import { loadModelSalesStock, type ModelSalesStock, type ModelSort } from "@/lib/model-sales-stock-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
type Raw = Record<string, unknown>;
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const like = (q: string) => q.replace(/[%_,()]/g, " ").trim();
const T = (ctx: AiConnectCtx, th: string, en: string) => (ctx.lang === "th" ? th : en);
const link = (p: string) => `${appBaseUrl()}${p}`;
const planLink = (id: string) => link(`/tasks/content-calendar?cal=plan&plan=${id}`);
const PLAN_ACTION = "ai_connect.plan";
const UNDO_HOURS = 24;
const MAX_TASKS = 10;

// ── นิยามเครื่องมือ (คำอธิบายภาษาอังกฤษกลาง ๆ ใช้ได้ทุกโมเดล) ──
const POSTS_SCHEMA = {
  type: "object",
  description: "Draft posts to put in the Content Calendar for this plan (needs plan dates). per_week = posts per week; share=true (default) = one post covers all the plan's platforms, false = one post per platform. Days already passed and days that already have a post of this plan are skipped.",
  properties: {
    per_week: { type: "integer", minimum: 1, maximum: 7 },
    weekdays: { type: "array", items: { type: "string" }, description: "Optional days, e.g. ['tue','fri'] (default spreads them over the week)" },
    time: { type: "string", description: "HH:mm Thai time (default 19:00)" },
    share: { type: "boolean" },
    platforms: { type: "array", items: { type: "string" }, description: "Default = the plan's platforms" },
    brief: { type: "string", description: "Brief written into every draft post" },
  },
  required: ["per_week"],
  additionalProperties: false,
} as const;
const TASKS_SCHEMA = {
  type: "array",
  description: `Team tasks linked to this plan (max ${MAX_TASKS}). Brand and products default to the plan's.`,
  items: {
    type: "object",
    properties: {
      title: { type: "string" },
      assignees: { type: "array", items: { type: "string" }, description: "People's names" },
      due_date: { type: "string", description: "YYYY-MM-DD" },
      template: { type: "string", description: "Task template name (optional)" },
      description: { type: "string" },
    },
    required: ["title"],
    additionalProperties: false,
  },
} as const;
const UPCOMING_SCHEMA = {
  type: "array",
  description: "Models not on sale yet that this plan is for: a name and/or a design sheet code, plus the expected arrival date.",
  items: {
    type: "object",
    properties: { name: { type: "string" }, design_sheet: { type: "string", description: "Design sheet code or id" }, expected_date: { type: "string", description: "YYYY-MM-DD" } },
    additionalProperties: false,
  },
} as const;
const PLAN_FIELDS = {
  title: { type: "string" },
  brand: { type: "string", description: "Brand name or id" },
  goal: { type: "string", description: "push_sales | launch | clear_stock | other (Thai words also accepted)" },
  month: { type: "string", description: "YYYY-MM — shortcut for start/end = that whole month" },
  start_date: { type: "string", description: "YYYY-MM-DD" },
  end_date: { type: "string", description: "YYYY-MM-DD" },
  platforms: { type: "array", items: { type: "string" }, description: "e.g. facebook, instagram, tiktok, shopee, lazada, line_oa, youtube (FB/IG/TT accepted)" },
  products: { type: "array", items: { type: "string" }, description: "Parent product codes or words (models on sale)" },
  upcoming: UPCOMING_SCHEMA,
  owner: { type: "string", description: "Person's name" },
  note: { type: "string" },
  status: { type: "string", description: "planned | doing | done | skipped" },
  under_campaign: { type: "string", description: "Umbrella campaign name or id (e.g. 12.12) — the plan becomes a sub-plan and its progress rolls up. 'none' removes it." },
  post_target: { type: "integer", minimum: 0, maximum: 1000, description: "How many posts the plan aims for" },
} as const;

export const PLAN_ITEM_TOOLS = [
  {
    name: "list_plan_items",
    title: "Promotion plans — list",
    description: "Promotion plans on the content planning page: title, brand, goal, dates, platforms, products, upcoming models, owner, status (planned / doing / done / skipped), progress (posts ready / total, tasks done / total), overdue days, whether it still has no posts, umbrella campaign, erp_link. Default = plans overlapping the current month. overdue_only = open plans whose end date has passed (any date). Read only.",
    inputSchema: {
      type: "object",
      properties: {
        month: { type: "string", description: "YYYY-MM" },
        from: { type: "string", description: "YYYY-MM-DD" },
        to: { type: "string", description: "YYYY-MM-DD" },
        status: { type: "string", description: "planned | doing | done | skipped | open (planned+doing)" },
        overdue_only: { type: "boolean" },
        without_posts_only: { type: "boolean", description: "Open plans that have no posts yet" },
        brand: { type: "string" },
        search: { type: "string", description: "Words in the plan title" },
        include_campaigns: { type: "boolean", description: "Also list umbrella campaigns with rolled-up progress" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "models_without_plan",
    title: "Models with no promotion plan",
    description: "Product models (parent SKUs) selling on the shops that have no open promotion plan in a date range, with units sold in the last 30 days, shop stock, system stock, days of stock left and a hint (best seller / low stock / slow with high stock). Default range = today + 30 days. sort: best (most sold) | slow (high stock, slow sales — clear-stock candidates) | stock. No cost data. Read only.",
    inputSchema: {
      type: "object",
      properties: {
        month: { type: "string", description: "YYYY-MM" }, from: { type: "string" }, to: { type: "string" },
        brand: { type: "string" },
        sort: { type: "string", enum: ["best", "slow", "stock"] },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "Default 15" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "model_sales_stock",
    title: "Sales and stock per model",
    description: "Units sold (30 and 14 days), orders waiting to ship, shop stock, system stock (all warehouses), days of stock left and promotion plans per product model — give products (codes or words) or a brand. Helps decide what to promote. No cost data. Read only.",
    inputSchema: {
      type: "object",
      properties: {
        products: { type: "array", items: { type: "string" } },
        brand: { type: "string" },
        sort: { type: "string", enum: ["best", "slow", "stock"] },
        limit: { type: "integer", minimum: 1, maximum: 50 },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "create_plan_item",
    title: "Create a promotion plan (+ draft posts + tasks)",
    description: `Create a promotion plan on the content planning page, optionally with draft posts in the Content Calendar (posts) and team tasks (tasks) — all linked to the plan, created together after ONE confirmation. Call WITHOUT confirm first and show the preview (plan, every post date, every task); call again with the same arguments and confirm=true only after the user says yes. Nothing is published to any platform. Undo within ${UNDO_HOURS} h: undo = the plan title or id (removes the plan and the posts/tasks it created — soft delete, restorable), or undo_last.`,
    inputSchema: {
      type: "object",
      properties: { ...PLAN_FIELDS, posts: POSTS_SCHEMA, tasks: TASKS_SCHEMA, confirm: { type: "boolean" }, undo: { type: "string", description: "Plan title or id to undo the last change you made to it" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "update_plan_item",
    title: "Edit a promotion plan (+ add posts / tasks)",
    description: `Edit a plan's fields and/or add draft posts (add_posts) or tasks (add_tasks) to it. products replaces the list; products_add / products_remove change it. Call WITHOUT confirm first (shows old → new), then confirm=true after a yes. Undo within ${UNDO_HOURS} h: undo = the plan (restores old values, removes the posts/tasks added), or undo_last.`,
    inputSchema: {
      type: "object",
      properties: {
        plan: { type: "string", description: "Plan id or words of its title" },
        ...PLAN_FIELDS,
        products_add: { type: "array", items: { type: "string" } },
        products_remove: { type: "array", items: { type: "string" } },
        add_posts: POSTS_SCHEMA, add_tasks: TASKS_SCHEMA,
        confirm: { type: "boolean" }, undo: { type: "string", description: "Plan title or id to undo the last change you made to it" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "delete_plan_item",
    title: "Delete a promotion plan",
    description: `Move a plan to the trash (soft delete). Its posts and tasks are NOT deleted — they stay in the calendar / task board. Call WITHOUT confirm first, then confirm=true after a yes. Undo within ${UNDO_HOURS} h: undo = the plan title or id (restores it), or undo_last.`,
    inputSchema: {
      type: "object",
      properties: { plan: { type: "string", description: "Plan id or words of its title" }, confirm: { type: "boolean" }, undo: { type: "string" } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
] as const;

export type PlanItemToolName = (typeof PLAN_ITEM_TOOLS)[number]["name"];
export const isPlanItemTool = (v: string): v is PlanItemToolName => PLAN_ITEM_TOOLS.some((t) => t.name === v);

// ── ตัวแปลงคำ → id ──
const PLATFORM_ALIAS: Record<string, string> = {
  fb: "facebook", facebook: "facebook", "เฟซ": "facebook", "เฟส": "facebook", "เฟซบุ๊ก": "facebook", "เฟสบุ๊ค": "facebook", "เฟสบุ๊ก": "facebook",
  ig: "instagram", insta: "instagram", instagram: "instagram", "ไอจี": "instagram",
  tt: "tiktok", tiktok: "tiktok", "ติ๊กต็อก": "tiktok", "ติ๊กต๊อก": "tiktok", "ติกต็อก": "tiktok",
  line: "line_oa", line_oa: "line_oa", lineoa: "line_oa", "ไลน์": "line_oa",
  yt: "youtube", youtube: "youtube", "ยูทูป": "youtube", twitter: "x", shopee: "shopee", "ช้อปปี้": "shopee", lazada: "lazada", "ลาซาด้า": "lazada",
};
async function resolvePlatforms(ctx: AiConnectCtx, raw: unknown): Promise<{ platforms: string[]; bad: string[] }> {
  if (!Array.isArray(raw)) return { platforms: [], bad: [] };
  const { data } = await ctx.admin.from("erp_creative_options").select("key").eq("kind", "platform").neq("is_active", false);
  const valid = new Set(((data ?? []) as { key: string }[]).map((p) => p.key));
  const out: string[] = []; const bad: string[] = [];
  for (const r of raw.map((x) => str(x, 30)).filter(Boolean)) {
    const k = r.toLowerCase().replace(/\s+/g, "");
    const key = valid.has(k) ? k : PLATFORM_ALIAS[k] ?? PLATFORM_ALIAS[r] ?? null;
    if (key && valid.has(key)) { if (!out.includes(key)) out.push(key); } else bad.push(r);
  }
  return { platforms: out, bad };
}

async function resolveBrand(ctx: AiConnectCtx, ref: string): Promise<{ brand: { id: string; name: string } | null; problem?: string }> {
  if (!ref) return { brand: null };
  const { data } = UUID.test(ref) ? await ctx.admin.from("brands").select("id, name").eq("id", ref).limit(1) : await ctx.admin.from("brands").select("id, name").ilike("name", `%${like(ref)}%`).limit(6);
  const list = (data ?? []) as { id: string; name: string }[];
  const exact = list.find((b) => b.name.toLowerCase() === ref.toLowerCase());
  if (exact || list.length === 1) return { brand: exact ?? list[0] };
  return { brand: null, problem: list.length ? `brand "${ref}" matches several: ${list.map((b) => b.name).join(", ")}` : `brand "${ref}" not found` };
}

async function resolvePerson(ctx: AiConnectCtx, n: string): Promise<{ person: { id: string; name: string } | null; problem?: string }> {
  const { data } = await ctx.admin.from("user_profiles").select("id, display_name, username").eq("active", true)
    .or(`display_name.ilike.%${like(n)}%,username.ilike.%${like(n)}%`).limit(5);
  const list = (data ?? []) as { id: string; display_name: string | null; username: string | null }[];
  const exact = list.find((p) => [p.display_name, p.username].some((v) => (v ?? "").toLowerCase() === n.toLowerCase()));
  const hit = exact ?? (list.length === 1 ? list[0] : null);
  if (hit) return { person: { id: hit.id, name: hit.display_name || hit.username || n } };
  return { person: null, problem: list.length ? `person "${n}" matches several: ${list.map((p) => p.display_name || p.username).join(", ")}` : `person "${n}" not found` };
}

type Prod = { id: string; code: string | null; name: string | null };
async function resolveProducts(ctx: AiConnectCtx, raw: unknown, problems: string[]): Promise<Prod[]> {
  const out: Prod[] = [];
  for (const c of (Array.isArray(raw) ? raw : []).map((x) => str(x, 60)).filter(Boolean).slice(0, 30)) {
    const hits = await searchParentSkus(ctx.admin, c, 4);
    const hit = hits.find((h) => (h.code ?? "").toLowerCase() === c.toLowerCase()) ?? hits.find((h) => h.matched_sku?.toLowerCase() === c.toLowerCase()) ?? (hits.length === 1 ? hits[0] : null);
    if (hit) { if (!out.some((p) => p.id === hit.id)) out.push({ id: hit.id, code: hit.code, name: hit.name_th }); }
    else problems.push(hits.length ? `product "${c}" matches several: ${hits.map((h) => h.code).join(", ")}` : `product "${c}" not found`);
  }
  return out;
}

async function resolveUpcoming(ctx: AiConnectCtx, raw: unknown, problems: string[]): Promise<UpcomingItem[] | undefined> {
  if (!Array.isArray(raw)) return undefined;
  const out: UpcomingItem[] = [];
  for (const u of (raw as Raw[]).slice(0, 20)) {
    const name = str(u?.name, 120); const sheetRef = str(u?.design_sheet, 60); const date = str(u?.expected_date, 10);
    if (date && !isDateKey(date)) { problems.push(`expected_date "${date}" must be YYYY-MM-DD`); continue; }
    let sheet: { id: string; code: string | null; name: string | null } | null = null;
    if (sheetRef) {
      const q = ctx.admin.from("design_sheets").select("id, code, name").eq("is_active", true);
      const { data } = await (UUID.test(sheetRef) ? q.eq("id", sheetRef) : q.ilike("code", like(sheetRef))).limit(2);
      const list = (data ?? []) as { id: string; code: string | null; name: string | null }[];
      if (list.length === 1) sheet = list[0];
      else problems.push(list.length ? `design sheet "${sheetRef}" matches several` : `design sheet "${sheetRef}" not found`);
    }
    const label = name || sheet?.name || sheet?.code || "";
    if (!label) { problems.push("an upcoming model needs a name or a design sheet"); continue; }
    out.push({ name: label, design_sheet_id: sheet?.id ?? null, design_sheet_code: sheet?.code ?? null, expected_date: date || null });
  }
  return out;
}

const DAY_WORDS: Record<string, number> = { mon: 0, monday: 0, "จ": 0, "จันทร์": 0, tue: 1, tuesday: 1, "อ": 1, "อังคาร": 1, wed: 2, wednesday: 2, "พ": 2, "พุธ": 2, thu: 3, thursday: 3, "พฤ": 3, "พฤหัส": 3, "พฤหัสบดี": 3, fri: 4, friday: 4, "ศ": 4, "ศุกร์": 4, sat: 5, saturday: 5, "ส": 5, "เสาร์": 5, sun: 6, sunday: 6, "อา": 6, "อาทิตย์": 6 };
const weekdaysFrom = (raw: unknown): number[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const out = raw.map((x) => (typeof x === "number" ? x : DAY_WORDS[str(x, 20).toLowerCase().replace(/^วัน/, "")] ?? -1)).filter((n) => n >= 0 && n <= 6);
  return out.length ? [...new Set(out)] : undefined;
};
const DAY_NAMES_TH = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."];
const DAY_NAMES_EN = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** วันที่ของแผนจาก month / start_date / end_date */
function datesFrom(args: Raw, problems: string[]): { start_date?: string | null; end_date?: string | null } {
  const out: { start_date?: string | null; end_date?: string | null } = {};
  const m = str(args.month, 7);
  if (m) { if (/^\d{4}-\d{2}$/.test(m)) { const r = monthRange(m); out.start_date = r.from; out.end_date = r.to; } else problems.push("month must be YYYY-MM"); }
  for (const k of ["start_date", "end_date"] as const) {
    const v = str(args[k], 10);
    if (v) { if (isDateKey(v)) out[k] = v; else problems.push(`${k} must be YYYY-MM-DD`); }
  }
  return out;
}

type TaskPlan = { body: CreateTaskBody; preview: { title: string; assignees: string[]; due_date: string | null; template: string | null; subtasks: number } };
async function buildTasks(ctx: AiConnectCtx, raw: unknown, plan: { brand_id: string | null; parent_sku_ids: string[] }, problems: string[]): Promise<TaskPlan[]> {
  if (!Array.isArray(raw) || !raw.length) return [];
  const tctx = await loadTemplateContext(ctx.admin);
  const shown = templatesFor(tctx.templates, plan.brand_id);
  const today = bkkToday();
  const out: TaskPlan[] = [];
  for (const t of (raw as Raw[]).slice(0, MAX_TASKS)) {
    const title = str(t?.title, 300);
    if (!title) { problems.push("every task needs a title"); continue; }
    const people: { id: string; name: string }[] = [];
    for (const n of (Array.isArray(t.assignees) ? t.assignees : []).map((x) => str(x, 60)).filter(Boolean).slice(0, 10)) {
      const r = await resolvePerson(ctx, n);
      if (r.person) people.push(r.person); else if (r.problem) problems.push(`task "${title}": ${r.problem}`);
    }
    const due = str(t.due_date, 10);
    if (due && !isDateKey(due)) problems.push(`task "${title}": due_date must be YYYY-MM-DD`);
    const tplQ = str(t.template, 80);
    const tm = tplQ ? matchTemplate(shown, tplQ) : { hit: null, similar: [] as { name: string }[] };
    if (tplQ && !tm.hit) problems.push(tm.similar.length ? `template "${tplQ}" matches several: ${tm.similar.map((x) => x.name).join(", ")}` : `template "${tplQ}" not found for this brand`);
    const built = bodyFromTemplate(tm.hit, {
      title, brand_id: plan.brand_id, assignee_ids: people.map((p) => p.id), due_date: isDateKey(due) ? due : null,
      parent_sku_ids: plan.parent_sku_ids.slice(0, 20), task_type: null, priority: "normal", description: str(t.description, 4000) || null,
    }, { modeCfg: tctx.modeCfg, defaultReviewers: tctx.defaultReviewers, today });
    if (built.error) problems.push(`task "${title}": ${built.error}`);
    out.push({ body: built.body, preview: { title, assignees: people.map((p) => p.name), due_date: built.body.due_date ?? null, template: tm.hit?.name ?? null, subtasks: built.subtasks.length } });
  }
  if ((raw as unknown[]).length > MAX_TASKS) problems.push(`only the first ${MAX_TASKS} tasks are used`);
  return out;
}

// ── รูปแบบผลลัพธ์ ──
const STATUS_AI = (s: PlanStatus) => statusMeta(s).ai;
function planOut(ctx: AiConnectCtx, p: PlanItem) {
  const c = p.kind === "campaign" ? p.rollup : p.counts;
  return {
    id: p.id, title: p.name, type: p.kind === "campaign" ? "umbrella_campaign" : "plan",
    under_campaign: p.parent_name, sub_plans: p.kind === "campaign" ? p.child_count : undefined,
    brand: p.brand_name, goal: p.goal ? T(ctx, goalMeta(p.goal)?.th ?? p.goal, goalMeta(p.goal)?.en ?? p.goal) : null,
    status: STATUS_AI(p.status), status_label: T(ctx, statusMeta(p.status).th, statusMeta(p.status).en),
    start_date: p.start_date, end_date: p.end_date, platforms: p.platforms,
    products: p.products.map((x) => `${x.code}${x.name ? ` ${x.name}` : ""}`),
    upcoming: p.upcoming.length ? p.upcoming.map((u) => ({ name: u.name, design_sheet: u.design_sheet_code ?? null, expected_date: u.expected_date })) : undefined,
    owner: p.owner_name, note: p.note,
    progress: {
      posts_total: c.posts, posts_ready: c.posts_ready, posts_published: c.posts_published, post_target: p.post_target,
      posts_pct: pct(c.posts_ready + c.posts_published, postGoal(c, p.post_target)),
      tasks_total: c.tasks, tasks_done: c.tasks_done, tasks_pct: pct(c.tasks_done, c.tasks),
    },
    overdue_days: p.overdue_days || undefined, has_no_posts: p.needs_posts || undefined,
    erp_link: planLink(p.id),
  };
}
function modelOut(ctx: AiConnectCtx, r: ModelSalesStock) {
  const hint = r.hint === "best_seller" ? T(ctx, "ขายดี", "best seller") : r.hint === "low_stock" ? T(ctx, "ของใกล้หมด", "low stock") : r.hint === "slow_high_stock" ? T(ctx, "ขายช้า ของเยอะ", "slow, high stock") : null;
  return {
    code: r.code, name: r.name, sold_30d: r.sold_30d, sold_14d: r.sold_14d, waiting_to_ship: r.pending,
    shop_stock: r.stock_shop, system_stock: r.stock_system, days_of_stock: r.days_cover, plans: r.plans.length ? r.plans : undefined, hint,
    erp_link: link(`/master/parent-skus?open=${encodeURIComponent(r.parent_id)}`),
  };
}
const postsPreview = (ctx: AiConnectCtx, slots: { slot: { date: string; time: string; platforms: string[] }; title: string }[]) =>
  slots.map((s) => {
    const d = new Date(`${s.slot.date}T00:00:00Z`).getUTCDay();
    const day = (ctx.lang === "th" ? DAY_NAMES_TH : DAY_NAMES_EN)[(d + 6) % 7];
    return `${s.slot.date} (${day}) ${s.slot.time} · ${s.slot.platforms.join(", ")}`;
  });

// ── ตัวรันหลัก ──
export async function runPlanItemTool(ctx: AiConnectCtx, name: PlanItemToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.view")) return err("This account has no permission to view the content plan (tasks.view).");
  if (name === "list_plan_items") return listPlans(ctx, args);
  if (name === "models_without_plan" || name === "model_sales_stock") return models(ctx, name, args);

  if (ctx.mode === "read") return err("This connection is read-only — it can't change plans.");
  const undoRef = str(args.undo, 200);
  if (undoRef) return undoByRef(ctx, undoRef);
  if (name === "create_plan_item") return createPlan(ctx, args);
  if (name === "update_plan_item") return updatePlan(ctx, args);
  return deletePlan(ctx, args);
}

async function listPlans(ctx: AiConnectCtx, args: Raw): Promise<Result> {
  const problems: string[] = [];
  const today = bkkToday();
  let from: string | null = null, to: string | null = null;
  const d = datesFrom({ month: args.month, start_date: args.from, end_date: args.to }, problems);
  if (problems.length) return err(problems.join(" · "));
  if (d.start_date || d.end_date) { from = d.start_date ?? d.end_date ?? null; to = d.end_date ?? d.start_date ?? null; }
  else if (args.overdue_only !== true) { const r = monthRange(today.slice(0, 7)); from = r.from; to = r.to; }
  if (from && to && to < from) return err("'to' must be on or after 'from'.");
  const b = await resolveBrand(ctx, str(args.brand, 80));
  if (b.problem) return err(b.problem);
  let items = await loadPlanItems(ctx.admin, {
    from, to, kinds: args.include_campaigns === true ? ["plan", "campaign"] : ["plan"], brandId: b.brand?.id ?? null,
    viewer: { id: ctx.user.id, isManager: ["admin", "manager"].includes(ctx.user.role ?? "") },
  });
  const st = str(args.status, 20).toLowerCase();
  if (st === "open") items = items.filter((p) => p.status === "planning" || p.status === "active");
  else if (st) { const s = statusFrom(st); if (!s) return err("status must be planned, doing, done, skipped or open."); items = items.filter((p) => p.status === s); }
  if (args.overdue_only === true) items = items.filter((p) => p.overdue_days > 0);
  if (args.without_posts_only === true) items = items.filter((p) => p.needs_posts);
  const q = str(args.search, 80).toLowerCase();
  if (q) items = items.filter((p) => p.name.toLowerCase().includes(q));
  const overdue = items.filter((p) => p.overdue_days > 0).length;
  const noPosts = items.filter((p) => p.needs_posts).length;
  return json({
    say: T(ctx,
      `${from ? `ช่วง ${from} – ${to}` : "ทุกช่วง"} มี ${items.length} แผน${overdue ? ` · เลยกำหนด ${overdue}` : ""}${noPosts ? ` · ยังไม่มีโพสต์ ${noPosts}` : ""}`,
      `${from ? `${from} – ${to}` : "Any date"}: ${items.length} plan(s)${overdue ? ` · ${overdue} overdue` : ""}${noPosts ? ` · ${noPosts} with no posts` : ""}`),
    from, to, total: items.length, plans: items.slice(0, 60).map((p) => planOut(ctx, p)),
    page_link: link("/tasks/content-calendar?cal=plan"),
    hint: "Create with create_plan_item (preview first). Models without a plan: models_without_plan.",
  });
}

async function models(ctx: AiConnectCtx, name: "models_without_plan" | "model_sales_stock", args: Raw): Promise<Result> {
  const problems: string[] = [];
  const today = bkkToday();
  const d = datesFrom({ month: args.month, start_date: args.from, end_date: args.to }, problems);
  const from = d.start_date ?? today; const to = d.end_date ?? addDays(from, 30);
  const b = await resolveBrand(ctx, str(args.brand, 80));
  if (b.problem) problems.push(b.problem);
  const sort: ModelSort = args.sort === "slow" || args.sort === "stock" ? args.sort : "best";
  const limit = Math.min(50, Math.max(1, Number(args.limit) || 15));
  let parentIds: string[] | undefined;
  if (name === "model_sales_stock") {
    const prods = await resolveProducts(ctx, args.products, problems);
    if (!prods.length && !b.brand) return err(problems.length ? problems.join(" · ") : "Give products (codes or words) or a brand.");
    parentIds = prods.length ? prods.map((p) => p.id) : undefined;
  }
  if (problems.length && name === "models_without_plan") return err(problems.join(" · "));
  try {
    const r = await loadModelSalesStock(ctx.admin, { parentIds, brandId: b.brand?.id ?? null, sort, limit, planFrom: from, planTo: to < from ? from : to, withoutPlanOnly: name === "models_without_plan" });
    const rows = r.rows.map((x) => modelOut(ctx, x));
    return json({
      say: name === "models_without_plan"
        ? T(ctx, `รุ่นที่ยังไม่มีแผนช่วง ${from} – ${to}: ${rows.length} รุ่น${rows[0] ? ` (เช่น ${rows.slice(0, 3).map((x) => x.code).join(", ")})` : ""}`, `${rows.length} model(s) with no plan for ${from} – ${to}`)
        : T(ctx, `ยอดขาย/สต็อก ${rows.length} รุ่น (ยอดขาย ${r.window_days} วัน)`, `Sales/stock for ${rows.length} model(s) (last ${r.window_days} days)`),
      plan_range: { from, to }, sales_window_days: r.window_days, sort, models: rows,
      not_on_shops: r.not_on_shops.length ? r.not_on_shops.map((x) => x.code) : undefined, problems: problems.length ? problems : undefined,
      note: "shop_stock = stock on the sales shops; system_stock = all ERP warehouses. No cost data.",
      page_link: link("/tasks/content-calendar?cal=plan"),
    });
  } catch {
    return err("Couldn't load sales/stock right now. Try again in a moment.");
  }
}

/** ค่าที่จะบันทึกจาก args (ใช้ทั้งสร้างและแก้) */
async function patchFromArgs(ctx: AiConnectCtx, args: Raw, problems: string[], current: PlanItem | null): Promise<{ body: Raw; labels: Raw }> {
  const body: Raw = {}; const labels: Raw = {};
  const title = str(args.title, 200); if (title) body.name = title;
  if (str(args.brand, 80)) { const b = await resolveBrand(ctx, str(args.brand, 80)); if (b.brand) { body.brand_id = b.brand.id; labels.brand = b.brand.name; } else if (b.problem) problems.push(b.problem); }
  if (str(args.goal, 40)) body.goal = str(args.goal, 40);
  Object.assign(body, datesFrom(args, problems));
  if (Array.isArray(args.platforms)) { const p = await resolvePlatforms(ctx, args.platforms); body.platforms = p.platforms; if (p.bad.length) problems.push(`unknown platforms: ${p.bad.join(", ")}`); }
  let prods: Prod[] | null = null;
  if (Array.isArray(args.products)) prods = await resolveProducts(ctx, args.products, problems);
  if (Array.isArray(args.products_add) || Array.isArray(args.products_remove)) {
    const base: Prod[] = prods ?? (current?.products.map((x) => ({ id: x.id, code: x.code, name: x.name })) ?? []);
    const add = await resolveProducts(ctx, args.products_add, problems);
    const rem = await resolveProducts(ctx, args.products_remove, problems);
    prods = [...base.filter((x) => !rem.some((r) => r.id === x.id)), ...add.filter((a) => !base.some((x) => x.id === a.id))];
  }
  if (prods) { body.parent_sku_ids = prods.map((p) => p.id); labels.products = prods.map((p) => `${p.code}${p.name ? ` ${p.name}` : ""}`); }
  const up = await resolveUpcoming(ctx, args.upcoming, problems); if (up) body.upcoming = up;
  if (str(args.owner, 60)) { const r = await resolvePerson(ctx, str(args.owner, 60)); if (r.person) { body.owner_id = r.person.id; labels.owner = r.person.name; } else if (r.problem) problems.push(r.problem); }
  if (typeof args.note === "string") body.note = args.note;
  if (str(args.status, 20)) body.status = str(args.status, 20);
  if (args.post_target !== undefined) body.post_target = args.post_target;
  const camp = str(args.under_campaign, 120);
  if (camp) {
    if (["none", "-", "ไม่มี", "ไม่อยู่ใต้แคมเปญ"].includes(camp.toLowerCase())) { body.parent_id = null; labels.under_campaign = null; }
    else {
      const list = await findPlans(ctx.admin, camp, ["campaign"]);
      if (list.length === 1) { body.parent_id = String(list[0].id); labels.under_campaign = String(list[0].name); }
      else problems.push(list.length ? `campaign "${camp}" matches several: ${list.map((x) => x.name).join(", ")}` : `umbrella campaign "${camp}" not found`);
    }
  }
  return { body, labels };
}

async function createPlan(ctx: AiConnectCtx, args: Raw): Promise<Result> {
  if (!ctx.can("tasks.create")) return err("This account has no permission to create plans (tasks.create).");
  const problems: string[] = [];
  const { body, labels } = await patchFromArgs(ctx, args, problems, null);
  if (!body.name) return err("Give the plan a title.");
  const c = cleanPlanPatch(body, false);
  if (!c.ok) return err(c.error);
  const row = c.row as Raw;
  const planBase = { name: String(row.name), start_date: (row.start_date as string) ?? null, end_date: (row.end_date as string) ?? null, platforms: (row.platforms as string[]) ?? [] };
  const pspec = args.posts as Raw | undefined;
  let slots: Awaited<ReturnType<typeof previewPlanPosts>> | null = null;
  if (pspec && typeof pspec === "object") {
    let plats: string[] | undefined;
    if (Array.isArray(pspec.platforms)) { const p = await resolvePlatforms(ctx, pspec.platforms); plats = p.platforms; if (p.bad.length) problems.push(`unknown post platforms: ${p.bad.join(", ")}`); }
    slots = await previewPlanPosts(ctx.admin, { id: null, ...planBase }, { per_week: Number(pspec.per_week), weekdays: weekdaysFrom(pspec.weekdays), time: str(pspec.time, 5) || undefined, share: pspec.share !== false, platforms: plats });
    if (!slots.ok) problems.push(`posts: ${slots.error}`);
  }
  const tasks = await buildTasks(ctx, args.tasks, { brand_id: (row.brand_id as string) ?? null, parent_sku_ids: (row.parent_sku_ids as string[]) ?? [] }, problems);
  const postList = slots?.ok ? slots.slots : [];
  const preview = {
    plan: {
      title: row.name, brand: labels.brand ?? null, goal: row.goal ? goalMeta(String(row.goal))?.en ?? row.goal : null,
      status: STATUS_AI(((row.status as PlanStatus) ?? "planning")), start_date: row.start_date ?? null, end_date: row.end_date ?? null,
      platforms: row.platforms ?? [], products: labels.products ?? [], upcoming: row.upcoming ?? [], owner: labels.owner ?? null,
      under_campaign: labels.under_campaign ?? null, post_target: row.post_target ?? null, note: row.note ?? null,
    },
    draft_posts: pspec ? { count: postList.length, dates: postsPreview(ctx, postList), capped: slots?.ok ? slots.capped || undefined : undefined, brief: str(pspec.brief, 300) || undefined } : undefined,
    tasks: tasks.length ? tasks.map((t) => t.preview) : undefined,
  };
  if (args.confirm !== true) {
    return json({
      say: T(ctx,
        `จะสร้างแผน "${row.name}"${row.start_date ? ` ${row.start_date} – ${row.end_date ?? "?"}` : ""}${postList.length ? ` + โพสต์ร่าง ${postList.length} โพสต์` : ""}${tasks.length ? ` + งาน ${tasks.length} งาน` : ""} ยืนยันไหมครับ`,
        `I'll create the plan "${row.name}"${postList.length ? ` + ${postList.length} draft post(s)` : ""}${tasks.length ? ` + ${tasks.length} task(s)` : ""}. Confirm?`),
      preview: true, will_create: preview, problems: problems.length ? problems : undefined,
      next: "Show the plan, every post date and every task to the user. Call again with the same arguments and confirm=true only after a clear yes. Fix anything in problems first (ask the user).",
    });
  }
  if (problems.length) return err(`Fix these first (ask the user): ${problems.join(" · ")}`);
  const actor = { id: ctx.user.id, name: ctx.user.name };
  const via = viaLabel(ctx.token.client);
  const r = await createPlanRow(ctx.admin, row, actor, {}, null);
  if (!r.ok) return err(r.error);
  const planRef = { id: r.id, name: String(row.name), brand_id: (row.brand_id as string) ?? null, goal: (row.goal as string) ?? null, parent_sku_ids: (row.parent_sku_ids as string[]) ?? [] };
  let created: { id: string; content_no: string; date: string; platforms: string[] }[] = []; let failed: { date: string; error: string }[] = [];
  if (postList.length) ({ created, failed } = await createPlanPosts(ctx.admin, planRef, postList, actor, { brief: pspec ? str(pspec.brief, 2000) || null : null, auditExtra: { via: "ai_connect", ai_client: via } }));
  const madeTasks: { id: string; task_no: string; title: string }[] = []; const taskFails: string[] = [];
  for (const t of tasks) {
    const tr = await createPlanTask(ctx.admin, planRef, t.body, actor);
    if (tr.ok) madeTasks.push({ id: tr.id, task_no: tr.task_no, title: t.preview.title }); else taskFails.push(`${t.preview.title}: ${tr.error}`);
  }
  await writeAudit(ctx.admin, {
    action: PLAN_ACTION, entityType: "creative_campaign", entityId: r.id, actorId: actor.id, actorName: actor.name,
    metadata: { op: "create", name: row.name, kind: "plan", via: "ai_connect", ai_client: via, post_ids: created.map((p) => p.id), task_ids: madeTasks.map((t) => t.id), changes: auditDiff(null, row) },
  });
  return json({
    say: T(ctx,
      `สร้างแผน "${row.name}" แล้วครับ${created.length ? ` · โพสต์ร่าง ${created.length} โพสต์ในปฏิทิน` : ""}${madeTasks.length ? ` · งาน ${madeTasks.map((t) => t.task_no).join(", ")}` : ""}${failed.length || taskFails.length ? ` (ไม่สำเร็จ ${failed.length + taskFails.length} รายการ)` : ""}`,
      `Created the plan "${row.name}"${created.length ? ` · ${created.length} draft post(s)` : ""}${madeTasks.length ? ` · tasks ${madeTasks.map((t) => t.task_no).join(", ")}` : ""}.`),
    result: "created", plan_id: r.id, erp_link: planLink(r.id),
    posts: created.length ? created.map((p) => ({ content_no: p.content_no, date: p.date, platforms: p.platforms, erp_link: link(`/tasks/content-calendar?content=${p.id}`) })) : undefined,
    tasks: madeTasks.length ? madeTasks.map((t) => ({ task_no: t.task_no, title: t.title, erp_link: link(`/tasks?task=${t.id}`) })) : undefined,
    failed: failed.length || taskFails.length ? [...failed.map((f) => `post ${f.date}: ${f.error}`), ...taskFails] : undefined,
    undo: `create_plan_item with undo="${r.id}" within ${UNDO_HOURS} h (or undo_last) removes the plan and these posts/tasks (soft delete).`,
  });
}

async function pickPlan(ctx: AiConnectCtx, ref: string, includeInactive = false): Promise<{ plan: Raw } | { error: Result }> {
  if (!ref) return { error: err("Give the plan (id or words of its title).") };
  const list = await findPlans(ctx.admin, ref, ["plan"], includeInactive);
  if (!list.length) return { error: err(`No plan matches "${ref}". Use list_plan_items.`) };
  if (list.length > 1) return { error: json({ say: T(ctx, `เจอหลายแผน: ${list.map((x) => x.name).join(", ")} — แผนไหนครับ`, `Several plans match: ${list.map((x) => x.name).join(", ")} — which one?`), choices: list.map((x) => ({ id: x.id, title: x.name, start_date: x.start_date, end_date: x.end_date })) }) };
  return { plan: list[0] };
}

async function updatePlan(ctx: AiConnectCtx, args: Raw): Promise<Result> {
  if (!ctx.can("tasks.edit")) return err("This account has no permission to edit plans (tasks.edit).");
  const pk = await pickPlan(ctx, str(args.plan, 200));
  if ("error" in pk) return pk.error;
  const [cur] = await loadPlanItems(ctx.admin, { ids: [String(pk.plan.id)] });
  if (!cur) return err("Plan not found.");
  const problems: string[] = [];
  const { body, labels } = await patchFromArgs(ctx, args, problems, cur);
  const c = cleanPlanPatch(body, true);
  if (!c.ok) return err(c.error);
  const patch = c.row as Raw;
  const before: Raw = {}; for (const k of Object.keys(patch)) before[k] = (cur as unknown as Raw)[k] ?? null;
  const changes = auditDiff(before, patch);
  const merged = { ...cur, ...patch } as PlanItem & Raw;
  const pspec = args.add_posts as Raw | undefined;
  let slots: Awaited<ReturnType<typeof previewPlanPosts>> | null = null;
  if (pspec && typeof pspec === "object") {
    let plats: string[] | undefined;
    if (Array.isArray(pspec.platforms)) { const p = await resolvePlatforms(ctx, pspec.platforms); plats = p.platforms; if (p.bad.length) problems.push(`unknown post platforms: ${p.bad.join(", ")}`); }
    slots = await previewPlanPosts(ctx.admin, { id: cur.id, name: String(merged.name), start_date: merged.start_date ?? null, end_date: merged.end_date ?? null, platforms: merged.platforms ?? [] },
      { per_week: Number(pspec.per_week), weekdays: weekdaysFrom(pspec.weekdays), time: str(pspec.time, 5) || undefined, share: pspec.share !== false, platforms: plats });
    if (!slots.ok) problems.push(`add_posts: ${slots.error}`);
  }
  const tasks = await buildTasks(ctx, args.add_tasks, { brand_id: merged.brand_id ?? null, parent_sku_ids: merged.parent_sku_ids ?? [] }, problems);
  const postList = slots?.ok ? slots.slots : [];
  if (!changes.length && !postList.length && !tasks.length) return err(problems.length ? `Nothing to change — ${problems.join(" · ")}` : "Nothing to change. Say which fields to edit, or add_posts / add_tasks.");
  const show = (f: string, v: unknown) => (f === "brand_id" ? labels.brand ?? cur.brand_name : f === "owner_id" ? labels.owner ?? cur.owner_name : f === "parent_sku_ids" ? labels.products ?? cur.products.map((x) => x.code) : f === "parent_id" ? labels.under_campaign ?? cur.parent_name : f === "status" ? STATUS_AI(v as PlanStatus) : v);
  const oldShow = (f: string, v: unknown) => (f === "brand_id" ? cur.brand_name : f === "owner_id" ? cur.owner_name : f === "parent_sku_ids" ? cur.products.map((x) => x.code) : f === "parent_id" ? cur.parent_name : f === "status" ? STATUS_AI(v as PlanStatus) : v);
  const preview = {
    plan: cur.name,
    changes: changes.map((ch) => ({ field: ch.field, old: oldShow(ch.field, before[ch.field]), new: show(ch.field, patch[ch.field]) })),
    add_posts: pspec ? { count: postList.length, dates: postsPreview(ctx, postList), skipped_existing: slots?.ok ? slots.skipped || undefined : undefined } : undefined,
    add_tasks: tasks.length ? tasks.map((t) => t.preview) : undefined,
  };
  if (args.confirm !== true) {
    return json({
      say: T(ctx, `จะแก้แผน "${cur.name}"${changes.length ? ` ${changes.length} ช่อง` : ""}${postList.length ? ` + โพสต์ร่าง ${postList.length}` : ""}${tasks.length ? ` + งาน ${tasks.length}` : ""} ยืนยันไหมครับ`, `I'll update "${cur.name}"${changes.length ? ` (${changes.length} field(s))` : ""}${postList.length ? ` + ${postList.length} post(s)` : ""}${tasks.length ? ` + ${tasks.length} task(s)` : ""}. Confirm?`),
      preview: true, will_change: preview, problems: problems.length ? problems : undefined,
      next: "Show this to the user. Call again with the same arguments and confirm=true only after a clear yes.",
    });
  }
  if (problems.length) return err(`Fix these first (ask the user): ${problems.join(" · ")}`);
  const actor = { id: ctx.user.id, name: ctx.user.name };
  const via = viaLabel(ctx.token.client);
  if (changes.length) {
    const u = await updatePlanRow(ctx.admin, cur.id, patch, actor, {}, null);
    if (!u.ok) return err(u.error);
  }
  const planRef = { id: cur.id, name: String(merged.name), brand_id: merged.brand_id ?? null, goal: merged.goal ?? null, parent_sku_ids: merged.parent_sku_ids ?? [] };
  let created: { id: string; content_no: string; date: string; platforms: string[] }[] = []; let failed: { date: string; error: string }[] = [];
  if (postList.length) ({ created, failed } = await createPlanPosts(ctx.admin, planRef, postList, actor, { brief: pspec ? str(pspec.brief, 2000) || null : null, auditExtra: { via: "ai_connect", ai_client: via } }));
  const madeTasks: { id: string; task_no: string; title: string }[] = []; const taskFails: string[] = [];
  for (const t of tasks) {
    const tr = await createPlanTask(ctx.admin, planRef, t.body, actor);
    if (tr.ok) madeTasks.push({ id: tr.id, task_no: tr.task_no, title: t.preview.title }); else taskFails.push(`${t.preview.title}: ${tr.error}`);
  }
  await writeAudit(ctx.admin, {
    action: PLAN_ACTION, entityType: "creative_campaign", entityId: cur.id, actorId: actor.id, actorName: actor.name,
    metadata: { op: "update", name: cur.name, kind: "plan", via: "ai_connect", ai_client: via, before: changes.length ? before : {}, post_ids: created.map((p) => p.id), task_ids: madeTasks.map((t) => t.id), changes },
  });
  return json({
    say: T(ctx, `แก้แผน "${merged.name}" แล้วครับ${created.length ? ` · เพิ่มโพสต์ร่าง ${created.length}` : ""}${madeTasks.length ? ` · งาน ${madeTasks.map((t) => t.task_no).join(", ")}` : ""}`, `Updated "${merged.name}".`),
    result: "updated", plan_id: cur.id, erp_link: planLink(cur.id), changed: changes.map((c2) => c2.field),
    posts: created.length ? created.map((p) => ({ content_no: p.content_no, date: p.date, erp_link: link(`/tasks/content-calendar?content=${p.id}`) })) : undefined,
    tasks: madeTasks.length ? madeTasks.map((t) => ({ task_no: t.task_no, title: t.title, erp_link: link(`/tasks?task=${t.id}`) })) : undefined,
    failed: failed.length || taskFails.length ? [...failed.map((f) => `post ${f.date}: ${f.error}`), ...taskFails] : undefined,
    undo: `update_plan_item with undo="${cur.id}" within ${UNDO_HOURS} h (or undo_last).`,
  });
}

async function deletePlan(ctx: AiConnectCtx, args: Raw): Promise<Result> {
  if (!ctx.can("tasks.delete")) return err("This account has no permission to delete plans (tasks.delete).");
  const pk = await pickPlan(ctx, str(args.plan, 200));
  if ("error" in pk) return pk.error;
  const [cur] = await loadPlanItems(ctx.admin, { ids: [String(pk.plan.id)] });
  if (!cur) return err("Plan not found.");
  if (args.confirm !== true) {
    return json({
      say: T(ctx, `จะลบแผน "${cur.name}" (ย้ายไปถัง กู้คืนได้) · โพสต์ ${cur.counts.posts} / งาน ${cur.counts.tasks} ที่ผูกไว้ยังอยู่ ยืนยันไหมครับ`, `I'll move "${cur.name}" to the trash (restorable). Its ${cur.counts.posts} post(s) and ${cur.counts.tasks} task(s) stay. Confirm?`),
      preview: true, will_delete: planOut(ctx, cur), next: "Call again with confirm=true after a clear yes.",
    });
  }
  const r = await setPlanActive(ctx.admin, cur.id, false, { id: ctx.user.id, name: ctx.user.name }, { op: "delete", via: "ai_connect", ai_client: viaLabel(ctx.token.client) }, PLAN_ACTION);
  if (!r.ok) return err(r.error);
  return json({
    say: T(ctx, `ลบแผน "${cur.name}" แล้วครับ (กู้คืนได้)`, `Moved "${cur.name}" to the trash.`), result: "deleted", plan_id: cur.id,
    undo: `delete_plan_item with undo="${cur.id}" within ${UNDO_HOURS} h (or undo_last) restores it.`, page_link: link("/tasks/content-calendar?cal=plan"),
  });
}

// ── ย้อนกลับ ──
type AuditRow = { id: string; action: string; entity_type: string | null; entity_id: string | null; metadata: Raw | null; created_at: string };

/** คำบอกว่าจะย้อนอะไร (ใช้ใน undo_last ด้วย) */
export function describePlanUndo(ctx: AiConnectCtx, m: Raw): string {
  const name = String(m.name ?? "");
  const np = Array.isArray(m.post_ids) ? m.post_ids.length : 0, nt = Array.isArray(m.task_ids) ? m.task_ids.length : 0;
  const extra = np || nt ? T(ctx, ` (+ โพสต์ ${np} / งาน ${nt} ไปถัง)`, ` (+ ${np} post(s) / ${nt} task(s) to the trash)`) : "";
  if (m.op === "create") return T(ctx, `การสร้างแผน "${name}"${extra}`, `creating the plan "${name}"${extra}`);
  if (m.op === "delete") return T(ctx, `การลบแผน "${name}" (กู้คืน)`, `deleting the plan "${name}" (it comes back)`);
  return T(ctx, `การแก้แผน "${name}"${extra}`, `the edit of plan "${name}"${extra}`);
}

/** ย้อน 1 แถว audit ai_connect.plan (ไม่ลงแถว ai_connect.undo — ผู้เรียกลงเอง) */
export async function undoPlanAudit(ctx: AiConnectCtx, row: { entity_id: string | null; metadata: Raw | null }): Promise<{ ok: boolean; note: string }> {
  const m = row.metadata ?? {};
  const id = String(row.entity_id ?? "");
  if (!UUID.test(id)) return { ok: false, note: "plan id missing" };
  const actor = { id: ctx.user.id, name: ctx.user.name };
  const meta = { via: "ai_connect", ai_client: viaLabel(ctx.token.client), op: "undo" };
  const batch = { posts: Array.isArray(m.post_ids) ? m.post_ids.map(String) : [], tasks: Array.isArray(m.task_ids) ? m.task_ids.map(String) : [] };
  if (m.op === "delete") {
    const r = await setPlanActive(ctx.admin, id, true, actor, meta, "restore");
    return r.ok ? { ok: true, note: "plan restored" } : { ok: false, note: r.error };
  }
  const trashed = batch.posts.length || batch.tasks.length ? await trashPlanBatch(ctx.admin, batch, actor, { ...meta, plan_id: id }) : { posts: 0, tasks: 0 };
  if (m.op === "create") {
    const r = await setPlanActive(ctx.admin, id, false, actor, meta, "delete");
    return r.ok ? { ok: true, note: `plan removed${trashed.posts || trashed.tasks ? ` + ${trashed.posts} post(s), ${trashed.tasks} task(s) to the trash` : ""}` } : { ok: false, note: r.error };
  }
  const before = (m.before && typeof m.before === "object" ? m.before : {}) as Raw;
  if (Object.keys(before).length) {
    const c = cleanPlanPatch(before, true);
    if (!c.ok) return { ok: false, note: c.error };
    const u = await updatePlanRow(ctx.admin, id, c.row, actor, meta, "update");
    if (!u.ok) return { ok: false, note: u.error };
  }
  return { ok: true, note: `old values restored${trashed.posts || trashed.tasks ? ` + ${trashed.posts} post(s), ${trashed.tasks} task(s) to the trash` : ""}` };
}

async function undoByRef(ctx: AiConnectCtx, ref: string): Promise<Result> {
  const list = await findPlans(ctx.admin, ref, ["plan"], true);
  if (!list.length) return err(`No plan matches "${ref}".`);
  const ids = list.map((p) => String(p.id));
  const since = new Date(Date.now() - UNDO_HOURS * 3600_000).toISOString();
  const { data } = await ctx.admin.from("audit_logs").select("id, action, entity_type, entity_id, metadata, created_at")
    .eq("actor_user_id", ctx.user.id).gte("created_at", since).in("entity_id", ids).in("action", [PLAN_ACTION, "ai_connect.undo"])
    .order("created_at", { ascending: false }).limit(40);
  const rows = (data ?? []) as AuditRow[];
  const undone = new Set(rows.filter((r) => r.action === "ai_connect.undo").map((r) => String(r.metadata?.undo_of ?? "")));
  const pick = rows.find((r) => r.action === PLAN_ACTION && !undone.has(r.id));
  if (!pick) return json({ say: T(ctx, `ไม่มีการเปลี่ยนแผน "${list[0].name}" ที่คุณทำใน ${UNDO_HOURS} ชม. ให้ย้อนครับ`, `Nothing you changed on "${list[0].name}" in the last ${UNDO_HOURS} h to undo.`), result: "nothing" });
  const desc = describePlanUndo(ctx, pick.metadata ?? {});
  const r = await undoPlanAudit(ctx, pick);
  if (!r.ok) return err(`Couldn't undo: ${r.note}`);
  await writeAudit(ctx.admin, {
    action: "ai_connect.undo", entityType: "creative_campaign", entityId: pick.entity_id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { undo_of: pick.id, undone_action: PLAN_ACTION, via: viaLabel(ctx.token.client), note: r.note, changes: [{ field: "undone", old: PLAN_ACTION, new: null }] },
  });
  return json({ say: T(ctx, `ย้อน${desc}แล้วครับ`, `Undone: ${desc}.`), result: "undone", note: r.note, erp_link: planLink(String(pick.entity_id)) });
}
