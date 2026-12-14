/**
 * 📧→📋 อีเมลเป็นงาน (ฝั่งเซิร์ฟเวอร์) — อ่านเมลจากกล่องที่เชื่อม Gmail แล้ว → กฎที่ตั้งไว้ → สร้างงาน/แจ้งเตือน
 *   กติกา (pure) = lib/mail-task · หน้าตั้งค่า /tasks/mail-rules · API /api/mail-tasks · รอบอัตโนมัติ ต่อท้าย /api/cron/tiktok-orders (ทุก 15 นาที)
 *   ค่าตั้ง = ui_config `mail_task_config` · ประวัติ/รหัสเมลที่ดูแล้ว = ui_config `mail_task_state`
 *   งานสร้างผ่านของกลาง createCreativeTask (เลขงาน · ผู้รับผิดชอบ · แจ้งเตือน · audit ครบเหมือนกดสร้างเอง) — ผู้สร้าง = คนตั้งกฎ
 *   ⚠️ อ่านอย่างเดียว (gmail.readonly) — ไม่ติดป้าย/ไม่ลบ/ไม่ตอบเมล
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { getGmailToken, gmailGetMessageContent, gmailSearchAll, normEmail } from "@/lib/gmail-api";
import { createCreativeTask } from "@/lib/creative-task-create-server";
import { notify, taskLink } from "@/lib/creative-tasks-server";
import { terminalStatusKeys } from "@/lib/creative-statuses-server";
import {
  LOG_MAX, MAIL_CONFIG_KEY, MAIL_STATE_KEY, SEEN_MAX, boxesToCheck, dueDate, firstMatch, gmailLink, gmailQuery, htmlToText,
  mergeKey, normalizeConfig, normalizeState, platformOf, skuCandidates, taskTitle,
  type MailInput, type MailLogEntry, type MailRule, type MailTaskConfig, type MailTaskState,
} from "@/lib/mail-task";

type Admin = SupabaseClient;
export const MAIL_TASK_ACTOR = "อีเมลเป็นงาน";
const OVERLAP_SEC = 6 * 3600;
const MAX_BACK_SEC = 3 * 86400;
const FIRST_BACK_SEC = 86400;

async function readKey(admin: Admin, key: string): Promise<unknown> {
  const { data } = await admin.from("ui_config").select("value").eq("key", key).maybeSingle();
  return (data as { value?: unknown } | null)?.value ?? null;
}
async function writeKey(admin: Admin, key: string, value: unknown): Promise<string | null> {
  const { error } = await admin.from("ui_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  return error?.message ?? null;
}

export async function loadMailConfig(admin: Admin): Promise<MailTaskConfig> { return normalizeConfig(await readKey(admin, MAIL_CONFIG_KEY)); }
export async function saveMailConfig(admin: Admin, cfg: MailTaskConfig): Promise<string | null> { return writeKey(admin, MAIL_CONFIG_KEY, cfg); }
export async function loadMailState(admin: Admin): Promise<MailTaskState> { return normalizeState(await readKey(admin, MAIL_STATE_KEY)); }
export async function saveMailState(admin: Admin, s: MailTaskState): Promise<string | null> {
  return writeKey(admin, MAIL_STATE_KEY, { seen: s.seen.slice(-SEEN_MAX), log: s.log.slice(0, LOG_MAX), runs: s.runs });
}

/** รหัสในเมลที่เป็น SKU / Parent จริงใน ERP */
export async function findSkus(admin: Admin, text: string): Promise<{ codes: string[]; skuIds: string[]; parentIds: string[] }> {
  const cand = skuCandidates(text);
  if (!cand.length) return { codes: [], skuIds: [], parentIds: [] };
  const [s, p] = await Promise.all([
    admin.from("skus_v2").select("id, code").in("code", cand).eq("is_active", true),
    admin.from("parent_skus_v2").select("id, code").in("code", cand).eq("is_active", true),
  ]);
  const skus = (s.data ?? []) as { id: string; code: string }[];
  const parents = ((p.data ?? []) as { id: string; code: string }[]).filter((x) => !skus.some((k) => k.code.startsWith(`${x.code}-`)));
  return { codes: [...skus.map((x) => x.code), ...parents.map((x) => x.code)].slice(0, 10), skuIds: skus.map((x) => x.id).slice(0, 10), parentIds: parents.map((x) => x.id).slice(0, 10) };
}

const sinceFor = (lastOk: string | null | undefined, nowSec: number) => {
  const t = lastOk ? Date.parse(lastOk) : NaN;
  if (!Number.isFinite(t)) return nowSec - FIRST_BACK_SEC;
  return Math.max(nowSec - MAX_BACK_SEC, Math.floor(t / 1000) - OVERLAP_SEC);
};

