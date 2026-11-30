/**
 * ⚠️ เรื่องจากไลน์ → กล่องร่างในแท็บปัญหา (/order-ops/returns?tab=problems) — server เท่านั้น
 * เจ้าของเลือก 2026-11-30: "ทำเหมือนงาน design" แบบ A (ลิ้นชัก "จากไลน์") + ข้อเสนอ 1-5
 *
 * เส้นทาง: คนส่งต่อแชทลูกค้า (ข้อความ + รูป) เข้ากลุ่มไลน์ "แจ้งปัญหาออเดอร์" (slot problem_intake)
 *   → webhook กลาง (/api/china-pay/line-webhook) → รูปเก็บ R2 (problem-inbox/…) → ของคนเดิมภายใน 5 นาที = ร่างเดียว
 *   → จบชุด (เงียบ 6 วิ): แยกเลขออเดอร์/พัสดุ/เบอร์ + เดาประเภทด้วย parsePastedProblem (ไม่ใช้ AI · ข้อเสนอ 2) → จับคู่ออเดอร์
 *   → คุยเล่นล้วน = ย้ายไป "ไม่ใช่เรื่อง" เอง (ข้อเสนอ 5) · ไม่งั้นบอทตอบ 1 ครั้งต่อชุด (reply ฟรี · ข้อเสนอ 1)
 *   → ทีมกด "เปิดเรื่อง" = ฟอร์มเรื่องปัญหาเดิม กรอกให้แล้ว → บันทึก = after_sales_cases kind problem (POST /api/order-ops/problems + line_inbox_id)
 * ป้ายอาจซ้ำ (ข้อเสนอ 3) · รวมกับเรื่อง… (ข้อเสนอ 4: ร่างอื่น / เรื่องที่มีอยู่)
 * แบบเดียวกับ lib/design-line-inbox (กล่องงานออกแบบ) · ของกลางที่ใช้: lib/line-intake · decideDesignReply · lib/order-problems
 * ไม่ push แจ้งเตือน (ประหยัดโควตา) · ไม่แตะสต็อก ไม่ส่งอะไรขึ้นร้าน
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { appBaseUrl } from "@/lib/app-url";
import { writeAudit } from "@/lib/audit";
import { fetchLineImage, isLineMessageId, lineMemberName, lineReply, lineReplyMessages, putLineImage, sha256Hex, type LineEvent } from "@/lib/line-intake";
import { erpUrl } from "@/lib/voice-line";
import { decideDesignReply } from "@/lib/design-line-inbox-shared";
import {
  cleanProblemBotSettings, DEFAULT_PROBLEM_BOT, isProblemChitChat, isProblemOpen, parsePastedProblem, parseProblemSkuAnswer, problemBotReplyText,
  problemStatusLabel, problemTypeLabel, shouldAskProblemSku, splitNewProblemKeyword, type ProblemBotSettings,
} from "@/lib/order-problems";
import { findOrderByCodes } from "@/lib/order-problems-server";
import { lookupByOrderId } from "@/lib/order-returns-server";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
type LineCfg = { token?: string; groups?: Record<string, string> } & Rec;
type Actor = { id: string | null; name: string | null };

export const PROBLEM_INTAKE_SLOT = "problem_intake";
export const PROBLEM_INBOX_TABLE = "order_problem_line_inbox";
export const PROBLEM_INBOX_WINDOW_SECONDS = 300;
export const PROBLEM_IMAGE_FOLDER = "problem-inbox";
const REPLY_QUIET_MS = 6000;
const SYSTEM = "ระบบ";
const str = (v: unknown) => String(v ?? "").trim();
const arr = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const problemInboxLink = () => `${appBaseUrl()}/order-ops/returns?tab=problems&inbox=1`;
/** ปุ่ม "เปิดเรื่องเลย" บนการ์ดบอท → เปิดฟอร์มของร่างนี้ทันที (ข้อเสนอ 7) */
const openDraftHref = (id: string) => `/order-ops/returns?tab=problems&inbox=${encodeURIComponent(id)}`;
const SKU_POSTBACK = "pp=sku";
const SKU_ANSWER_WINDOW_MS = 15 * 60000;   // พิมพ์ "สินค้า: …" ตามมาภายใน 15 นาทีหลังบอทถาม = ผูกเรื่องที่ถาม

// ---------------------------------------------------------------- ตั้งค่าบอท (china_app_settings "problem_line_bot")

export const PROBLEM_BOT_SKEY = "problem_line_bot";
export type ProblemBotHistory = { at: string; by: string | null; settings: ProblemBotSettings };

