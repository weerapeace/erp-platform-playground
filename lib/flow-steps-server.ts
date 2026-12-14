/**
 * ➡️ ฝั่ง server ของเส้นทางงาน (lib/flow-steps.ts): อ่าน/เขียนกฎ + "กฎแจ้งเตือนทำงานจริง"
 *   fireFlowRules(admin, trigger, ev) — เรียกจากจุดที่เหตุการณ์เกิดจริง (LIVE_TRIGGERS) หลังบันทึกสำเร็จ
 *     → หากฎที่ "ใช้งานอยู่" ของเหตุการณ์นั้น → ทำเฉพาะการแจ้ง (กระดิ่ง ERP / LINE กลุ่ม / อีเมล) → ลงประวัติ flow_rule.fire (นับครั้งในป๊อปขั้นงาน)
 *     ล้มเงียบ ไม่ขวางงานหลัก · อ่านฉากจำไว้ 30 วิ (ไม่มีกฎ = แทบไม่เสียเวลา) · จำกัดเวลารวม ~6 วิ
 *   dryRunRule(admin, rule, ev) — ปุ่ม "ลองกฎ": บอกว่าจะส่งอะไรถึงใคร ทางไหน พร้อมไหม — ไม่ส่งจริง
 *   ข้อความแจ้งใช้ช่องทางกลางเดิม: erp_notifications (กระดิ่ง + มือถือ) · lib/line-send (linePush) · lib/email (sendEmail)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { defaultStatusStart } from "@/lib/creative-statuses-server";
import { loadLineConfig, linePush, lineText } from "@/lib/line-send";
import { LINE_SLOTS } from "@/lib/line-registry";
import { sendEmail, emailConfigured } from "@/lib/email";
import { absoluteUrl } from "@/lib/app-url";
import {
  STEPS_ENTITY_TYPE, STEPS_ENTITY_ID, INBOX_ENTITY_ID, FLOW_STATUS_MOVES, movesFor, TIMER_ENTITY_ID, TIME_DOCS, isTimeTrigger, timeWindow, scheduleRunsOn, dueForRepeat, FLOW_DOC_TYPES, LIVE_ACTIONS, cleanFlowSteps, cleanInbox, docCreateLink, docTypesFor, ruleMessage, ruleProblems, condsPass, fillTaskTitle,
  type LiveTrigger, type FlowRule, type FlowStepsScene, type FlowEventData, type FlowCard, type FlowCardState, type FlowInbox, type FlowTimerState, type TimeDoc,
} from "@/lib/flow-steps";
import { nextTaskNo } from "@/lib/creative-tasks-server";
import { docOpenPath } from "@/lib/doc-events";
import { enqueueDiscordEvent } from "@/lib/discord-events-server";

type Admin = SupabaseClient;
const appUrl = (p: string) => absoluteUrl(p) ?? p;
export type FlowRuleEvent = { title: string; body: string; link?: string; data?: FlowEventData };

let cache: { at: number; scene: FlowStepsScene } | null = null;
const CACHE_MS = 30_000;

/** อ่านกฎเส้นทางงาน (+ rev สำหรับเซฟแบบเช็กเวอร์ชัน) */
export async function loadFlowSteps(admin: Admin): Promise<{ scene: FlowStepsScene; rev: number; updated_at: string | null }> {
  const { data, error } = await admin.from("erp_canvas_sketches").select("scene, rev, updated_at")
    .eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", STEPS_ENTITY_ID).maybeSingle();
  if (error) throw new Error(error.message);
  const scene = cleanFlowSteps(data?.scene);
  cache = { at: Date.now(), scene };
  return { scene, rev: (data?.rev as number) ?? 0, updated_at: (data?.updated_at as string) ?? null };
}
export const forgetFlowStepsCache = () => { cache = null; };
async function cachedScene(admin: Admin): Promise<FlowStepsScene> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.scene;
  return (await loadFlowSteps(admin)).scene;
}

