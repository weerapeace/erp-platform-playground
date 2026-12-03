/**
 * 💬 ตั้งค่า "เตือน Discord งานพร้อมลงร้าน ทุกวัน 09:00" (หน้า /admin/discord แท็บห้องและรายงาน) · [CH-d2bbd1]
 * GET   → { data: ค่าตั้ง (ไม่ส่งรายการติดตามรายงาน) , tracking: จำนวนงานที่กำลังเตือน }
 * PATCH { enabled, channel_id, channel_name } → บันทึก · audit discord_alert (changes)
 * POST  { action: "test" } → ส่งงานที่พร้อมตอนนี้เข้าห้อง (ป้าย "ทดสอบ" · ไม่แท็ก · ไม่นับวัน) · audit discord_test
 * สิทธิ์: admin.email_reports (ตัวเดียวกับหน้าจัดการ Discord) · ตัวส่งจริง = /api/cron/task-ready-discord
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { DiscordError, discordReady } from "@/lib/discord";
import { loadTaskReadySettings, saveTaskReadySettings, sendTaskReadyTest } from "@/lib/task-ready-discord-server";
import type { TaskReadyDiscordSettings } from "@/lib/task-ready-discord";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const PERM = "admin.email_reports";
const NAME = "งานพร้อมลงร้าน";
const SNOWFLAKE = /^\d{15,25}$/;
const view = (s: { enabled: boolean; channel_name: string | null }) => ({ enabled: s.enabled, channel: s.channel_name ? `#${s.channel_name}` : null });
const pub = (s: TaskReadyDiscordSettings) => { const { tracking, ...rest } = s; return { ...rest, tracking_count: Object.keys(tracking).length }; };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  try { return NextResponse.json({ data: pub(await loadTaskReadySettings(supabaseAdmin())), error: null }); }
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
    const before = await loadTaskReadySettings(admin);
    const next: TaskReadyDiscordSettings = {
      ...before, enabled, channel_id: channelId,
      channel_name: channelId ? (String(body?.channel_name ?? "").trim().slice(0, 100) || null) : null,
      updated_at: new Date().toISOString(), updated_by: actor.name ?? null,
    };
    await saveTaskReadySettings(admin, next);
    await writeAudit(admin, { action: "update", entityType: "discord_alert", actorId: actor.id, actorName: actor.name,
      metadata: { name: NAME, before: view(before), after: view(next), changes: auditDiff(view(before), view(next)) } });
    return NextResponse.json({ data: pub(next), error: null });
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
  const s = await loadTaskReadySettings(admin).catch(() => null);
  const channelId = String(s?.channel_id ?? "");
  if (!SNOWFLAKE.test(channelId)) return NextResponse.json({ error: "เลือกห้องก่อน" }, { status: 400 });
  if (!discordReady().bot) return NextResponse.json({ error: "ยังไม่ได้ตั้งบอท Discord" }, { status: 400 });
  try {
    const r = await sendTaskReadyTest(admin, channelId);
    await writeAudit(admin, { action: "send", entityType: "discord_test", actorId: actor.id, actorName: actor.name, metadata: { kind: "task_ready", channel_id: channelId, channel_name: s?.channel_name ?? null, ready: r.ready } });
    return NextResponse.json({ ok: true, ...r, error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof DiscordError || e instanceof Error ? e.message : "ส่งไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
  }
}