export async function loadProblemBot(admin: Admin): Promise<{ current: ProblemBotSettings; history: ProblemBotHistory[]; saved: boolean }> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", PROBLEM_BOT_SKEY).maybeSingle();
  const v = ((data as Rec | null)?.sval ?? null) as { current?: unknown; history?: unknown } | null;
  const history = (Array.isArray(v?.history) ? (v?.history as unknown[]) : []).slice(0, 10).map((h) => {
    const o = (h ?? {}) as Rec;
    return { at: str(o.at), by: str(o.by) || null, settings: cleanProblemBotSettings(o.settings) };
  }).filter((h) => h.at);
  return { current: v?.current ? cleanProblemBotSettings(v.current) : { ...DEFAULT_PROBLEM_BOT }, history, saved: !!v?.current };
}

/** บันทึกค่าตั้ง · ค่าเดิมเก็บเข้าประวัติ (ย้อนได้ 10 รุ่น — ข้อเสนอ 1) */
export async function saveProblemBot(admin: Admin, next: unknown, actor: Actor): Promise<{ before: ProblemBotSettings; current: ProblemBotSettings }> {
  const cur = await loadProblemBot(admin);
  const current = cleanProblemBotSettings(next);
  const history = cur.saved ? [{ at: new Date().toISOString(), by: actor.name, settings: cur.current }, ...cur.history].slice(0, 10) : cur.history;
  const sval = { current, history };
  const { data: ex } = await admin.from("china_app_settings").select("id").eq("skey", PROBLEM_BOT_SKEY).maybeSingle();
  const now = new Date().toISOString();
  const { error } = ex
    ? await admin.from("china_app_settings").update({ sval, updated_at: now }).eq("skey", PROBLEM_BOT_SKEY)
    : await admin.from("china_app_settings").insert({ skey: PROBLEM_BOT_SKEY, sval, updated_at: now });
  if (error) throw new Error(error.message);
  const changes = (Object.keys(current) as (keyof ProblemBotSettings)[]).filter((k) => current[k] !== cur.current[k])
    .map((k) => ({ field: k, old: cur.current[k], new: current[k], label: BOT_FIELD_LABEL[k] }));
  await writeAudit(admin, { action: "update", entityType: "problem_line_bot", entityId: PROBLEM_BOT_SKEY, actorId: actor.id, actorName: actor.name, metadata: { changes } });
  return { before: cur.current, current };
}
const BOT_FIELD_LABEL: Record<keyof ProblemBotSettings, string> = {
  enabled: "บอทตอบในกลุ่ม", first_only: "ตอบแค่ครั้งแรก", window_min: "รวมเรื่องภายใน (นาที)", ask_sku: "ถามรหัสสินค้า (สินค้าชำรุด)",
  tpl_first: "ข้อความครั้งแรก", tpl_update: "ข้อความตอนส่งเพิ่ม",
};

async function loadRaw(admin: Admin, id: string): Promise<Rec | null> {
  const { data } = await admin.from(PROBLEM_INBOX_TABLE).select("*").eq("id", id).maybeSingle();
  return (data as Rec | null) ?? null;
}

// ---------------------------------------------------------------- LINE

/** ข้อความ/รูปในกลุ่มแจ้งปัญหาเท่านั้น */
export function pickProblemEvents(cfg: LineCfg, events: LineEvent[]): LineEvent[] {
  const gid = str(cfg.groups?.[PROBLEM_INTAKE_SLOT]);
  if (!gid || !str(cfg.token)) return [];
  return events.filter((e) => e.source?.groupId === gid && (
    (e.type === "postback" && postbackData(e).startsWith(SKU_POSTBACK)) ||
    (e.type === "message" && isLineMessageId(e.message?.id) &&
      (e.message?.type === "image" || (e.message?.type === "text" && !!str(e.message?.text))))));
}

type Candidate = { id: string; msgId: string; replyToken: string | undefined };
const postbackData = (e: LineEvent) => str((e as LineEvent & { postback?: { data?: string } }).postback?.data);

/** รับจาก webhook (ใน after() — ตอบ 200 ให้ไลน์ไปแล้ว) */
export async function handleProblemEvents(admin: Admin, cfg: LineCfg, events: LineEvent[]): Promise<void> {
  const token = str(cfg.token);
  const names = new Map<string, string | null>();
  const candidates = new Map<string, Candidate>();
  const bot = (await loadProblemBot(admin)).current;
  for (const ev of events) {
    try {
      if (ev.type === "postback") { await onSkuPostback(admin, token, ev); continue; }
      const c = await ingestOne(admin, token, ev, names, bot); if (c) candidates.set(c.id, c);
    }
    catch (e) { console.error("[problem-line] event", e); }
  }
  if (!candidates.size) return;
  await sleep(REPLY_QUIET_MS);
  for (const c of candidates.values()) {
    try { await finishBatch(admin, token, c, bot); } catch (e) { console.error("[problem-line] finish", e); }
  }
}

