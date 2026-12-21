/**
 * 🧭 เครื่องมือ "ผังวางแผนระบบ" ของประตูผู้ช่วย (Claude / ChatGPT / Codex · MCP /api/mcp) — เจ้าของเลือก 2026-12-20 แบบ A + ข้อ 1-6
 *   system_map_view      อ่าน: รายชื่อผังทุกแผนก (นับ มีแล้ว/ยังไม่มี/กำลังทำ) หรือผังของแผนกเดียว (กล่อง b1… + สถานะ + ลิงก์หน้าจริง + งานที่ทำจากผัง)
 *                        + เปิดหน้าผังบนจอผู้ใช้ (lib/screen-open)
 *   find_erp_pages       อ่าน: ค้นหน้าจริงในเมนู ERP — เช็กว่า "มีแล้ว" ก่อนวาดกล่องเขียว
 *   system_map_edit      เขียน: แก้ผังด้วยคำสั่งชุดเดียวกับสั่งกระดานด้วยเสียง (+ add_page / set_state) · จอเปลี่ยนสดทันที · undo=true ย้อนครั้งล่าสุด
 *   system_map_make_task เขียน: กล่อง "ยังไม่มี" → งานในแผนงานทีม (พรีวิวก่อน · confirm=true หลังได้ yes) · กล่องขึ้น "กำลังทำ"
 *   สิทธิ์: ดู tasks.view · แก้ผัง tasks.edit · ทำเป็นงาน tasks.create · ทุกการเขียนลง audit (via) + undo_last ย้อนได้
 *   ตรรกะ = lib/system-plan(-server) · doc: docs/system-plan.md
 */
import { appBaseUrl } from "@/lib/app-url";
import type { AiConnectCtx } from "@/lib/ai-connect-server";
import { viaLabel } from "@/lib/ai-connect-server";
import { writeAudit } from "@/lib/audit";
import { findUserByName } from "@/lib/record-tasks-server";
import { sendScreenOpen } from "@/lib/screen-open-server";
import {
  STATE_META, SYSTEM_PLAN_DEPTS, SYSTEM_PLAN_ENTITY, countStates, lineColorName, lineState, nodeState, plannedNodes, resolveSystemPlanDept, summarizeSystemBoard, systemPlanDept, systemPlanPath,
} from "@/lib/system-plan";
import {
  broadcastBoardChanged, buildStarter, editSystemBoard, loadMenuIndex, loadSystemBoard, makeTaskFromNode, searchMenuPages, tasksFromBoard, undoSystemBoard,
} from "@/lib/system-plan-server";
import { parseFlowScene } from "@/lib/flowchart";
import { asPriority } from "@/lib/team-plan";
import { planPeople, unownedNodes, roleOf } from "@/lib/system-plan-people";
import { findPlanPerson } from "@/lib/system-plan-people-server";
import { loadFlowSteps } from "@/lib/flow-steps-server";
import type { FlowRule } from "@/lib/flow-steps";
import { MAP_ALERT_STATE, mapAlertBrief, mapAlertState, mapAlertsByEdge, mapAlertsByNode } from "@/lib/system-map-alerts";
import { buildMapRule, writeRules } from "@/lib/system-map-alerts-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; structuredContent?: Record<string, unknown>; isError?: boolean };
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });

const DEPT_DESC = SYSTEM_PLAN_DEPTS.map((d) => `${d.key} (${d.label})`).join(", ");
const OPS_DESC = [
  "Ops (refs: existing boxes b1, b2…; existing checklist items b3.2; new boxes new1, new2…):",
  "{op:'add_node', ref:'new1', kind:'step'|'todo'|'bullet'|'note'|'question'|'zone'|'text', label, state?:'planned'|'have', detail?, items?:[{text, lv?:1|2}], near?:'b2', side?:'r'|'l'|'t'|'b'}",
  "{op:'add_page', ref:'new2', page:'/master/qc-warehouse', label?, near?, side?} = a green 'already in the ERP' box linked to a real page (check with find_erp_pages first; an unknown page becomes a yellow box)",
  "{op:'set_state', node:'b4', state:'have'|'planned'|'doing'|'done', page?:'/path'} · {op:'add_items', node, items} · {op:'connect', from, to, label?, color?, detail?, state?:'have'|'planned'}",
  "detail = 'how it works' in the user's language, 1-3 short plain sentences (who does what, on which page, what happens next; say what is missing if not built). The user taps a line or box on the map to read it. Write detail on every new line and box you draw. state on a line = is this flow real in the system yet ('planned' draws it dashed; left out = follows its two boxes). {op:'set_detail', node, detail} or {op:'set_detail', from, to, detail?, state?} = add/fix it later (detail '' clears it).",
  "{op:'color_line', from, to, color} = recolour the existing line(s) between two boxes. Line colours: 'blue'|'emerald'|'violet'|'rose'|'amber'|'cyan'|'pink'|'slate'. One flow = one colour: new lines of one edit call share a colour the map uses least (so draw each flow in its own call, or pass color).",
  "{op:'rename', node, label} · {op:'recolor', node, color:'slate'|'violet'|'emerald'|'blue'|'amber'|'rose'|'cyan'} · {op:'check', item:'b3.2', done} · {op:'remove_item', item} · {op:'delete', node} · {op:'move', node, near, side} · {op:'arrange', dir:'row'|'column', nodes?}",
  "People (employee characters, kind 'person'): {op:'add_person', ref:'new3', name:'<employee name or nickname>', near?:'b2'} puts that real employee's character on the map (looked up in the employee list; a name matching several people is refused with the candidates — ask the user which one). {op:'assign', person:'b9'|'<name on the map>', node:'b4', role?:'main'|'backup'} = this person handles that box (main by default; assigning again changes the role) · {op:'unassign', person, node} · {op:'remove_person', person}. A person added in the same call can be assigned with its new ref. Boxes without an owner are listed as unowned_boxes in system_map_view.",
  "Meaning on the board: green = already in the ERP · yellow (amber) = not built yet / idea · doing/done = work status. Every green box must open a real page: draw it with add_page, or set_state state:'have' with page (find the page with find_erp_pages first).",
].join("\n");