/** เซฟแบบเช็กเวอร์ชัน — rev ไม่ตรง = conflict (มีคนเซฟแทรก) คืนของล่าสุดให้รวมเอง */
export async function saveFlowSteps(admin: Admin, scene: FlowStepsScene, baseRev: number, userId: string | null):
  Promise<{ ok: true; rev: number } | { ok: false; conflict: true; rev: number; scene: FlowStepsScene }> {
  const patch = { scene, updated_by: userId, updated_at: new Date().toISOString(), rev: baseRev + 1 };
  const { data: upd } = await admin.from("erp_canvas_sketches").update(patch)
    .eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", STEPS_ENTITY_ID).eq("rev", baseRev).select("rev").maybeSingle();
  if (upd) { cache = { at: Date.now(), scene }; return { ok: true, rev: upd.rev as number }; }
  const cur = await loadFlowSteps(admin);
  if (cur.rev === 0 && baseRev === 0 && !cur.updated_at) {
    const { data: ins, error } = await admin.from("erp_canvas_sketches")
      .insert({ entity_type: STEPS_ENTITY_TYPE, entity_id: STEPS_ENTITY_ID, scene, updated_by: userId, rev: 1 }).select("rev").single();
    if (!error && ins) { cache = { at: Date.now(), scene }; return { ok: true, rev: ins.rev as number }; }
    const again = await loadFlowSteps(admin);
    return { ok: false, conflict: true, rev: again.rev, scene: again.scene };
  }
  return { ok: false, conflict: true, rev: cur.rev, scene: cur.scene };
}

export type DryLine = { channel: "notify_app" | "notify_line" | "send_email" | "create_task" | "create_doc" | "notify_discord" | "set_status" | "assign"; to: string; ready: boolean; note?: string };

/** คนรับ/ช่องทางของกฎ (ใช้ทั้ง ลองกฎ และ ส่งจริง) */
async function plan(admin: Admin, rule: FlowRule): Promise<{ lines: DryLine[]; lineTarget: { to: string; slot: string } | null; emails: string[]; userIds: string[] }> {
  const acts = new Set(rule.auto.acts.map((a) => a.key).filter((k): k is string => !!k && LIVE_ACTIONS.has(k)));
  const lines: DryLine[] = [];
  let lineTarget: { to: string; slot: string } | null = null;
  const userIds = rule.to.users.map((u) => u.id);
  const emails = [...new Set([...rule.to.emails, ...rule.to.users.map((u) => u.email ?? "").filter(Boolean)].map((e) => e.toLowerCase()))];
  if (acts.has("notify_app")) {
    if (!rule.to.users.length) lines.push({ channel: "notify_app", to: "—", ready: false, note: "ยังไม่ได้เลือกคนรับ" });
    for (const u of rule.to.users) lines.push({ channel: "notify_app", to: u.name, ready: true });
  }
  if (acts.has("notify_line")) {
    const slot = rule.to.line ?? "";
    const label = (LINE_SLOTS as Record<string, { label: string }>)[slot]?.label ?? (slot || "—");
    let ready = false, note = "";
    try {
      const cfg = await loadLineConfig(admin);
      const g = slot ? cfg.groups?.[slot] : undefined;
      if (!cfg.token) note = "ยังไม่ได้ตั้งบอท LINE";
      else if (!slot) note = "ยังไม่ได้เลือกกลุ่ม";
      else if (!g) note = "กลุ่มนี้ยังไม่ได้ผูกในศูนย์ LINE";
      else { ready = true; lineTarget = { to: g, slot }; note = "กินโควตา LINE ตามจำนวนคนในกลุ่ม"; }
    } catch { note = "อ่านการตั้งค่า LINE ไม่สำเร็จ"; }
    lines.push({ channel: "notify_line", to: label, ready, note });
  }
  if (acts.has("send_email")) {
    if (!emails.length) lines.push({ channel: "send_email", to: "—", ready: false, note: "ยังไม่มีอีเมลคนรับ" });
    const ok = emailConfigured();
    for (const e of emails) lines.push({ channel: "send_email", to: e, ready: ok, note: ok ? undefined : "ระบบอีเมลยังไม่ได้ตั้งค่า" });
  }
  if (acts.has("create_task")) {
    const tk = rule.task;
    lines.push({ channel: "create_task", to: tk ? `${tk.title}${tk.assignee ? " → " + tk.assignee.name : ""}` : "—", ready: !!tk?.title, note: tk?.title ? `กำหนดเสร็จ +${tk.due_days} วัน · ย้อนกลับได้` : "ยังไม่ได้ตั้งชื่องาน" });
  }
  if (acts.has("create_doc")) {
    const d = rule.doc, ok = !!d && docTypesFor(rule.auto.when?.key).includes(d.type);
    lines.push({ channel: "create_doc", to: d ? `${FLOW_DOC_TYPES[d.type].th}${d.assignee ? " → " + d.assignee.name : ""}` : "—", ready: ok, note: ok ? "การ์ด “รอสร้าง” ในป๊อปเส้นทางงาน — ยังไม่สร้างเอกสารจริง" : "ประเภทเอกสารไม่ตรงกับเหตุการณ์" });
  }
  if (acts.has("notify_discord")) lines.push({ channel: "notify_discord", to: "ห้องที่ตั้งใน ตั้งค่า Discord › กฎเส้นทางงาน", ready: true, note: "ต้องเปิดเหตุการณ์ “กฎเส้นทางงาน” และเลือกห้องที่ /admin/discord ก่อน ไม่งั้นไม่ส่ง" });
  if (acts.has("set_status")) {
    const m = rule.move, ok = !!m && movesFor(rule.auto.when?.key).includes(m.key);
    lines.push({ channel: "set_status", to: m ? FLOW_STATUS_MOVES[m.key].th : "—", ready: ok, note: ok ? "การ์ด “รอยืนยัน” — เปลี่ยนจริงเมื่อคนกดยืนยัน (ใช้สิทธิ์ของคนกด)" : "ยังไม่ได้เลือก / ไม่ตรงกับเหตุการณ์" });
  }
  if (acts.has("assign")) {
    const ok = !!rule.assign?.user && rule.time?.doc === "task";
    lines.push({ channel: "assign", to: rule.assign?.user.name ?? "—", ready: ok, note: ok ? "เปลี่ยนผู้รับผิดชอบงานในรายการทันที · ย้อนกลับได้จากประวัติกฎ" : "ใช้ได้กับกฎตามเวลาที่เช็ก “งาน” เท่านั้น" });
  }
  return { lines, lineTarget, emails, userIds };
}