async function ingestOne(admin: Admin, token: string, ev: LineEvent, names: Map<string, string | null>, bot: ProblemBotSettings): Promise<Candidate | null> {
  const msgId = str(ev.message?.id);
  const groupId = str(ev.source?.groupId);
  const userId = str(ev.source?.userId) || null;
  const isText = ev.message?.type === "text";
  const kw = splitNewProblemKeyword(isText ? str(ev.message?.text) : "");

  const { data: seen } = await admin.from(PROBLEM_INBOX_TABLE).select("id").filter("line_message_ids", "cs", JSON.stringify([msgId])).limit(1);
  if ((seen ?? []).length > 0) return null;   // ไลน์ส่งซ้ำ

  let key: string | null = null, hash: string | null = null;
  if (!isText) {
    const img = await fetchLineImage(token, msgId);
    if (!img) return null;   // ดึงไม่ได้ = ปลอม/หมดอายุ
    key = await putLineImage(PROBLEM_IMAGE_FOLDER, img.bytes, img.type);
    hash = await sha256Hex(img.bytes);
  }
  const nameKey = userId ?? "";
  if (!names.has(nameKey)) names.set(nameKey, await lineMemberName(token, groupId, userId ?? undefined));
  const senderName = names.get(nameKey) ?? null;
  if (isText && !senderName) return null;   // ข้อความต้องมาจากสมาชิกกลุ่มจริง

  // ตอบรหัสสินค้าที่บอทถาม ("สินค้า: JN-101") — ใครพิมพ์ก็ได้ ผูกกับเรื่องล่าสุดในกลุ่มที่บอทถามไว้ ไม่เปิดร่างใหม่
  const skuAns = isText && !kw.forceNew ? parseProblemSkuAnswer(kw.text) : null;
  if (skuAns) {
    const since = new Date(Date.now() - SKU_ANSWER_WINDOW_MS).toISOString();
    const { data: asked } = await admin.from(PROBLEM_INBOX_TABLE).select("id").eq("line_group_id", groupId).eq("status", "pending")
      .is("sku_code", null).gte("sku_asked_at", since).order("sku_asked_at", { ascending: false }).limit(1);
    const target = ((asked ?? []) as Rec[])[0];
    if (target) {
      const r = await setProblemInboxSku(admin, String(target.id), skuAns, { id: null, name: senderName });
      await lineReply(token, ev.replyToken, skuReplyText(r));
      if (r.ok) await admin.from(PROBLEM_INBOX_TABLE).update({ line_message_ids: [...arr(r.row?.line_message_ids), msgId] }).eq("id", String(target.id));
      return null;
    }
  }

  const { data, error } = await admin.rpc("problem_line_inbox_ingest", {
    p_group: groupId, p_sender: userId, p_sender_name: senderName, p_message_id: msgId,
    p_text: kw.text.slice(0, 4000) || null, p_image_key: key, p_image_hash: hash,
    p_window_seconds: bot.window_min * 60, p_force_new: kw.forceNew,
  });
  if (error) { console.error("[problem-line] ingest", error.message); return null; }
  const r = ((data ?? []) as Rec[])[0];
  if (!r || r.duplicate) return null;
  return { id: String(r.inbox_id), msgId, replyToken: ev.replyToken };
}

/** แยกเลข + จับคู่ออเดอร์ แล้วเก็บลงร่าง (ใช้ตอนจบชุด / รวมร่าง) */
export async function parseDraft(admin: Admin, id: string): Promise<Rec | null> {
  const row = await loadRaw(admin, id);
  if (!row) return null;
  const p = parsePastedProblem(str(row.text_body));
  let orderId: string | null = str(row.order_id) || null, orderNo: string | null = str(row.order_no) || null;
  if (p.codes.length) {
    const { hit } = await findOrderByCodes(admin, p.codes).catch(() => ({ hit: null }));
    if (hit?.order) { orderId = hit.order.id; orderNo = hit.order.order_no || null; }
  }
  // บรรทัด "สินค้า: รหัส" ในชุดเดียวกัน → ผูกสินค้าให้ (ยังไม่เคยผูก · ต้องเป็นรหัสที่มีในระบบ)
  let skuPatch: Rec = {};
  if (!str(row.sku_code)) {
    const ans = str(row.text_body).split("\n").map((l) => parseProblemSkuAnswer(l)).find(Boolean);
    if (ans) {
      const { data: sk } = await admin.from("skus_v2").select("id, code, name_th").ilike("code", ans.replace(/[%_\\]/g, "")).limit(1).maybeSingle();
      const s = sk as Rec | null;
      if (s) skuPatch = { sku_id: s.id, sku_code: str(s.code), sku_name: str(s.name_th) || null };
    }
  }
  const { data } = await admin.from(PROBLEM_INBOX_TABLE).update({
    parsed: { orders: p.orders, trackings: p.trackings, phones: p.phones, type: p.type, codes: p.codes.length },
    order_id: orderId, order_no: orderNo, ...skuPatch, updated_at: new Date().toISOString(),
  }).eq("id", id).select("*").maybeSingle();
  return (data as Rec | null) ?? row;
}