export type DryHit = { box: string; id: string; at: string | null; from: string; subject: string; rule_id: string; rule_name: string; skus: string[]; link: string };
export type MailRunResult = { ok: boolean; boxes: number; found: number; matched: number; created: number; merged: number; failed: string[]; hits?: DryHit[] };

/** ทำงานจากเมล 1 ฉบับที่ตรงกฎแล้ว (สร้างงานใหม่ / เพิ่มโน้ตในงานเดิม / แจ้งเตือน) */
async function actOn(admin: Admin, rule: MailRule, m: MailInput, box: string, state: MailTaskState, terminal: Set<string>): Promise<MailLogEntry> {
  const sku = await findSkus(admin, `${m.subject}\n${m.text}`);
  const key = mergeKey(rule.id, sku.codes, m.subject);
  const link = gmailLink(box, m.id);
  const entry: MailLogEntry = { id: m.id, box, at: m.date ?? new Date().toISOString(), from: m.from.slice(0, 160), subject: m.subject.slice(0, 200), rule_id: rule.id, rule_name: rule.name, key, skus: sku.codes };
  const snippet = m.text.replace(/\n{2,}/g, "\n").slice(0, 1500);
  const owner = rule.owner_id;

  // ข้อเสนอ 3: เรื่องเดิมภายใน N วัน + งานเดิมยังเปิดอยู่ → เพิ่มโน้ต ไม่สร้างงานซ้ำ
  if (rule.act.task && rule.act.merge_days > 0) {
    const cutoff = Date.now() - rule.act.merge_days * 86400_000;
    const prev = state.log.find((e) => e.key === key && e.task_id && !e.removed && !e.error && Date.parse(e.at) >= cutoff);
    if (prev?.task_id) {
      const { data: t } = await admin.from("erp_creative_tasks").select("id, task_no, status, is_active").eq("id", prev.task_id).maybeSingle();
      const task = t as { id: string; task_no: string; status: string; is_active: boolean } | null;
      if (task?.is_active && !terminal.has(task.status)) {
        const body = `📧 เมลแจ้งซ้ำเรื่องเดิม (${platformOf(m.from)})\nหัวเรื่อง: ${m.subject}\nเปิดเมล: ${link}`;
        const { error } = await admin.from("erp_creative_comments").insert({ task_id: task.id, author_id: owner, author_name: MAIL_TASK_ACTOR, body, mentions: [] });
        if (!error) return { ...entry, task_id: task.id, task_no: task.task_no, merged: true };
      }
    }
  }

  let taskId: string | null = null, taskNo: string | null = null;
  const title = taskTitle(rule.act.title_tpl, { platform: platformOf(m.from), subject: m.subject || "(ไม่มีหัวเรื่อง)", sku: sku.codes[0] ?? "" });
  if (rule.act.task) {
    const description = [
      `📧 สร้างอัตโนมัติจากอีเมล (กฎ "${rule.name}")`,
      `จาก: ${m.from}`, `กล่อง: ${box}`, `หัวเรื่อง: ${m.subject}`,
      sku.codes.length ? `SKU ที่เจอในเมล: ${sku.codes.join(", ")}` : "",
      `เปิดเมลต้นฉบับ: ${link}`, "", snippet,
    ].filter((x) => x !== "").join("\n");
    const r = await createCreativeTask(admin, {
      title, description, task_type: rule.act.task_type || "other", priority: rule.act.priority,
      assignee_ids: rule.act.assignee_ids, due_date: dueDate(m.date, rule.act.due_days),
      sku_ids: sku.skuIds, parent_sku_ids: sku.parentIds,
    }, { id: owner, name: MAIL_TASK_ACTOR });
    if (!r.ok) return { ...entry, error: r.error.slice(0, 200) };
    taskId = r.id; taskNo = r.task_no;
  }
  for (const uid of rule.act.notify_ids) {
    await notify(admin, {
      userId: uid, eventType: "mail_task", title: `📧 ${title}`,
      body: taskNo ? `สร้างงาน ${taskNo} จากอีเมล` : `อีเมลตรงกฎ "${rule.name}"`,
      linkUrl: taskId ? taskLink(taskId) : link, entityId: taskId, priority: rule.act.priority === "urgent" || rule.act.priority === "high" ? "high" : "normal",
    });
  }
  await writeAudit(admin, {
    action: "create", entityType: "mail_task", entityId: taskId, actorId: owner, actorName: MAIL_TASK_ACTOR,
    metadata: { rule_id: rule.id, rule: rule.name, mailbox: box, message_id: m.id, subject: m.subject.slice(0, 200), task_no: taskNo, skus: sku.codes },
  });
  return { ...entry, task_id: taskId, task_no: taskNo };
}