/** ปุ่ม "ลองกฎ" — ไม่ส่งจริง */
export async function dryRunRule(admin: Admin, rule: FlowRule, ev: FlowRuleEvent): Promise<{ message: { title: string; body: string }; lines: DryLine[]; problems: string[]; pass: boolean }> {
  const p = await plan(admin, rule);
  return { message: ruleMessage(rule, ev), lines: p.lines, problems: ruleProblems(rule), pass: condsPass(rule.conds, rule.join, ev.data) };
}

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), ms))]);

async function runRule(admin: Admin, rule: FlowRule, ev: FlowRuleEvent, trigger: LiveTrigger): Promise<void> {
  if (!condsPass(rule.conds, rule.join, ev.data)) return;   // "ถ้า" ไม่ผ่าน = ไม่ทำ (ไม่ลงประวัติ)
  const p = await plan(admin, rule);
  const msg = ruleMessage(rule, ev);
  const link = ev.link ?? "/master/production-home";
  const sent: Record<string, number | boolean> = {};
  const created: FlowCreated[] = [];
  const acts = new Set(rule.auto.acts.map((a) => a.key));
  if (acts.has("create_task") && rule.task?.title) {
    try {
      const due = new Date(Date.now() + 7 * 3600_000 + rule.task.due_days * 86400_000).toISOString().slice(0, 10);
      const no = await nextTaskNo(admin);
      const { data: t } = await admin.from("erp_creative_tasks").insert({
        task_no: no, title: fillTaskTitle(rule.task.title, ev), description: `สร้างโดยกฎอัตโนมัติ “${rule.title}”
${ev.title}
${ev.body}`,
        priority: "normal", ...(await defaultStatusStart(admin)), assignee_id: rule.task.assignee?.id ?? null, due_date: due,
      }).select("id, task_no").single();
      if (t) created.push({ kind: "task", id: t.id as string, no: t.task_no as string });
      sent.task = !!t;
    } catch { sent.task = false; }
  }
  const src = ev.data?.source;
  if (acts.has("create_doc") && rule.doc && src && docTypesFor(trigger).includes(rule.doc.type)) {
    const card: FlowCard = {
      id: crypto.randomUUID(), rule_id: rule.id, rule: rule.title, step: rule.step, type: rule.doc.type, source: src,
      title: `${FLOW_DOC_TYPES[rule.doc.type].th} จาก ${src.no}${ev.data?.customer ? " · " + ev.data.customer : ""}`,
      link: docCreateLink(rule.doc.type, src), ...(rule.doc.assignee ? { assignee: rule.doc.assignee } : {}),
      created_at: new Date().toISOString(), state: "open",
    };
    const ok = await addInboxCard(admin, card).catch(() => false);
    if (ok) created.push({ kind: "card", id: card.id, no: card.title });
    sent.card = ok;
  }
  if (acts.has("set_status") && rule.move && src && movesFor(trigger).includes(rule.move.key) && src.kind === FLOW_STATUS_MOVES[rule.move.key].kind) {
    const mv = FLOW_STATUS_MOVES[rule.move.key];
    const card: FlowCard = {
      id: crypto.randomUUID(), rule_id: rule.id, rule: rule.title, step: rule.step, type: mv.type, source: src, move: rule.move.key,
      title: `${mv.th} · ${src.no}${src.ids && src.ids.length > 1 ? ` (+${src.ids.length - 1} ใบ)` : ""}`,
      link: mv.href, created_at: new Date().toISOString(), state: "open",
    };
    const ok = await addInboxCard(admin, card).catch(() => false);
    if (ok) created.push({ kind: "card", id: card.id, no: card.title });
    sent.status_card = ok;
  }
  if (acts.has("assign") && rule.assign?.user && src?.kind === "task" && src.ids?.length) {
    try {
      const ids = src.ids.slice(0, 50), to = rule.assign.user.id;
      const { data: before } = await admin.from("erp_creative_tasks").select("id, task_no, assignee_id").in("id", ids).eq("is_active", true);
      const move = ((before ?? []) as { id: string; task_no: string | null; assignee_id: string | null }[]).filter((x) => x.assignee_id !== to);
      if (move.length) {
        const { data: done } = await admin.from("erp_creative_tasks").update({ assignee_id: to, updated_at: new Date().toISOString() }).in("id", move.map((x) => x.id)).select("id");
        const ok = new Set(((done ?? []) as { id: string }[]).map((x) => x.id));
        for (const x of move) if (ok.has(x.id)) created.push({ kind: "assign", id: x.id, no: x.task_no ?? "", from: x.assignee_id, to });
      }
      sent.assign = created.filter((c) => c.kind === "assign").length;
    } catch { sent.assign = 0; }
  }
  if (acts.has("notify_discord")) {
    const q = await enqueueDiscordEvent(admin, "flow_rule", { vars: { rule: rule.title, title: msg.title, body: msg.body, link: appUrl(link) }, link: appUrl(link), sendNow: true }).catch(() => null);
    sent.discord = !!q;
  }
  if (acts.has("notify_app") && p.userIds.length) {
    const { error } = await admin.from("erp_notifications").insert(p.userIds.map((uid) => ({
      user_id: uid, event_type: "flow_rule.fire", title: msg.title, body: msg.body, link_url: link, priority: "normal",
    })));
    sent.app = error ? 0 : p.userIds.length;
  }
  if (acts.has("notify_line") && p.lineTarget) {
    try {
      const cfg = await loadLineConfig(admin);
      const r = await linePush(cfg, { to: p.lineTarget.to, slot: p.lineTarget.slot, messages: [lineText(`${msg.title}\n${msg.body}\n${appUrl(link)}`)] });
      sent.line = !!r?.ok;
    } catch { sent.line = false; }
  }
  if (acts.has("send_email") && p.emails.length && emailConfigured()) {
    let n = 0;
    const html = `<p><b>${esc(msg.title)}</b></p><p>${esc(msg.body).replace(/\n/g, "<br>")}</p><p><a href="${appUrl(link)}">${esc(appUrl(link))}</a></p>`;
    for (const to of p.emails.slice(0, 10)) {
      const r = await sendEmail({ to, subject: msg.title, html, text: `${msg.title}\n${msg.body}\n${appUrl(link)}` }).catch(() => null);
      if (r?.ok) n++;
    }
    sent.email = n;
  }
  await writeAudit(admin, {
    action: "flow_rule.fire", entityType: "flow_step_rule", entityId: rule.id, actorName: "ระบบ (กฎอัตโนมัติ)",
    metadata: { rule_id: rule.id, rule: rule.title, step: rule.step, trigger, event: ev.title, sent, created },
  });
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));