async function finishBatch(admin: Admin, token: string, c: Candidate, bot: ProblemBotSettings): Promise<void> {
  let row = await loadRaw(admin, c.id);
  if (!row) return;
  const sysRejected = row.status === "rejected" && row.rejected_by === SYSTEM;
  if (row.status !== "pending" && !sysRejected) return;   // ทีมจัดการไปแล้ว
  const ids = arr(row.line_message_ids);
  if (ids[ids.length - 1] !== c.msgId) return;   // มีชิ้นใหม่ตามมา → ตัวนั้นทำแทน

  row = (await parseDraft(admin, c.id)) ?? row;
  const n = arr(row.image_keys).length;
  const hasText = !!str(row.text_body);
  const now = new Date().toISOString();
  if (isProblemChitChat(str(row.text_body), n)) {
    if (row.status === "pending") {   // ข้อเสนอ 5: คุยเล่น → ย้ายเอง บอทเงียบ
      await admin.from(PROBLEM_INBOX_TABLE).update({ status: "rejected", rejected_by: SYSTEM, rejected_at: now, reject_reason: "ข้อความคุยเล่น (ไม่มีรูป/เลขออเดอร์/คำบอกปัญหา)", updated_at: now }).eq("id", c.id).eq("status", "pending");
      await writeAudit(admin, { action: "reject", entityType: PROBLEM_INBOX_TABLE, entityId: c.id, actorId: null, actorName: SYSTEM, metadata: { auto: true, reason: "chit_chat" } });
    }
    return;
  }
  if (sysRejected) {   // ระบบเคยย้าย แล้วมีรูป/เลขตามมา → คืนเข้ากล่อง ตอบเหมือนเรื่องใหม่
    await admin.from(PROBLEM_INBOX_TABLE).update({ status: "pending", rejected_by: null, rejected_at: null, reject_reason: null, replied_at: null, replied_images: null, updated_at: now }).eq("id", c.id).eq("status", "rejected");
    row = { ...row, status: "pending", replied_at: null, replied_images: null };
  }
  const d = decideDesignReply({
    replied_at: str(row.replied_at) || null, replied_images: row.replied_images == null ? null : Number(row.replied_images),
    replied_text: row.replied_text === true, image_count: n, has_text: hasText,
  });
  if (!d.reply) return;
  // ออเดอร์ที่จับคู่ได้ → ชื่อร้าน + รายการสินค้า (ปุ่มลัดเลือกสินค้า) · ของเดิม lookupByOrderId (อ่านอย่างเดียว)
  const hit = row.order_id ? await lookupByOrderId(admin, String(row.order_id)).catch(() => null) : null;
  const platform = hit?.order?.platform ?? null;
  const parsed = (row.parsed ?? {}) as { type?: string | null; codes?: number };
  const type = parsed.type ?? null;
  const sku = str(row.sku_code) || null;
  const text = problemBotReplyText(bot, {
    first: d.first, added: d.added, images: n, order_no: str(row.order_no) || null, platform, type,
    codes: Number(parsed.codes) || 0, sku, sender: str(row.sender_name) || null, minutes: bot.window_min,
  });
  const stamp: Rec = { replied_at: new Date().toISOString(), replied_images: n, replied_text: hasText };
  if (text) {
    const ask = shouldAskProblemSku(bot, type, sku);
    const codes = (hit?.lines ?? []).map((l) => l.sku_code).filter(Boolean) as string[];
    const ok = await lineReplyMessages(token, c.replyToken, [problemBotCard(text, c.id, ask ? skuQuickReply(c.id, codes) : null)]);
    if (!ok) await lineReply(token, c.replyToken, text);   // การ์ดไม่ผ่าน → ข้อความธรรมดาแทน
    if (ask) stamp.sku_asked_at = new Date().toISOString();
  }
  await admin.from(PROBLEM_INBOX_TABLE).update(stamp).eq("id", c.id);
}

/** การ์ดตอบในกลุ่ม: ข้อความตามแม่แบบ + ปุ่ม "เปิดเรื่องเลย" / "ดูทั้งหมด" (reply = ฟรี · ข้อเสนอ 7) */
function problemBotCard(text: string, inboxId: string, quick: Rec | null): Rec {
  const base = appBaseUrl();
  const [title, ...rest] = text.split("\n");
  const body: Rec[] = [{ type: "text", text: title.trim() || "รับเรื่องแล้ว", weight: "bold", size: "md", wrap: true }];
  for (const l of rest) if (l.trim()) body.push({ type: "text", text: l.trim().slice(0, 300), size: "sm", color: "#444444", wrap: true });
  return {
    type: "flex", altText: text.replace(/\s+/g, " ").slice(0, 300),
    contents: {
      type: "bubble",
      body: { type: "box", layout: "vertical", spacing: "sm", contents: body },
      footer: { type: "box", layout: "horizontal", spacing: "sm", contents: [
        { type: "button", style: "primary", height: "sm", action: { type: "uri", label: "เปิดเรื่องเลย", uri: erpUrl(base, openDraftHref(inboxId)) } },
        { type: "button", style: "link", height: "sm", action: { type: "uri", label: "ดูทั้งหมด", uri: erpUrl(base, "/order-ops/returns?tab=problems&inbox=1") } },
      ] },
    },
    ...(quick ? { quickReply: quick } : {}),
  };
}

