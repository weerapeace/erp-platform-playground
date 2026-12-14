/**
 * /api/mail-tasks — 📧→📋 อีเมลเป็นงาน (หน้า /tasks/mail-rules)
 * GET  → { config, log, runs, connections, gmail_configured, task_types, users } (tasks.view)
 * POST { op } (tasks.edit · ลบงานที่ระบบสร้าง = tasks.delete)
 *   save_rule {rule}            → บันทึก (คืน prev ไว้ย้อนกลับ)
 *   undo_save {id, prev|null}   → ย้อนการบันทึก (prev = null → เอากฎใหม่ออก)
 *   trash_rule / restore_rule / purge_rule {id}   → ลงถังขยะ / กู้ / ลบถาวร (เฉพาะที่อยู่ถังขยะ)
 *   move_rule {id, dir:-1|1}    → เลื่อนลำดับ (กฎบนสุดที่ตรงชนะ)
 *   set_boxes {boxes}           → กล่องที่ให้ตรวจ
 *   run                          → ตรวจตอนนี้
 *   dry_run {rule?, days}        → ลองกับเมลย้อนหลัง (ไม่สร้างงาน)
 *   remove_task / restore_task {task_id, message_id}   → ลบ (เก็บไว้ก่อน) / กู้ งานที่ระบบสร้าง
 * ทุกการแก้ลง audit (entityType mail_task_rule / mail_task) พร้อม changes
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { gmailConfigured, listGmailConnections, normEmail } from "@/lib/gmail-api";
import { userLabelMap } from "@/lib/creative-tasks-server";
import { normalizeRule, ruleError, type MailRule, type MailTaskConfig } from "@/lib/mail-task";
import { loadMailConfig, loadMailState, runMailTasks, saveMailConfig, saveMailState } from "@/lib/mail-task-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (th: string, en: string, status = 400) => NextResponse.json({ error: th, error_en: en }, { status });

export async function GET(request: NextRequest) {
  const guard = await guardApi(request, "tasks.view");
  if (guard) return guard;
  const admin = supabaseAdmin();
  const [config, state, connections, types] = await Promise.all([
    loadMailConfig(admin), loadMailState(admin), listGmailConnections(admin),
    admin.from("erp_creative_options").select("key, label").eq("kind", "task_type").eq("is_active", true).order("sort_order"),
  ]);
  const uids = config.rules.flatMap((r) => [...r.act.assignee_ids, ...r.act.notify_ids]);
  const users = Object.fromEntries(await userLabelMap(admin, uids));
  return NextResponse.json({
    config, log: state.log.slice(0, 100), runs: state.runs,
    connections, gmail_configured: gmailConfigured(), task_types: types.data ?? [], users, error: null,
  });
}

type Actor = { id: string | null; name: string | null };
async function actorOf(request: Request): Promise<Actor> {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return { id: user?.id ?? null, name: user?.email ?? null }; }
  catch { return { id: null, name: null }; }
}

const ruleAudit = (r: MailRule | null) => r ? {
  name: r.name, name_en: r.name_en, enabled: r.enabled, boxes: r.boxes.join(", "), from_any: r.from_any.join(", "),
  words_any: r.words_any.join(", "), words_none: r.words_none.join(", "), task: r.act.task, task_type: r.act.task_type,
  assignees: r.act.assignee_ids.join(", "), due_days: r.act.due_days, priority: r.act.priority, title_tpl: r.act.title_tpl,
  notify: r.act.notify_ids.join(", "), merge_days: r.act.merge_days, deleted_at: r.deleted_at,
} : {};

export async function POST(request: NextRequest) {
  const guard = await guardApi(request, "tasks.edit");
  if (guard) return guard;
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const op = String(body.op ?? "");
  const admin = supabaseAdmin();
  const actor = await actorOf(request);
  const audit = (action: string, entityType: string, entityId: string | null, metadata: Record<string, unknown>) =>
    writeAudit(admin, {
      action, entityType, actorId: actor.id, actorName: actor.name,
      // entity_id เป็น uuid — รหัสกฎไม่ใช่ uuid จึงเก็บใน metadata.rule_id แทน
      entityId: entityId && /^[0-9a-f-]{36}$/i.test(entityId) ? entityId : null,
      metadata: { ...metadata, ...(entityType === "mail_task_rule" && entityId ? { rule_id: entityId } : {}), actor: actor.name },
    });

  const cfg = await loadMailConfig(admin);
  const save = async (next: MailTaskConfig) => {
    const err = await saveMailConfig(admin, next);
    return err ? bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't save. Try again.", 500) : null;
  };
  const find = (id: unknown) => cfg.rules.find((r) => r.id === id) ?? null;

  if (op === "save_rule" || op === "undo_save") {
    const now = new Date().toISOString();
    if (op === "undo_save" && body.prev == null) {
      const cur = find(body.id);
      if (!cur) return NextResponse.json({ ok: true, config: cfg });
      const e = await save({ ...cfg, rules: cfg.rules.filter((r) => r.id !== cur.id) });
      if (e) return e;
      await audit("delete", "mail_task_rule", cur.id, { undo: true, rule: cur.name, changes: auditDiff(ruleAudit(cur), {}) });
      return NextResponse.json({ ok: true, config: await loadMailConfig(admin) });
    }
    const rule = normalizeRule(op === "undo_save" ? body.prev : body.rule, now);
    const err = ruleError(rule);
    if (err) return bad(err.th, err.en);
    const prev = find(rule.id);
    const next: MailRule = { ...rule, owner_id: actor.id ?? prev?.owner_id ?? null, updated_at: now, deleted_at: prev?.deleted_at ?? null };
    const rules = prev ? cfg.rules.map((r) => (r.id === next.id ? next : r)) : [...cfg.rules, next];
    const e = await save({ ...cfg, rules });
    if (e) return e;
    await audit(prev ? "update" : "create", "mail_task_rule", next.id, { rule: next.name, undo: op === "undo_save" || undefined, changes: auditDiff(ruleAudit(prev), ruleAudit(next)) });
    return NextResponse.json({ ok: true, prev, rule: next, config: await loadMailConfig(admin) });
  }

  if (op === "trash_rule" || op === "restore_rule" || op === "purge_rule") {
    const cur = find(body.id);
    if (!cur) return bad("ไม่พบกฎนี้", "Rule not found", 404);
    if (op === "purge_rule" && !cur.deleted_at) return bad("ลบถาวรได้เฉพาะกฎที่อยู่ในถังขยะ", "Only rules in the trash can be deleted for good");
    const next = op === "trash_rule" ? { ...cur, deleted_at: new Date().toISOString(), enabled: false } : { ...cur, deleted_at: null };
    const rules = op === "purge_rule" ? cfg.rules.filter((r) => r.id !== cur.id) : cfg.rules.map((r) => (r.id === cur.id ? next : r));
    const e = await save({ ...cfg, rules });
    if (e) return e;
    await audit(op === "trash_rule" ? "archive" : op === "restore_rule" ? "restore" : "delete", "mail_task_rule", cur.id,
      { rule: cur.name, changes: op === "purge_rule" ? auditDiff(ruleAudit(cur), {}) : auditDiff(ruleAudit(cur), ruleAudit(next)) });
    return NextResponse.json({ ok: true, config: await loadMailConfig(admin) });
  }

  if (op === "move_rule") {
    const i = cfg.rules.findIndex((r) => r.id === body.id);
    const j = i + (Number(body.dir) < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= cfg.rules.length) return NextResponse.json({ ok: true, config: cfg });
    const rules = [...cfg.rules];
    [rules[i], rules[j]] = [rules[j], rules[i]];
    const e = await save({ ...cfg, rules });
    if (e) return e;
    await audit("update", "mail_task_rule", rules[j].id, { rule: rules[j].name, changes: [{ field: "order", old: i + 1, new: j + 1 }] });
    return NextResponse.json({ ok: true, config: await loadMailConfig(admin) });
  }

  if (op === "set_boxes") {
    const boxes = [...new Set((Array.isArray(body.boxes) ? body.boxes : []).map((b) => normEmail(String(b))).filter((b) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b)))].slice(0, 10);
    const e = await save({ ...cfg, boxes });
    if (e) return e;
    await audit("update", "mail_task_config", null, { changes: [{ field: "boxes", old: cfg.boxes.join(", "), new: boxes.join(", ") }] });
    return NextResponse.json({ ok: true, prev: cfg.boxes, config: await loadMailConfig(admin) });
  }

  if (op === "run") {
    const r = await runMailTasks(admin, { budgetMs: 40_000 });
    await audit("run", "mail_task_config", null, { manual: true, found: r.found, matched: r.matched, created: r.created, merged: r.merged, failed: r.failed.slice(0, 5) });
    return NextResponse.json({ ok: true, result: r });
  }

  if (op === "dry_run") {
    const days = Math.min(60, Math.max(1, Math.round(Number(body.days ?? 30)) || 30));
    const ruleOnly = body.rule ? normalizeRule(body.rule) : null;
    const r = await runMailTasks(admin, { budgetMs: 45_000, dryDays: days, ruleOnly });
    return NextResponse.json({ ok: true, result: r });
  }

  if (op === "remove_task" || op === "restore_task") {
    if (!(await apiCan(request, "tasks.delete"))) return bad("ไม่มีสิทธิ์ลบงาน (tasks.delete)", "No permission to delete tasks (tasks.delete)", 403);
    const taskId = String(body.task_id ?? "");
    const state = await loadMailState(admin);
    const entry = state.log.find((e) => e.task_id === taskId && e.id === body.message_id && !e.merged);
    if (!entry) return bad("ไม่พบงานนี้ในรายการเมลที่ระบบสร้าง", "This task isn't in the email list", 404);
    const active = op === "restore_task";
    const { error } = await admin.from("erp_creative_tasks").update({ is_active: active, updated_at: new Date().toISOString() }).eq("id", taskId);
    if (error) return bad("ทำไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't do that. Try again.", 500);
    entry.removed = !active;
    await saveMailState(admin, state);
    await audit(active ? "restore" : "delete", "creative_task", taskId, { task_no: entry.task_no, via: "mail_task", changes: [{ field: "is_active", old: !active, new: active }] });
    return NextResponse.json({ ok: true, log: state.log.slice(0, 100) });
  }

  return bad("คำสั่งไม่ถูกต้อง", "Unknown command");
}