/**
 * เหตุการณ์จริงเกิดแล้ว → ทำกฎแจ้งเตือนที่ใช้งานอยู่ (เรียกหลังบันทึกงานหลักสำเร็จ · await ได้ ไม่ throw · รวมไม่เกิน ~6 วิ)
 * ตัวอย่าง: await fireFlowRules(admin, "po_created", { title: "ออก PO-2612-00012", body: "ร้าน … 3 รายการ", link: "/purchasing" })
 */
export async function fireFlowRules(admin: Admin, trigger: LiveTrigger, ev: FlowRuleEvent): Promise<void> {
  try {
    const scene = await withTimeout(cachedScene(admin), 2500);
    if (!scene) return;
    const rules = scene.rules.filter((r) => !r.deleted_at && r.auto.status === "live" && r.auto.when?.key === trigger);
    if (!rules.length) return;
    await withTimeout(Promise.allSettled(rules.slice(0, 10).map((r) => runRule(admin, r, ev, trigger))), 6000);
  } catch (e) {
    console.error("[flow-rules]", trigger, e instanceof Error ? e.message : e);
  }
}

/** จำนวนครั้งที่กฎทำงานจริง (90 วัน) + ครั้งล่าสุด — จากประวัติ flow_rule.fire */
/** ครั้งที่กฎทำงาน 90 วัน (n) + 7 วัน (n7) + ล่าสุด — กฎแจ้งเตือน (flow_rule.fire · entity_id = id กฎ) และกฎอัตโนมัติ (automation.chain · metadata.rule_id) */
export async function ruleRuns(admin: Admin): Promise<Record<string, { n: number; n7: number; last: string }>> {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString(), wk = Date.now() - 7 * 86400_000;
  const [fire, chain] = await Promise.all([
    admin.from("audit_logs").select("entity_id, created_at").eq("action", "flow_rule.fire").gte("created_at", since).order("created_at", { ascending: false }).limit(3000),
    admin.from("audit_logs").select("created_at, rid:metadata->>rule_id").eq("action", "automation.chain").gte("created_at", since).order("created_at", { ascending: false }).limit(3000),
  ]);
  const out: Record<string, { n: number; n7: number; last: string }> = {};
  const add = (id: unknown, at: string) => {
    if (typeof id !== "string" || !id) return;
    const cur = out[id] ?? (out[id] = { n: 0, n7: 0, last: at });
    cur.n++; if (Date.parse(at) >= wk) cur.n7++;
  };
  for (const r of (fire.data ?? []) as { entity_id: string | null; created_at: string }[]) add(r.entity_id, r.created_at);
  for (const r of (chain.data ?? []) as { rid: string | null; created_at: string }[]) add(r.rid, r.created_at);
  return out;
}