/** ปุ่มลัดเลือกสินค้าในออเดอร์ (เห็นในไลน์มือถือ) → postback "pp=sku&i=<ร่าง>&c=<รหัส>" ไม่ขึ้นข้อความแปลกในกลุ่ม */
function skuQuickReply(inboxId: string, codes: string[]): Rec | null {
  const list = [...new Set(codes)].slice(0, 12);
  if (!list.length) return null;
  return { items: list.map((code) => ({ type: "action", action: { type: "postback", label: code.slice(0, 20), data: `${SKU_POSTBACK}&i=${inboxId}&c=${encodeURIComponent(code)}`.slice(0, 300), displayText: `สินค้า: ${code}` } })) };
}

type SkuSet = { ok: true; code: string; name: string | null; row: Rec | null } | { ok: false; error: string };
const skuReplyText = (r: SkuSet) => (r.ok ? `✅ บันทึกสินค้า ${r.code}${r.name ? ` (${r.name})` : ""} กับเรื่องนี้แล้ว` : r.error);

async function onSkuPostback(admin: Admin, token: string, ev: LineEvent): Promise<void> {
  const q = new URLSearchParams(postbackData(ev));
  const id = str(q.get("i")); const code = str(q.get("c"));
  if (!/^[0-9a-f-]{36}$/i.test(id) || !code) return;
  const name = await lineMemberName(token, str(ev.source?.groupId), str(ev.source?.userId) || undefined);
  if (!name) return;   // ต้องเป็นสมาชิกกลุ่มจริง
  await lineReply(token, ev.replyToken, skuReplyText(await setProblemInboxSku(admin, id, code, { id: null, name })));
}

/** ผูกรหัสสินค้ากับร่าง (ข้อเสนอ 8) — ต้องเป็นรหัสที่มีในระบบ · เฉพาะร่างที่ยังรอเปิดเรื่อง · แก้ทีหลังได้ในฟอร์ม */
export async function setProblemInboxSku(admin: Admin, id: string, code: string, actor: Actor): Promise<SkuSet> {
  const clean = code.trim().slice(0, 80);
  const { data: sk } = await admin.from("skus_v2").select("id, code, name_th").ilike("code", clean.replace(/[%_\\]/g, "")).limit(1).maybeSingle();
  const sku = sk as Rec | null;
  if (!sku) return { ok: false, error: `ไม่พบรหัสสินค้า "${clean}" — เช็กรหัสอีกครั้ง` };
  const cur = await loadRaw(admin, id);
  if (!cur || cur.status !== "pending") return { ok: false, error: "เรื่องนี้เปิดไปแล้ว — ใส่สินค้าในฟอร์มเรื่องแทน" };
  const { data } = await admin.from(PROBLEM_INBOX_TABLE).update({ sku_id: sku.id, sku_code: str(sku.code), sku_name: str(sku.name_th) || null, updated_at: new Date().toISOString() })
    .eq("id", id).eq("status", "pending").select("*").maybeSingle();
  if (!data) return { ok: false, error: "บันทึกสินค้าไม่สำเร็จ" };
  await writeAudit(admin, { action: "set_sku", entityType: PROBLEM_INBOX_TABLE, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { changes: [{ field: "sku_code", old: cur.sku_code ?? null, new: str(sku.code), label: "สินค้า" }] } });
  return { ok: true, code: str(sku.code), name: str(sku.name_th) || null, row: data as Rec };
}

// ---------------------------------------------------------------- รายการในกล่อง

export type ProblemInboxTab = "pending" | "rejected" | "converted";
export type ProblemInboxDup = { label: string; case_id: string | null; inbox_id: string | null };
export type ProblemInboxItem = {
  id: string; status: string; text: string | null; image_keys: string[]; sender_name: string | null;
  created_at: string; last_message_at: string;
  order_id: string | null; order_no: string | null; parsed: { orders?: string[]; trackings?: string[]; phones?: string[]; type?: string | null; codes?: number } | null;
  problem_case_id: string | null; converted_by_name: string | null; converted_at: string | null;
  rejected_by: string | null; reject_reason: string | null; dups: ProblemInboxDup[];
  sku_id: string | null; sku_code: string | null; sku_name: string | null;
};

const toItem = (r: Rec): ProblemInboxItem => ({
  id: String(r.id), status: String(r.status), text: str(r.text_body) || null, image_keys: arr(r.image_keys), sender_name: str(r.sender_name) || null,
  created_at: String(r.created_at), last_message_at: String(r.last_message_at),
  order_id: str(r.order_id) || null, order_no: str(r.order_no) || null, parsed: (r.parsed as ProblemInboxItem["parsed"]) ?? null,
  problem_case_id: str(r.problem_case_id) || null, converted_by_name: str(r.converted_by_name) || null, converted_at: str(r.converted_at) || null,
  rejected_by: str(r.rejected_by) || null, reject_reason: str(r.reject_reason) || null, dups: [],
  sku_id: str(r.sku_id) || null, sku_code: str(r.sku_code) || null, sku_name: str(r.sku_name) || null,
});

