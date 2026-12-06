/**
 * 📊 เครื่องมือ "เช็คสถานะแผนก" ของประตู Claude/Codex (อ่านอย่างเดียว)
 *   open_dashboard     = เปิดหน้าสถานะแผนกบนจอผู้ใช้ (แท็บ ERP ที่เปิดค้างไว้เปลี่ยนหน้าเอง — lib/screen-open) + คืนลิงก์
 *   department_summary = ตัวเลขชุดเดียวกับหน้าจอ (lib/dept-status-server) ให้ AI ตอบในแชตได้
 *   สิทธิ์: ตามเมนูที่ผู้ใช้เห็นได้ (ctx.can) · ถูกเรียกจาก runTool (lib/mcp/erp-tools-server · audit เดียว)
 *   ไม่ผูกกับ Claude — ใช้ได้กับผู้ช่วยตัวไหนก็ได้ที่ต่อ /api/mcp
 */
import { appBaseUrl } from "@/lib/app-url";
import type { AiConnectCtx } from "@/lib/ai-connect-server";
import { viaLabel } from "@/lib/ai-connect-server";
import { DEPARTMENTS, DEPT_KEYS, deptPagePath, resolveDept, summaryLines, dueText, type GroupBy } from "@/lib/dept-status";
import { buildDeptSummary } from "@/lib/dept-status-server";
import { sendScreenOpen } from "@/lib/screen-open-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean };
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });

const DEPT_DESC = DEPARTMENTS.map((d) => `${d.key} (${d.label})`).join(", ");

export const STATUS_TOOLS = [
  {
    name: "open_dashboard",
    title: "Open a department status dashboard on the user's screen",
    description: `Use when the user says "เช็คสถานะ…", "เช็คงานแผนก…", "เปิดงาน…" for a department. Opens that department's status dashboard in the ERP browser tab the user already has open (the tab switches by itself; if they are typing in a form it shows an "open" button instead) and returns the link. Screen only — no need to read the numbers aloud unless asked (use department_summary for that). Departments: ${DEPT_DESC}. If the result says screen_sent=false or the user says nothing changed, give them the link (or, in Claude Code on their computer, open the url with the system browser).`,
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
] as const;

export type StatusToolName = (typeof STATUS_TOOLS)[number]["name"];
export const isStatusTool = (v: string): v is StatusToolName => STATUS_TOOLS.some((t) => t.name === v);

export async function runStatusTool(ctx: AiConnectCtx, name: StatusToolName, a: Record<string, unknown>): Promise<Result> {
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
