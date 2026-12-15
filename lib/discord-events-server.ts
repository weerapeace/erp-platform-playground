/**
 * 💬 แจ้ง Discord ตามเหตุการณ์ — ฝั่งเซิร์ฟเวอร์ (ห้าม import จากหน้าจอ) · ตรรกะล้วน = lib/discord-events
 *
 * จุดเกิดเหตุการณ์เรียก 1 บรรทัด (ไม่ throw · ไม่บล็อกงาน):
 *   await enqueueDiscordEvent(admin, "task_created", { dedupeKey: taskId, vars: {...}, link, sendNow: true })
 * → แถวในตาราง erp_discord_outbox (คิว + ประวัติ) → flushDiscordOutbox ส่งเข้าห้องตามค่าตั้ง
 *   ช่วงเวลาเงียบ = เก็บไว้ (ส่งรวมเป็นข้อความเดียวตอนจบ) · สรุปรายวัน = เก็บไว้ถึง digest_time · พลาด = ลองใหม่ 1/5/15/60/180 นาที
 *   กันซ้ำ: (event_key, dedupe_key) ซ้ำ = ไม่ลงคิวอีก · ตัวตั้งเวลา /api/cron/discord-events (ทุก 5 นาที)
 * ส่งผ่านตัวส่งกลาง lib/discord (บอท) · เคารพสวิตช์ Discord ทั้งระบบ (lib/email-report/channels) · ไม่แท็กใคร
 */
import { after } from "next/server";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { DiscordError, discordReady, discordSend } from "@/lib/discord";
import { loadReportChannels } from "@/lib/email-report/channels";
import { discordIconTexts } from "@/lib/discord-emoji-server";
import {
  DISCORD_EVENTS_KEY, MAX_ATTEMPTS, buildDiscordMessage, cleanDiscordEventSettings, discordEventDef, isQuietAt, lastDigestBoundary, nextRetryAt, templateOf,
  type DiscordEventDef, type DiscordEventKey, type DiscordEventRule, type DiscordEventSettings, type OutboxItem,
} from "@/lib/discord-events";

/** ข้อความแต่งด้วยช่องพิมพ์กลาง ({i:key} · ตัวหนา ฯลฯ) → แบบที่ Discord อ่านได้ (อีโมจิของบอท + markdown) ก่อนแทนตัวแปร */
async function discordReadyRule(admin: Admin, def: DiscordEventDef, rule: Pick<DiscordEventRule, "template" | "card">): Promise<Pick<DiscordEventRule, "template" | "card">> {
  if (def.kind !== "text") return rule;
  const tpl = templateOf(def, rule);
  const fields = rule.card?.fields ?? [];
  const [t2, ...vals] = await discordIconTexts(admin, [tpl, ...fields.map((f) => f.value)]).catch(() => [tpl, ...fields.map((f) => f.value)]);
  return { template: t2, card: rule.card ? { ...rule.card, fields: fields.map((f, i) => ({ ...f, value: vals[i] ?? f.value })) } : null };
}

type Admin = ReturnType<typeof supabaseAdmin>;
const STALE_DAYS = 3;          // ค้างคิวนานกว่านี้ (เช่น ปิด Discord ทั้งระบบไว้) = ไม่ส่งของเก่า
const SENDING_STALE_MS = 5 * 60_000;