export async function countProblemInbox(admin: Admin): Promise<number> {
  const { count } = await admin.from(PROBLEM_INBOX_TABLE).select("id", { count: "exact", head: true }).eq("status", "pending");
  return count ?? 0;
}

/** รายการตามแท็บ + จำนวน · แท็บรอเปิดเรื่องติดป้าย "อาจซ้ำ" (ข้อเสนอ 3) */
export async function listProblemInbox(admin: Admin, tab: ProblemInboxTab): Promise<{ items: ProblemInboxItem[]; counts: Record<ProblemInboxTab, number> }> {
  const since30 = new Date(Date.now() - 30 * 86400000).toISOString();
  let q = admin.from(PROBLEM_INBOX_TABLE).select("*").eq("status", tab).order("last_message_at", { ascending: false }).limit(100);
  if (tab !== "pending") q = q.gte("updated_at", since30);
  const [{ data }, pending, rejected, converted] = await Promise.all([
    q,
    admin.from(PROBLEM_INBOX_TABLE).select("id", { count: "exact", head: true }).eq("status", "pending"),
    admin.from(PROBLEM_INBOX_TABLE).select("id", { count: "exact", head: true }).eq("status", "rejected").gte("updated_at", since30),
    admin.from(PROBLEM_INBOX_TABLE).select("id", { count: "exact", head: true }).eq("status", "converted").gte("updated_at", since30),
  ]);
  const rows = (data ?? []) as Rec[];
  const items = rows.map(toItem);
  const counts = { pending: pending.count ?? 0, rejected: rejected.count ?? 0, converted: converted.count ?? 0 };
  if (tab !== "pending" || !items.length) return { items, counts };

  // ---- ป้ายอาจซ้ำ: ออเดอร์นี้มีเรื่องปัญหาอยู่แล้ว · ร่างอื่นออเดอร์เดียวกัน · รูปเดียวกันใน 90 วัน ----
  const since90 = new Date(Date.now() - 90 * 86400000).toISOString();
  const orderIds = [...new Set(items.map((i) => i.order_id).filter(Boolean) as string[])];
  const [{ data: cases }, { data: others }] = await Promise.all([
    orderIds.length
      ? admin.from("after_sales_cases").select("id, platform_order_id, order_no, status, problem_type").eq("kind", "problem").in("platform_order_id", orderIds).is("deleted_at", null)
      : Promise.resolve({ data: [] as Rec[] }),
    admin.from(PROBLEM_INBOX_TABLE).select("id, status, order_no, image_hashes, problem_case_id").in("status", ["pending", "converted"]).gte("created_at", since90).limit(500),
  ]);
  const byId = new Map(rows.map((r) => [String(r.id), r]));
  for (const it of items) {
    const dups: ProblemInboxDup[] = [];
    for (const c of (cases ?? []) as Rec[]) {
      if (String(c.platform_order_id) !== it.order_id) continue;
      dups.push({ label: `ออเดอร์นี้มีเรื่องอยู่แล้ว (${problemTypeLabel(str(c.problem_type))} · ${problemStatusLabel(str(c.status))}${isProblemOpen(str(c.status)) ? "" : " ปิดแล้ว"})`, case_id: String(c.id), inbox_id: null });
    }
    const twin = items.find((x) => x.id !== it.id && it.order_id && x.order_id === it.order_id);
    if (twin) dups.push({ label: `ร่างอื่นในกล่องเป็นออเดอร์เดียวกัน (${twin.sender_name ?? "ไลน์"})`, case_id: null, inbox_id: twin.id });
    const mine = new Set(arr(byId.get(it.id)?.image_hashes));
    if (mine.size) {
      const o = ((others ?? []) as Rec[]).find((x) => String(x.id) !== it.id && arr(x.image_hashes).some((h) => mine.has(h)));
      if (o) dups.push({ label: o.problem_case_id ? `รูปเดียวกับเรื่องที่เปิดแล้ว${o.order_no ? ` (${o.order_no})` : ""}` : "รูปเดียวกับร่างอื่นในกล่อง", case_id: str(o.problem_case_id) || null, inbox_id: o.problem_case_id ? null : String(o.id) });
    }
    it.dups = dups.slice(0, 3);
  }
  return { items, counts };
}

// ---------------------------------------------------------------- เปิดเรื่อง / ไม่ใช่เรื่อง / กู้คืน / รวม