export type FlowCreated = { kind: "task" | "card" | "assign"; id: string; no: string; from?: string | null; to?: string };
export type FlowRuleRun = { id: string; at: string; event: string; sent: Record<string, unknown>; created: FlowCreated[]; undone: boolean };
/** ประวัติการทำงานของ 1 กฎ (ล่าสุด 20 ครั้ง · 90 วัน) */
export async function ruleRunList(admin: Admin, ruleId: string): Promise<FlowRuleRun[]> {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();
  const { data } = await admin.from("audit_logs").select("id, created_at, metadata")
    .eq("action", "flow_rule.fire").eq("entity_id", ruleId).gte("created_at", since).order("created_at", { ascending: false }).limit(20);
  return ((data ?? []) as { id: string; created_at: string; metadata: Record<string, unknown> | null }[]).map((r) => ({
    id: String(r.id), at: r.created_at, event: String(r.metadata?.event ?? ""), sent: (r.metadata?.sent ?? {}) as Record<string, unknown>,
    created: (Array.isArray(r.metadata?.created) ? r.metadata!.created : []) as FlowRuleRun["created"], undone: !!r.metadata?.undone_at,
  }));
}
/** ย้อนกลับ 1 ครั้งที่กฎทำงาน: งานที่กฎสร้าง → ปิด (is_active=false · กู้คืนได้ในหน้างาน) · การแจ้งที่ส่งไปแล้วดึงกลับไม่ได้ */
export async function undoRuleRun(admin: Admin, auditId: string): Promise<{ ok: boolean; closed: number; error?: string }> {
  const { data: row } = await admin.from("audit_logs").select("id, action, metadata").eq("id", auditId).maybeSingle();
  if (!row || row.action !== "flow_rule.fire") return { ok: false, closed: 0, error: "ไม่พบประวัตินี้" };
  const meta = (row.metadata ?? {}) as Record<string, unknown>;
  if (meta.undone_at) return { ok: false, closed: 0, error: "ย้อนกลับไปแล้ว" };
  const ids = (Array.isArray(meta.created) ? meta.created as { kind: string; id: string }[] : []).filter((c) => c.kind === "task").map((c) => c.id);
  let closed = 0;
  const cardIds = (Array.isArray(meta.created) ? meta.created as { kind: string; id: string }[] : []).filter((c) => c.kind === "card").map((c) => c.id);
  if (cardIds.length) closed += (await setCardsState(admin, cardIds, "dismissed", "ย้อนกลับกฎ", ["open"]).catch(() => 0));
  // มอบหมาย: คืนผู้รับผิดชอบเดิม เฉพาะงานที่ยังเป็นคนที่กฎตั้งไว้ (มีคนเปลี่ยนต่อแล้ว = ไม่ทับ)
  for (const c of (Array.isArray(meta.created) ? meta.created as FlowCreated[] : []).filter((x) => x.kind === "assign" && x.to)) {
    const { data } = await admin.from("erp_creative_tasks").update({ assignee_id: c.from ?? null, updated_at: new Date().toISOString() }).eq("id", c.id).eq("assignee_id", c.to!).select("id");
    closed += (data ?? []).length;
  }
  if (ids.length) {
    const { data } = await admin.from("erp_creative_tasks").update({ is_active: false }).in("id", ids).select("id");
    closed += (data ?? []).length;
  }
  await admin.from("audit_logs").update({ metadata: { ...meta, undone_at: new Date().toISOString() } }).eq("id", auditId);
  return { ok: true, closed };
}

