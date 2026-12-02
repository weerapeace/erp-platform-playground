/**
 * 💬 จัดการ Discord (หน้า /admin/discord · เจ้าของเลือกแบบ A + ข้อ 1-5 · 2026-12-02)
 * GET  → { links: คนที่ผูก Discord (+ชื่อในระบบ), history: ประวัติที่เกี่ยวกับ Discord, can_unlink }
 * POST { action: "test", channel_id, channel_name? }        → ส่งข้อความทดสอบเข้าห้อง (audit discord_test)
 * POST { action: "unlink", user_id }                         → แอดมินยกเลิกการผูกของคนอื่น (ต้องมี admin.users · audit discord_link delete)
 * POST { action: "relink", user_id, discord_user_id, discord_username } → ย้อนการยกเลิก (ปุ่ม "ย้อนกลับ" · audit discord_link create)
 * ห้อง/บอทพร้อมไหม = GET /api/admin/email-reports/discord · สวิตช์ทั้งระบบ = PATCH /api/admin/email-reports/channels
 * ห้องของแต่ละรายงาน = PATCH /api/admin/email-reports/:id (ของเดิมทั้งหมด ไม่ทำซ้ำ)
 * สิทธิ์: admin.email_reports (ตัวเดียวกับหน้ารายงาน)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { DiscordError, discordReady, discordSend } from "@/lib/discord";
import { describeDiscordHistory, isDiscordHistoryRow, DISCORD_HISTORY_ENTITY_TYPES, type DiscordHistoryRow } from "@/lib/discord-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const PERM = "admin.email_reports";
const SNOWFLAKE = /^\d{15,25}$/;
const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const admin = supabaseAdmin();
  const [links, logs, canUnlink] = await Promise.all([
    admin.from("erp_discord_links").select("user_id, discord_user_id, discord_username, linked_at").order("linked_at", { ascending: false }),
    admin.from("audit_logs").select("id, action, entity_type, created_at, metadata")
      .in("entity_type", DISCORD_HISTORY_ENTITY_TYPES).order("created_at", { ascending: false }).limit(120),
    apiCan(request, "admin.users"),
  ]);
  if (links.error || logs.error) return NextResponse.json({ error: "โหลดข้อมูล Discord ไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  const rows = (links.data ?? []) as { user_id: string; discord_user_id: string; discord_username: string | null; linked_at: string }[];
  const ids = rows.map((r) => r.user_id);
  const names = new Map<string, { name: string; active: boolean }>();
  if (ids.length) {
    const { data } = await admin.from("user_profiles").select("id, display_name, email, active").in("id", ids);
    for (const p of (data ?? []) as { id: string; display_name: string | null; email: string | null; active: boolean | null }[])
      names.set(p.id, { name: p.display_name || p.email || "ไม่ทราบชื่อ", active: p.active !== false });
  }
  const history = ((logs.data ?? []) as DiscordHistoryRow[]).filter(isDiscordHistoryRow).slice(0, 60).map(describeDiscordHistory);
  return NextResponse.json({
    links: rows.map((r) => ({ ...r, name: names.get(r.user_id)?.name ?? "ไม่ทราบชื่อ", active: names.get(r.user_id)?.active ?? false })),
    history, can_unlink: canUnlink, error: null,
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, PERM); if (denied) return denied;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(body?.action ?? "");
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));

  if (action === "test") {
    const channelId = String(body?.channel_id ?? "");
    const channelName = String(body?.channel_name ?? "").slice(0, 100) || null;
    if (!SNOWFLAKE.test(channelId)) return NextResponse.json({ error: "เลือกห้องก่อน" }, { status: 400 });
    if (!discordReady().bot) return NextResponse.json({ error: "ยังไม่ได้ตั้งบอท Discord" }, { status: 400 });
    try {
      await discordSend(channelId, { content: `🧪 ข้อความทดสอบจาก ERP — ส่งโดย ${actor.name ?? "แอดมิน"} · บอทส่งเข้าห้องนี้ได้แล้ว` });
    } catch (e) {
      return NextResponse.json({ error: e instanceof DiscordError ? e.message : "ส่งไม่สำเร็จ กรุณาลองใหม่" }, { status: 502 });
    }
    await writeAudit(admin, { action: "send", entityType: "discord_test", actorId: actor.id, actorName: actor.name, metadata: { channel_id: channelId, channel_name: channelName } });
    return NextResponse.json({ ok: true, error: null });
  }

  if (action === "unlink" || action === "relink") {
    if (!(await apiCan(request, "admin.users"))) return NextResponse.json({ error: "ต้องมีสิทธิ์จัดการผู้ใช้ (admin.users)" }, { status: 403 });
    const userId = String(body?.user_id ?? "");
    if (!UUID.test(userId)) return NextResponse.json({ error: "ไม่พบผู้ใช้" }, { status: 400 });
    if (action === "unlink") {
      const { data, error } = await admin.from("erp_discord_links").delete().eq("user_id", userId).select("user_id, discord_user_id, discord_username, linked_at");
      if (error) return NextResponse.json({ error: "ยกเลิกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
      const row = (data ?? [])[0] as Record<string, unknown> | undefined;
      if (row) await writeAudit(admin, { action: "delete", entityType: "discord_link", entityId: userId, actorId: actor.id, actorName: actor.name, metadata: { ...row, by_admin: true } });
      return NextResponse.json({ ok: true, removed: row ?? null, error: null });
    }
    const discordUserId = String(body?.discord_user_id ?? "");
    if (!SNOWFLAKE.test(discordUserId)) return NextResponse.json({ error: "ข้อมูลบัญชี Discord ไม่ถูกต้อง" }, { status: 400 });
    const row = { user_id: userId, discord_user_id: discordUserId, discord_username: String(body?.discord_username ?? "").slice(0, 100) || null, linked_at: String(body?.linked_at ?? "") || new Date().toISOString() };
    const { error } = await admin.from("erp_discord_links").insert(row);
    if (error) return NextResponse.json({ error: "ย้อนกลับไม่สำเร็จ — บัญชีนี้อาจถูกผูกใหม่แล้ว" }, { status: 409 });
    await writeAudit(admin, { action: "create", entityType: "discord_link", entityId: userId, actorId: actor.id, actorName: actor.name, metadata: { ...row, by_admin: true, undo: true } });
    return NextResponse.json({ ok: true, error: null });
  }

  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