/** จองร่างก่อนสร้างเรื่อง (กันสองคนกดพร้อมกัน) — สร้างไม่สำเร็จ = releaseProblemInbox */
export async function claimProblemInbox(admin: Admin, id: string, actor: Actor): Promise<{ ok: true; row: Rec } | { ok: false; error: string }> {
  const now = new Date().toISOString();
  const { data } = await admin.from(PROBLEM_INBOX_TABLE).update({ status: "converted", converted_at: now, converted_by: actor.id, converted_by_name: actor.name, updated_at: now })
    .eq("id", id).eq("status", "pending").select("*").maybeSingle();
  if (data) return { ok: true, row: data as Rec };
  const cur = await loadRaw(admin, id);
  if (!cur) return { ok: false, error: "ไม่พบเรื่องนี้ในกล่องจากไลน์" };
  if (cur.status === "converted") return { ok: false, error: `เรื่องนี้เปิดไปแล้ว${cur.converted_by_name ? ` โดย ${str(cur.converted_by_name)}` : ""}` };
  return { ok: false, error: "เรื่องนี้ไม่ได้รอเปิดเรื่องแล้ว (ย้ายไป \"ไม่ใช่เรื่อง\" หรือถูกรวม) — กู้คืนก่อน" };
}

export async function releaseProblemInbox(admin: Admin, id: string): Promise<void> {
  await admin.from(PROBLEM_INBOX_TABLE).update({ status: "pending", converted_at: null, converted_by: null, converted_by_name: null, problem_case_id: null, updated_at: new Date().toISOString() })
    .eq("id", id).eq("status", "converted");
}

/** ผูกร่างกับเรื่องที่สร้างแล้ว + ประวัติ */
export async function finishProblemInbox(admin: Admin, id: string, caseId: string, actor: Actor, mode: "create" | "attach_existing"): Promise<void> {
  await admin.from(PROBLEM_INBOX_TABLE).update({ problem_case_id: caseId, updated_at: new Date().toISOString() }).eq("id", id);
  await writeAudit(admin, { action: "convert", entityType: PROBLEM_INBOX_TABLE, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { problem_case_id: caseId, mode } });
}

/** ย้อนการเปิดเรื่องจากร่าง (กดย้อนกลับหลังสร้างเรื่อง) → ร่างกลับเข้ากล่อง */
export async function reopenInboxOfCase(admin: Admin, caseId: string, actor: Actor): Promise<void> {
  const { data } = await admin.from(PROBLEM_INBOX_TABLE).select("id").eq("problem_case_id", caseId).eq("status", "converted");
  for (const r of (data ?? []) as Rec[]) {
    await releaseProblemInbox(admin, String(r.id));
    await writeAudit(admin, { action: "restore", entityType: PROBLEM_INBOX_TABLE, entityId: String(r.id), actorId: actor.id, actorName: actor.name, metadata: { undo_case: caseId } });
  }
}

export async function rejectProblemInbox(admin: Admin, id: string, actor: Actor, reason: string | null): Promise<boolean> {
  const now = new Date().toISOString();
  const { data } = await admin.from(PROBLEM_INBOX_TABLE).update({ status: "rejected", rejected_by: actor.name ?? "ผู้ใช้", rejected_at: now, reject_reason: reason?.slice(0, 300) || null, updated_at: now })
    .eq("id", id).eq("status", "pending").select("id").maybeSingle();
  if (!data) return false;
  await writeAudit(admin, { action: "reject", entityType: PROBLEM_INBOX_TABLE, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { reason } });
  return true;
}

export async function restoreProblemInbox(admin: Admin, id: string, actor: Actor): Promise<boolean> {
  const now = new Date().toISOString();
  const { data } = await admin.from(PROBLEM_INBOX_TABLE).update({ status: "pending", rejected_by: null, rejected_at: null, reject_reason: null, updated_at: now })
    .eq("id", id).eq("status", "rejected").select("id").maybeSingle();
  if (!data) return false;
  await writeAudit(admin, { action: "restore", entityType: PROBLEM_INBOX_TABLE, entityId: id, actorId: actor.id, actorName: actor.name, metadata: {} });
  return true;
}

type MergeResult = { ok: true; images: number; target_label: string } | { ok: false; error: string };

/** รวมร่างนี้เข้าร่างอื่นที่ยังรอ (ข้อเสนอ 4) — ร่างนี้เป็น merged · ร่างปลายทางแยกเลขใหม่ */
export async function mergeProblemInboxInto(admin: Admin, sourceId: string, targetId: string, actor: Actor): Promise<MergeResult> {
  const { data, error } = await admin.rpc("problem_line_inbox_merge", { p_source: sourceId, p_target: targetId, p_actor_id: actor.id, p_actor_name: actor.name });
  if (error) return { ok: false, error: "รวมไม่สำเร็จ ลองใหม่อีกครั้ง" };
  const r = ((data ?? []) as Rec[])[0];
  if (!r?.ok) return { ok: false, error: str(r?.error) || "รวมไม่สำเร็จ" };
  const target = await parseDraft(admin, targetId);
  const images = Number(r.images) || 0;
  await writeAudit(admin, { action: "merge", entityType: PROBLEM_INBOX_TABLE, entityId: sourceId, actorId: actor.id, actorName: actor.name, metadata: { into_inbox: targetId, images } });
  await writeAudit(admin, { action: "merge_in", entityType: PROBLEM_INBOX_TABLE, entityId: targetId, actorId: actor.id, actorName: actor.name, metadata: { from_inbox: sourceId, images } });
  return { ok: true, images, target_label: str(target?.order_no) || str(target?.sender_name) || "เรื่องในกล่อง" };
}

