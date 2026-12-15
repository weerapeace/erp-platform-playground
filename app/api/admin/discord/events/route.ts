/**
 * 💬 ตั้งค่า "แจ้ง Discord ตามเหตุการณ์" (หน้า /admin/discord แท็บ แจ้งเหตุการณ์) — lib/discord-events(-server)
 * GET   → { settings, cards: {parent_photo, sample_images}, log, held, global_on, bot_ready }
 * PATCH { rules?: {<key>: {enabled?, channel_id?, channel_name?, template?, ignore_quiet?, digest?}}, quiet?, remind_days?, digest_time? }
 *       → บันทึก (ข้อ 2/8 = เปิด/ปิด/ห้อง เก็บที่ค่าตั้งเดิมของตัวส่งการ์ดรูป) · audit discord_alert (changes: auditDiff)
 * POST  { action: "test", key, channel_id?, channel_name?, template? } → ส่งตัวอย่าง (ป้ายทดสอบ) · audit discord_test
 *       { action: "retry", id } → ส่งข้อความที่พลาดใหม่ทันที · { action: "flush" } → ส่งของในคิวตอนนี้ (ยังเคารพช่วงเงียบ)
 * สิทธิ์: admin.email_reports (ตัวเดียวกับหน้าจัดการ Discord)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { cleanCard } from "@/lib/discord-card";
import { requestActor } from "@/lib/request-actor";
import { DiscordError, discordReady } from "@/lib/discord";
import { loadReportChannels } from "@/lib/email-report/channels";
import {
  DISCORD_EVENTS, cleanDiscordEventSettings, discordEventDef, isDiscordEventKey, outboxSummary,
  type DiscordEventKey, type DiscordEventSettings,
} from "@/lib/discord-events";
import {
  flushDiscordOutbox, listDiscordOutbox, loadDiscordEventSettings, retryDiscordOutbox, saveDiscordEventSettings, sendDiscordEventTest,
} from "@/lib/discord-events-server";
import { loadParentPhotoSettings, saveParentPhotoSettings, sendParentPhotoTest } from "@/lib/parent-photo-discord-server";
import { loadSampleDiscordSettings, saveSampleDiscordSettings, sendSampleDiscordTest } from "@/lib/sample-discord-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const PERM = "admin.email_reports";
const SNOWFLAKE = /^\d{15,25}$/;
type Admin = ReturnType<typeof supabaseAdmin>;
type Card = { enabled: boolean; channel_id: string | null; channel_name: string | null };

async function loadCards(admin: Admin): Promise<Record<"parent_photo" | "sample_images", Card & { last: unknown }>> {
  const [p, s] = await Promise.all([loadParentPhotoSettings(admin), loadSampleDiscordSettings(admin)]);
  const pick = (x: Card & { last: unknown }) => ({ enabled: x.enabled, channel_id: x.channel_id, channel_name: x.channel_name, last: x.last });
  return { parent_photo: pick(p), sample_images: pick(s) };
}

/** มุมมองสั้นสำหรับประวัติ (ไม่เก็บแม่แบบเต็ม) */
function view(s: DiscordEventSettings, cards: Record<string, Card>) {
  const rules = Object.fromEntries(DISCORD_EVENTS.map((e) => {
    const r = e.kind === "card" ? cards[e.key] : s.rules[e.key];
    const t = e.kind === "text" ? s.rules[e.key] : null;
    return [e.label, `${r?.enabled ? "เปิด" : "ปิด"}${r?.channel_name ? ` #${r.channel_name}` : ""}${t?.ignore_quiet ? " · ไม่สนเงียบ" : ""}${t?.digest ? " · สรุปรายวัน" : ""}${t?.template ? " · แก้ข้อความ" : ""}${t?.card ? ` · การ์ด ${JSON.stringify(t.card)}` : ""}`];
  }));
  return { ...rules, "ช่วงเงียบ": s.quiet.on ? `${s.quiet.from}-${s.quiet.to} วัน ${s.quiet.days.join(",")}` : "ปิด", "เตือนล่วงหน้า": s.remind_days.join(","), "เวลาสรุปรายวัน": s.digest_time };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const [settings, cards, log, ch] = await Promise.all([loadDiscordEventSettings(admin), loadCards(admin), listDiscordOutbox(admin), loadReportChannels(admin)]);
    const rows = log.rows.map((r) => ({ ...r, summary: outboxSummary(r, settings.rules[r.event_key as DiscordEventKey] ?? null), label: discordEventDef(r.event_key)?.label ?? r.event_key, test: r.vars?.test === true }));
    return NextResponse.json({ settings, cards, log: rows, held: log.held, global_on: ch.discord !== false, bot_ready: discordReady().bot, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "โหลดค่าตั้งแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  try {
    const before = await loadDiscordEventSettings(admin);
    const cardsBefore = await loadCards(admin);
    const raw = JSON.parse(JSON.stringify(before)) as Record<string, unknown> & { rules: Record<string, Record<string, unknown>> };
    const now = new Date().toISOString();
    const cardPatch: Partial<Record<"parent_photo" | "sample_images", Card>> = {};
    const rules = (body.rules && typeof body.rules === "object" ? body.rules : {}) as Record<string, Record<string, unknown>>;
    for (const [key, patch] of Object.entries(rules)) {
      if (!isDiscordEventKey(key) || !patch || typeof patch !== "object") continue;
      const ch = "channel_id" in patch ? (String(patch.channel_id ?? "").trim() || null) : undefined;
      if (ch && !SNOWFLAKE.test(ch)) return NextResponse.json({ error: "ห้อง Discord ไม่ถูกต้อง" }, { status: 400 });
      const def = discordEventDef(key)!;
      if (def.kind === "card") {
        const k = key as "parent_photo" | "sample_images";
        const cur = cardsBefore[k];
        const channel_id = ch === undefined ? cur.channel_id : ch;
        cardPatch[k] = {
          enabled: "enabled" in patch ? patch.enabled === true && !!channel_id : cur.enabled && !!channel_id,
          channel_id, channel_name: channel_id ? (ch === undefined ? cur.channel_name : String(patch.channel_name ?? "").slice(0, 100) || null) : null,
        };
        continue;
      }
      const cur = raw.rules[key] ?? {};
      const next = { ...cur };
      if (ch !== undefined) { next.channel_id = ch; next.channel_name = ch ? String(patch.channel_name ?? "").slice(0, 100) || null : null; }
      for (const f of ["enabled", "ignore_quiet", "digest"] as const) if (f in patch) next[f] = patch[f] === true;
      if ("card" in patch) next.card = patch.card ? cleanCard(patch.card) ?? null : null;
      if ("template" in patch) next.template = typeof patch.template === "string" && patch.template.trim() && patch.template.trim() !== def.defaultTpl.trim() ? patch.template : null;
      if (next.enabled && !next.channel_id) return NextResponse.json({ error: `${def.label}: เลือกห้องก่อน แล้วระบบจะเปิดแจ้งให้เอง` }, { status: 400 });
      raw.rules[key] = next;
    }
    if (body.quiet && typeof body.quiet === "object") raw.quiet = { ...(raw.quiet as object), ...(body.quiet as object) };
    if (Array.isArray(body.remind_days)) raw.remind_days = body.remind_days;
    if (typeof body.digest_time === "string") raw.digest_time = body.digest_time;
    const next = cleanDiscordEventSettings({ ...raw, updated_at: now, updated_by: actor.name ?? null });
    await saveDiscordEventSettings(admin, next);

    // ข้อ 2 / 8 → ค่าตั้งเดิมของตัวส่งการ์ดรูป (เพิ่งเปิด = เริ่มนับของใหม่จากตอนนี้ ไม่ส่งของเก่าย้อนหลัง)
    if (cardPatch.parent_photo) {
      const s = await loadParentPhotoSettings(admin);
      await saveParentPhotoSettings(admin, { ...s, ...cardPatch.parent_photo, cursor: cardPatch.parent_photo.enabled && !s.enabled ? now : s.cursor, updated_at: now, updated_by: actor.name ?? null });
    }
    if (cardPatch.sample_images) {
      const s = await loadSampleDiscordSettings(admin);
      await saveSampleDiscordSettings(admin, { ...s, ...cardPatch.sample_images, cursor: cardPatch.sample_images.enabled && !s.enabled ? now : s.cursor, updated_at: now, updated_by: actor.name ?? null });
    }
    const cardsAfter = await loadCards(admin);
    const vb = view(before, cardsBefore), va = view(next, cardsAfter);
    const changes = auditDiff(vb, va);
    if (changes.length) {
      await writeAudit(admin, { action: "update", entityType: "discord_alert", actorId: actor.id, actorName: actor.name,
        metadata: { name: "แจ้งเหตุการณ์ Discord", before: vb, after: va, changes } });
    }
    return NextResponse.json({ settings: next, cards: cardsAfter, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  try {
    if (body?.action === "retry") {
      const id = String(body.id ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "ไม่พบข้อความนี้" }, { status: 400 });
      const r = await retryDiscordOutbox(admin, id);
      if (r.skipped) return NextResponse.json({ error: r.skipped }, { status: 400 });
      if (!r.ok) return NextResponse.json({ error: r.error ?? "ส่งไม่สำเร็จ" }, { status: 502 });
      if (!r.sent) return NextResponse.json({ error: "ส่งไม่ได้ — เรื่องนี้ปิดอยู่หรือยังไม่ได้เลือกห้อง" }, { status: 400 });
      await writeAudit(admin, { action: "send", entityType: "discord_test", actorId: actor.id, actorName: actor.name, metadata: { kind: "retry", outbox_id: id } });
      return NextResponse.json({ ok: true, error: null });
    }
    if (body?.action === "flush") {
      const r = await flushDiscordOutbox(admin);
      return NextResponse.json({ ...r, error: r.ok ? null : r.error });
    }
    if (body?.action !== "test") return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
    const key = String(body.key ?? "");
    if (!isDiscordEventKey(key)) return NextResponse.json({ error: "ไม่รู้จักเหตุการณ์นี้" }, { status: 400 });
    if (!discordReady().bot) return NextResponse.json({ error: "ยังไม่ได้ตั้งบอท Discord" }, { status: 400 });
    const s = await loadDiscordEventSettings(admin);
    const cards = await loadCards(admin);
    const def = discordEventDef(key)!;
    const cur = def.kind === "card" ? cards[key as "parent_photo" | "sample_images"] : s.rules[key];
    const channelId = String(body.channel_id ?? cur.channel_id ?? "");
    const channelName = String(body.channel_name ?? cur.channel_name ?? "").slice(0, 100) || null;
    if (!SNOWFLAKE.test(channelId)) return NextResponse.json({ error: "เลือกห้องก่อน" }, { status: 400 });
    let detail = "";
    if (key === "parent_photo") detail = (await sendParentPhotoTest(admin, channelId)).task;
    else if (key === "sample_images") detail = (await sendSampleDiscordTest(admin, channelId)).album;
    else await sendDiscordEventTest(admin, key, { id: channelId, name: channelName }, typeof body.template === "string" ? body.template : s.rules[key].template, actor.name ?? null, "card" in body ? (body.card ? cleanCard(body.card) ?? null : null) : s.rules[key].card);
    await writeAudit(admin, { action: "send", entityType: "discord_test", actorId: actor.id, actorName: actor.name, metadata: { kind: key, channel_id: channelId, channel_name: channelName } });
    return NextResponse.json({ ok: true, detail, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof DiscordError || e instanceof Error ? e.message : "ส่งไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