// ── การ์ด "รอสร้าง" (erp_canvas_sketches flow_map_canvas/steps_inbox · เขียนแบบเช็กเวอร์ชัน ลองซ้ำ 4 ครั้ง) ──
export async function loadInbox(admin: Admin): Promise<{ inbox: FlowInbox; rev: number; exists: boolean }> {
  const { data, error } = await admin.from("erp_canvas_sketches").select("scene, rev")
    .eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", INBOX_ENTITY_ID).maybeSingle();
  if (error) throw new Error(error.message);
  return { inbox: cleanInbox(data?.scene), rev: (data?.rev as number) ?? 0, exists: !!data };
}
async function mutateInbox(admin: Admin, fn: (x: FlowInbox) => FlowInbox | null): Promise<FlowInbox | null> {
  for (let i = 0; i < 4; i++) {
    const cur = await loadInbox(admin);
    const next = fn(cur.inbox);
    if (!next) return null;
    const scene = cleanInbox(next);
    if (!cur.exists) {
      const { error } = await admin.from("erp_canvas_sketches").insert({ entity_type: STEPS_ENTITY_TYPE, entity_id: INBOX_ENTITY_ID, scene, rev: 1 });
      if (!error) return scene;
      continue;
    }
    const { data } = await admin.from("erp_canvas_sketches").update({ scene, rev: cur.rev + 1, updated_at: new Date().toISOString() })
      .eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", INBOX_ENTITY_ID).eq("rev", cur.rev).select("rev").maybeSingle();
    if (data) return scene;
  }
  throw new Error("inbox busy");
}
/** เพิ่มการ์ด (ใบต้นทาง+ประเภทเดียวกันที่ยังเปิดอยู่ = ไม่ซ้ำ) */
export async function addInboxCard(admin: Admin, card: FlowCard): Promise<boolean> {
  const r = await mutateInbox(admin, (x) => x.cards.some((c) => c.state === "open" && c.type === card.type && c.source.id === card.source.id && (c.move ?? null) === (card.move ?? null) && (c.chain?.status ?? null) === (card.chain?.status ?? null)) ? null : { ...x, cards: [...x.cards, card] });
  return !!r;
}
/** เปลี่ยนสถานะการ์ด · from = เปลี่ยนเฉพาะการ์ดที่อยู่สถานะเหล่านี้ · คืนจำนวนที่เปลี่ยน */
export async function setCardsState(admin: Admin, ids: string[], state: FlowCardState, by: string | null, from?: FlowCardState[]): Promise<number> {
  let n = 0;
  await mutateInbox(admin, (x) => {
    n = 0;
    const cards = x.cards.map((c) => {
      if (!ids.includes(c.id) || (from && !from.includes(c.state)) || c.state === state) return c;
      n++;
      return { ...c, state, state_at: new Date().toISOString(), ...(by ? { state_by: by } : {}) };
    });
    return n ? { ...x, cards } : null;
  });
  return n;
}

