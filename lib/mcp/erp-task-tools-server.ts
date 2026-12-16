/**
 * 🧰 เครื่องมือประตู ERP รอบ 3 — งาน WIP + ความพร้อมสินค้า (เจ้าของเลือก 2026-11-30: เกินกำหนดขึ้นก่อน + ข้อ 1-4)
 *   list_tasks          = งาน WIP (รอคิว/พร้อมทำ/กำลังทำ) เรียงเกินกำหนดก่อน · พนักงานเห็น "งานของฉัน" ก่อน
 *   get_task_readiness  = งานนี้ขาดอะไร (ตัวเช็กเดียวกับการ์ดบอร์ด lib/task-readiness) + แผน: AI เติมได้ / ต้องถาม+ตัวเลือก / ทำแทนไม่ได้
 *   get_field_options   = ตัวเลือกจริงในระบบ (หมวดหมู่ · รับประกัน)
 *   save_product_fields = บันทึกหมวด/รับประกัน/ขนาด/น้ำหนัก/สี SKU ตามระดับ (ตรง/ร่าง) · คะแนนความพร้อมบนการ์ดอัปเดตทันที
 * ถูกเรียกจาก lib/mcp/erp-tools-server (runTool เดียว · audit เดียว) · เอกสาร docs/ai-connect.md
 */
import { appBaseUrl } from "@/lib/app-url";
import type { AiConnectCtx } from "@/lib/ai-connect-server";
import { viaLabel } from "@/lib/ai-connect-server";
import { taskAssigneesMap, taskIdsForUser } from "@/lib/creative-tasks-server";
import { loadReadinessParents, loadReadinessRules, saveTaskReadiness } from "@/lib/task-readiness-server";
import { readinessKeysFor, readinessSummary, taskReadiness } from "@/lib/task-readiness";
import { checkOptionValues, saveProductFields, warrantyOptions } from "@/lib/product-text-save-server";
import { createDraft } from "@/lib/ai-drafts-server";
import { brandChangeImpact, currentBrandOf, listBrandOptions, resolveBrand } from "@/lib/product-brand-server";
import { createCreativeTask } from "@/lib/creative-task-create-server";
import { updateCreativeTask } from "@/lib/creative-task-update-server";
import { checkNewParent, cleanNewParent, createNewParentDirect, createNewParentDraft, NEW_PARENT_ENTITY } from "@/lib/ai-new-product-drafts-server";
import { shopReadinessBrief } from "@/lib/mcp/erp-product-tools-server";
import { findTransition, listCreativeWorkflow, REVIEW_KINDS } from "@/lib/creative-statuses-server";
import { bodyFromTemplate, loadTemplateContext, matchTemplate, templatesFor } from "@/lib/task-template-apply";
import { searchParentSkus } from "@/lib/parent-sku-search-server";
import { writeAudit } from "@/lib/audit";
import { docCodeFromSpeech, looksSpoken, spokenToCode } from "@/lib/voice-code";
import { AI_PARENT_EXTRA_FIELDS, ENGRAVE_OPTIONS, AI_SKU_FIELDS, aiFieldLabel, cleanFieldsPatch, priceWarnings, readsThai } from "@/lib/ai-connect";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ช่องใหญ่ของบอร์ด WIP (app/tasks/overview-kanban WIP_ACTIVE_STATUSES) */
const WIP = ["backlog", "ready", "in_progress", "details_done", "listing_done"];
const IN_PROGRESS = ["in_progress", "details_done", "listing_done"];   // กำลังทำ + สถานะย่อยที่ระบบขยับให้เอง (2026-12-16)
const STATUS_TH: Record<string, string> = { backlog: "รอคิว", ready: "พร้อมทำ", in_progress: "กำลังทำ", details_done: "รายละเอียดครบ", listing_done: "ลงร้านครบ", need_review: "รอตรวจ", revision: "ต้องแก้", approved: "อนุมัติแล้ว", scheduled: "ตั้งเวลาโพสต์", blocked: "ติดปัญหา" };
const taskUrl = (id: string) => `${appBaseUrl()}/tasks?task=${id}`;
const productUrl = (id: string) => `${appBaseUrl()}/master/parent-skus?open=${encodeURIComponent(id)}`;
/** เกินกำหนดกี่วัน (เทียบวันที่ไทย) · ลบ = อีกกี่วันถึงกำหนด · null = ไม่กำหนด */
function overdueDays(due: string | null): number | null {
  if (!due) return null;
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  return Math.round((Date.parse(today) - Date.parse(due.slice(0, 10))) / 86_400_000);
}