/**
 * ตรวจทุกกล่อง · dryDays = ลองกับเมลย้อนหลัง N วัน (ไม่สร้างงาน ไม่จดว่าดูแล้ว) · ruleOnly = ลองเฉพาะกฎนี้ (เปิดชั่วคราวในรอบลอง)
 */
export async function runMailTasks(admin: Admin, opts: { budgetMs: number; dryDays?: number; ruleOnly?: MailRule | null }): Promise<MailRunResult> {
  const started = Date.now();
  const cfg = await loadMailConfig(admin);
  const dry = !!opts.dryDays;
  const rules = opts.ruleOnly ? [{ ...opts.ruleOnly, enabled: true, deleted_at: null }] : cfg.rules;
  const live = rules.filter((r) => r.enabled && !r.deleted_at);
  const boxes = opts.ruleOnly ? (opts.ruleOnly.boxes.length ? opts.ruleOnly.boxes : cfg.boxes) : boxesToCheck(cfg);
  const out: MailRunResult = { ok: true, boxes: boxes.length, found: 0, matched: 0, created: 0, merged: 0, failed: [], ...(dry ? { hits: [] } : {}) };
  if (!live.length || !boxes.length) return out;

  const state = await loadMailState(admin);
  const seen = new Set(state.seen);
  const terminal = dry ? new Set<string>() : await terminalStatusKeys(admin).catch(() => new Set<string>());
  const nowSec = Math.floor(Date.now() / 1000);

  for (let i = 0; i < boxes.length; i++) {
    const box = normEmail(boxes[i]);
    const left = opts.budgetMs - (Date.now() - started);
    if (left < 3_000) break;
    const boxBudget = left / (boxes.length - i);
    const boxStart = Date.now();
    const prevRun = state.runs[box];
    const fail = (error: string) => {
      out.failed.push(`${box}: ${error}`);
      if (!dry) state.runs[box] = { at: new Date().toISOString(), ok: false, error: error.slice(0, 300), last_ok_at: prevRun?.last_ok_at ?? null, found: 0, matched: 0 };
    };
    const tok = await getGmailToken(admin, box);
    if ("error" in tok) { fail(tok.message); continue; }
    const since = dry ? nowSec - (opts.dryDays as number) * 86400 : sinceFor(prevRun?.last_ok_at, nowSec);
    const search = await gmailSearchAll(tok.token, gmailQuery(live, since), dry ? 150 : 100);
    if (search.error) { fail(`ค้นเมลไม่สำเร็จ: ${search.error}`); continue; }
    const todo = search.ids.filter((id) => dry || !seen.has(`${box}:${id}`)).reverse();
    let found = 0, matched = 0, complete = true;
    for (const id of todo) {
      if (Date.now() - boxStart > boxBudget) { complete = false; break; }
      const c = await gmailGetMessageContent(tok.token, id);
      if (!c) continue;   // อ่านไม่ได้ → ไม่จดว่าดูแล้ว รอบหน้าลองใหม่
      found++;
      const m: MailInput = { id, from: c.from, subject: c.subject, date: c.date, text: c.text || htmlToText(c.html) };
      const rule = firstMatch(live, m, box);
      if (!dry) { seen.add(`${box}:${id}`); state.seen.push(`${box}:${id}`); }
      if (!rule) continue;
      matched++;
      if (dry) {
        const sku = await findSkus(admin, `${m.subject}\n${m.text}`);
        out.hits!.push({ box, id, at: m.date, from: m.from.slice(0, 160), subject: m.subject.slice(0, 200), rule_id: rule.id, rule_name: rule.name, skus: sku.codes, link: gmailLink(box, id) });
        continue;
      }
      const e = await actOn(admin, rule, m, box, state, terminal);
      state.log.unshift(e);
      if (e.merged) out.merged++; else if (e.task_id) out.created++;
      if (e.error) out.failed.push(`${box}: ${e.error}`);
      await saveMailState(admin, state);   // จดทันที กันสร้างงานซ้ำถ้ารอบนี้หลุดกลางทาง
    }
    out.found += found; out.matched += matched;
    if (!dry) {
      const at = new Date().toISOString();
      // ทำไม่หมดในรอบนี้ = ยังไม่ขยับเวลา "สำเร็จล่าสุด" (รอบหน้าค้นช่วงเดิม ฉบับที่ดูแล้วข้ามเอง)
      state.runs[box] = { at, ok: true, last_ok_at: complete && !search.more ? at : prevRun?.last_ok_at ?? null, found, matched };
    }
  }
  if (!dry) await saveMailState(admin, state);
  out.ok = out.failed.length === 0;
  return out;
}