// ── กฎตามเวลา (รอบ 3 · cron ทุกเช้า 08:00 เวลาไทย /api/cron/flow-rules) ──
/** วันนี้ (YYYY-MM-DD เวลาไทย) */
export const todayTH = (now = Date.now()): string => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
export type TimeDocRow = { id: string; no: string; label: string; due: string };
/** เอกสารที่ "ยังไม่เสร็จ" และวันครบกำหนดอยู่ในช่วง (สถานะตามฐานข้อมูลจริง 2026-12-12) */
export async function listTimeDocs(admin: Admin, doc: TimeDoc, w: { from: string | null; to: string }): Promise<TimeDocRow[]> {
  const cfg: Record<TimeDoc, { table: string; cols: string; due: string; no: string; label: string; f: (q: any) => any }> = {   // eslint-disable-line @typescript-eslint/no-explicit-any
    mo:   { table: "manufacturing_orders", cols: "id, mo_no, product_name, due_date", due: "due_date", no: "mo_no", label: "product_name", f: (q) => q.eq("is_active", true).in("status", ["draft", "confirmed"]) },
    so:   { table: "so_orders", cols: "id, order_no, customer_name, due_date", due: "due_date", no: "order_no", label: "customer_name", f: (q) => q.eq("status", "confirmed").is("merged_into_id", null) },
    po:   { table: "purchase_orders_v2", cols: "id, po_no, expected_date", due: "expected_date", no: "po_no", label: "po_no", f: (q) => q.eq("is_active", true).in("status", ["purchase", "partial"]) },
    bn:   { table: "erp_playground_billing_notes", cols: "id, bill_number, customer_name, due_date", due: "due_date", no: "bill_number", label: "customer_name", f: (q) => q.not("status", "in", "(paid,cancelled)").is("paid_at", null) },
    wo:   { table: "mo_work_orders", cols: "id, wo_no, product_name, due_date", due: "due_date", no: "wo_no", label: "product_name", f: (q) => q.eq("is_active", true).neq("status", "done") },
    task: { table: "erp_creative_tasks", cols: "id, task_no, title, due_date", due: "due_date", no: "task_no", label: "title", f: (q) => q.eq("is_active", true).not("status", "in", "(done,cancelled)") },
  };
  const c = cfg[doc];
  let q = c.f(admin.from(c.table).select(c.cols)).not(c.due, "is", null).lte(c.due, w.to);
  if (w.from) q = q.gte(c.due, w.from);
  const { data, error } = await q.order(c.due, { ascending: true }).limit(300);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({ id: String(r.id), no: String(r[c.no] ?? ""), label: c.label === c.no ? "" : String(r[c.label] ?? ""), due: String(r[c.due]).slice(0, 10) }));
}
const thDate = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "UTC" });
/** ข้อความสรุป 1 ข้อความต่อกฎ (ข้อเสนอ 1) — รายการสูงสุด 15 บรรทัด */
export function timeSummary(trigger: string, doc: TimeDoc, days: number, rows: TimeDocRow[], today: string): { title: string; body: string } {
  const d = TIME_DOCS[doc];
  const title = trigger === "doc_overdue" ? `${d.th}เกินกำหนด ${rows.length} ใบ` : trigger === "doc_due_soon" ? `${d.th}ครบกำหนดใน ${days} วัน · ${rows.length} ใบ` : `${d.th}ครบกำหนดวันนี้ ${rows.length} ใบ`;
  const late = (due: string) => Math.round((Date.parse(today) - Date.parse(due)) / 86400_000);
  const lines = rows.slice(0, 15).map((r) => `· ${r.no}${r.label ? " " + r.label.slice(0, 40) : ""} — ${trigger === "doc_overdue" ? `เกิน ${late(r.due)} วัน` : `ครบ ${thDate(r.due)}`}`);
  if (rows.length > 15) lines.push(`… และอีก ${rows.length - 15} ใบ`);
  return { title, body: lines.join("\n") };
}
export type TimeRuleResult = { rule_id: string; title: string; trigger: string; count: number; status: "sent" | "nothing" | "not_today" | "ran_today" | "error" | "dry"; message?: { title: string; body: string }; error?: string };

