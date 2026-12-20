/**
 * 📊 เครื่องมือ "เช็คสถานะแผนก" ของประตู Claude/Codex (อ่านอย่างเดียว)
 *   open_dashboard     = เปิดหน้าสถานะแผนกบนจอผู้ใช้ (แท็บ ERP ที่เปิดค้างไว้เปลี่ยนหน้าเอง — lib/screen-open) + คืนลิงก์
 *   department_summary = ตัวเลขชุดเดียวกับหน้าจอ (lib/dept-status-server) ให้ AI ตอบในแชตได้
 *   list_page_items    = รายการเต็มของหน้าเดียว (ตัวอ่านเดียวกับหน้าสถานะ STATUS_SOURCES) + ตัวกรอง — แทน list_* แยกทีละหน้า
 *   list_material_shortages = อันดับวัตถุดิบที่ขาด (lib/mo-material-readiness-server ตัวเดียวกับหน้าความพร้อมวัตถุดิบ)
 *   สิทธิ์: ตามเมนูที่ผู้ใช้เห็นได้ (ctx.can) · ถูกเรียกจาก runTool (lib/mcp/erp-tools-server · audit เดียว)
 *   ไม่ผูกกับ Claude — ใช้ได้กับผู้ช่วยตัวไหนก็ได้ที่ต่อ /api/mcp
 */
import { appBaseUrl } from "@/lib/app-url";
import type { AiConnectCtx } from "@/lib/ai-connect-server";
import { viaLabel } from "@/lib/ai-connect-server";
import { DEPARTMENTS, DEPT_KEYS, deptPagePath, resolveDept, summaryLines, dueText, type GroupBy } from "@/lib/dept-status";
import { buildDeptSummary, loadStatusPage, matchStatusPage, statusPagesFor } from "@/lib/dept-status-server";
import { loadMaterialReadiness } from "@/lib/mo-material-readiness-server";
import { sendScreenOpen } from "@/lib/screen-open-server";
import { supabaseAdmin } from "@/lib/supabase-admin";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean };
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });

const DEPT_DESC = DEPARTMENTS.map((d) => `${d.key} (${d.label})`).join(", ");