export async function loadDiscordEventSettings(admin: Admin): Promise<DiscordEventSettings> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", DISCORD_EVENTS_KEY).maybeSingle();
  return cleanDiscordEventSettings((data as { sval?: unknown } | null)?.sval);
}
export async function saveDiscordEventSettings(admin: Admin, s: DiscordEventSettings): Promise<void> {
  const { error } = await admin.from("china_app_settings").upsert({ skey: DISCORD_EVENTS_KEY, sval: s, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) throw new Error("บันทึกค่าตั้งแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่");
}

/** ตอนนี้เรื่องนี้ต้องรอช่วงเงียบไหม (ใช้กับตัวส่งการ์ดรูปเดิม ข้อ 2 / ข้อ 8 — เงียบ = ไม่เลื่อนจุดอ่าน รอบหลังเงียบเก็บไปส่งรวม) */
export async function discordQuietFor(admin: Admin, key: DiscordEventKey, now = new Date()): Promise<boolean> {
  try {
    const s = await loadDiscordEventSettings(admin);
    return !s.rules[key].ignore_quiet && isQuietAt(s.quiet, now);
  } catch { return false; }
}

/** จดประวัติข้อความที่ตัวส่งการ์ดรูปเดิมส่งไปแล้ว (ข้อ 2 / ข้อ 8) — ให้หน้าประวัติเห็นครบทุกเรื่อง */
export async function logDiscordCardSent(admin: Admin, key: DiscordEventKey, r: { channel_id: string; channel_name: string | null; summary: string; count: number; error?: string | null }): Promise<void> {
  const now = new Date().toISOString();
  await admin.from("erp_discord_outbox").insert({
    event_key: key, vars: { summary: r.summary.slice(0, 300) }, status: r.error ? "failed" : "sent", attempts: 1,
    channel_id: r.channel_id, channel_name: r.channel_name, error: r.error ?? null, grouped: r.count, sent_at: r.error ? null : now, created_by: "ระบบ",
  }).then(() => undefined, () => undefined);
}

/** channelId = ส่งห้องนี้แทนห้องของเรื่อง (กฎในหน้าระบบอัตโนมัติเลือกห้องเองได้) */
export type EnqueueInput = { vars: Record<string, unknown>; link?: string | null; dedupeKey?: string | null; createdBy?: string | null; sendNow?: boolean; channelId?: string | null; channelName?: string | null };

/** ลงคิว 1 เหตุการณ์ — ปิดเรื่องนี้อยู่ = ไม่ลง · ซ้ำ = ไม่ลง · ทุกข้อผิดพลาดเงียบ (งานหลักต้องสำเร็จเสมอ) */
export async function enqueueDiscordEvent(admin: Admin, key: DiscordEventKey, input: EnqueueInput): Promise<string | null> {
  try {
    const def = discordEventDef(key);
    if (!def || def.kind !== "text") return null;
    const s = await loadDiscordEventSettings(admin);
    if (!s.rules[key].enabled) return null;
    const row = {
      event_key: key, dedupe_key: input.dedupeKey ? String(input.dedupeKey).slice(0, 200) : null,
      vars: input.vars, link: input.link ?? null, created_by: input.createdBy ?? null,
      ...(input.channelId && /^\d{5,30}$/.test(input.channelId) ? { channel_id: input.channelId, channel_name: input.channelName ? String(input.channelName).slice(0, 100) : null } : {}),
    };
    const { data, error } = await admin.from("erp_discord_outbox").insert(row).select("id").maybeSingle();
    if (error) { if (error.code !== "23505") console.error("[discord-events] enqueue", key, error.message); return null; }   // 23505 = ซ้ำ
    const id = (data as { id?: string } | null)?.id ?? null;
    if (id && input.sendNow) {
      try { after(() => flushDiscordOutbox(admin, { onlyIds: [id] }).then(() => undefined, () => undefined)); }
      catch { /* นอกคำขอเว็บ — ตัวตั้งเวลาส่งให้ใน 5 นาที */ }
    }
    return id;
  } catch (e) { console.error("[discord-events] enqueue", key, e); return null; }
}

type Row = OutboxItem & { attempts: number; status: string; channel_id?: string | null; channel_name?: string | null };
export type FlushResult = { ok: boolean; skipped: string | null; sent: number; messages: number; held: number; failed: number; error: string | null };

/**
 * ส่งของในคิว — onlyIds = ส่งเฉพาะแถวเหล่านี้ (หลังลงคิว / ปุ่มส่งใหม่) · force = ไม่สนช่วงเงียบ/สรุปรายวัน (ปุ่มส่งใหม่)
 * จัดกลุ่มต่อ (เรื่อง, ห้อง): 1 รายการ = ข้อความเต็ม · หลายรายการ = ข้อความรวม 1 ข้อความ
 */
export async function flushDiscordOutbox(admin: Admin, opts: { onlyIds?: string[]; force?: boolean; now?: Date } = {}): Promise<FlushResult> {
  const now = opts.now ?? new Date();
  const res: FlushResult = { ok: true, skipped: null, sent: 0, messages: 0, held: 0, failed: 0, error: null };
  if (!opts.onlyIds) {
    await admin.from("erp_discord_outbox").update({ status: "pending", claimed_at: null }).eq("status", "sending").lt("claimed_at", new Date(now.getTime() - SENDING_STALE_MS).toISOString());
    await admin.from("erp_discord_outbox").update({ status: "skipped", error: `ค้างนานเกิน ${STALE_DAYS} วัน ไม่ส่งของเก่า` })
      .eq("status", "pending").lt("created_at", new Date(now.getTime() - STALE_DAYS * 86400_000).toISOString());
  }
  if (!(await loadReportChannels(admin)).discord) return { ...res, skipped: "ปิด Discord ทั้งระบบอยู่" };
  if (!discordReady().bot) return { ...res, skipped: "ยังไม่ได้ตั้งบอท Discord" };
  const s = await loadDiscordEventSettings(admin);

  let q = admin.from("erp_discord_outbox").select("id, event_key, vars, link, created_at, attempts, status, channel_id, channel_name").eq("status", "pending").order("created_at", { ascending: true }).limit(300);
  q = opts.onlyIds ? q.in("id", opts.onlyIds) : q.lte("next_try_at", now.toISOString());
  const { data, error } = await q;
  if (error) return { ...res, ok: false, error: "โหลดคิวแจ้งเตือนไม่สำเร็จ" };
  const rows = (data ?? []) as Row[];
  if (!rows.length) return res;

  const quiet = isQuietAt(s.quiet, now);
  const boundary = lastDigestBoundary(s.digest_time, now);
  const groups = new Map<string, Row[]>();
  const off: string[] = [];
  for (const r of rows) {
    const rule = s.rules[r.event_key as DiscordEventKey];
    const ch = r.channel_id || rule?.channel_id;   // ห้องที่กฎเลือกเอง > ห้องของเรื่อง
    if (!rule?.enabled || !ch) { off.push(r.id); continue; }
    if (!opts.force && quiet && !rule.ignore_quiet) { res.held++; continue; }
    if (!opts.force && rule.digest && r.created_at > boundary) { res.held++; continue; }
    const k = `${r.event_key}|${ch}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  if (off.length) await admin.from("erp_discord_outbox").update({ status: "skipped", error: "ปิดแจ้งเตือนเรื่องนี้อยู่" }).in("id", off);

  for (const [k, items] of groups) {
    const [key, channelId] = k.split("|") as [DiscordEventKey, string];
    const rule = s.rules[key], def = discordEventDef(key)!;
    const chName = items.find((i) => i.channel_id === channelId)?.channel_name ?? rule.channel_name;
    // จองแถวก่อนส่ง (กันตัวตั้งเวลากับการส่งทันทีชนกันแล้วส่งซ้ำ)
    const { data: claimed } = await admin.from("erp_discord_outbox").update({ status: "sending", claimed_at: now.toISOString() })
      .in("id", items.map((i) => i.id)).eq("status", "pending").select("id");
    const ids = new Set(((claimed ?? []) as { id: string }[]).map((c) => c.id));
    const mine = items.filter((i) => ids.has(i.id));
    if (!mine.length) continue;
    try {
      const msg = await discordSend(channelId, buildDiscordMessage(def, await discordReadyRule(admin, def, rule), mine, { digest: rule.digest && !opts.force }));
      await admin.from("erp_discord_outbox").update({ status: "sent", sent_at: new Date().toISOString(), channel_id: channelId, channel_name: chName, message_id: msg?.id ?? null, grouped: mine.length, error: null, claimed_at: null })
        .in("id", mine.map((i) => i.id));
      res.sent += mine.length; res.messages++;
    } catch (e) {
      const text = e instanceof DiscordError ? e.message : "ส่งเข้า Discord ไม่สำเร็จ";
      res.failed += mine.length; res.error = text; res.ok = false;
      for (const it of mine) {
        const attempts = (it.attempts ?? 0) + 1;
        const next = attempts < MAX_ATTEMPTS ? nextRetryAt(attempts, now) : null;
        await admin.from("erp_discord_outbox").update({ status: next ? "pending" : "failed", attempts, next_try_at: next ?? now.toISOString(), error: text, channel_id: channelId, channel_name: chName, claimed_at: null }).eq("id", it.id);
      }
      console.error("[discord-events] send", key, e);
    }
  }
  return res;
}

/** ปุ่ม "ส่งใหม่" ในประวัติ — ส่งทันที (ไม่สนช่วงเงียบ) */
export async function retryDiscordOutbox(admin: Admin, id: string): Promise<FlushResult> {
  const { data } = await admin.from("erp_discord_outbox").select("id, event_key, status").eq("id", id).maybeSingle();
  const row = data as { event_key: string; status: string } | null;
  if (!row) throw new Error("ไม่พบข้อความนี้แล้ว");
  if (discordEventDef(row.event_key)?.kind !== "text") throw new Error("เรื่องนี้ส่งใหม่จากประวัติไม่ได้ — ใช้ปุ่มทดสอบของเรื่องนั้นแทน");
  if (row.status === "sent" || row.status === "sending") throw new Error("ข้อความนี้ส่งไปแล้ว");
  await admin.from("erp_discord_outbox").update({ status: "pending", attempts: 0, next_try_at: new Date().toISOString(), error: null }).eq("id", id);
  return flushDiscordOutbox(admin, { onlyIds: [id], force: true });
}

/** ปุ่มทดสอบต่อเรื่อง — ส่งข้อความตัวอย่าง (ป้าย "ทดสอบ") เข้าห้องที่เลือก + จดประวัติ */
export async function sendDiscordEventTest(admin: Admin, key: DiscordEventKey, channel: { id: string; name: string | null }, template: string | null, actor: string | null, card?: DiscordEventRule["card"]): Promise<void> {
  const def = discordEventDef(key);
  if (!def || def.kind !== "text") throw new Error("เรื่องนี้ใช้ปุ่มทดสอบเดิมของระบบ");
  const item: OutboxItem = { id: "test", event_key: key, vars: def.sample, link: "https://erp.example/…", created_at: new Date().toISOString() };
  let error: string | null = null, msgId: string | null = null;
  try { msgId = (await discordSend(channel.id, buildDiscordMessage(def, await discordReadyRule(admin, def, { template, card: card ?? null }), [item], { test: true })))?.id ?? null; }
  catch (e) { error = e instanceof DiscordError ? e.message : "ส่งเข้า Discord ไม่สำเร็จ"; }
  await admin.from("erp_discord_outbox").insert({
    event_key: key, vars: { ...def.sample, test: true }, status: error ? "failed" : "sent", attempts: 1, channel_id: channel.id, channel_name: channel.name,
    message_id: msgId, error, grouped: 1, sent_at: error ? null : new Date().toISOString(), created_by: actor,
  }).then(() => undefined, () => undefined);
  if (error) throw new Error(error);
}

export type OutboxRow = { id: string; event_key: string; vars: Record<string, unknown>; link: string | null; status: string; attempts: number; error: string | null; channel_name: string | null; grouped: number | null; created_at: string; sent_at: string | null; next_try_at: string; created_by: string | null };
export async function listDiscordOutbox(admin: Admin, limit = 60): Promise<{ rows: OutboxRow[]; held: number }> {
  const [list, held] = await Promise.all([
    admin.from("erp_discord_outbox").select("id, event_key, vars, link, status, attempts, error, channel_name, grouped, created_at, sent_at, next_try_at, created_by").order("created_at", { ascending: false }).limit(limit),
    admin.from("erp_discord_outbox").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  if (list.error) throw new Error("โหลดประวัติการส่งไม่สำเร็จ");
  return { rows: (list.data ?? []) as OutboxRow[], held: held.count ?? 0 };
}