async function loadTimer(admin: Admin): Promise<{ state: FlowTimerState; rev: number; exists: boolean }> {
  const { data } = await admin.from("erp_canvas_sketches").select("scene, rev").eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", TIMER_ENTITY_ID).maybeSingle();
  const s = (data?.scene ?? null) as FlowTimerState | null;
  return { state: s?.kind === "flow_timer" && s.rules ? s : { kind: "flow_timer", v: 1, rules: {} }, rev: (data?.rev as number) ?? 0, exists: !!data };
}
/** บันทึกว่าแจ้งอะไรไปวันไหน (เขียนแบบเช็กเวอร์ชัน · ตัดประวัติเอกสารเก่ากว่า 60 วัน) */
async function saveTimer(admin: Admin, patch: Record<string, { last: string; docs: string[] }>, today: string): Promise<void> {
  const cut = new Date(Date.parse(today) - 60 * 86400_000).toISOString().slice(0, 10);
  for (let i = 0; i < 4; i++) {
    const cur = await loadTimer(admin);
    const rules = { ...cur.state.rules };
    for (const [id, p] of Object.entries(patch)) {
      const docs = Object.fromEntries(Object.entries(rules[id]?.docs ?? {}).filter(([, d]) => d >= cut));
      for (const d of p.docs) docs[d] = today;
      rules[id] = { last: p.last, docs };
    }
    const scene: FlowTimerState = { kind: "flow_timer", v: 1, rules };
    if (!cur.exists) { const { error } = await admin.from("erp_canvas_sketches").insert({ entity_type: STEPS_ENTITY_TYPE, entity_id: TIMER_ENTITY_ID, scene, rev: 1 }); if (!error) return; continue; }
    const { data } = await admin.from("erp_canvas_sketches").update({ scene, rev: cur.rev + 1, updated_at: new Date().toISOString() })
      .eq("entity_type", STEPS_ENTITY_TYPE).eq("entity_id", TIMER_ENTITY_ID).eq("rev", cur.rev).select("rev").maybeSingle();
    if (data) return;
  }
}
/** เหตุการณ์ของกฎตามเวลา 1 กฎ (ใช้ทั้ง cron และปุ่มลองทดสอบ) · sentDocs = เอกสารที่แจ้งไปแล้ว (เตือนซ้ำทุก N วัน) */
export async function timeRuleEvent(admin: Admin, rule: FlowRule, today: string, sentDocs?: Record<string, string>): Promise<{ ev: FlowRuleEvent; rows: TimeDocRow[] } | null> {
  const trig = rule.auto.when?.key ?? "", spec = rule.time;
  if (!isTimeTrigger(trig) || !spec) return null;
  const all = await listTimeDocs(admin, spec.doc, timeWindow(trig, spec, today));
  const rows = all.filter((r) => dueForRepeat(sentDocs?.[r.id], spec.repeat_days, today));
  const m = timeSummary(trig, spec.doc, spec.days, rows, today);
  const source = spec.doc === "task" && rows.length ? { source: { kind: "task" as const, id: rows[0].id, no: rows[0].no, ids: rows.map((r) => r.id) } } : {};
  return { rows, ev: { title: m.title, body: m.body, link: rows.length === 1 ? docOpenPath(spec.doc, { id: rows[0].id }) : TIME_DOCS[spec.doc].href, data: { count: rows.length, doc_no: rows[0]?.no ?? "", ...source } } };
}
/** cron เรียกวันละครั้ง: ทุกกฎตามเวลาที่ "ใช้งานอยู่" → สรุป 1 ข้อความ/กฎ/วัน · ไม่มีรายการ = ไม่ส่ง · dry = ดูอย่างเดียว */
export async function runTimeRules(admin: Admin, opts: { dry?: boolean; now?: number } = {}): Promise<TimeRuleResult[]> {
  const today = todayTH(opts.now);
  const { scene } = await loadFlowSteps(admin);
  const rules = scene.rules.filter((r) => !r.deleted_at && r.auto.status === "live" && isTimeTrigger(r.auto.when?.key) && r.time);
  if (!rules.length) return [];
  const { state } = await loadTimer(admin);
  const out: TimeRuleResult[] = [];
  const patch: Record<string, { last: string; docs: string[] }> = {};
  for (const rule of rules.slice(0, 30)) {
    const trig = rule.auto.when!.key!, base = { rule_id: rule.id, title: rule.title, trigger: trig };
    if (!opts.dry && state.rules[rule.id]?.last === today) { out.push({ ...base, count: 0, status: "ran_today" }); continue; }
    if (trig === "schedule" && !scheduleRunsOn(rule.time, today)) { out.push({ ...base, count: 0, status: "not_today" }); continue; }
    try {
      const r = await timeRuleEvent(admin, rule, today, state.rules[rule.id]?.docs);
      if (!r || !r.rows.length) { out.push({ ...base, count: 0, status: "nothing" }); if (!opts.dry) patch[rule.id] = { last: today, docs: [] }; continue; }
      if (opts.dry) { out.push({ ...base, count: r.rows.length, status: "dry", message: { title: r.ev.title, body: r.ev.body } }); continue; }
      if (!condsPass(rule.conds, rule.join, r.ev.data)) { out.push({ ...base, count: r.rows.length, status: "nothing" }); patch[rule.id] = { last: today, docs: [] }; continue; }
      await runRule(admin, rule, r.ev, trig);
      patch[rule.id] = { last: today, docs: r.rows.map((x) => x.id) };
      out.push({ ...base, count: r.rows.length, status: "sent" });
    } catch (e) {
      out.push({ ...base, count: 0, status: "error", error: e instanceof Error ? e.message : String(e) });
    }
  }
  if (!opts.dry && Object.keys(patch).length) await saveTimer(admin, patch, today);
  return out;
}
