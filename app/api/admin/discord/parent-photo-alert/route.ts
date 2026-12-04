/**
 * 💬 ตั้งค่า "แจ้ง Discord เมื่อ Parent SKU ในงานมีรูปแล้ว" (หน้า /admin/discord แท็บห้องและรายงาน)
 * GET   → { data: ค่าตั้ง }
 * PATCH { enabled, channel_id, channel_name } → บันทึก (เพิ่งเปิด = เริ่มนับรูปใหม่จากตอนนี้ ไม่ส่งของเก่าย้อนหลัง) · audit discord_alert (changes)
 * POST  { action: "test", channel_id?, channel_name? } → ส่งงานล่าสุดที่ Parent ได้รูปใหม่เข้าห้อง (ป้าย "ทดสอบ") · audit discord_test
 * สิทธิ์: admin.email_reports (ตัวเดียวกับหน้าจัดการ Discord) · ตัวส่งจริงทุก 10 นาที = /api/cron/parent-photo-discord
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { DiscordError, discordReady } from "@/lib/discord";
import { loadParentPhotoSettings, saveParentPhotoSettings, sendParentPhotoTest } from "@/lib/parent-photo-discord-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const PERM = "admin.email_reports";
const SNOWFLAKE = /^\d{15,25}$/;
const view = (s: { enabled: boolean; channel_name: string | null }) => ({ enabled: s.enabled, channel: s.channel_name ? `#${s.channel_name}` : null });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  try { return NextResponse.json({ data: await loadParentPhotoSettings(supabaseAdmin()), error: null }); }
  catch { return NextResponse.json({ error: "โหลดค่าตั้งแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 }); }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const channelId = String(body?.channel_id ?? "").trim() || null;
  if (channelId && !SNOWFLAKE.test(channelId)) return NextResponse.json({ error: "ห้อง Discord ไม่ถูกต้อง" }, { status: 400 });
  const enabled = body?.enabled === true;
  if (enabled && !channelId) return NextResponse.json({ error: "เลือกห้องก่อน แล้วระบบจะเปิดแจ้งให้เอง" }, { status: 400 });
  try {
    const before = await loadParentPhotoSettings(admin);
    const now = new Date().toISOString();
    const next = {
      ...before,
      enabled, channel_id: channelId,
      channel_name: channelId ? (String(body?.channel_name ?? "").trim().slice(0, 100) || null) : null,
      cursor: enabled && !before.enabled ? now : before.cursor,
      updated_at: now, updated_by: actor.name ?? null,
    };
    await saveParentPhotoSettings(admin, next);
    await writeAudit(admin, { action: "update", entityType: "discord_alert", actorId: actor.id, actorName: actor.name,
      metadata: { name: "รูป Parent SKU ในงาน", before: view(before), after: view(next), changes: auditDiff(view(before), view(next)) } });
    return NextResponse.json({ data: next, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (body?.action !== "test") return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const s = await loadParentPhotoSettings(admin).catch(() => null);
  const channelId = String(body?.channel_id ?? s?.channel_id ?? "");
  const channelName = String(body?.channel_name ?? s?.channel_name ?? "").slice(0, 100) || null;
  if (!SNOWFLAKE.test(channelId)) return NextResponse.json({ error: "เลือกห้องก่อน" }, { status: 400 });
  if (!discordReady().bot) return NextResponse.json({ error: "ยังไม่ได้ตั้งบอท Discord" }, { status: 400 });
  try {
    const r = await sendParentPhotoTest(admin, channelId);
    await writeAudit(admin, { action: "send", entityType: "discord_test", actorId: actor.id, actorName: actor.name, metadata: { kind: "parent_photo", channel_id: channelId, channel_name: channelName, task: r.task } });
    return NextResponse.json({ ok: true, task: r.task, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof DiscordError || e instanceof Error ? e.message : "ส่งไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