export const STATUS_TOOLS = [
  {
    name: "open_dashboard",
    title: "Open a department status dashboard on the user's screen",
    description: `Use when the user says "เช็คสถานะ…", "เช็คงานแผนก…", "เปิดงาน…" for a department. Opens that department's status dashboard in the ERP browser tab the user already has open (the tab switches by itself; if they are typing in a form it shows an "open" button instead) and returns the link. Screen only — no need to read the numbers aloud unless asked (use department_summary for that). Departments: ${DEPT_DESC}. If the result says screen_sent=false or the user says nothing changed, give them the link (or, if you run on the user's own computer and can open a browser, open the url).`,
    inputSchema: {
      type: "object",
      properties: {
        department: { type: "string", description: `Department key or the words the user said, e.g. 'design', 'ผลิต', 'production-wip'. One of: ${DEPT_KEYS.join(", ")}` },
        group_by: { type: "string", enum: ["status", "owner", "brand"], description: "Optional grouping of rows on the dashboard" },
        overdue_only: { type: "boolean", description: "Optional: show only overdue rows" },
      },
      required: ["department"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "department_summary",
    title: "Department status summary (same data as the dashboard)",
    description: `Numbers behind a department status dashboard: per menu page of that department — counts by status, overdue first, items with no due date, and the open items (owner, status, due date, days overdue, progress %, erp_link). Pages without numbers yet are listed as link-only. Departments: ${DEPT_DESC}.`,
    inputSchema: {
      type: "object",
      properties: {
        department: { type: "string", description: `Department key or the user's words. One of: ${DEPT_KEYS.join(", ")}` },
        rows: { type: "integer", minimum: 0, maximum: 50, description: "Open items per page to return (default 10, overdue first)" },
      },
      required: ["department"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "list_page_items",
    title: "List the open items of one ERP page (any department)",
    description: "Read-only. All open items of ONE menu page that has status numbers — e.g. manufacturing orders (MO), the work board (who holds which job), QC warehouse queue/defects, material readiness per MO, design sheets, pattern tickets. Each item: code, title, owner, status, due_date, days_overdue, progress %, erp_link. Filters: owner (name contains), status (label contains), overdue_only, no_due_only. Call without page to get the list of pages you can read. Use department_summary for a whole department at once.",
    inputSchema: {
      type: "object",
      properties: {
        page: { type: "string", description: "Page path (/master/manufacturing-orders), menu name, or words like 'mo', 'work board', 'qc', 'วัตถุดิบ', 'ใบงานออกแบบ'. Omit to list readable pages." },
        owner: { type: "string", description: "Optional: only items whose owner/assignee contains this text" },
        status: { type: "string", description: "Optional: only items whose status label contains this text" },
        overdue_only: { type: "boolean" },
        no_due_only: { type: "boolean", description: "Only items with no due date" },
        limit: { type: "integer", minimum: 1, maximum: 200, description: "Default 50 (overdue first)" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "list_material_shortages",
    title: "Missing production materials (ranked)",
    description: "Read-only. Materials still missing for open manufacturing orders, ranked by how many MOs wait for them: material code/name, criticality (critical = MO cannot start), total missing qty + unit, how many MOs and which, and what is already ordered on open purchase orders (qty, nearest expected date, PO numbers). Same numbers as the ความพร้อมวัตถุดิบ page. Also returns the readiness summary (ready / preparing / waiting / blocked / no BOM).",
    inputSchema: {
      type: "object",
      properties: {
        critical_only: { type: "boolean", description: "Only materials that block production" },
        search: { type: "string", description: "Optional: material code or name contains" },
        limit: { type: "integer", minimum: 1, maximum: 100, description: "Default 30" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
] as const;

export type StatusToolName = (typeof STATUS_TOOLS)[number]["name"];
export const isStatusTool = (v: string): v is StatusToolName => STATUS_TOOLS.some((t) => t.name === v);

export async function runStatusTool(ctx: AiConnectCtx, name: StatusToolName, a: Record<string, unknown>): Promise<Result> {
  if (name === "list_page_items") return listPageItems(ctx, a);
  if (name === "list_material_shortages") return listMaterialShortages(ctx, a);
  const dept = resolveDept(String(a.department ?? ""));
  if (!dept) return err(`Unknown department "${String(a.department ?? "")}". Use one of: ${DEPT_DESC}.`);

  if (name === "open_dashboard") {
    const q = new URLSearchParams();
    const g = String(a.group_by ?? "");
    if (["status", "owner", "brand"].includes(g)) q.set("group", g as GroupBy);
    if (a.overdue_only === true) q.set("overdue", "1");
    const path = deptPagePath(dept) + (q.size ? `?${q}` : "");
    const sent = await sendScreenOpen(ctx.user.id, path, `สถานะ${dept.label}`, viaLabel(ctx.token.client));
    return json({
      department: dept.key, label: dept.label,
      erp_link: `${appBaseUrl()}${path}`,
      screen_sent: sent.ok,
      ...(sent.ok ? {} : { screen_error: sent.error }),
      note: sent.ok
        ? "Sent to the user's open ERP tab (it switches by itself; if they were typing, they see an 'open' button). If no ERP tab is open nothing happens — then give them erp_link."
        : "Could not send to the screen — give the user erp_link to open.",
    });
  }

  // department_summary
  const rowLimit = Math.max(0, Math.min(50, Number.isFinite(Number(a.rows)) ? Number(a.rows) : 10));
  const s = await buildDeptSummary(dept, ctx.can, { rowLimit: rowLimit || 1 });
  const base = appBaseUrl();
  return json({
    department: s.dept, label: s.label, erp_link: `${base}${s.path}`,
    summary: summaryLines(s),
    totals: s.totals,
    pages: s.cards.map((c) => ({
      page: c.label, erp_link: `${base}${c.href}`, section: c.section,
      has_numbers: c.hasData,
      ...(c.hasData ? {
        counts: c.counts.map((x) => ({ status: x.label, n: x.n })),
        open: c.totalRows, overdue: c.overdue, no_due_date: c.noDue,
        owner_means: c.ownerKind === "creator" ? "creator of the record (no assignee field yet)" : "assignee",
        items: rowLimit ? c.rows.map((r) => ({
          code: r.code, title: r.title, owner: r.owner, status: r.status, brand: r.brand ?? undefined,
          due_date: r.due, days_overdue: r.daysOverdue, due: dueText(r), progress: r.progress, erp_link: `${base}${r.href}`,
        })) : undefined,
      } : {}),
      ...(c.error ? { error: c.error } : {}),
      ...(c.note && c.hasData ? { note: c.note } : {}),
    })),
  });
}

/** หน้า "ของของฉัน" ไม่ใช่หน้าสถานะงาน — ชี้ไปเครื่องมือ stuff_* แทน */
const STUFF_PAGE_RE = /misc\/stuff|ของ\s*(ของ\s*)?ฉัน|my\s*stuff|กล่องเก็บของ/i;

const lim = (v: unknown, def: number, max: number) => Math.max(1, Math.min(max, Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : def));

async function listPageItems(ctx: AiConnectCtx, a: Record<string, unknown>): Promise<Result> {
  const pages = await statusPagesFor(ctx.can);
  const base = appBaseUrl();
  const q = String(a.page ?? "").trim();
  const list = pages.map((p) => ({ page: p.label, path: p.href, also_called: p.aliases }));
  if (!q) return json({ readable_pages: list, note: "Pass one of these as page." });
  const hit = matchStatusPage(pages, q);
  if (!hit) return json({ error: `No readable page matches "${q}".`, readable_pages: list, ...(STUFF_PAGE_RE.test(q) ? { use_instead: "The personal items page (ของของฉัน /misc/stuff) is read and changed with stuff_find / stuff_item / stuff_box / stuff_status / stuff_history." } : {}) });
  const card = await loadStatusPage(hit.href, ctx.can);
  if (!card) return err("You do not have access to this page.");
  const owner = String(a.owner ?? "").trim().toLowerCase();
  const status = String(a.status ?? "").trim().toLowerCase();
  const rows = card.rows.filter((r) =>
    (!owner || (r.owner ?? "").toLowerCase().includes(owner))
    && (!status || r.status.toLowerCase().includes(status))
    && (a.overdue_only !== true || (r.daysOverdue ?? 0) > 0)
    && (a.no_due_only !== true || r.daysOverdue === null));
  const n = lim(a.limit, 50, 200);
  return json({
    page: hit.label, erp_link: `${base}${hit.href}`,
    counts: card.counts.map((x) => ({ status: x.label, n: x.n })),
    open: card.totalRows, overdue: card.overdue, no_due_date: card.noDue,
    matched: rows.length, shown: Math.min(n, rows.length),
    owner_means: card.ownerKind === "creator" ? "creator of the record (no assignee field yet)" : "assignee",
    ...(card.note ? { note: card.note } : {}),
    items: rows.slice(0, n).map((r) => ({
      code: r.code, title: r.title, owner: r.owner, status: r.status, brand: r.brand ?? undefined,
      due_date: r.due, days_overdue: r.daysOverdue, due: dueText(r), progress: r.progress, erp_link: `${base}${r.href}`,
    })),
  });
}

async function listMaterialShortages(ctx: AiConnectCtx, a: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("products.view")) return err("You do not have access to production materials.");
  const { summary, missing } = await loadMaterialReadiness(supabaseAdmin());
  const search = String(a.search ?? "").trim().toLowerCase();
  const rows = missing.filter((m) =>
    (a.critical_only !== true || m.criticality === "critical")
    && (!search || `${m.component_sku ?? ""} ${m.component_name ?? ""}`.toLowerCase().includes(search)));
  const n = lim(a.limit, 30, 100);
  return json({
    erp_link: `${appBaseUrl()}/master/material-readiness`,
    readiness: summary,
    matched: rows.length, shown: Math.min(n, rows.length),
    materials: rows.slice(0, n).map((m) => ({
      code: m.component_sku, name: m.component_name, criticality: m.criticality,
      missing_qty: m.total_missing, uom: m.uom, mo_count: m.mo_count, mo_nos: m.mo_nos.slice(0, 10),
      ordered: m.incoming ? { qty: m.incoming.qty, expected: m.incoming.expected, po_nos: m.incoming.po_nos } : null,
    })),
  });
}
