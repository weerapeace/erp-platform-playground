/**
 * บอทไลน์ Ref — ฝั่ง server (webhook + กล่องจากไลน์) · กติกาล้วนอยู่ lib/line-ref-bot.ts · คู่มือ docs/line-ref-bot.md
 *
 * webhook (app/api/china-pay/line-webhook) ส่ง event ของกลุ่มที่ตั้งไว้มาที่ handleRefBotEvents ใน after():
 *   รูป/ข้อความ → line_ref_ingest (ล็อกต่อ กลุ่ม+คนส่ง) · แท็กบอท = เช็กว่าเป็นพนักงานที่ผูกไลน์ + มีสิทธิ์สร้างงาน
 *   รอเงียบ 6 วิ แล้วชิ้นของเรายังเป็นชิ้นล่าสุด → ดึงรูปขึ้น R2 → ถามขั้น 1 (ปุ่มตอบด่วน)
 *   กดปุ่ม (postback) → ขั้นถัดไป / สร้างของ (convertRefBatch) → ตอบลิงก์ · ตอบด้วย reply เท่านั้น (ฟรี ไม่กินโควตา)
 *   ไม่มีใครตอบ = ชุดค้างสถานะ open → แท็บ "กล่องจากไลน์" ในป๊อป Workflow กดทำต่อได้ (convertRefBatch ตัวเดียวกัน)
 * 🔒 กันของปลอม: ชุดต้องมีรูปที่ดึงจากไลน์ได้จริง (id ปลอม = ดึงไม่ได้) · คนแท็กต้องเป็นสมาชิกกลุ่ม + ผูกไลน์กับบัญชี ERP
 *   · ปุ่มอ้างชุดด้วย uuid (เดาไม่ได้) + เช็กกลุ่มตรงกัน + (ค่าเริ่ม) คนกดต้องเป็นคนแท็ก
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchLineImage, isLineMessageId, lineMemberName, lineReplyMessages, putLineImage } from "@/lib/line-intake";
import { MAIN_BOT, lineBot, lineBotKeyFor, loadLineConfig, type LineConfig } from "@/lib/line-send";
import { resolveLineErpUser } from "@/lib/line-erp-user-server";
import { createCreativeTask } from "@/lib/creative-task-create-server";
import { updateCreativeTask } from "@/lib/creative-task-update-server";
import { runContentCreate } from "@/app/api/creative-content/run-create";
import { taskLink } from "@/lib/creative-tasks-server";
import { terminalStatusKeys } from "@/lib/creative-statuses-server";
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import {
  REF_BOT_FOLDER, REF_BOT_KEY, activeChoices, askDateMessage, askKindMessage, askTaskMessage, bangkokDate, fillRefText, fmtRefDate,
  mentionsBot, normalizeRefBotSettings, parseRefPostback, quickText, refTitle, resolveRefDate, stripBotMention, taskQueryParts,
  type RefBotSettings, type RefChoiceKey, type RefTextMessage,
} from "@/lib/line-ref-bot";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
const TABLE = "line_ref_batches";
const AUDIT_ENTITY = "creative_line_ref";
const str = (v: unknown) => String(v ?? "").trim();
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const REPLY_QUIET_MS = 6000;
const MAX_IMAGES = 30;

export type RefLineEvent = {
  type?: string;
  replyToken?: string;
  deliveryContext?: { isRedelivery?: boolean };
  source?: { type?: string; groupId?: string; userId?: string };
  message?: RefTextMessage & { id?: string };
  postback?: { data?: string; params?: { date?: string } };
};

// ---------------------------------------------------------------- ค่าตั้ง

let cache: { at: number; cfg: RefBotSettings } | null = null;
/** ค่าตั้งบอท (จำ 15 วิต่อเครื่อง) · อ่านไม่ได้ = ปิด */
export async function loadRefBotSettings(admin: Admin, fresh = false): Promise<RefBotSettings> {
  if (!fresh && cache && Date.now() - cache.at < 15_000) return cache.cfg;
  const { data, error } = await admin.from("china_app_settings").select("sval").eq("skey", REF_BOT_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  const cfg = normalizeRefBotSettings((data as { sval?: unknown } | null)?.sval);
  cache = { at: Date.now(), cfg };
  return cfg;
}
export const clearRefBotCache = () => { cache = null; };

/** บอทที่ตอบในกลุ่ม Ref: ที่ตั้งไว้ · ไม่ตั้ง = บอทที่ดูแลกลุ่มครีเอทีฟ */
export const refBotKeyOf = (cfg: RefBotSettings, line: LineConfig): string => cfg.bot_key || lineBotKeyFor(line, "creative");

/** event ที่บอท Ref ต้องดู: เปิดใช้ + กลุ่มที่ตั้งไว้ + ข้อความ/รูป/ปุ่ม (ไม่ใช่ข้อความที่ไลน์ส่งซ้ำ) */
export function pickRefBotEvents(cfg: RefBotSettings, events: unknown[]): RefLineEvent[] {
  if (!cfg.enabled || !cfg.groups.length) return [];
  const groups = new Set(cfg.groups.map((g) => g.id));
  return (events as RefLineEvent[]).filter((e) => {
    if (!e || e.source?.type !== "group" || !groups.has(str(e.source.groupId)) || !e.source.userId) return false;
    if (e.type === "postback") return !!parseRefPostback(e.postback?.data);
    if (e.type !== "message" || e.deliveryContext?.isRedelivery) return false;
    return (e.message?.type === "image" || e.message?.type === "text") && isLineMessageId(e.message?.id);
  });
}

// ---------------------------------------------------------------- คนแท็ก

type Caller = { ok: true; userId: string; name: string } | { ok: false; why: "not_linked" | "not_listed" | "no_perm" };

async function canUser(admin: Admin, userId: string, perm: string): Promise<boolean> {
  const r = await admin.rpc("erp_can_user", { p_user: userId, p_permission: perm });
  return !r.error && r.data === true;
}

/** คนนี้เรียกบอทได้ไหม: ผูกไลน์กับบัญชี ERP + (ถ้าตั้งรายชื่อ) อยู่ในรายชื่อ + สิทธิ์สร้างงาน */
async function checkCaller(admin: Admin, cfg: RefBotSettings, lineUserId: string): Promise<Caller> {
  const r = await resolveLineErpUser(admin, lineUserId);
  if (!r.ok) return { ok: false, why: "not_linked" };
  if (cfg.callers === "listed" && !cfg.caller_ids.includes(r.user.userId)) return { ok: false, why: "not_listed" };
  if (!(await canUser(admin, r.user.userId, "tasks.create"))) return { ok: false, why: "no_perm" };
  return { ok: true, userId: r.user.userId, name: r.user.name };
}

// ---------------------------------------------------------------- รับ event

type Candidate = { id: string; msgId: string; replyToken: string | undefined };

/** เรียกจาก webhook ใน after() (ตอบ 200 ให้ไลน์ไปก่อนแล้ว) */
export async function handleRefBotEvents(admin: Admin, token: string, botKey: string, cfg: RefBotSettings, events: RefLineEvent[]): Promise<void> {
  if (!token || !events.length) return;
  const candidates = new Map<string, Candidate>();
  for (const ev of events) {
    try {
      if (ev.type === "postback") { await handlePostback(admin, token, cfg, ev); continue; }
      const c = await handleMessage(admin, token, botKey, cfg, ev);
      if (c) candidates.set(c.id, c);
    } catch (e) { console.error("[line-ref-bot] event", e); }
  }
  if (!candidates.size) return;
  await sleep(REPLY_QUIET_MS);
  for (const c of candidates.values()) {
    try { await finishIfQuiet(admin, token, cfg, c); } catch (e) { console.error("[line-ref-bot] finish", e); }
  }
}

async function handleMessage(admin: Admin, token: string, botKey: string, cfg: RefBotSettings, ev: RefLineEvent): Promise<Candidate | null> {
  const groupId = str(ev.source?.groupId), lineUser = str(ev.source?.userId), msgId = str(ev.message?.id);
  const isImage = ev.message?.type === "image";
  const tagged = !isImage && mentionsBot(ev.message);
  let text = isImage ? null : tagged ? stripBotMention(ev.message) : str(ev.message?.text);

  if (!isImage && !tagged) {
    // กำลังรอ "งานไหน" จากคนนี้ → ข้อความที่พิมพ์ = ค้นงาน
    const waiting = await openBatchOf(admin, groupId, lineUser, "task", cfg.window_min * 2);
    if (waiting) { await answerTaskSearch(admin, token, cfg, waiting, str(text), ev.replyToken); return null; }
  }

  let erpUser: string | null = null, name: string | null = null;
  if (tagged) {
    const who = await checkCaller(admin, cfg, lineUser);
    if (!who.ok) {
      const msg = who.why === "not_linked"
        ? "ยังเรียกบอทไม่ได้ครับ — ผูกไลน์กับบัญชี ERP ก่อน (เมนูบัญชี → ผูกไลน์)"
        : who.why === "not_listed" ? "บัญชีนี้ยังไม่ได้รับสิทธิ์เรียกบอท Ref ครับ (ตั้งได้ที่ ตั้งค่า Workflow → บอทไลน์)" : "บัญชีนี้ยังไม่มีสิทธิ์สร้างงานครับ";
      await lineReplyMessages(token, ev.replyToken, [{ type: "text", text: msg }]);
      return null;
    }
    erpUser = who.userId;
    name = (await lineMemberName(token, groupId, lineUser)) || who.name;
    if (!text) text = null;
  }

  const { data, error } = await admin.rpc("line_ref_ingest", {
    p_group: groupId, p_bot: botKey, p_sender: lineUser, p_sender_name: name, p_erp_user: erpUser, p_message_id: msgId,
    p_text: text, p_image_msg_id: isImage ? msgId : null, p_tagged: tagged, p_window_seconds: cfg.window_min * 60,
  });
  if (error) throw new Error(`line_ref_ingest: ${error.message}`);
  const row = ((data ?? []) as { batch_id: string | null; batch_status: string | null; duplicate: boolean }[])[0];
  if (!row?.batch_id || row.duplicate || row.batch_status !== "open") return null;
  if (!isImage && !tagged) return null;   // ข้อความเฉย ๆ = เก็บเป็นบรีฟ ไม่ต้องตอบ
  return { id: row.batch_id, msgId, replyToken: ev.replyToken };
}

async function openBatchOf(admin: Admin, groupId: string, lineUser: string, step: string, withinMin: number): Promise<Rec | null> {
  const since = new Date(Date.now() - withinMin * 60_000).toISOString();
  const { data } = await admin.from(TABLE).select("*").eq("status", "open").eq("step", step)
    .eq("line_group_id", groupId).eq("sender_line_user_id", lineUser).gte("updated_at", since)
    .order("updated_at", { ascending: false }).limit(1);
  return ((data ?? []) as Rec[])[0] ?? null;
}

async function loadBatch(admin: Admin, id: string): Promise<Rec | null> {
  const { data } = await admin.from(TABLE).select("*").eq("id", id).maybeSingle();
  return (data as Rec | null) ?? null;
}

/** ดึงรูปที่ยังไม่ได้ดึงขึ้น R2 (รูปที่ดึงไม่ได้ = ข้าม) → คืน key ทั้งหมดของชุด */
export async function syncBatchImages(admin: Admin, token: string | null, row: Rec): Promise<string[]> {
  const keys = arr(row.image_keys);
  const done = new Set(arr(row.fetched_msg_ids));
  const todo = arr(row.image_msg_ids).filter((id) => !done.has(id) && isLineMessageId(id)).slice(0, Math.max(0, MAX_IMAGES - keys.length));
  if (!todo.length || !token) return keys;
  for (const id of todo) {
    const img = await fetchLineImage(token, id);
    done.add(id);
    if (img) keys.push(await putLineImage(REF_BOT_FOLDER, img.bytes, img.type));
  }
  await admin.from(TABLE).update({ image_keys: keys, fetched_msg_ids: [...done], updated_at: new Date().toISOString() }).eq("id", str(row.id));
  return keys;
}

async function finishIfQuiet(admin: Admin, token: string, cfg: RefBotSettings, c: Candidate): Promise<void> {
  const row = await loadBatch(admin, c.id);
  if (!row || row.status !== "open") return;
  const ids = arr(row.line_message_ids);
  if (ids[ids.length - 1] !== c.msgId) return;   // มีชิ้นใหม่ตามมา → ตัวนั้นทำแทน
  const keys = await syncBatchImages(admin, token, row);
  if (row.asked_at) return;   // ถามไปแล้ว — รูปที่ส่งตามมาแค่เข้าชุดเงียบ ๆ
  if (!keys.length) {
    if (!arr(row.image_msg_ids).length) await lineReplyMessages(token, c.replyToken, [{ type: "text", text: fillRefText(cfg.texts.wait_photos, { min: cfg.window_min }) }]);
    return;   // แท็กแล้วแต่ยังไม่มีรูป (หรือดึงรูปไม่ได้เลย = ไม่เชื่อ)
  }
  const ok = await lineReplyMessages(token, c.replyToken, [askKindMessage(cfg, c.id, keys.length, str(row.sender_name) || null)]);
  await admin.from(TABLE).update({ step: "kind", asked_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", c.id).eq("status", "open");
  if (!ok) console.warn("[line-ref-bot] ask reply failed", c.id);
}

// ---------------------------------------------------------------- กดปุ่ม

async function handlePostback(admin: Admin, token: string, cfg: RefBotSettings, ev: RefLineEvent): Promise<void> {
  const pb = parseRefPostback(ev.postback?.data);
  if (!pb) return;
  const row = await loadBatch(admin, pb.batchId);
  if (!row || str(row.line_group_id) !== str(ev.source?.groupId)) return;
  const reply = (msgs: Rec[]) => lineReplyMessages(token, ev.replyToken, msgs);
  if (row.status !== "open") {
    const link = resultLink(row);
    await reply([{ type: "text", text: row.status === "done" ? `ชุดนี้ทำไปแล้วครับ${link ? `\n👉 ${link}` : ""}` : "ชุดนี้ถูกปิดไปแล้วครับ" }]);
    return;
  }
  if (cfg.only_tagger && str(ev.source?.userId) !== str(row.sender_line_user_id)) {
    await reply([{ type: "text", text: fillRefText(cfg.texts.not_tagger, { name: str(row.sender_name) || "คนที่แท็ก" }) }]);
    return;
  }
  const actor = { id: str(row.erp_user_id) || null, name: str(row.sender_name) || null };
  const now = new Date().toISOString();

  if (pb.op === "k") {
    const choice = activeChoices(cfg).find((c) => c.key === pb.value) ?? cfg.choices.find((c) => c.key === pb.value);
    if (!choice) return;
    if (pb.value === "none") {
      await dismissRefBatch(admin, pb.batchId, actor);
      await reply([{ type: "text", text: cfg.texts.dismissed }]);
      return;
    }
    if (pb.value === "existing_task") {
      await admin.from(TABLE).update({ choice: "existing_task", step: "task", updated_at: now }).eq("id", pb.batchId);
      const tasks = actor.id ? await recentTasksOf(admin, actor.id, cfg.recent_tasks) : [];
      await reply([askTaskMessage(cfg, pb.batchId, tasks)]);
      return;
    }
    if (choice.date === "ask") {
      await admin.from(TABLE).update({ choice: pb.value, step: "date", updated_at: now }).eq("id", pb.batchId);
      await reply([askDateMessage(cfg, pb.batchId, bangkokDate())]);
      return;
    }
    await convertAndReply(admin, token, cfg, pb.batchId, { choice: pb.value, due_date: resolveRefDate(choice.date, null) }, actor, ev.replyToken);
    return;
  }
  if (pb.op === "t") {
    await convertAndReply(admin, token, cfg, pb.batchId, { choice: "existing_task", task_id: pb.value }, actor, ev.replyToken);
    return;
  }
  // op d: วัน
  const choice = str(row.choice) as RefChoiceKey;
  if (choice !== "new_task" && choice !== "content_ref") return;
  const due = pb.value === "none" ? null : resolveRefDate(pb.value, str(ev.postback?.params?.date) || null);
  if (pb.value === "pick" && !due) return;
  await convertAndReply(admin, token, cfg, pb.batchId, { choice, due_date: due }, actor, ev.replyToken);
}

async function convertAndReply(admin: Admin, token: string, cfg: RefBotSettings, id: string, opts: ConvertOpts, actor: Actor, replyToken: string | undefined) {
  const r = await convertRefBatch(admin, id, opts, actor, token, "line");
  if (!r.ok) {
    await lineReplyMessages(token, replyToken, [{ type: "text", text: `ทำไม่สำเร็จครับ: ${r.error}\nรูปยังอยู่ในกล่องจากไลน์ 👉 ${refInboxLink()}` }]);
    return;
  }
  const tpl = r.kind === "content" ? cfg.texts.done_content : r.kind === "task_ref" ? cfg.texts.done_ref : cfg.texts.done_task;
  const date = r.due_date ? `📅 ${fmtRefDate(r.due_date)}` : "";
  await lineReplyMessages(token, replyToken, [{ type: "text", text: fillRefText(tpl, { no: r.no, title: r.title, link: r.link, n: r.images, date }) }]);
}

// ---------------------------------------------------------------- งานที่มี

type TaskLite = { id: string; task_no: string | null; title: string | null };

/** งานล่าสุดของคนนี้ (มอบหมาย/สร้าง/สั่ง) ที่ยังไม่จบ */
export async function recentTasksOf(admin: Admin, userId: string, n: number): Promise<TaskLite[]> {
  const done = [...(await terminalStatusKeys(admin))];
  let q = admin.from("erp_creative_tasks").select("id, task_no, title")
    .or(`assignee_id.eq.${userId},created_by.eq.${userId},assigned_by_id.eq.${userId}`)
    .order("updated_at", { ascending: false }).limit(n);
  if (done.length) q = q.not("status", "in", `(${done.map((k) => `"${k}"`).join(",")})`);
  const { data } = await q;
  return (data ?? []) as TaskLite[];
}

/** ค้นงานจากชื่อ/เลขงาน (งานที่ยังไม่จบ ไม่เกิน 5) */
export async function searchTasks(admin: Admin, query: string, limit = 5): Promise<TaskLite[]> {
  const { no, text } = taskQueryParts(query);
  const clean = text.replace(/[%,()*]/g, " ").trim();
  if (!clean) return [];
  const done = [...(await terminalStatusKeys(admin))];
  const conds = [`title.ilike.%${clean}%`, `task_no.ilike.%${(no ?? clean).replace(/[%,()*]/g, "")}%`];
  let q = admin.from("erp_creative_tasks").select("id, task_no, title").or(conds.join(",")).order("updated_at", { ascending: false }).limit(limit);
  if (done.length) q = q.not("status", "in", `(${done.map((k) => `"${k}"`).join(",")})`);
  const { data } = await q;
  return (data ?? []) as TaskLite[];
}

async function answerTaskSearch(admin: Admin, token: string, cfg: RefBotSettings, row: Rec, query: string, replyToken: string | undefined) {
  if (!query) return;
  const found = await searchTasks(admin, query);
  const id = str(row.id);
  if (found.length === 1) {
    await convertAndReply(admin, token, cfg, id, { choice: "existing_task", task_id: found[0].id }, { id: str(row.erp_user_id) || null, name: str(row.sender_name) || null }, replyToken);
    return;
  }
  await admin.from(TABLE).update({ updated_at: new Date().toISOString() }).eq("id", id);
  if (!found.length) {
    await lineReplyMessages(token, replyToken, [quickText(fillRefText(cfg.texts.no_match, { q: query, link: refInboxLink() }), [])]);
    return;
  }
  await lineReplyMessages(token, replyToken, [askTaskMessage(cfg, id, found, `เจอ ${found.length} งาน เลือกงานไหนครับ?`)]);
}

// ---------------------------------------------------------------- สร้างของ (ไลน์ + กล่องจากไลน์ ใช้ตัวเดียวกัน)

type Actor = { id: string | null; name: string | null };
export type ConvertOpts = { choice: RefChoiceKey; task_id?: string | null; due_date?: string | null; title?: string | null; brief?: string | null };
export type ConvertResult =
  | { ok: true; kind: "task" | "content" | "task_ref"; id: string; no: string; title: string; link: string; images: number; due_date: string | null }
  | { ok: false; error: string; status: number };

export const refInboxLink = () => `${appBaseUrl()}/tasks?workflow=lineinbox`;
const contentLink = (id: string) => `${appBaseUrl()}/tasks/content-calendar?content=${id}`;
function resultLink(row: Rec): string {
  const id = str(row.result_id); if (!id) return "";
  return row.result_kind === "content" ? contentLink(id) : taskLink(id);
}

/** โทเคนบอทของชุด (ใช้ดึงรูปที่ยังไม่ได้ดึง ตอนกดจากกล่องจากไลน์) */
async function tokenForBatch(admin: Admin, row: Rec): Promise<string | null> {
  const line = await loadLineConfig(admin);
  const bot = lineBot(line, str(row.bot_key) || MAIN_BOT) ?? lineBot(line, lineBotKeyFor(line, "creative"));
  return bot?.token || null;
}

/**
 * สร้างของจากชุดรูป: เปิดงานใหม่ / แผนคอนเทนต์ / แนบเข้างานที่มี · ไม่ต้อง = dismissRefBatch
 *   จองชุดก่อน (open → done แบบอะตอม) กันกด 2 ที่พร้อมกัน · ไม่สำเร็จ = คืนเป็น open
 */
export async function convertRefBatch(admin: Admin, id: string, opts: ConvertOpts, actor: Actor, token: string | null = null, via: "line" | "web" = "web"): Promise<ConvertResult> {
  if (opts.choice === "none") return { ok: false, error: "ใช้ปุ่มทิ้งแทน", status: 400 };
  const now = new Date().toISOString();
  const { data: claimed } = await admin.from(TABLE).update({ status: "done", done_at: now, updated_at: now }).eq("id", id).eq("status", "open").select("*").maybeSingle();
  const row = claimed as Rec | null;
  if (!row) return { ok: false, error: "ชุดนี้ถูกทำไปแล้ว หรือถูกทิ้งไปแล้ว", status: 409 };
  const release = async () => { await admin.from(TABLE).update({ status: "open", done_at: null, updated_at: new Date().toISOString() }).eq("id", id); };
  try {
    const keys = await syncBatchImages(admin, token ?? (await tokenForBatch(admin, row)), row);
    if (!keys.length) { await release(); return { ok: false, error: "ชุดนี้ไม่มีรูปที่ดึงได้", status: 400 }; }
    const today = bangkokDate();
    const brief = (opts.brief ?? str(row.text_body)) || null;
    const title = str(opts.title) || refTitle(brief, str(row.sender_name) || null, today);
    const due = opts.due_date ?? null;
    const cfg = await loadRefBotSettings(admin);
    const by = { id: actor.id ?? (str(row.erp_user_id) || null), name: actor.name ?? (str(row.sender_name) || null) };
    let out: ConvertResult;

    if (opts.choice === "new_task") {
      const taskType = cfg.choices.find((c) => c.key === "new_task")?.task_type ?? null;
      const r = await createCreativeTask(admin, { title, description: brief, reference_images: keys, due_date: due, task_type: taskType }, by);
      if (!r.ok) { await release(); return r; }
      out = { ok: true, kind: "task", id: r.id, no: r.task_no, title, link: taskLink(r.id), images: keys.length, due_date: due };
    } else if (opts.choice === "content_ref") {
      const r = await runContentCreate(admin, {
        title, brief, ref_image_keys: keys, plan_state: "plan", scheduled_at: due ? `${due}T10:00:00+07:00` : null,
      }, by, { source: "line_ref_bot", batch_id: id });
      if (!r.ok) { await release(); return r; }
      out = { ok: true, kind: "content", id: r.id, no: r.content_no, title, link: contentLink(r.id), images: keys.length, due_date: due };
    } else {
      const taskId = str(opts.task_id);
      if (!taskId) { await release(); return { ok: false, error: "เลือกงานก่อน", status: 400 }; }
      const { data: task } = await admin.from("erp_creative_tasks").select("id, task_no, title, reference_images").eq("id", taskId).maybeSingle();
      const tk = task as Rec | null;
      if (!tk) { await release(); return { ok: false, error: "ไม่พบงานนี้", status: 404 }; }
      const prev = arr(tk.reference_images);
      const next = [...prev, ...keys.filter((k) => !prev.includes(k))];
      const r = await updateCreativeTask(admin, taskId, { reference_images: next }, { id: by.id, email: by.name },
        (perm) => (by.id ? canUser(admin, by.id, perm) : false));
      if (!r.ok) { await release(); return { ok: false, error: r.error, status: r.status }; }
      out = { ok: true, kind: "task_ref", id: taskId, no: str(tk.task_no), title: str(tk.title), link: taskLink(taskId), images: keys.length, due_date: null };
    }

    await admin.from(TABLE).update({
      choice: opts.choice, task_id: opts.choice === "existing_task" ? out.id : null, due_date: due,
      result_kind: out.kind, result_id: out.id, result_no: out.no, done_by: by.id, done_by_name: by.name, updated_at: new Date().toISOString(),
    }).eq("id", id);
    await writeAudit(admin, {
      action: "line_ref.convert", entityType: AUDIT_ENTITY, entityId: id, actorId: by.id, actorName: by.name,
      metadata: { via, choice: opts.choice, result_kind: out.kind, result_id: out.id, result_no: out.no, images: keys.length, due_date: due, group: str(row.line_group_id), sender: str(row.sender_name) || null },
    });
    return out;
  } catch (e) {
    await release();
    return { ok: false, error: e instanceof Error ? e.message : String(e), status: 500 };
  }
}

/** ทิ้งชุด (เก็บไว้ กู้คืนได้) */
export async function dismissRefBatch(admin: Admin, id: string, actor: Actor): Promise<boolean> {
  const now = new Date().toISOString();
  const { data } = await admin.from(TABLE).update({ status: "dismissed", dismissed_at: now, dismissed_by_name: actor.name, choice: "none", updated_at: now })
    .eq("id", id).eq("status", "open").select("id").maybeSingle();
  if (!data) return false;
  await writeAudit(admin, { action: "line_ref.dismiss", entityType: AUDIT_ENTITY, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { changes: { status: { from: "open", to: "dismissed" } } } });
  return true;
}

/** กู้ชุดที่ทิ้งกลับเข้ากล่อง */
export async function restoreRefBatch(admin: Admin, id: string, actor: Actor): Promise<boolean> {
  const { data } = await admin.from(TABLE).update({ status: "open", dismissed_at: null, dismissed_by_name: null, choice: null, updated_at: new Date().toISOString() })
    .eq("id", id).eq("status", "dismissed").select("id").maybeSingle();
  if (!data) return false;
  await writeAudit(admin, { action: "line_ref.restore", entityType: AUDIT_ENTITY, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { changes: { status: { from: "dismissed", to: "open" } } } });
  return true;
}

/** แก้บรีฟของชุดที่ค้างในกล่อง */
export async function editRefBatchBrief(admin: Admin, id: string, brief: string, actor: Actor): Promise<boolean> {
  const { data: cur } = await admin.from(TABLE).select("text_body, status").eq("id", id).maybeSingle();
  const c = cur as Rec | null;
  if (!c || c.status !== "open") return false;
  const next = brief.trim().slice(0, 4000) || null;
  await admin.from(TABLE).update({ text_body: next, updated_at: new Date().toISOString() }).eq("id", id);
  await writeAudit(admin, { action: "update", entityType: AUDIT_ENTITY, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { changes: { text_body: { from: str(c.text_body) || null, to: next } } } });
  return true;
}

export type RefInboxRow = {
  id: string; status: string; step: string; sender_name: string | null; text_body: string | null;
  image_keys: string[]; pending_images: number; group_id: string; created_at: string; last_message_at: string;
  choice: string | null; due_date: string | null; result_kind: string | null; result_id: string | null; result_no: string | null;
  done_by_name: string | null; dismissed_by_name: string | null;
};

/** รายการกล่องจากไลน์ (open = รอทำ · done/dismissed = ประวัติ 50 ล่าสุด) */
export async function listRefInbox(admin: Admin, tab: "open" | "done" | "dismissed"): Promise<RefInboxRow[]> {
  const { data, error } = await admin.from(TABLE).select("*").eq("status", tab).order("last_message_at", { ascending: false }).limit(tab === "open" ? 100 : 50);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Rec[]).map((r) => {
    const fetched = new Set(arr(r.fetched_msg_ids));
    return {
      id: str(r.id), status: str(r.status), step: str(r.step), sender_name: str(r.sender_name) || null, text_body: str(r.text_body) || null,
      image_keys: arr(r.image_keys), pending_images: arr(r.image_msg_ids).filter((x) => !fetched.has(x)).length,
      group_id: str(r.line_group_id), created_at: String(r.created_at), last_message_at: String(r.last_message_at),
      choice: str(r.choice) || null, due_date: str(r.due_date) || null, result_kind: str(r.result_kind) || null,
      result_id: str(r.result_id) || null, result_no: str(r.result_no) || null,
      done_by_name: str(r.done_by_name) || null, dismissed_by_name: str(r.dismissed_by_name) || null,
    };
  });
}