export const TASK_TOOLS = [
  {
    name: "list_tasks",
    title: "List work in progress (WIP)",
    description: "Creative/product tasks like the WIP board. Readiness (product data completeness) is checked fresh for the shown tasks, and tasks come grouped: nearly_done / halfway / needs_a_lot / not_checked (no product linked), nearest-to-done first. Each row: task_no, title, readiness like '6/8', one line on what is missing, due_date (YYYY-MM-DD or null), days_overdue (>0 = late, 0 = today, <0 = days left), due text, erp_link. scope: 'mine' = tasks assigned to this user (if none, falls back to the whole board), 'wip' = queue + ready + in progress (default for admins), 'in_progress' = only in progress. Use get_task_readiness for the full plan of one task.",
    inputSchema: {
      type: "object",
      properties: {
        scope: { type: "string", enum: ["mine", "wip", "in_progress"] },
        brand: { type: "string", description: "Optional brand name filter" },
        limit: { type: "integer", minimum: 1, maximum: 50, description: "Default 30" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },   // อ่านอย่างเดียว (แค่อัปเดตตัวเลขความพร้อมที่เก็บไว้ — ไม่ใช่การแก้ข้อมูล · ChatGPT ไม่ต้องถามยืนยัน)
  },
  {
    name: "get_task_readiness",
    title: "What is missing for a task",
    description: "Readiness checklist of one task (same checks as the task card) plus a plan per missing item: 'ai_fill' (you can fill it, e.g. translate Thai colour name to English), 'ask_options' (ask the user and offer the listed options — use get_field_options for the full list), 'read_photos_or_ask' (sizes: only numbers written in spec photos, else ask), 'ask_number' (weight), 'write_text' (use get_product + save_product_text), 'cannot' (photos/prices/listing — give the ERP link). Never invent sizes or weights.",
    inputSchema: {
      type: "object",
      properties: { task: { type: "string", description: "Task number like CT-202611-0008, or task id" } },
      required: ["task"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_field_options",
    title: "Dropdown options",
    description: "Real pick-list values from the ERP. field='category' → product categories (id + name, filter with query); 'warranty' → warranty choices; 'parcel_size' → parcel sizes (id + name + box size); 'size_description' / 'special_description' → id + name + text; 'engrave_mode' → none / optional / required; 'platform_category' → central listing categories (หมวดกลางสำหรับลงขาย · used for listings + photo checklist — different from 'category'); 'brand' → product brands (id + name + how many products use it). Save only values from these lists.",
    inputSchema: {
      type: "object",
      properties: { field: { type: "string", enum: ["category", "platform_category", "warranty", "parcel_size", "size_description", "special_description", "engrave_mode", "collection", "brand"] }, query: { type: "string" } },
      required: ["field"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "save_product_fields",
    title: "Save product fields (category, warranty, size, weight, SKU colours and prices)",
    description: "Save non-text product fields after the user saw a preview and agreed. fields: category_id (from get_field_options) or category_name, warranty (exact option), size_length_cm, size_height_cm, size_thickness_cm, weight_g, handle_drop_cm, strap_drop_cm, strap_drop_max_cm (numbers > 0, read from spec photos or asked — never guessed), custom_size (free text), show_weight (true/false), engrave_mode (none/optional/required), parcel_size_id, size_description_id, special_description_id , platform_category_id (central listing category) (ids from get_field_options), brand_name or brand_id (the product's brand — admins only; it decides which shop accounts the product lists on: call first WITHOUT user_confirmed to get the old → new brand preview and the shop drafts it affects, show it, then call again with user_confirmed=true after a yes; nothing is ever sent to a shop). skus: [{sku: code, color_th?, color?, list_price?, fake_price?}] — color = English colour name; list_price = selling price, fake_price = full/strikethrough price (baht). Prices below 30 or above 260,000 (TikTok limits), 1-baht test prices and full price ≤ selling price come back as price_warnings and are NOT saved unless accept_price_warnings=true after the user agreed. Pass task to refresh the task's readiness score. The ERP decides direct save vs draft.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Parent SKU code (e.g. KCPB019, a child SKU code also works) or id (from get_task_readiness / find_products)" },
        task: { type: "string", description: "Task number/id to refresh its readiness score" },
        fields: {
          type: "object",
          properties: {
            category_id: { type: "string" }, category_name: { type: "string" }, warranty: { type: "string" },
            size_length_cm: { type: "number" }, size_height_cm: { type: "number" }, size_thickness_cm: { type: "number" }, weight_g: { type: "number" },
            handle_drop_cm: { type: "number", description: "Handle drop / handle height (cm)" },
            strap_drop_cm: { type: "number", description: "Shoulder strap length (cm)" },
            strap_drop_max_cm: { type: "number", description: "Adjustable strap max length (cm)" },
            custom_size: { type: "string", description: "Free-text size note shown on listings" },
            show_weight: { type: "boolean", description: "Show the weight on listings" },
            engrave_mode: { type: "string", enum: ["none", "optional", "required"], description: "Name engraving" },
            platform_category_id: { type: "string", description: "Central listing category id (get_field_options field=platform_category)" },
            parcel_size_id: { type: "string" }, size_description_id: { type: "string" }, special_description_id: { type: "string" },
            collection_id: { type: "string", description: "get_field_options field=collection" }, size_not_needed: { type: "boolean", description: "Product needs no size (e.g. keychain)" },
            brand_name: { type: "string", description: "Brand name, e.g. 'Louis Montini' (matched against the ERP brand list — admins only)" },
            brand_id: { type: "string", description: "Brand id from get_field_options field=brand (admins only)" },
          },
          additionalProperties: false,
        },
        skus: {
          type: "array",
          items: { type: "object", properties: { sku: { type: "string", description: "SKU code" }, color_th: { type: "string" }, color: { type: "string", description: "English colour name" }, color_platform_th: { type: "string", description: "Colour name shown on shops (TH)" }, color_platform_en: { type: "string" }, name_en: { type: "string", description: "SKU English name" }, list_price: { type: "number", description: "Selling price (baht)" }, fake_price: { type: "number", description: "Full / strikethrough price (baht)" } }, required: ["sku"], additionalProperties: false },
        },
        accept_price_warnings: { type: "boolean", description: "true only after the user heard the price_warnings and still wants these prices" },
        user_confirmed: { type: "boolean", description: "Must be true: the user saw the preview and agreed" },
      },
      required: ["id", "user_confirmed"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "create_task",
    title: "Create a task on the WIP board",
    description: "Create a new creative/product task (same as the ERP's New task button: task number, assignees, LINE/bell notices, audit). template = a task template name (its sub-tasks, linked content, reviewers, due offset, type and channels come with it — the preview lists the templates for the brand). Call first WITHOUT confirm to get a preview (names resolved to real brands/people/products/template, plus anything that did not match); show it to the user; call again with confirm=true only after a clear yes. description: write what the user wants in Thai, then a blank line and the same in English. Afterwards give the user erp_link. If it was a mistake, undo_create_task / undo_last removes it (within 24 h).",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Task title" },
        brand: { type: "string", description: "Brand name (optional)" },
        assignees: { type: "array", items: { type: "string" }, description: "People's names or usernames (optional)" },
        due_date: { type: "string", description: "YYYY-MM-DD (optional)" },
        products: { type: "array", items: { type: "string" }, description: "Product (Parent SKU) or child SKU codes to link (optional)" },
        task_type: { type: "string", description: "Task type name or code (optional — preview lists the choices)" },
        priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
        template: { type: "string", description: "Task template name (optional — preview lists the choices)" },
        description: { type: "string", description: "What the user wants — Thai, blank line, then English" },
        confirm: { type: "boolean", description: "true = create now (only after the user agreed to the preview)" },
      },
      required: ["title"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "update_task",
    title: "Edit a task after it was created",
    description: "Change a task's title, description (Thai, blank line, English), due date, or its linked products (products_add / products_remove — Parent SKU or child SKU codes). Call WITHOUT confirm first: it shows old → new; call again with confirm=true after a yes. Same rules as editing in the ERP (closed tasks are locked). undo_last puts the old values back.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string", description: "Task number CT-… (spoken is fine) or id" },
        title: { type: "string" }, description: { type: "string" }, due_date: { type: "string", description: "YYYY-MM-DD" },
        products_add: { type: "array", items: { type: "string" } }, products_remove: { type: "array", items: { type: "string" } },
        confirm: { type: "boolean" },
      },
      required: ["task"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "change_task_status",
    title: "Move a task to another status",
    description: "Move a task along the ERP's status workflow (e.g. รอตรวจ → จบงาน). Uses the same rules as the ERP: only allowed paths; approving/sending back needs the 'approve tasks' permission; jumping past steps only for approvers. Call WITHOUT confirm first — it says from → to and whether it's allowed (and lists where the task can go); then confirm=true after a yes. If sub-tasks are still open when closing, it asks first (close_open_subtasks=true cancels them). undo_last moves it back.",
    inputSchema: {
      type: "object",
      properties: {
        task: { type: "string" }, to: { type: "string", description: "Status name (e.g. จบงาน) or key" },
        comment: { type: "string" }, close_open_subtasks: { type: "boolean" }, confirm: { type: "boolean" },
      },
      required: ["task", "to"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "create_product_draft",
    title: "Add a NEW product (Parent SKU + colour SKUs) — created now, or drafted for review",
    description: "When a product doesn't exist yet: a new Parent SKU (code, Thai + English name, brand, central listing category) plus its colour SKUs (code + Thai/English colour), linked to a task if given. Call WITHOUT confirm first: it checks the code isn't taken (warns about similar codes), lists central categories if missing, and says in `will` what confirm does: 'create_now' (the user may create products and saves directly → show a short summary, then confirm=true after a yes creates it at once) or 'draft_for_review' (a reviewer gets a bell, opens the ERP's normal 'add Parent SKU' form pre-filled, and saving it creates the product). as_draft=true forces a draft even for users who could create. undo_last archives a created product (removes it from the task) or discards a draft; if a reviewer sends a draft back, revise and call again (replaces the old draft).",
    inputSchema: {
      type: "object",
      properties: {
        code: { type: "string", description: "New Parent SKU code (spoken is fine)" },
        name_th: { type: "string" }, name_en: { type: "string" },
        brand: { type: "string" },
        central_category: { type: "string", description: "Central listing category (หมวดกลางสำหรับลงขาย) — name or id; get_field_options field=platform_category lists them" },
        skus: { type: "array", items: { type: "object", properties: { code: { type: "string", description: "Optional — default <code>-01, -02 …" }, color_th: { type: "string" }, color: { type: "string", description: "English colour" } }, additionalProperties: false } },
        task: { type: "string", description: "Task CT-… to link the product to (optional)" },
        note: { type: "string", description: "Note for the reviewer (drafts)" },
        as_draft: { type: "boolean", description: "Send as a draft for review even if this user could create it directly" },
        confirm: { type: "boolean" },
      },
      required: ["code", "name_th"], additionalProperties: false,
    },
    annotations: { readOnlyHint: false },
  },
  {
    name: "undo_create_task",
    title: "Undo a task you just created",
    description: "Remove (soft delete — an admin can restore it) a task that THIS user created within the last 24 hours, e.g. when create_task made a mistake. Ask the user first.",
    inputSchema: {
      type: "object",
      properties: { task: { type: "string", description: "Task number like CT-202611-0008, or task id" } },
      required: ["task"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
] as const;
export type TaskToolName = (typeof TASK_TOOLS)[number]["name"];
export const isTaskTool = (n: string): n is TaskToolName => TASK_TOOLS.some((t) => t.name === n);

async function resolveTask(ctx: AiConnectCtx, ref: unknown): Promise<{ id: string; task_no: string | null; title: string | null; task_type: string | null; status: string } | null> {
  const s = typeof ref === "string" ? (UUID.test(ref.trim()) ? ref.trim() : docCodeFromSpeech(ref)) : "";   // พูดรหัสงานด้วยเสียงได้
  if (!s) return null;
  const q = ctx.admin.from("erp_creative_tasks").select("id, task_no, title, task_type, status").eq("is_active", true);
  const { data } = UUID.test(s) ? await q.eq("id", s).maybeSingle() : await q.ilike("task_no", s.replace(/[%_]/g, "")).maybeSingle();
  return (data as { id: string; task_no: string | null; title: string | null; task_type: string | null; status: string } | null) ?? null;
}

/** คะแนนความพร้อมสด (ไม่นับข้อลงร้าน — เหมือนตัวเติมเบื้องหลัง) + บันทึกลงการ์ดถ้าเปลี่ยน */
async function freshReadiness(ctx: AiConnectCtx, task: { id: string; task_type: string | null }) {
  const [r, rules] = await Promise.all([loadReadinessParents(ctx.admin, task.id), loadReadinessRules(ctx.admin)]);
  if (!r.ok) return { ok: false as const, error: r.error };
  const keys = readinessKeysFor(rules, task.task_type).filter((k) => k !== "platform");
  const items = taskReadiness(r.parents, keys, {});
  const sum = readinessSummary(items);
  if (r.parents.length) await saveTaskReadiness(ctx.admin, task.id, keys.length ? { done: sum.done, total: sum.total } : null);   // ไม่มีข้อ (งานอื่น ๆ) = ไม่มีคะแนน
  return { ok: true as const, parents: r.parents, items, sum };
}

type Cat = { id: string; name: string; path: string; used: number };
/**
 * หมวดหมู่สินค้าที่ใช้ได้ + ชื่อเต็มแบบมีกลุ่ม (display_name จาก Odoo) + จำนวนสินค้าที่ใช้หมวดนั้น
 * ⚠️ ชื่อซ้ำมีจริง (เช่น "เข็มขัด" 2 หมวดคนละกลุ่ม — ตัวที่ใช้จริง 134 สินค้า อีกตัว 0) → ต้องโชว์ชื่อเต็ม + จำนวนใช้ ให้คนเลือกถูก
 */
async function loadCategories(ctx: AiConnectCtx, query = ""): Promise<Cat[]> {
  let q = ctx.admin.from("product_categories").select("id, name, display_name").not("is_active", "is", false).order("name").limit(500);
  const qs = query.trim().replace(/[%_,()]/g, "");
  if (qs) q = q.or(`name.ilike.%${qs}%,display_name.ilike.%${qs}%`);
  const [{ data }, { data: used }] = await Promise.all([
    q, ctx.admin.from("parent_skus_v2").select("category_id").not("category_id", "is", null).not("is_active", "is", false).limit(5000),
  ]);
  const count = new Map<string, number>();
  for (const r of (used ?? []) as { category_id: string }[]) count.set(r.category_id, (count.get(r.category_id) ?? 0) + 1);
  return ((data ?? []) as { id: string; name: string; display_name: string | null }[])
    .map((c) => ({ id: c.id, name: c.name, path: c.display_name || c.name, used: count.get(c.id) ?? 0 }))
    .sort((a, b) => b.used - a.used || a.path.localeCompare(b.path));
}
const catOut = (c: Cat) => ({ id: c.id, name: c.path, used_by_products: c.used });

/** หมวดที่น่าจะใช่ จากชื่อสินค้า (คำที่ตรงกัน · หมวดที่ใช้บ่อยขึ้นก่อน) — แค่ "แนะนำ" ให้คนเลือก ไม่บันทึกเอง */
function suggestCategories(cats: Cat[], text: string, n = 5): Cat[] {
  const t = text.toLowerCase();
  return cats.map((c) => {
    const words = c.path.toLowerCase().split(/[\s/&,-]+/).filter((w) => w.length > 1);
    const score = words.reduce((s, w) => s + (t.includes(w) ? 2 : t.includes(w.replace(/s$/, "")) ? 1 : 0), 0);
    return { c, score };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score || b.c.used - a.c.used).slice(0, n).map((x) => x.c);
}
const hasThai = (s: string | null | undefined) => /[฀-๿]/.test(s ?? "");

export async function runTaskTool(ctx: AiConnectCtx, name: TaskToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.view") && name !== "get_field_options" && name !== "save_product_fields")
    return err("This account has no permission to view tasks (tasks.view).");
  if (name === "create_task") return createTaskTool(ctx, args);
  if (name === "undo_create_task") return undoCreateTask(ctx, args);
  if (name === "update_task") return updateTaskTool(ctx, args);
  if (name === "create_product_draft") return createProductDraftTool(ctx, args);
  if (name === "change_task_status") return changeTaskStatus(ctx, args);

  if (name === "list_tasks") {
    const scopeAsked = args.scope === "wip" || args.scope === "in_progress" || args.scope === "mine" ? args.scope : (ctx.isAdmin ? "wip" : "mine");
    const limit = Math.min(Math.max(Number(args.limit) || 30, 1), 50);
    let scope: string = scopeAsked;
    let ids: string[] | null = null;
    let scopeNote: string | undefined;
    if (scope === "mine") {
      ids = await taskIdsForUser(ctx.admin, ctx.user.id);
      if (!ids.length) { ids = null; scope = "wip"; scopeNote = `No tasks are assigned to ${ctx.user.name} on the WIP board — showing the whole board instead. Tell the user this in one line.`; }
    }
    let brandIds: string[] | null = null;
    if (typeof args.brand === "string" && args.brand.trim()) {
      const { data: b } = await ctx.admin.from("brands").select("id").ilike("name", `%${args.brand.trim().replace(/[%_,()]/g, "")}%`).limit(10);
      brandIds = ((b ?? []) as { id: string }[]).map((x) => x.id);
      if (!brandIds.length) return json({ scope, tasks: [], note: "No brand matched that name." });
    }
    type T = { id: string; task_no: string | null; title: string | null; task_type: string | null; status: string; due_date: string | null; brand_id: string | null; priority: string | null; readiness_done: number | null; readiness_total: number | null };
    const load = async (only: string[] | null) => {
      // ตัวเลขทุกสถานะที่ยังไม่ปิด (ภาพรวม "งานทั้งหมดมีอะไร")
      let cq = ctx.admin.from("erp_creative_tasks").select("status").eq("is_active", true).in("status", Object.keys(STATUS_TH)).limit(2000);
      if (only) cq = cq.in("id", only);
      if (brandIds) cq = cq.in("brand_id", brandIds);
      const statuses = scope === "in_progress" ? IN_PROGRESS : WIP;
      let q = ctx.admin.from("erp_creative_tasks")
        .select("id, task_no, title, task_type, status, due_date, brand_id, priority, readiness_done, readiness_total")
        .eq("is_active", true).in("status", statuses).order("due_date", { ascending: true, nullsFirst: false }).limit(300);
      if (only) q = q.in("id", only);
      if (brandIds) q = q.in("brand_id", brandIds);
      const [{ data: c }, { data: d, error: e }] = await Promise.all([cq, q]);
      return { counts: c, rows: (d ?? []) as T[], error: e };
    };
    let got = await load(ids);
    // งานของฉันมี แต่ไม่มีงานที่ยังเปิดอยู่ในบอร์ด → โชว์ทั้งบอร์ดแทน (รายงาน Patty: scope mine ได้ 0)
    if (!got.error && ids && !got.rows.length) {
      scope = "wip"; ids = null;
      scopeNote = `${ctx.user.name} has no open tasks on the WIP board right now — showing the whole board instead. Tell the user this in one line.`;
      got = await load(null);
    }
    if (got.error) return err("Couldn't load tasks, try again.");
    const counts = got.counts;
    const rows = got.rows;
    const byStatus: Record<string, number> = {};
    for (const r of (counts ?? []) as { status: string }[]) byStatus[STATUS_TH[r.status] ?? r.status] = (byStatus[STATUS_TH[r.status] ?? r.status] ?? 0) + 1;
    const top = rows.slice(0, limit);
    const bIds = [...new Set(top.map((r) => r.brand_id).filter((x): x is string => !!x))];
    const [{ data: brands }, asg] = await Promise.all([
      bIds.length ? ctx.admin.from("brands").select("id, name").in("id", bIds) : Promise.resolve({ data: [] as unknown[] }),
      taskAssigneesMap(ctx.admin, top.map((r) => r.id)),
    ]);
    const bName = new Map(((brands ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
    const overdue = rows.filter((r) => (overdueDays(r.due_date) ?? -1) > 0).length;
    // เช็กความพร้อมสดของงานที่โชว์ (ตัวเดียวกับการ์ด · จดผลกลับลงงาน) — ทีละ 5 งาน · สูงสุด 30
    const fresh = new Map<string, { done: number; total: number; missing: string[]; noProduct: boolean }>();
    const lang = ctx.lang === "th" ? "th" : "en";
    for (let k = 0; k < top.length; k += 5) {
      await Promise.all(top.slice(k, k + 5).map(async (t) => {
        try {
          const fr = await freshReadiness(ctx, t);
          if (!fr.ok) return;
          if (!fr.parents.length) { fresh.set(t.id, { done: 0, total: 0, missing: [], noProduct: true }); return; }
          const miss = fr.items.filter((it) => !it.ok && !it.pending).map((it) => (lang === "th" ? it.label : it.label_en));
          fresh.set(t.id, { done: fr.sum.done, total: fr.sum.total, missing: miss, noProduct: false });
        } catch { /* งานไหนเช็กไม่ได้ ใช้ค่าเดิมบนการ์ด */ }
      }));
    }
    type Row = { task_no: string | null; task_id: string; title: string | null; status: string; brand: string | null; people: string[]; due_date: string | null; days_overdue: number | null; due_text: string; readiness: string; missing: string; erp_link: string; ratio: number; group: string };
    const out: Row[] = top.map((r) => {
      const od = overdueDays(r.due_date);
      const f = fresh.get(r.id);
      const done = f ? f.done : r.readiness_done ?? 0;
      const total = f ? f.total : r.readiness_total ?? 0;
      const ratio = total ? done / total : -1;
      const group = f?.noProduct || !total ? "not_checked" : ratio >= 0.8 || total - done <= 1 ? "nearly_done" : ratio >= 0.5 ? "halfway" : "needs_a_lot";
      return {
        task_no: r.task_no, task_id: r.id, title: r.title, status: STATUS_TH[r.status] ?? r.status,
        brand: r.brand_id ? bName.get(r.brand_id) ?? null : null,
        people: (asg.get(r.id) ?? []).map((a) => a.label),
        due_date: r.due_date ? r.due_date.slice(0, 10) : null, days_overdue: od,
        due_text: od == null ? "no due date" : od > 0 ? `${od} days overdue` : od === 0 ? "due today" : `in ${-od} days`,
        readiness: total ? `${done}/${total}` : "not checked yet",
        missing: f?.noProduct ? "no product (Parent SKU) linked to this task yet" : f ? (f.missing.length ? f.missing.join(", ") : "nothing — ready") : "not checked",
        erp_link: taskUrl(r.id), ratio, group,
      };
    });
    const ORDER = ["nearly_done", "halfway", "needs_a_lot", "not_checked"];
    out.sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || b.ratio - a.ratio);
    const groups = Object.fromEntries(ORDER.map((g) => [g, out.filter((x) => x.group === g).map(({ ratio: _r, group: _g, ...x }) => x)]));
    return json({
      scope, scope_note: scopeNote, shown: top.length, total_in_scope: rows.length, overdue, all_open_by_status: byStatus,
      groups,
      format_hint: "Keep it short and easy to scan. Four headings in this order: nearly done / halfway / needs a lot / not checked yet (skip empty ones). Under each, one line per task: task_no · title · readiness · what is missing (one line) — make task_no a link (erp_link). Already sorted nearest-to-done first. The user can reply with a task_no → get_task_readiness.",
    });
  }

  if (name === "get_task_readiness") {
    if (!ctx.can("products.view")) return err("This account has no permission to view products (products.view).");
    const task = await resolveTask(ctx, args.task);
    if (!task) return err("Task not found. Use list_tasks first.");
    const fr = await freshReadiness(ctx, task);
    if (!fr.ok) return err(fr.error);
    if (!fr.parents.length) return json({ task_no: task.task_no, title: task.title, note: "This task has no product (Parent SKU) linked yet.", erp_link: taskUrl(task.id) });
    const pIds = fr.parents.map((p) => p.id);
    const [{ data: pRows }, { data: sRows }, cats, warranty] = await Promise.all([
      ctx.admin.from("parent_skus_v2").select("id, code, name_th, name_en, category_id, warranty, size_length_cm, size_height_cm, size_thickness_cm, weight_g").in("id", pIds),
      ctx.admin.from("skus_v2").select("id, code, parent_sku_id, color_th, color").in("parent_sku_id", pIds).not("is_active", "is", false).order("code"),
      loadCategories(ctx),
      warrantyOptions(ctx.admin),
    ]);
    const catList = cats;
    const catName = new Map(catList.map((c) => [c.id, c.path]));
    const skus = (sRows ?? []) as { id: string; code: string; parent_sku_id: string; color_th: string | null; color: string | null }[];
    const items = fr.items;
    const miss = new Set(items.filter((i) => !i.ok).map((i) => i.key));
    const products = ((pRows ?? []) as Record<string, unknown>[]).map((p) => {
      const id = String(p.id);
      // งานเพิ่มสี/แก้ไขสี: SKU ของงานเท่านั้น (ตัวเดียวกับที่ตัวเช็กใช้ · lib/task-readiness-server scope)
      const scope = fr.parents.find((x) => x.id === id)?.scope;
      const tg = new Set(scope && scope.mode !== "new" ? scope.targets : []);
      const mineAll = skus.filter((s) => s.parent_sku_id === id);
      const mine = tg.size ? mineAll.filter((s) => tg.has(String(s.code).toUpperCase().replace(/\s+/g, ""))) : mineAll;
      const plan: Record<string, unknown>[] = [];
      if (miss.has("desc")) plan.push({ item: "รายละเอียดสินค้า / Description", action: "write_text", how: "get_product + get_product_images → preview → save_product_text" });
      if (miss.has("color")) {
        // ต้องแก้: ว่าง · ช่องอังกฤษเป็นภาษาไทย · ช่องไทยไม่มีตัวไทย (กฎเดียวกับข้อเช็ก color_* ของการ์ด)
        const todoOf = (s: { color_th: string | null; color: string | null }): string | null => {
          const th = String(s.color_th ?? "").trim(), en = String(s.color ?? "").trim();
          if (!th && !en) return "both empty — ask the user (or read from photos)";
          if (!en) return "English empty — translate the Thai colour name";
          if (hasThai(en)) return `English field is written in Thai ("${en}") — replace with the English colour name`;
          if (!th) return "Thai empty — translate the English colour name to Thai";
          if (!hasThai(th)) return `Thai field has no Thai text ("${th}") — write the Thai colour name`;
          return null;
        };
        const need = mine.map((s) => ({ s, todo: todoOf(s) })).filter((x) => x.todo);
        if (need.length) plan.push({
          item: "ชื่อสี / Colour names", action: need.some((x) => !x.s.color_th && !x.s.color) ? "ai_fill_or_ask" : "ai_fill",
          note: "color_th like 'ดำ / L' = colour + size; the English field should be the colour only (e.g. 'Black'), sizes come from the SKU.",
          skus: need.map(({ s, todo }) => ({ sku: s.code, color_th: s.color_th, color_en: s.color, todo })),
          save_with: "save_product_fields.skus",
        });
        else plan.push({ item: "ชื่อสี / Colour names", action: "ai_fill", note: "Names exist but are in the wrong language/format — see issues; fix with save_product_fields.skus" });
      }
      if (miss.has("category") && !p.category_id) {
        const text = [p.name_th, p.name_en, task.title].filter(Boolean).join(" ");
        plan.push({ item: "หมวดหมู่สินค้า / Category", action: "ask_options", suggestions: suggestCategories(catList, text).map(catOut), options_total: catList.length,
          note: "Show the full name (group / name) — some names repeat in different groups; the one used by more products is usually right.", more: "get_field_options field=category query=…", save_with: "save_product_fields.fields.category_id" });
      }
      if (miss.has("warranty") && !String(p.warranty ?? "").trim())
        plan.push({ item: "รับประกัน / Warranty", action: "ask_options", options: warranty, save_with: "save_product_fields.fields.warranty" });
      if (miss.has("size")) {
        const noSize = !(Number(p.size_length_cm) > 0 || Number(p.size_height_cm) > 0 || Number(p.size_thickness_cm) > 0);
        if (noSize) plan.push({ item: "ขนาด / Size", action: "read_photos_or_ask", how: "get_product_images — use only numbers written on spec photos; otherwise ask. Never guess.", save_with: "size_length_cm, size_height_cm, size_thickness_cm" });
        if (!(Number(p.weight_g) > 0)) plan.push({ item: "น้ำหนัก / Weight", action: "ask_number", unit: "grams", save_with: "weight_g" });
      }
      if (miss.has("img")) plan.push({ item: "รูปสินค้า / Photos", action: "cannot", why: "needs real photos — upload in the ERP", erp_link: productUrl(id) });
      if (miss.has("price")) plan.push({ item: "ราคา / Prices", action: "cannot", why: "prices are set by staff in the ERP", erp_link: productUrl(id) });
      if (miss.has("sku")) plan.push({ item: "SKU", action: "cannot", why: "create SKUs in the ERP", erp_link: productUrl(id) });
      if (miss.has("upd_parent_img") || miss.has("upd_sku_img")) plan.push({ item: "รูปที่แก้ / Edited photos", action: "cannot", why: "edit-colour task: replace the photos in the ERP (old ones stay in version history)", erp_link: productUrl(id) });
      if (miss.has("upd_desc")) plan.push({ item: "รายละเอียดที่แก้ / Updated description", action: "write_text", how: "edit-colour task: update the description to match the change — get_product → preview → save_product_text" });
      if (scope && scope.mode === "add_color" && !tg.size) plan.push({ item: "SKU สีใหม่ / New colour SKUs", action: "cannot", why: "add-colour task has no new-colour SKU yet — tick the SKUs on the task or put the colour code in the task title", erp_link: taskUrl(task.id) });
      return {
        parent_id: id, code: p.code, name: p.name_th, erp_link: productUrl(id),
        current: {
          category: p.category_id ? catName.get(String(p.category_id)) ?? String(p.category_id) : null, warranty: p.warranty ?? null,
          size_cm: [p.size_length_cm, p.size_height_cm, p.size_thickness_cm].map((v) => (Number(v) > 0 ? Number(v) : null)), weight_g: Number(p.weight_g) > 0 ? Number(p.weight_g) : null,
          skus: mine.map((s) => ({ sku: s.code, color_th: s.color_th, color_en: s.color })),
        },
        plan,
      };
    });
    return json({
      task_no: task.task_no, title: task.title, status: STATUS_TH[task.status] ?? task.status, erp_link: taskUrl(task.id),
      readiness: `${fr.sum.done}/${fr.sum.total}`,
      passed: items.filter((i) => i.ok).map((i) => (readsThai(ctx.lang) ? i.label : i.label_en)),
      missing: items.filter((i) => !i.ok).map((i) => ({ item: readsThai(ctx.lang) ? i.label : i.label_en, issues: i.issues })),
      products,
      hint: "Group your answer: (1) AI can fill now (2) need the user — offer numbered options (3) cannot do here (link). Then preview and save only after the user agrees.",
    });
  }

  if (name === "get_field_options") {
    if (args.field === "warranty") return json({ field: "warranty", options: await warrantyOptions(ctx.admin) });
    if (args.field === "category") {
      const list = await loadCategories(ctx, typeof args.query === "string" ? args.query : "");
      return json({ field: "category", note: "Names are mostly Thai (e.g. เข็มขัด = belt, กระเป๋า = bag). Sorted by how many products use each.", options: list.slice(0, 120).map(catOut) });
    }
    if (args.field === "engrave_mode") return json({ field: "engrave_mode", options: ENGRAVE_OPTIONS.map((o) => ({ value: o.value, label: readsThai(ctx.lang) ? o.th : o.en })) });
    if (args.field === "brand") {
      const list = await listBrandOptions(ctx.admin, typeof args.query === "string" ? args.query : "").catch(() => null);
      if (!list) return err("Could not load the options, try again.");
      return json({ field: "brand", note: "Setting a product's brand is for admins only (save_product_fields fields.brand_name).", can_set: ctx.user.role === "admin", options: list });
    }
    const LOOKUP: Record<string, { table: string; cols: string; out: (r: Record<string, unknown>) => Record<string, unknown> }> = {
      platform_category: { table: "platform_central_categories", cols: "id, name", out: (r) => ({ id: r.id, name: r.name }) },
      parcel_size: { table: "parcel_sizes", cols: "id, name, size_text, width_cm, length_cm, height_cm",
        out: (r) => ({ id: r.id, name: r.name, box_cm: r.size_text || [r.width_cm, r.length_cm, r.height_cm].filter((x) => x != null).join(" x ") || undefined }) },
      size_description: { table: "size_descriptions", cols: "id, name, name_en, description", out: (r) => ({ id: r.id, name: r.name, name_en: r.name_en || undefined, text: String(r.description ?? "").slice(0, 200) || undefined }) },
      special_description: { table: "special_descriptions", cols: "id, name, name_en, description", out: (r) => ({ id: r.id, name: r.name, name_en: r.name_en || undefined, text: String(r.description ?? "").slice(0, 200) || undefined }) },
      collection: { table: "collections", cols: "id, name", out: (r) => ({ id: r.id, name: r.name }) },
    };
    const lk = LOOKUP[String(args.field)];
    if (lk) {
      let q = ctx.admin.from(lk.table).select(lk.cols).not("is_active", "is", false).order("name").limit(200);
      const qs = typeof args.query === "string" ? args.query.trim().replace(/[%_,()]/g, "") : "";
      if (qs) q = q.ilike("name", `%${qs}%`);
      const { data, error } = await q;
      if (error) return err("Could not load the options, try again.");
      return json({ field: args.field, options: ((data ?? []) as unknown as Record<string, unknown>[]).map(lk.out) });
    }
    return err("field must be one of: category, platform_category, warranty, parcel_size, size_description, special_description, engrave_mode, collection, brand.");
  }

  // save_product_fields
  // id = รหัสภายใน หรือรหัสสินค้า (KCPB019 / รหัส SKU ลูก → สินค้าแม่) — ใช้ทั้งตัวอย่างและบันทึกจริง
  const rawId = typeof args.id === "string" ? args.id.trim() : "";
  const parentId = UUID.test(rawId) ? rawId : await parentIdFromCode(ctx, rawId);
  const f = { ...((args.fields && typeof args.fields === "object" ? args.fields : {}) as Record<string, unknown>) };
  // แบรนด์ (แอดมินเท่านั้น) — รับชื่อแล้วค้นจากตารางแบรนด์ · ยังไม่ยืนยัน = คืนตัวอย่าง เก่า → ใหม่ + ร่างลงร้านที่กระทบ
  const brandAsked = (typeof f.brand_name === "string" && f.brand_name.trim()) || (typeof f.brand_id === "string" && f.brand_id.trim());
  let brandPreview: Record<string, unknown> | null = null;
  if (brandAsked) {
    if (ctx.user.role !== "admin") return err("Only admins can set or change a product's brand (it decides which shop accounts the product lists on). Ask an admin, or use the ERP product page.");
    const rb = await resolveBrand(ctx.admin, { id: f.brand_id, name: f.brand_name });
    if (!rb.ok) return json({ result: "brand_not_matched", error: rb.error, options: rb.options, next: "Ask the user which brand (from options), then call again with brand_name set to it." });
    f.brand_id = rb.brand.id;
    if (!parentId) return err(`Product "${rawId}" not found — pass the Parent SKU code or id.`);
    const [cur, impact] = await Promise.all([currentBrandOf(ctx.admin, parentId), brandChangeImpact(ctx.admin, parentId)]);
    brandPreview = {
      product: cur?.code ?? undefined, old: cur?.name ?? (readsThai(ctx.lang) ? "ไม่มีแบรนด์" : "no brand"), new: rb.brand.name,
      unchanged: cur?.id === rb.brand.id || undefined,
      shop_drafts: impact.length ? impact : undefined,
      note: impact.length
        ? "Shop drafts of this product get a 'brand changed — check before sending' flag. Nothing is sent to any shop automatically."
        : "No shop drafts yet — after this the product can be prepared for the brand's shops.",
    };
  }
  delete f.brand_name;
  if (args.user_confirmed !== true) {
    if (brandPreview) return json({ result: "preview", brand: brandPreview, next: "Show old → new brand (and the shop drafts) to the user. Save only after a clear yes: call again with user_confirmed=true." });
    return err("Show the preview to the user first and save only after they agree (user_confirmed=true).");
  }
  if (ctx.mode === "read") return err("This account/token is read-only. Ask an admin to change the mode in the ERP (Connect AI page, /account/ai-connect).");
  if (!parentId) return err(`Product "${rawId}" not found — pass the Parent SKU code (e.g. KCPB019) or id.`);
  if (typeof f.category_name === "string" && f.category_name.trim() && !f.category_id) {
    const { data: c } = await ctx.admin.from("product_categories").select("id").ilike("name", f.category_name.trim().replace(/[%_]/g, "")).limit(1);
    const cid = ((c ?? []) as { id: string }[])[0]?.id;
    if (!cid) return err(`Category "${f.category_name}" not found. Use get_field_options field=category.`);
    f.category_id = cid;
  }
  delete f.category_name;
  // SKU รหัส → id (ต้องเป็นลูกของสินค้านี้)
  const skuIn = Array.isArray(args.skus) ? (args.skus as Record<string, unknown>[]) : [];
  let skuArg: Record<string, unknown>[] = [];
  if (skuIn.length) {
    const { data: kids } = await ctx.admin.from("skus_v2").select("id, code").eq("parent_sku_id", parentId).not("is_active", "is", false);
    const byCode = new Map(((kids ?? []) as { id: string; code: string }[]).map((k) => [k.code.toLowerCase(), k.id]));
    const unknown: string[] = [];
    skuArg = skuIn.map((s) => {
      const id = byCode.get(String(s.sku ?? "").trim().toLowerCase());
      if (!id) unknown.push(String(s.sku ?? "?"));
      return { sku_id: id ?? "", code: String(s.sku ?? ""), color_th: s.color_th, color: s.color, color_platform_th: s.color_platform_th, color_platform_en: s.color_platform_en, name_en: s.name_en, list_price: s.list_price, fake_price: s.fake_price };
    });
    if (unknown.length) return err(`SKU not in this product: ${unknown.join(", ")}`);
  }
  const { patch, rejected } = cleanFieldsPatch(f, skuArg);
  // เตือนราคา (A1): ต่ำ/สูงเกินเกณฑ์ TikTok · 1 บาท · ราคาเต็ม ≤ ราคาขาย → ต้องให้ผู้ใช้ยืนยันก่อน
  const priceRows = skuArg.map((s) => {
    const lp = patch[`sku:${String(s.sku_id)}:list_price`], fp = patch[`sku:${String(s.sku_id)}:fake_price`];
    return { code: String(s.code ?? ""), list_price: lp == null ? null : Number(lp), fake_price: fp == null ? null : Number(fp) };
  }).filter((r) => r.list_price != null || r.fake_price != null);
  const pw = priceWarnings(priceRows);
  if (pw.length && args.accept_price_warnings !== true) {
    return json({ result: "needs_confirmation", price_warnings: pw, next: "Read these warnings to the user. Save only if they still want these prices: call again with accept_price_warnings=true." });
  }
  if (!Object.keys(patch).length) return err(`Nothing to save.${rejected.length ? ` Not accepted: ${rejected.join(", ")}` : ""} Fields: ${AI_PARENT_EXTRA_FIELDS.map((x) => x.key).join(", ")} + skus[{sku, ${AI_SKU_FIELDS.map((x) => x.key).join(", ")}}]`);
  const bad = await checkOptionValues(ctx.admin, patch);
  if (bad) return err(bad);
  const via = viaLabel(ctx.token.client);
  const task = args.task ? await resolveTask(ctx, args.task) : null;
  const before = task ? await ctx.admin.from("erp_creative_tasks").select("readiness_done, readiness_total").eq("id", task.id).maybeSingle() : null;

  let result: Record<string, unknown>;
  if (ctx.mode === "draft") {
    const r = await createDraft(ctx.admin, { parentId, patch, meanings: {}, note: task ? `งาน ${task.task_no ?? ""}` : null, lang: ctx.lang, source: ctx.token.client, via, tokenId: ctx.token.id, user: ctx.user });
    if (!r.ok) return err(r.error);
    result = { result: "saved_as_draft", draft_id: r.draft.id, product: r.code, fields: Object.keys(patch).map((k) => aiFieldLabel(k, ctx.lang)),
      tell_user: readsThai(ctx.lang) ? "บันทึกเป็นร่างแล้ว รอหัวหน้าตรวจใน ERP" : "Saved as a draft. A reviewer will check it in the ERP." };
  } else {
    const r = await saveProductFields(ctx.admin, { parentId, patch, actor: ctx.user, source: "ai_connect", via, auditMeta: { token_id: ctx.token.id, task: task?.task_no ?? undefined } });
    if (!r.ok) return err(r.error);
    result = { result: r.saved.length ? "saved" : "nothing_changed", product: r.code, erp_link: productUrl(parentId),
      saved: r.saved.map((k) => aiFieldLabel(k, ctx.lang)), no_permission: r.skipped.length ? r.skipped : undefined,
      tell_user: readsThai(ctx.lang) ? "บันทึกแล้ว ย้อนทั้งรอบได้ที่ประวัติเวอร์ชันของสินค้า" : "Saved. You can undo the whole round in the product's version history." };
  }
  if (task) {
    const fr = await freshReadiness(ctx, task);
    const b = before?.data as { readiness_done: number | null; readiness_total: number | null } | null | undefined;
    if (fr.ok) result.readiness = `${b?.readiness_total ? `${b.readiness_done}/${b.readiness_total}` : "?"} → ${fr.sum.done}/${fr.sum.total}${ctx.mode === "draft" ? " (draft not applied yet)" : ""}`;
  }
  if (rejected.length) result.not_accepted = rejected;
  if (brandPreview) result.brand = { old: brandPreview.old, new: brandPreview.new, shop_drafts: brandPreview.shop_drafts, undo: "Product page → version history (ประวัติเวอร์ชัน) → restore แบรนด์" };
  if (ctx.mode !== "draft" && result.result === "saved") result.shops_after = await shopReadinessBrief(ctx, parentId);
  return json(result);
}

// ── สร้างงานจากแชต (รายงาน Patty ข้อ 6) — ใช้ของกลาง createCreativeTask ตัวเดียวกับปุ่มสร้างงานในหน้าเว็บ ──
const clean = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const like = (v: string) => v.replace(/[%_,()]/g, "");

async function createTaskTool(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.create")) return err("This account has no permission to create tasks (tasks.create).");
  if (ctx.mode === "read") return err("This connection is read-only — it cannot create tasks.");
  const title = clean(args.title, 300);
  if (!title) return err("Give a task title.");
  const unmatched: string[] = [];

  let brand: { id: string; name: string } | null = null;
  const brandQ = clean(args.brand, 80);
  if (brandQ) {
    const { data } = await ctx.admin.from("brands").select("id, name").ilike("name", `%${like(brandQ)}%`).limit(5);
    const list = (data ?? []) as { id: string; name: string }[];
    brand = list.find((b) => b.name.toLowerCase() === brandQ.toLowerCase()) ?? (list.length === 1 ? list[0] : null);
    if (!brand) unmatched.push(list.length ? `brand "${brandQ}" matches several: ${list.map((b) => b.name).join(", ")}` : `brand "${brandQ}" not found`);
  }

  const people: { id: string; name: string }[] = [];
  for (const n of (Array.isArray(args.assignees) ? args.assignees : []).map((x) => clean(x, 60)).filter(Boolean).slice(0, 10)) {
    const { data } = await ctx.admin.from("user_profiles").select("id, display_name, username").eq("active", true)
      .or(`display_name.ilike.%${like(n)}%,username.ilike.%${like(n)}%`).limit(5);
    const list = (data ?? []) as { id: string; display_name: string | null; username: string | null }[];
    const exact = list.find((p) => [p.display_name, p.username].some((v) => (v ?? "").toLowerCase() === n.toLowerCase()));
    const hit = exact ?? (list.length === 1 ? list[0] : null);
    if (hit) people.push({ id: hit.id, name: hit.display_name || hit.username || n });
    else unmatched.push(list.length ? `person "${n}" matches several: ${list.map((p) => p.display_name || p.username).join(", ")}` : `person "${n}" not found`);
  }

  const products: { id: string; code: string | null; via?: string }[] = [];
  for (const c of (Array.isArray(args.products) ? args.products : []).map((x) => clean(x, 60)).filter(Boolean).slice(0, 20)) {
    const hits = await searchParentSkus(ctx.admin, c, 3);
    const hit = hits.find((h) => (h.code ?? "").toLowerCase() === c.toLowerCase()) ?? hits.find((h) => h.matched_sku?.toLowerCase() === c.toLowerCase()) ?? (hits.length === 1 ? hits[0] : null);
    if (hit && !products.some((p) => p.id === hit.id)) products.push({ id: hit.id, code: hit.code, via: hit.matched_sku });
    else if (!hit) unmatched.push(`product "${c}" not found`);
  }

  const { data: types } = await ctx.admin.from("erp_task_types").select("code, name_th, name_en").eq("is_active", true).order("sort_order").limit(50);
  const typeList = (types ?? []) as { code: string; name_th: string | null; name_en: string | null }[];
  const typeQ = clean(args.task_type, 60).toLowerCase();
  const type = typeQ ? typeList.find((t) => [t.code, t.name_th, t.name_en].some((v) => (v ?? "").toLowerCase() === typeQ)) ?? null : null;
  if (typeQ && !type) unmatched.push(`task type "${String(args.task_type)}" not found`);

  const due = clean(args.due_date, 10);
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return err("due_date must be YYYY-MM-DD.");
  const priority = ["low", "normal", "high", "urgent"].includes(String(args.priority)) ? String(args.priority) : "normal";

  // แม่แบบงาน (กติกาเดียวกับหน้าสร้างงาน — lib/task-template-apply)
  const tctx = await loadTemplateContext(ctx.admin);
  const shown = templatesFor(tctx.templates, brand?.id ?? null);
  const tplQ = clean(args.template, 80);
  const tm = tplQ ? matchTemplate(shown, tplQ) : { hit: null, similar: [] };
  if (tplQ && !tm.hit) unmatched.push(tm.similar.length ? `template "${tplQ}" matches several: ${tm.similar.map((t) => t.name).join(", ")}` : `template "${tplQ}" not found for this brand`);
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const built = bodyFromTemplate(tm.hit, {
    title, brand_id: brand?.id ?? null, assignee_ids: people.map((p) => p.id), due_date: due || null,
    parent_sku_ids: products.map((p) => p.id), task_type: type?.code ?? null, priority, description: clean(args.description, 4000) || null,
  }, { modeCfg: tctx.modeCfg, defaultReviewers: tctx.defaultReviewers, today });
  if (built.error) unmatched.push(built.error);
  const typeName = (code: string | null | undefined) => { const t = typeList.find((x) => x.code === code); return t ? (ctx.lang === "th" ? t.name_th : t.name_en) || t.code : code ?? null; };
  const { data: revRows } = built.body.reviewer_ids?.length ? await ctx.admin.from("user_profiles").select("id, display_name, username").in("id", built.body.reviewer_ids) : { data: [] as unknown[] };
  const preview = {
    title, brand: brand?.name ?? null, template: tm.hit?.name ?? null, assignees: people.map((p) => p.name),
    reviewers: ((revRows ?? []) as { display_name: string | null; username: string | null }[]).map((r) => r.display_name || r.username),
    due_date: built.body.due_date ?? null,
    products: products.map((p) => (p.via ? `${p.code} (from child SKU ${p.via})` : p.code)),
    task_type: typeName(built.body.task_type), priority: built.body.priority,
    description: built.body.description ?? null,
    subtasks: built.subtasks.length ? built.subtasks : undefined, linked_content: built.content.length ? built.content : undefined,
  };
  if (args.confirm !== true) {
    return json({
      say: ctx.lang === "th"
        ? `สร้างงาน "${title}"${brand ? ` แบรนด์ ${brand.name}` : ""}${tm.hit ? ` ใช้แม่แบบ ${tm.hit.name} (งานย่อย ${built.subtasks.length})` : ""}${people.length ? ` ให้ ${people.map((p) => p.name).join(", ")}` : ""}${preview.due_date ? ` ส่ง ${preview.due_date}` : ""} ยืนยันไหมครับ`
        : `Create "${title}"${brand ? ` for ${brand.name}` : ""}${tm.hit ? ` from template ${tm.hit.name} (${built.subtasks.length} sub-tasks)` : ""}${preview.due_date ? `, due ${preview.due_date}` : ""}. Confirm?`,
      preview, unmatched: unmatched.length ? unmatched : undefined,
      template_choices: tm.hit ? undefined : shown.map((t) => t.name),
      task_type_choices: built.body.task_type ? undefined : typeList.map((t) => `${t.code} — ${(ctx.lang === "th" ? t.name_th : t.name_en) || t.name_th}`),
      next: "Show this preview (and anything unmatched — ask the user to pick; offer template_choices if they didn't name one). Call create_task again with confirm=true only after a clear yes.",
    });
  }
  if (unmatched.length) return err(`Fix these first (ask the user): ${unmatched.join(" · ")}`);
  const r = await createCreativeTask(ctx.admin, built.body, { id: ctx.user.id, name: ctx.user.name });
  if (!r.ok) return err(`The ERP couldn't create the task: ${r.error}`);
  await writeAudit(ctx.admin, {
    action: "ai_connect.task_create", entityType: "creative_task", entityId: r.id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { task_no: r.task_no, via: viaLabel(ctx.token.client), changes: { title: { old: null, new: title } } },
  });
  return json({
    say: ctx.lang === "th" ? `สร้างแล้ว ${r.task_no} ครับ${products.length ? " เช็กความพร้อมของสินค้าเลยไหม" : " จะผูกสินค้าเข้างานนี้ไหม"}` : `Created ${r.task_no}.${products.length ? " Check what the product still needs now?" : " Link a product to it?"}`,
    result: "created", task_no: r.task_no, task_id: r.id, ...preview, erp_link: taskUrl(r.id),
    next: products.length
      ? "Ask the user if they want to check readiness now; on yes call get_task_readiness with this task_no and offer to fill what you can."
      : "Ask if they want to link a product (update_task products_add) — if the product doesn't exist yet, offer create_product_draft.",
    undo: "If this was a mistake: undo_last (or undo_create_task) within 24 h.",
  });
}

export async function undoCreateTask(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.create")) return err("This account has no permission to create tasks (tasks.create).");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const ref = docCodeFromSpeech(clean(args.task, 60));
  if (!ref) return err("Give the task number.");
  const q = ctx.admin.from("erp_creative_tasks").select("id, task_no, title, created_by, created_at, is_active");
  const { data } = await (UUID.test(ref) ? q.eq("id", ref) : q.ilike("task_no", like(ref))).maybeSingle();
  const t = data as { id: string; task_no: string; title: string; created_by: string | null; created_at: string; is_active: boolean } | null;
  if (!t) return err("Task not found.");
  if (!t.is_active) return json({ result: "already removed", task_no: t.task_no });
  if (t.created_by !== ctx.user.id) return err("You can only undo tasks you created yourself. Delete others in the ERP (needs tasks.delete).");
  if (Date.now() - Date.parse(t.created_at) > 24 * 3600_000) return err("Older than 24 hours — delete it in the ERP instead.");
  const now = new Date().toISOString();
  const { error } = await ctx.admin.from("erp_creative_tasks").update({ is_active: false, updated_at: now }).eq("id", t.id);
  if (error) return err("Couldn't remove the task, try again.");
  await ctx.admin.from("erp_creative_content").update({ is_active: false, updated_at: now }).eq("task_id", t.id).eq("is_active", true);
  await writeAudit(ctx.admin, {
    action: "delete", entityType: "creative_task", entityId: t.id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { task_no: t.task_no, via: `ai_connect · ${viaLabel(ctx.token.client)}`, undo_create: true, changes: { is_active: { old: true, new: false } } },
  });
  return json({ result: "removed", task_no: t.task_no, title: t.title, note: "Soft delete — an admin can restore it in the ERP." });
}

// ── แก้งานหลังสร้าง / เปลี่ยนสถานะ (งาน Eva ข้อ 2 3 5) — ของกลาง updateCreativeTask ตัวเดียวกับหน้าเว็บ ──
type TaskCore = { id: string; task_no: string; title: string | null; description: string | null; due_date: string | null; status: string; created_by: string | null };
async function loadTaskCore(ctx: AiConnectCtx, ref: unknown): Promise<TaskCore | null> {
  const s = typeof ref === "string" ? (UUID.test(ref.trim()) ? ref.trim() : docCodeFromSpeech(ref)) : "";
  if (!s) return null;
  const q = ctx.admin.from("erp_creative_tasks").select("id, task_no, title, description, due_date, status, created_by").eq("is_active", true);
  const { data } = await (UUID.test(s) ? q.eq("id", s) : q.ilike("task_no", like(s))).maybeSingle();
  return (data as TaskCore | null) ?? null;
}
const taskCan = (ctx: AiConnectCtx) => (perm: string) => ctx.can(perm);
const actorOf = (ctx: AiConnectCtx) => ({ id: ctx.user.id, email: ctx.user.name });

async function updateTaskTool(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.edit")) return err("This account has no permission to edit tasks (tasks.edit).");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const t = await loadTaskCore(ctx, args.task);
  if (!t) return err("Task not found — ask the user to repeat the task number (CT-…).");
  const { data: links } = await ctx.admin.from("erp_creative_task_parent_skus").select("parent_sku_id").eq("task_id", t.id);
  const curIds = ((links ?? []) as { parent_sku_id: string }[]).map((l) => l.parent_sku_id);
  const body: Record<string, unknown> = {};
  const before: Record<string, unknown> = {};
  const changes: Record<string, { old: unknown; new: unknown }> = {};
  const unmatched: string[] = [];
  const title = clean(args.title, 300);
  if (title && title !== t.title) { body.title = title; before.title = t.title; changes.title = { old: t.title, new: title }; }
  if (typeof args.description === "string") {
    const d = clean(args.description, 4000);
    if (d !== (t.description ?? "")) { body.description = d || null; before.description = t.description; changes.description = { old: t.description, new: d }; }
  }
  const due = clean(args.due_date, 10);
  if (due) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return err("due_date must be YYYY-MM-DD.");
    if (due !== (t.due_date ?? "").slice(0, 10)) { body.due_date = due; before.due_date = t.due_date; changes.due_date = { old: t.due_date, new: due }; }
  }
  const pendingDrafts: { id: string; code: string; fields: Record<string, unknown> }[] = [];
  const resolve = async (codes: unknown) => {
    const out: { id: string; code: string | null }[] = [];
    for (const c of (Array.isArray(codes) ? codes : []).map((x) => clean(x, 60)).filter(Boolean).slice(0, 20)) {
      const hits = await searchParentSkus(ctx.admin, c, 3);
      const hit = hits.find((h) => (h.code ?? "").toLowerCase() === c.toLowerCase()) ?? hits.find((h) => h.matched_sku?.toLowerCase() === c.toLowerCase()) ?? (hits.length === 1 ? hits[0] : null);
      if (hit) { out.push({ id: hit.id, code: hit.code }); continue; }
      // ยังไม่มีสินค้า แต่มีร่างสินค้าใหม่รออนุมัติรหัสนี้ → ผูกล่วงหน้า (อนุมัติแล้วผูกให้เอง)
      const { data: dr } = await ctx.admin.from("ai_drafts").select("id, fields").eq("entity_type", NEW_PARENT_ENTITY).in("status", ["pending", "returned"]);
      const draft = ((dr ?? []) as { id: string; fields: Record<string, unknown> }[]).find((d) => String(d.fields?.code ?? "").toLowerCase() === c.toLowerCase());
      if (draft) pendingDrafts.push({ id: draft.id, code: String(draft.fields.code), fields: draft.fields });
      else unmatched.push(`product "${c}" not found`);
    }
    return out;
  };
  const add = await resolve(args.products_add);
  const del = await resolve(args.products_remove);
  if (add.length || del.length) {
    const next = [...new Set([...curIds.filter((id) => !del.some((d) => d.id === id)), ...add.map((a) => a.id)])];
    if (next.join() !== curIds.join()) { body.parent_sku_ids = next; before.parent_sku_ids = curIds; changes.products = { old: curIds.length, new: next.length }; }
  }
  if (unmatched.length) return err(`Fix these first (ask the user): ${unmatched.join(" · ")}`);
  if (pendingDrafts.length && !Object.keys(body).length) {
    // แค่ผูกร่างสินค้าใหม่ → เขียน task_id ในร่าง (อนุมัติแล้ว applyNewParentDraft ผูกให้เอง)
    if (args.confirm !== true) return json({ say: ctx.lang === "th" ? `${pendingDrafts.map((d) => d.code).join(", ")} ยังเป็นร่างรออนุมัติ จะผูกกับงาน ${t.task_no} ไว้ล่วงหน้า อนุมัติแล้วผูกให้เอง ยืนยันไหมครับ` : `${pendingDrafts.map((d) => d.code).join(", ")} is still a draft awaiting approval — link it to ${t.task_no} in advance (linked on approval). Confirm?`, next: "Call again with confirm=true after a yes." });
    for (const d of pendingDrafts) await ctx.admin.from("ai_drafts").update({ fields: { ...d.fields, task_id: t.id }, updated_at: new Date().toISOString() }).eq("id", d.id);
    await writeAudit(ctx.admin, { action: "ai_connect.task_update", entityType: "creative_task", entityId: t.id, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { task_no: t.task_no, before: {}, linked_drafts: pendingDrafts.map((d) => d.code), via: viaLabel(ctx.token.client), changes: { draft_link: { old: null, new: pendingDrafts.map((d) => d.code).join(", ") } } } });
    return json({ say: ctx.lang === "th" ? "ผูกไว้ล่วงหน้าแล้วครับ อนุมัติร่างเมื่อไหร่จะผูกเข้างานให้เอง" : "Linked in advance — it joins the task when the draft is approved.", result: "linked_draft", drafts: pendingDrafts.map((d) => d.code) });
  }
  if (!Object.keys(body).length) return json({ say: ctx.lang === "th" ? "ไม่มีอะไรเปลี่ยนครับ" : "Nothing to change.", task_no: t.task_no });
  const view = {
    task_no: t.task_no, title: t.title,
    changes: {
      ...(body.title ? { title: { old: t.title, new: body.title } } : {}),
      ...("description" in body ? { description: { old: t.description, new: body.description } } : {}),
      ...(body.due_date ? { due_date: { old: t.due_date, new: body.due_date } } : {}),
      ...(add.length ? { add_products: add.map((a) => a.code) } : {}),
      ...(del.length ? { remove_products: del.map((d) => d.code) } : {}),
    },
  };
  if (args.confirm !== true) return json({ say: ctx.lang === "th" ? `แก้งาน ${t.task_no} ตามนี้ ยืนยันไหมครับ` : `Update ${t.task_no} like this. Confirm?`, preview: view, next: "Show old → new, then call again with confirm=true after a yes." });
  const r = await updateCreativeTask(ctx.admin, t.id, body, actorOf(ctx), taskCan(ctx));
  if (!r.ok) return err(`The ERP couldn't update the task: ${r.error}`);
  await writeAudit(ctx.admin, {
    action: "ai_connect.task_update", entityType: "creative_task", entityId: t.id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { task_no: t.task_no, before, via: viaLabel(ctx.token.client), changes },
  });
  return json({ say: ctx.lang === "th" ? `แก้งาน ${t.task_no} แล้วครับ${add.length ? " เช็กความพร้อมของสินค้าเลยไหม" : ""}` : `Updated ${t.task_no}.${add.length ? " Check what the product still needs?" : ""}`, result: "updated", ...view, erp_link: taskUrl(t.id), undo: "undo_last puts the old values back." });
}

async function changeTaskStatus(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.edit")) return err("This account has no permission to edit tasks (tasks.edit).");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const t = await loadTaskCore(ctx, args.task);
  if (!t) return err("Task not found — ask the user to repeat the task number (CT-…).");
  const wf = await listCreativeWorkflow(ctx.admin);
  const label = (k: string) => wf.allStatuses.find((x) => x.key === k)?.label ?? k;
  let q = clean(args.to, 60).toLowerCase();
  // คำพูดที่ใช้บ่อย → สถานะจริง (เช่น "จบงาน" = เสร็จ · "ผ่าน" = อนุมัติแล้ว · "ตีกลับ" = ต้องแก้)
  const SAY: [RegExp, (x: { key: string; label: string; is_terminal: boolean; is_approval_gate: boolean }) => boolean][] = [
    [/^(จบงาน|จบ|ปิดงาน|เสร็จงาน|done|finish(ed)?|complete(d)?)$/, (x) => x.is_terminal && !/ยกเลิก|cancel/i.test(x.label + x.key)],
    [/^(ผ่าน|อนุมัติ|approve(d)?)$/, (x) => /อนุมัติ|approved/i.test(x.label + x.key)],
    [/^(ตีกลับ|แก้|ให้แก้|revise|revision)$/, (x) => /ต้องแก้|revision/i.test(x.label + x.key)],
    [/^(ส่งตรวจ|รอตรวจ|review)$/, (x) => x.is_approval_gate],
  ];
  const alias = SAY.find(([re]) => re.test(q));
  if (alias) { const hit = wf.statuses.find(alias[1]); if (hit) q = hit.key.toLowerCase(); }
  const target = wf.statuses.find((x) => x.key.toLowerCase() === q || x.label.toLowerCase() === q) ?? (() => {
    const m = wf.statuses.filter((x) => x.label.toLowerCase().includes(q) || q.includes(x.label.toLowerCase()));
    return m.length === 1 ? m[0] : null;
  })();
  const paths = wf.transitions.filter((x) => x.from_key === t.status).map((x) => label(x.to_key));
  if (!target) return json({ say: ctx.lang === "th" ? `ไม่รู้จักสถานะ "${args.to}" ครับ จาก ${label(t.status)} ย้ายไปได้ที่ ${paths.join(", ") || "-"}` : `Unknown status. From ${label(t.status)} it can go to: ${paths.join(", ") || "-"}`, current: label(t.status), can_go_to: paths, all_statuses: wf.statuses.map((x) => x.label) });
  if (target.key === t.status) return json({ say: ctx.lang === "th" ? `งานนี้อยู่ที่ ${target.label} อยู่แล้วครับ` : `It's already ${target.label}.`, task_no: t.task_no });
  const tr = await findTransition(ctx.admin, t.status, target.key);
  // ไปตรง ๆ ไม่ได้ → หาทาง 2 ขั้น (เช่น รอตรวจ → อนุมัติแล้ว → เสร็จ)
  const mid = tr ? null : wf.transitions.find((a) => a.from_key === t.status && wf.transitions.some((b) => b.from_key === a.to_key && b.to_key === target.key));
  const twoStep = mid ? `${label(t.status)} → ${label(mid.to_key)} → ${target.label}` : null;
  const approver = ctx.can("tasks.approve");
  const needApprove = !tr || REVIEW_KINDS.has(tr.kind);
  if (needApprove && !approver) {
    return json({ say: ctx.lang === "th"
      ? (tr ? `ย้ายไป ${target.label} ต้องเป็นคนที่มีสิทธิ์ตรวจงานครับ บัญชีคุณยังไม่มี` : `จาก ${label(t.status)} ย้ายไป ${target.label} ตรง ๆ ไม่ได้ครับ${twoStep ? ` ต้องไปทีละขั้น: ${twoStep}` : ` ไปได้ที่ ${paths.join(", ") || "-"}`}`)
      : (tr ? `Moving to ${target.label} needs the approve-tasks permission, which this account doesn't have.` : `Can't go straight from ${label(t.status)} to ${target.label}. Allowed: ${paths.join(", ") || "-"}`),
      allowed: false, can_go_to: paths, step_by_step: twoStep ?? undefined });
  }
  const force = !tr;   // ข้ามขั้นตอน — เฉพาะผู้มีสิทธิ์อนุมัติ (เหมือนลากข้ามบนกระดาน)
  if (args.confirm !== true) return json({
    say: ctx.lang === "th" ? `ย้าย ${t.task_no} จาก "${label(t.status)}" เป็น "${target.label}"${force ? " (ข้ามขั้นตอน)" : ""} ยืนยันไหมครับ` : `Move ${t.task_no} from "${label(t.status)}" to "${target.label}"${force ? " (skipping steps)" : ""}. Confirm?`,
    task_no: t.task_no, from: label(t.status), to: target.label, allowed: true, skipping_steps: force || undefined, step_by_step_instead: force && twoStep ? twoStep : undefined, closes_task: target.is_terminal || undefined,
    next: "Call again with confirm=true after a yes.",
  });
  const r = await updateCreativeTask(ctx.admin, t.id, { action: "transition", to: target.key, force, comment: clean(args.comment, 500) || null, close_open_subtasks: args.close_open_subtasks === true }, actorOf(ctx), taskCan(ctx));
  if (!r.ok) {
    if (r.extra?.code === "open_subtasks") return json({ say: ctx.lang === "th" ? `ยังมีงานย่อยค้าง ${r.extra.open} ชิ้น ถ้าปิดงาน งานย่อยพวกนี้จะถูกยกเลิก ปิดเลยไหมครับ` : `${r.extra.open} sub-tasks are still open — closing will cancel them. Close anyway?`, open_subtasks: r.extra.open, next: "If the user agrees, call again with confirm=true and close_open_subtasks=true." });
    return err(`The ERP couldn't change the status: ${r.error}`);
  }
  await writeAudit(ctx.admin, {
    action: "ai_connect.task_status", entityType: "creative_task", entityId: t.id, actorId: ctx.user.id, actorName: ctx.user.name,
    metadata: { task_no: t.task_no, from: t.status, to: target.key, forced: force, via: viaLabel(ctx.token.client), changes: { status: { old: t.status, new: target.key } } },
  });
  return json({ say: ctx.lang === "th" ? `ย้ายเป็น "${target.label}" แล้วครับ` : `Moved to "${target.label}".`, result: "moved", task_no: t.task_no, from: label(t.status), to: target.label, erp_link: taskUrl(t.id), undo: "undo_last moves it back." });
}

/** ย้อนการแก้/ย้ายสถานะที่ Claude ทำ (เรียกจาก undo_last · lib/mcp/erp-voice-tools-server) */
export async function undoTaskChange(ctx: AiConnectCtx, kind: "update" | "status", taskId: string, meta: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  if (kind === "update") {
    const before = (meta.before ?? {}) as Record<string, unknown>;
    if (!Object.keys(before).length) return { ok: false, note: "nothing recorded to restore" };
    const r = await updateCreativeTask(ctx.admin, taskId, before, actorOf(ctx), taskCan(ctx));
    return r.ok ? { ok: true, note: "task restored to the old values" } : { ok: false, note: r.error };
  }
  const from = String(meta.from ?? ""), to = String(meta.to ?? "");
  const back = await findTransition(ctx.admin, to, from);
  const force = !back;
  if (force && !ctx.can("tasks.approve")) return { ok: false, note: "the workflow has no path back and this account can't skip steps — move it back in the ERP" };
  const r = await updateCreativeTask(ctx.admin, taskId, { action: "transition", to: from, force }, actorOf(ctx), taskCan(ctx));
  return r.ok ? { ok: true, note: `moved back to ${from}` } : { ok: false, note: r.error };
}

// ── ร่างสินค้าใหม่ (Parent + SKU สี) ให้คนตรวจ — งาน Eva ข้อ 2 · lib/ai-new-product-drafts-server ──
async function createProductDraftTool(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.view")) return err("This account has no permission to view products (products.view).");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const rawCode = clean(args.code, 60);
  const code = ((looksSpoken(rawCode) ? spokenToCode(rawCode) : null) ?? rawCode).toUpperCase().replace(/\s+/g, "");
  const unmatched: string[] = [];
  let brandId: string | null = null; let brandName: string | null = null;
  const bq = clean(args.brand, 80);
  if (bq) {
    const { data } = await ctx.admin.from("brands").select("id, name").ilike("name", `%${like(bq)}%`).limit(5);
    const list = (data ?? []) as { id: string; name: string }[];
    const hit = list.find((b) => b.name.toLowerCase() === bq.toLowerCase()) ?? (list.length === 1 ? list[0] : null);
    if (hit) { brandId = hit.id; brandName = hit.name; } else unmatched.push(list.length ? `brand "${bq}" matches several: ${list.map((b) => b.name).join(", ")}` : `brand "${bq}" not found`);
  }
  const { data: cats } = await ctx.admin.from("platform_central_categories").select("id, name").not("is_active", "is", false).order("sort_order").limit(100);
  const catList = (cats ?? []) as { id: string; name: string }[];
  const cq = clean(args.central_category, 80).toLowerCase();
  const cat = cq ? catList.find((c) => c.id === cq || c.name.toLowerCase() === cq) ?? (() => { const m = catList.filter((c) => c.name.toLowerCase().includes(cq) || cq.includes(c.name.toLowerCase())); return m.length === 1 ? m[0] : null; })() : null;
  if (cq && !cat) unmatched.push(`central category "${args.central_category}" not found`);
  let task: { id: string; task_no: string } | null = null;
  const tq = clean(args.task, 60);
  if (tq) {
    const t = await resolveTask(ctx, tq);
    if (t) task = { id: t.id, task_no: t.task_no ?? tq }; else unmatched.push(`task "${tq}" not found`);
  }
  const fields = cleanNewParent({ code, name_th: args.name_th, name_en: args.name_en, brand_id: brandId, platform_category_id: cat?.id ?? null, skus: args.skus, task_id: task?.id ?? null });
  const check = await checkNewParent(ctx.admin, fields);
  const problems = [...unmatched, ...check.errors.filter((e) => !(e.includes("หมวดกลาง") && !cq))];
  const preview = {
    code: fields.code, name_th: fields.name_th, name_en: fields.name_en, brand: brandName, central_category: cat?.name ?? null,
    skus: fields.skus.map((k) => `${k.code}${k.color_th || k.color ? ` — ${[k.color_th, k.color].filter(Boolean).join(" / ")}` : ""}`),
    link_to_task: task?.task_no ?? null,
  };
  // คนที่มีสิทธิ์สร้างสินค้า + บันทึกตรง → สร้างเลยหลังยืนยัน (เจ้าของสั่ง 2026-12-01) · คนอื่น/ขอเป็นร่าง → ร่างให้คนตรวจ
  const direct = ctx.mode === "direct" && ctx.can("products.create") && args.as_draft !== true;
  const sum = `${fields.code} ${fields.name_th}${fields.skus.length ? ` กับ SKU สี ${fields.skus.length} ตัว` : ""}${task ? ` แล้วผูกงาน ${task.task_no}` : ""}`;
  if (args.confirm !== true || problems.length || !cat) {
    return json({
      say: problems.length
        ? (ctx.lang === "th" ? `ยังทำไม่ได้ครับ: ${problems.join(" · ")}` : `Can't do it yet: ${problems.join(" · ")}`)
        : !cat ? (ctx.lang === "th" ? "ต้องเลือกหมวดกลางสำหรับลงขายก่อนครับ" : "Pick a central listing category first.")
        : direct ? (ctx.lang === "th" ? `สร้างสินค้าใหม่ ${sum} เลยไหมครับ` : `Create new product ${fields.code}${fields.skus.length ? ` with ${fields.skus.length} colour SKUs` : ""} now?`)
        : (ctx.lang === "th" ? `ร่างสินค้าใหม่ ${sum} ส่งให้หัวหน้าตรวจไหมครับ` : `Draft new product ${fields.code}${fields.skus.length ? ` with ${fields.skus.length} colour SKUs` : ""} for review. Send?`),
      will: direct ? "create_now" : "draft_for_review",
      preview, problems: problems.length ? problems : undefined,
      similar_codes: check.near.length ? check.near : undefined,
      central_category_choices: cat ? undefined : catList.map((c) => c.name),
      next: direct
        ? "Show the user this summary (code, names, brand, category, colour SKUs, task, any similar codes) and ask once. confirm=true after a yes creates it immediately. If they want someone to check it first, call with as_draft=true."
        : "Fix problems / pick a category with the user, then call again with confirm=true after a yes. It's only a draft — a reviewer approves it in the ERP.",
    });
  }
  if (direct) {
    const r = await createNewParentDirect(ctx.admin, fields, { id: ctx.user.id, name: ctx.user.name }, (p) => ctx.can(p), { via: viaLabel(ctx.token.client), tokenId: ctx.token.id, note: clean(args.note, 1000) || null });
    if (!r.ok) return err(r.error);
    return json({
      say: ctx.lang === "th"
        ? `สร้างสินค้า ${fields.code} แล้วครับ${r.created_skus.length ? ` SKU สี ${r.created_skus.length} ตัว` : ""}${r.linked_task ? ` ผูกงาน ${r.linked_task} แล้ว` : ""}${r.skipped_skus.length ? ` (ข้าม ${r.skipped_skus.join(", ")} เพราะมีแล้ว)` : ""}`
        : `Created ${fields.code}${r.created_skus.length ? ` with ${r.created_skus.length} colour SKUs` : ""}${r.linked_task ? `, linked to ${r.linked_task}` : ""}.`,
      result: "created", parent_id: r.parent_id, ...preview, created_skus: r.created_skus, skipped_skus: r.skipped_skus.length ? r.skipped_skus : undefined,
      linked_task: r.linked_task, erp_link: `${appBaseUrl()}/master/parent-skus?open=${r.parent_id}`,
      undo: "undo_last archives it (and removes it from the task).",
      next: "Offer to write the product details now (start_job / save_product_text) or check the task's readiness.",
    });
  }
  const r = await createNewParentDraft(ctx.admin, { fields, note: clean(args.note, 1000) || null, lang: ctx.lang, source: ctx.token.client, via: viaLabel(ctx.token.client), tokenId: ctx.token.id, user: ctx.user });
  if (!r.ok) return err(r.error);
  return json({
    say: ctx.lang === "th" ? `ส่งร่างสินค้าใหม่ ${fields.code} ให้หัวหน้าตรวจแล้วครับ อนุมัติแล้วจะแจ้งกลับ` : `Sent the new product draft ${fields.code} for review — you'll get a notice when it's approved.`,
    result: "draft_sent", draft_id: r.draft.id, ...preview, similar_codes: check.near.length ? check.near : undefined,
    undo: "undo_last discards this draft.",
  });
}

/** รหัสสินค้า → id สินค้าแม่ (รหัส Parent ตรงตัว ก่อน · ไม่เจอ = รหัส SKU ลูก → Parent ของมัน) */
async function parentIdFromCode(ctx: AiConnectCtx, code: string): Promise<string> {
  const c = code.trim();
  if (!c || c.length > 80) return "";
  const { data: p } = await ctx.admin.from("parent_skus_v2").select("id").ilike("code", c.replace(/[%_]/g, "")).limit(1);
  const pid = ((p ?? []) as { id: string }[])[0]?.id;
  if (pid) return pid;
  const { data: s } = await ctx.admin.from("skus_v2").select("parent_sku_id").ilike("code", c.replace(/[%_]/g, "")).not("parent_sku_id", "is", null).limit(1);
  return ((s ?? []) as { parent_sku_id: string }[])[0]?.parent_sku_id ?? "";
}