/**
 * รวมร่างนี้เข้าเรื่องปัญหาที่เปิดแล้ว (ข้อเสนอ 4) — รูปต่อท้าย evidence.chat_images · ข้อความต่อท้าย "ข้อมูลจากลูกค้า"
 * ร่างย้ายไป "เปิดเรื่องแล้ว" ผูกเรื่องนั้น · คืน before ไว้ย้อนกลับ
 */
export async function attachProblemInboxToCase(admin: Admin, sourceId: string, caseId: string, actor: Actor): Promise<MergeResult & { before?: Rec }> {
  const { data: c } = await admin.from("after_sales_cases").select("id, kind, order_no, detail, evidence, deleted_at").eq("id", caseId).maybeSingle();
  const cs = c as Rec | null;
  if (!cs || cs.kind !== "problem" || cs.deleted_at) return { ok: false, error: "ไม่พบเรื่องปัญหานี้ (อาจถูกลบไปแล้ว)" };
  const claim = await claimProblemInbox(admin, sourceId, actor);
  if (!claim.ok) return claim;
  const src = claim.row;
  const ev = (cs.evidence && typeof cs.evidence === "object" ? cs.evidence : {}) as { photos?: string[]; chat_images?: string[] };
  const keys = arr(src.image_keys);
  const text = str(src.text_body);
  const patch: Rec = {
    evidence: { ...ev, chat_images: [...new Set([...(ev.chat_images ?? []), ...keys])].slice(0, 30) },
    ...(text ? { detail: [str(cs.detail), `[จากไลน์ ${str(src.sender_name) || ""}] ${text}`.trim()].filter(Boolean).join("\n").slice(0, 4000) } : {}),
    updated_at: new Date().toISOString(),
  };
  const { error } = await admin.from("after_sales_cases").update(patch).eq("id", caseId);
  if (error) { await releaseProblemInbox(admin, sourceId); return { ok: false, error: "รวมเข้าเรื่องไม่สำเร็จ ลองใหม่" }; }
  await finishProblemInbox(admin, sourceId, caseId, actor, "attach_existing");
  await writeAudit(admin, {
    action: "order_problems.attach_line", entityType: "after_sales_cases", entityId: caseId, actorId: actor.id, actorName: actor.name,
    metadata: { order_no: cs.order_no, inbox_id: sourceId, images: keys.length, changes: [{ field: "evidence", old: null, new: `+${keys.length} รูปจากไลน์`, label: "รูปจากไลน์" }, ...(text ? [{ field: "detail", old: cs.detail ?? null, new: patch.detail, label: "ข้อมูลจากลูกค้า" }] : [])] },
  });
  return { ok: true, images: keys.length, target_label: str(cs.order_no) || "เรื่องปัญหา", before: { detail: cs.detail ?? null, evidence: cs.evidence ?? null } };
}

/** ย้อน "รวมเข้าเรื่องที่มีอยู่" → คืนรูป/ข้อความเดิมของเรื่อง + ร่างกลับเข้ากล่อง */
export async function undoAttachProblemInbox(admin: Admin, sourceId: string, caseId: string, before: Rec, actor: Actor): Promise<boolean> {
  const src = await loadRaw(admin, sourceId);
  if (!src || src.status !== "converted" || str(src.problem_case_id) !== caseId) return false;
  const patch: Rec = { detail: before.detail ?? null, evidence: before.evidence && typeof before.evidence === "object" ? before.evidence : {}, updated_at: new Date().toISOString() };
  await admin.from("after_sales_cases").update(patch).eq("id", caseId).eq("kind", "problem");
  await releaseProblemInbox(admin, sourceId);
  await writeAudit(admin, { action: "order_problems.undo", entityType: "after_sales_cases", entityId: caseId, actorId: actor.id, actorName: actor.name, metadata: { undo: "attach_line", inbox_id: sourceId, changes: [{ field: "evidence", old: "รวมจากไลน์", new: "ย้อนแล้ว", label: "ย้อนรวมจากไลน์" }] } });
  return true;
}

/** ร่างเดียว (ปุ่ม "เปิดเรื่องเลย" บนการ์ดบอท → ?inbox=<id>) */
export async function getProblemInboxItem(admin: Admin, id: string): Promise<ProblemInboxItem | null> {
  const row = await loadRaw(admin, id);
  return row ? toItem(row) : null;
}