export const SYSTEM_PLAN_TOOLS = [
  {
    name: "system_map_view",
    title: "Read a department's system planning map",
    description: `The ERP's system planning maps (ผังวางแผนระบบ) — one flowchart board per department where the user plans what the system should have: what already exists (green, linked to real pages), what is not built yet (yellow ideas), how things flow in and out. Use when the user wants to plan or discuss a department's system ("แผนก QC ต้องมีอะไรบ้าง", "ของเข้า QC มาทางไหน"). Without department: every map with counts. With department: every box (ref b1…, kind, label, state have/planned/doing/done, page link, checklist items), the lines (each with its alerts: id, state live/plan/off, channels — change them with system_map_alert), counts, the people on the map and the boxes each one handles (main / backup), boxes nobody handles yet, and tasks already made from the map. show_on_screen (default true) opens that map in the ERP tab the user has open, so they watch it change while you talk. A map that was never opened starts from a draft built from the department's real menu pages. Departments: ${DEPT_DESC}.`,
    inputSchema: {
      type: "object",
      properties: {
        department: { type: "string", description: `Department key or the user's words. One of: ${SYSTEM_PLAN_DEPTS.map((d) => d.key).join(", ")}` },
        show_on_screen: { type: "boolean", description: "Open the map on the user's open ERP tab (default true when a department is given)" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "find_erp_pages",
    title: "Find real ERP pages (does the system already have this?)",
    description: "Read-only. Searches the real ERP menu (page names, links, app names) so you can tell the user what already exists before drawing it as green, and get the page link for add_page. Optional department narrows to that department's apps. Empty query + department = all pages of that department.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to look for, e.g. 'qc', 'ของเสีย', 'dashboard', 'รับสินค้า'" },
        department: { type: "string", description: "Optional department key or words" },
        limit: { type: "integer", minimum: 1, maximum: 60, description: "Default 30" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "system_map_edit",
    title: "Edit a department's system planning map (live on screen)",
    description: `Draw on a department map while talking with the user — add boxes, mark what exists (green) vs not built (yellow), connect lines, add checklist items, rename, delete, arrange. The change is saved at once and the user's open map updates live (no confirmation step: it is a planning board and every edit can be undone). Read the map with system_map_view first to get the refs. Prefer few clear boxes; group with a zone. To undo your last edit on this map: undo=true (or undo_last). Never mark something green unless find_erp_pages found the page or the user says it exists.\n${OPS_DESC}`,
    inputSchema: {
      type: "object",
      properties: {
        department: { type: "string", description: "Department key or words" },
        ops: { type: "array", maxItems: 40, items: { type: "object" }, description: "Edit commands (see the description)" },
        summary: { type: "string", description: "One short line of what this edit does, in the user's language (kept in the undo list)" },
        undo: { type: "boolean", description: "true = undo the last chat edit on this map instead of applying ops" },
        show_on_screen: { type: "boolean", description: "Also open the map on the user's screen (default true)" },
      },
      required: ["department"],
      additionalProperties: false,
    },
  },
  {
    name: "system_map_make_task",
    title: "Turn a not-built box into a team plan task",
    description: "Make a yellow (not built yet) box on a department map into a task in the team plan (แผนงานทีม), with who does it, due date and priority. The box then shows 'in progress' and the task links back to the map. Call WITHOUT confirm first and show the preview; call again with confirm=true after the user says yes. A box that already has an open task is not duplicated. undo_last removes the task and sets the box back.",
    inputSchema: {
      type: "object",
      properties: {
        department: { type: "string" },
        box: { type: "string", description: "Box ref from system_map_view (b4) or its exact label" },
        assignee: { type: "string", description: "Optional: person's name" },
        due: { type: "string", description: "Optional due date YYYY-MM-DD" },
        priority: { type: "string", enum: ["urgent", "high", "normal", "low"] },
        note: { type: "string", description: "Optional note for the task" },
        confirm: { type: "boolean" },
      },
      required: ["department", "box"],
      additionalProperties: false,
    },
  },
  {
    name: "system_map_alert",
    title: "Alerts on a line of a system planning map",
    description: "Add, change, switch on/off or remove an alert on a line of a department map (works for every department). Example: \"โพสต์ลงร้านแล้วแจ้ง Discord ทีมคอนเทนต์\" = an alert on the line from the 'post' box to the 'shop' box. These are the SAME alert rules as the ERP's workflow alert editor (one rule system): editing here edits the real rule, and the map shows a bell on the line. An alert really sends only when it is on AND watches a real document event (doc + event below) — the ERP checks every 5 minutes and sends to Discord / LINE / email / in-app bell / factory TV. on=false keeps it as a plan (nothing is sent). Read the map with system_map_view first: each line lists its alerts (id, state live/plan/off). Ops: 'add' (from + to box refs; fields not given are guessed from the line's boxes — say what you guessed), 'edit' (alert_id, only the fields you send change), 'toggle' (alert_id + on), 'remove' (alert_id; goes to the trash, restorable for 30 days). undo=true (or undo_last) reverses your last alert change. Fields: doc = document type, event = create|update|status|delete|overdue|attach|comment, to_status/from_status for event 'status', overdue_days for 'overdue', channels = app|line|email|discord|tv, people = employee names, related = creator|owner|head|reviewer (people tied to the document), line_group, emails, discord_channel (name), message (the text; leave out to use the default; may use {เลขที่} {เหตุการณ์} {สถานะใหม่} {คนทำ} {ลิงก์}), title (short rule name in the user's language).",
    inputSchema: {
      type: "object",
      properties: {
        department: { type: "string", description: "Department key or words" },
        op: { type: "string", enum: ["add", "edit", "toggle", "remove"] },
        from: { type: "string", description: "add: box ref where the line starts (b2)" },
        to: { type: "string", description: "add: box ref where the line ends (b5)" },
        alert_id: { type: "string", description: "edit / toggle / remove: alert id from system_map_view" },
        title: { type: "string" },
        doc: { type: "string", description: "Document type key: ds, task, pt, post, qt, so, iv, dn, as, mo, wo, pr, po, gr, qc, bn, cb, lv" },
        event: { type: "string", enum: ["create", "update", "status", "delete", "overdue", "attach", "comment"] },
        to_status: { type: "string" },
        from_status: { type: "string" },
        overdue_days: { type: "integer", minimum: 0, maximum: 60 },
        channels: { type: "array", items: { type: "string", enum: ["app", "line", "email", "discord", "tv"] } },
        people: { type: "array", items: { type: "string" }, maxItems: 20 },
        related: { type: "array", items: { type: "string", enum: ["creator", "owner", "head", "reviewer"] } },
        line_group: { type: "string" },
        emails: { type: "array", items: { type: "string" }, maxItems: 10 },
        discord_channel: { type: "string" },
        message: { type: "string" },
        on: { type: "boolean", description: "true = really send · false = keep as a plan / switched off" },
        undo: { type: "boolean", description: "true = undo your last alert change on this map" },
        show_on_screen: { type: "boolean", description: "Also open the map on the user's screen (default true)" },
      },
      required: ["department"],
      additionalProperties: false,
    },
  },
] as const;

export type SystemPlanToolName = (typeof SYSTEM_PLAN_TOOLS)[number]["name"];
export const isSystemPlanTool = (v: string): v is SystemPlanToolName => SYSTEM_PLAN_TOOLS.some((t) => t.name === v);

function deptOf(raw: unknown) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  return resolveSystemPlanDept(s) ?? null;
}

async function showOnScreen(ctx: AiConnectCtx, dept: string, label: string): Promise<boolean> {
  const r = await sendScreenOpen(ctx.user.id, systemPlanPath(dept), `ผังวางแผนระบบ · ${label}`, viaLabel(ctx.token.client));
  return r.ok;
}

export async function runSystemPlanTool(ctx: AiConnectCtx, name: SystemPlanToolName, a: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.view")) return err("This account can't open the system planning maps (needs the tasks menu).");
  const base = appBaseUrl();

  if (name === "find_erp_pages") {
    const d = a.department ? deptOf(a.department) : null;
    if (a.department && !d) return err(`Unknown department. Use one of: ${DEPT_DESC}.`);
    const idx = await loadMenuIndex(ctx.admin);
    const lim = Math.max(1, Math.min(60, Number(a.limit) || 30));
    const pages = searchMenuPages(idx, String(a.query ?? ""), d?.appKeys ?? [], lim);
    return json({
      found: pages.length,
      pages: pages.map((p) => ({ label: p.label, page: p.href, app: p.appName, erp_link: `${base}${p.href}` })),
      hint: pages.length ? "Use page (the link) in add_page / set_state to draw it as green." : "Nothing in the ERP menu matches — draw it as a yellow 'not built yet' box (state 'planned').",
    });
  }

  // ไม่ระบุแผนก = รายชื่อผังทุกแผนก
  if (name === "system_map_view" && !a.department) {
    const { data } = await ctx.admin.from("erp_canvas_sketches").select("entity_id, scene, updated_at").eq("entity_type", SYSTEM_PLAN_ENTITY);
    const byDept = new Map((data ?? []).map((r) => [String(r.entity_id), r]));
    return json({
      maps: SYSTEM_PLAN_DEPTS.map((d) => {
        const row = byDept.get(d.key);
        const scene = parseFlowScene(row?.scene);
        return { department: d.key, label: d.label, started: !!scene, counts: scene ? countStates(scene.nodes) : undefined, updated_at: row?.updated_at ?? undefined, erp_link: `${base}${systemPlanPath(d.key)}` };
      }),
      hint: "Call again with department to read one map.",
    });
  }

  const d = deptOf(a.department);
  if (!d) return err(`Unknown department "${String(a.department ?? "")}". Use one of: ${DEPT_DESC}.`);
  const link = `${base}${systemPlanPath(d.key)}`;

  if (name === "system_map_view") {
    const cur = await loadSystemBoard(ctx.admin, d.key);
    let scene = cur.scene;
    let draft = false;
    if (!cur.exists) {
      scene = (await buildStarter(ctx.admin, d.key)) ?? scene; draft = true;
    }
    const s = summarizeSystemBoard(scene);
    const tasks = await tasksFromBoard(ctx.admin, d.key);
    const refOfId = new Map(Object.entries(s.refs).map(([ref, id]) => [id, ref]));
    const screen = a.show_on_screen === false ? false : await showOnScreen(ctx, d.key, d.label);
    const ppl = planPeople(scene);
    const allRules = await loadFlowSteps(ctx.admin).then((x) => x.scene.rules).catch(() => [] as FlowRule[]);
    const alertsBy = mapAlertsByEdge(allRules, d.key), boxAlertsBy = mapAlertsByNode(allRules, d.key);
    return json({
      department: d.key, label: d.label, erp_link: link, screen_sent: screen,
      people: ppl.map((p) => ({ ref: refOfId.get(p.id) ?? null, name: p.name, handles: p.boxes.map((b) => ({ box: refOfId.get(b.id) ?? null, label: b.label, role: b.role })) })),
      unowned_boxes: ppl.length ? unownedNodes(scene).map((n) => ({ box: refOfId.get(n.id) ?? null, label: n.data.label })) : undefined,
      draft_not_saved_yet: draft || undefined,
      counts: countStates(scene.nodes),
      legend: Object.fromEntries(Object.entries(STATE_META).map(([k, v]) => [k, v.en])),
      boxes: s.summary.nodes.map((n) => { const det = scene.nodes.find((x) => x.id === s.refs[n.ref])?.data.detail; const bal = boxAlertsBy.get(s.refs[n.ref]); return { ...n, state: s.states[n.ref]?.state, page: s.states[n.ref]?.href, ...(det ? { detail: det } : {}), ...(bal?.length ? { alerts: bal.map(mapAlertBrief) } : {}) }; }),
      lines: scene.edges.flatMap((e): Record<string, unknown>[] => { const from = refOfId.get(e.source), to = refOfId.get(e.target); if (!from || !to) return []; const color = e.color ? lineColorName(e.color) : undefined; if (scene.nodes.find((n) => n.id === e.source)?.type === "person") return [{ person: from, box: to, role: roleOf(e) }]; const al = alertsBy.get(e.id); return [{ from, to, ...(e.label ? { label: e.label } : {}), ...(color ? { color } : {}), real: lineState(e, scene.nodes), ...(e.detail ? { detail: e.detail } : {}), ...(al?.length ? { alerts: al.map(mapAlertBrief) } : {}) }]; }),
      alerts_legend: "alerts on a line: state live = really sends (on + watches a real document event) · plan = a plan, nothing sent · off = switched off. Change with system_map_alert.",
      tasks_from_map: tasks.map((t) => ({ title: t.title, status: t.status, box: t.node ? refOfId.get(t.node) ?? null : null })),
      hint: draft
        ? "This map was never opened — what you see is a draft from the department's real menu pages; your first system_map_edit saves it."
        : "Edit with system_map_edit (refs above). The user's open map updates live.",
    });
  }

  if (name === "system_map_edit") {
    if (ctx.mode === "read") return err("This connection is read-only — it can't change maps.");
    if (!ctx.can("tasks.edit")) return err("This account can view the maps but not edit them (needs task edit permission).");
    const actor = { id: ctx.user.id, name: ctx.user.name };
    if (a.undo === true) {
      const r = await undoSystemBoard(ctx.admin, d.key, actor);
      if (!r.ok) return err(r.error);
      await broadcastBoardChanged(ctx.user.id, d.key, r.rev, [], viaLabel(ctx.token.client));
      await writeAudit(ctx.admin, { action: "ai_connect.system_map_undo", entityType: SYSTEM_PLAN_ENTITY, entityId: d.key, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { via: viaLabel(ctx.token.client), what: r.what } });
      return json({ result: "undone", undone: r.what, edited_after_by_someone: r.editedAfter || undefined, erp_link: link });
    }
    if (!Array.isArray(a.ops) || !a.ops.length) return err("Send ops (see the tool description), or undo=true.");
    // คน: ชื่อ → พนักงานจริงก่อนแก้ (ชื่อตรงหลายคน / ไม่เจอ = ไม่แก้อะไรเลย บอกตัวเลือก)
    for (const raw of a.ops as Record<string, unknown>[]) {
      if (!raw || raw.op !== "add_person" || raw.who) continue;
      const nm = String(raw.name ?? "").trim();
      const p = await findPlanPerson(ctx.admin, nm);
      if ("error" in p) return err(`${p.error}${p.candidates?.length ? ` Candidates: ${p.candidates.join(", ")}` : ""} Nothing was changed.`);
      raw.who = { ...(p.uid ? { uid: p.uid } : {}), ...(p.eid ? { eid: p.eid } : {}), name: p.name };
    }
    const summary = String(a.summary ?? "").slice(0, 200) || `${a.ops.length} change(s)`;
    const r = await editSystemBoard(ctx.admin, d.key, a.ops, actor, summary);
    if (!r.ok) return err(r.error);
    const res = r.result;
    const changedIds = [...res.added, ...res.changed, ...res.moved];
    if (r.snapId) {
      await broadcastBoardChanged(ctx.user.id, d.key, r.rev, changedIds, viaLabel(ctx.token.client));
      await writeAudit(ctx.admin, {
        action: "ai_connect.system_map", entityType: SYSTEM_PLAN_ENTITY, entityId: d.key, actorId: ctx.user.id, actorName: ctx.user.name,
        metadata: { via: viaLabel(ctx.token.client), dept: d.key, snap: r.snapId, what: summary, changes: [{ field: "board", old: null, new: summary, label: `ผัง ${d.label}` }], added: res.added.length, changed: res.changed.length, removed: res.removed.length, lines: res.newEdges.length },
      });
    }
    const screen = a.show_on_screen === false ? false : await showOnScreen(ctx, d.key, d.label);
    const after = summarizeSystemBoard(r.scene);
    const refOfId = new Map(Object.entries(after.refs).map(([ref, id]) => [id, ref]));
    return json({
      result: r.snapId ? "saved" : "nothing_changed",
      added: res.added.map((id) => refOfId.get(id)).filter(Boolean),
      new_refs: Object.fromEntries(Object.entries(res.newRefs ?? {}).map(([k, id]) => [k, refOfId.get(id) ?? null])),
      changed: res.changed.length, removed: res.removed.length, moved: res.moved.length, new_lines: res.newEdges.length, lines_recolored: res.lineRecolored ?? 0, details_changed: res.detailChanged ?? 0,
      skipped: res.skipped || undefined, notes: res.notes.length ? res.notes : undefined,
      pages_not_found: res.badPages.length ? res.badPages : undefined,
      counts: countStates(r.scene.nodes), erp_link: link, screen_sent: screen,
      undo: "system_map_edit with undo=true (or undo_last) puts the map back as it was before this edit.",
    });
  }

  if (name === "system_map_alert") {
    if (ctx.mode === "read") return err("This connection is read-only — it can't change alerts.");
    if (!ctx.can("admin.users")) return err("Only admins can change alert rules (same as the ERP's workflow alert editor).");
    const via = viaLabel(ctx.token.client);
    if (a.undo === true) {
      const { data: last } = await ctx.admin.from("audit_logs").select("id, metadata").eq("actor_user_id", ctx.user.id).eq("action", "ai_connect.system_map_alert")
        .gte("created_at", new Date(Date.now() - 3 * 3600_000).toISOString()).order("created_at", { ascending: false }).limit(20);
      const { data: undos } = await ctx.admin.from("audit_logs").select("metadata").eq("actor_user_id", ctx.user.id).eq("action", "ai_connect.undo")
        .gte("created_at", new Date(Date.now() - 3 * 3600_000).toISOString()).limit(60);
      const done = new Set((undos ?? []).map((u) => String((u.metadata as Record<string, unknown> | null)?.undo_of ?? "")));
      const pick = (last ?? []).find((r) => !done.has(r.id) && (r.metadata as Record<string, unknown> | null)?.dept === d.key);
      if (!pick) return err("No alert change of yours on this map in the last 3 hours to undo.");
      const u = await undoSystemPlanAction(ctx, "ai_connect.system_map_alert", (pick.metadata ?? {}) as Record<string, unknown>);
      if (!u.ok) return err(u.note);
      await writeAudit(ctx.admin, { action: "ai_connect.undo", entityType: "flow_step_rule", entityId: String((pick.metadata as Record<string, unknown>)?.rule_id ?? ""), actorId: ctx.user.id, actorName: ctx.user.name, metadata: { undo_of: pick.id, undone_action: "ai_connect.system_map_alert", note: u.note, via, changes: { undone: { old: "ai_connect.system_map_alert", new: null } } } });
      return json({ result: "undone", note: u.note, erp_link: link });
    }
    const op = String(a.op ?? "");
    if (!["add", "edit", "toggle", "remove"].includes(op)) return err("op must be add, edit, toggle or remove (or undo=true).");
    const board = await loadSystemBoard(ctx.admin, d.key);
    if (!board.exists) return err("This map has not been saved yet — draw it first (system_map_edit).");
    const s = summarizeSystemBoard(board.scene);
    const refOfId = new Map(Object.entries(s.refs).map(([ref, id]) => [id, ref]));
    const cur = await loadFlowSteps(ctx.admin);
    let base: FlowRule | null = null;
    let edgeId = "";
    if (op === "add") {
      const f = s.refs[String(a.from ?? "").trim()], tg = s.refs[String(a.to ?? "").trim()];
      if (!f || !tg) return err("add needs from and to box refs (b2, b5) from system_map_view.");
      const e = board.scene.edges.find((x) => x.source === f && x.target === tg) ?? board.scene.edges.find((x) => x.source === tg && x.target === f);
      if (!e) return err(`There is no line between ${a.from} and ${a.to} on the ${d.label} map — draw it first with system_map_edit {op:'connect'}.`);
      edgeId = e.id;
    } else {
      base = cur.scene.rules.find((r) => r.id === String(a.alert_id ?? "") && r.map?.dept === d.key && !r.deleted_at) ?? null;
      if (!base) return err(`No alert "${String(a.alert_id ?? "")}" on the ${d.label} map. Read the map with system_map_view to see the alert ids per line.`);
      edgeId = base.map?.edge ?? "";   // กฎที่ผูกกล่อง (map.node) ไม่มีเส้น — buildMapRule คง map เดิมไว้
    }
    let next: FlowRule | null = null;
    let notes: string[] = [];
    if (op === "remove") next = { ...base!, deleted_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    else if (op === "toggle") {
      if (typeof a.on !== "boolean") return err("toggle needs on=true or on=false.");
      next = { ...base!, auto: { ...base!.auto, status: a.on ? "live" : "off" }, updated_at: new Date().toISOString() };
    } else {
      const str = (v: unknown) => (typeof v === "string" ? v : undefined);
      const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : undefined);
      const b = await buildMapRule(ctx.admin, { dept: d.key, edge: edgeId, scene: board.scene }, {
        title: str(a.title), doc: str(a.doc), event: str(a.event), to_status: str(a.to_status), from_status: str(a.from_status), overdue_days: typeof a.overdue_days === "number" ? a.overdue_days : undefined,
        channels: arr(a.channels), people: arr(a.people), related: arr(a.related), line_group: str(a.line_group), emails: arr(a.emails), discord_channel: str(a.discord_channel), message: str(a.message), on: typeof a.on === "boolean" ? a.on : undefined,
      }, base);
      if ("error" in b) return err(`${b.error} Nothing was changed.`);
      next = b.rule; notes = b.notes;
    }
    const rule = next!;
    const w = await writeRules(ctx.admin, ctx.user.id, (sc) => ({ ...sc, rules: sc.rules.some((r) => r.id === rule.id) ? sc.rules.map((r) => (r.id === rule.id ? rule : r)) : [...sc.rules, rule] }));
    if (!w.ok) return err(w.error);
    const saved = w.scene.rules.find((r) => r.id === rule.id) ?? rule;
    const before = w.before.rules.find((r) => r.id === rule.id) ?? null;
    const OPW: Record<string, string> = { add: "เพิ่มแจ้งเตือน", edit: "แก้แจ้งเตือน", toggle: "เปิด/ปิดแจ้งเตือน", remove: "ลบแจ้งเตือน (ถังขยะ)" };
    await writeAudit(ctx.admin, {
      action: "ai_connect.system_map_alert", entityType: "flow_step_rule", entityId: rule.id, actorId: ctx.user.id, actorName: ctx.user.name,
      metadata: { via, dept: d.key, edge: edgeId, op, rule_id: rule.id, title: saved.title, before, changes: [{ field: "alert", old: before ? `${before.title} (${mapAlertState(before)})` : null, new: op === "remove" ? null : `${saved.title} (${mapAlertState(saved)})`, label: OPW[op] }] },
    });
    await broadcastBoardChanged(ctx.user.id, d.key, board.rev, [], via);
    const screen = a.show_on_screen === false ? false : await showOnScreen(ctx, d.key, d.label);
    const e = board.scene.edges.find((x) => x.id === edgeId);
    const st = mapAlertState(saved);
    return json({
      result: op === "remove" ? "moved_to_trash" : "saved",
      line: e ? { from: refOfId.get(e.source) ?? null, to: refOfId.get(e.target) ?? null } : null,
      alert: mapAlertBrief(saved),
      really_sends: op !== "remove" && st === "live",
      state_meaning: op === "remove" ? "In the trash (restorable for 30 days in the ERP automation page)." : MAP_ALERT_STATE[st].hint_en,
      notes: notes.length ? notes : undefined,
      erp_link: link, screen_sent: screen,
      undo: "system_map_alert with undo=true (or undo_last) reverses this change.",
    });
  }

  // system_map_make_task
  if (ctx.mode === "read") return err("This connection is read-only — it can't create tasks.");
  if (!ctx.can("tasks.create")) return err("This account can't create team plan tasks.");
  const cur = await loadSystemBoard(ctx.admin, d.key);
  if (!cur.exists) return err("This map has not been saved yet — draw on it first (system_map_edit).");
  const s = summarizeSystemBoard(cur.scene);
  const boxRaw = String(a.box ?? "").trim();
  const nodeId = s.refs[boxRaw] ?? cur.scene.nodes.find((n) => n.data.label?.trim() === boxRaw)?.id;
  const node = nodeId ? cur.scene.nodes.find((n) => n.id === nodeId) : undefined;
  if (!node) return err(`No box "${boxRaw}" on the ${d.label} map. Yellow boxes: ${plannedNodes(cur.scene).map((n) => `${Object.entries(s.refs).find(([, id]) => id === n.id)?.[0]} ${n.data.label}`).slice(0, 15).join(" · ") || "none"}`);
  let person: { id: string; name: string } | null = null;
  if (typeof a.assignee === "string" && a.assignee.trim()) {
    const p = await findUserByName(ctx.admin, a.assignee);
    if (!p || "error" in p) return err(p && "error" in p ? p.error : "No such person.");
    person = p;
  }
  const due = typeof a.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.due) ? `${a.due}T17:00:00+07:00` : null;
  const priority = asPriority(a.priority);
  const preview = {
    title: node.data.label, map: d.label, box_state_now: STATE_META[nodeState(node) === "other" ? "planned" : (nodeState(node) as keyof typeof STATE_META)]?.en,
    assignee: person?.name ?? "(nobody yet)", due: a.due ?? "(none)", priority,
  };
  if (a.confirm !== true) return json({ result: "preview", will_create: preview, next: "Show this to the user. Call again with confirm=true after a yes." });
  const r = await makeTaskFromNode(ctx.admin, d.key, node.id, { assigned_to: person?.id ?? null, due_at: due, priority, note: typeof a.note === "string" ? a.note : null }, { id: ctx.user.id, name: ctx.user.name });
  if (!r.ok) return err(r.error);
  if (!r.already) {
    await broadcastBoardChanged(ctx.user.id, d.key, r.rev, [node.id], viaLabel(ctx.token.client));
    await writeAudit(ctx.admin, {
      action: "ai_connect.system_map_task", entityType: SYSTEM_PLAN_ENTITY, entityId: d.key, actorId: ctx.user.id, actorName: ctx.user.name,
      metadata: { via: viaLabel(ctx.token.client), dept: d.key, node: node.id, plan_id: r.planId, title: r.title, changes: [{ field: "task", old: null, new: r.title, label: "ทำเป็นงาน" }] },
    });
  }
  return json({
    result: r.already ? "already_has_task" : "created", task: r.title, task_link: `${base}/tasks/plan?item=${encodeURIComponent(r.planId)}`, map_link: link,
    undo: r.already ? undefined : "undo_last removes this task and sets the box back to 'not built yet'.",
  });
}

/** undo_last: ย้อนการแก้ผัง / ทำเป็นงาน / แจ้งเตือนบนเส้น (เรียกจาก lib/mcp/erp-voice-tools-server) */
export async function undoSystemPlanAction(ctx: AiConnectCtx, action: string, m: Record<string, unknown>): Promise<{ ok: boolean; note: string }> {
  const dept = String(m.dept ?? "");
  if (!systemPlanDept(dept)) return { ok: false, note: "unknown map" };
  const actor = { id: ctx.user.id, name: ctx.user.name };
  if (action === "ai_connect.system_map_alert") {
    // กฎกลับเป็นแบบก่อนแก้ · เพิ่งเพิ่ม (ไม่มีของเดิม) = เอากฎนั้นออก
    const id = String(m.rule_id ?? ""), before = (m.before ?? null) as FlowRule | null;
    if (!ctx.can("admin.users")) return { ok: false, note: "only admins can change alert rules" };
    const w = await writeRules(ctx.admin, ctx.user.id, (sc) => ({ ...sc, rules: before ? (sc.rules.some((r) => r.id === id) ? sc.rules.map((r) => (r.id === id ? before : r)) : [...sc.rules, before]) : sc.rules.filter((r) => r.id !== id) }));
    if (!w.ok) return { ok: false, note: w.error };
    await broadcastBoardChanged(ctx.user.id, dept, 0, [], viaLabel(ctx.token.client));
    return { ok: true, note: before ? "alert put back as it was" : "the new alert was removed" };
  }
  if (action === "ai_connect.system_map") {
    const r = await undoSystemBoard(ctx.admin, dept, actor, String(m.snap ?? ""));
    if (!r.ok) return { ok: false, note: r.error };
    await broadcastBoardChanged(ctx.user.id, dept, r.rev, [], viaLabel(ctx.token.client));
    return { ok: true, note: r.editedAfter ? "map put back (note: someone edited it after, those later changes were undone too)" : "map put back" };
  }
  // ai_connect.system_map_task — ลบงานที่เพิ่งสร้าง + กล่องกลับเป็น "ยังไม่มี"
  const planId = String(m.plan_id ?? "");
  const { data: row } = await ctx.admin.from("erp_record_tasks").select("id, title, metadata").eq("id", planId).eq("module_key", "team_plan").maybeSingle();
  if (row) {
    await ctx.admin.from("erp_record_tasks").delete().eq("id", planId).eq("module_key", "team_plan");
    await writeAudit(ctx.admin, { action: "delete", entityType: "record_task", entityId: planId, actorId: ctx.user.id, actorName: ctx.user.name, metadata: { module_key: "team_plan", title: row.title, metadata: row.metadata, via: viaLabel(ctx.token.client), reason: "undo system map task" } });
  }
  const cur = await loadSystemBoard(ctx.admin, dept);
  const s = summarizeSystemBoard(cur.scene);
  const ref = Object.entries(s.refs).find(([, id]) => id === String(m.node ?? ""))?.[0];
  if (ref) {
    const r = await editSystemBoard(ctx.admin, dept, [{ op: "set_state", node: ref, state: "planned" }], actor, "undo: task removed");
    if (r.ok) await broadcastBoardChanged(ctx.user.id, dept, r.rev, [String(m.node)], viaLabel(ctx.token.client));
  }
  return { ok: true, note: "task removed, box set back to not built yet" };
}
