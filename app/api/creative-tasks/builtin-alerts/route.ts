/**
 * 🔔 GET /api/creative-tasks/builtin-alerts — สถานะสดของ "แจ้งเตือนที่ระบบทำอยู่แล้ว" (อ่านอย่างเดียว · ทะเบียน lib/builtin-alerts)
 *   → { data: { state: BuiltinState, can: { bell, line, discord, review } } } — can = สิทธิ์เปิด/ปิดของแต่ละที่เก็บ (หน้าจอซ่อนสวิตช์ที่แก้ไม่ได้)
 *   เปิด/ปิด = หน้าจอเรียก API เดิมของแต่ละที่เก็บ (ไม่มีที่เก็บใหม่ · ประวัติลงตามเดิม)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { bellOffEvents } from "@/lib/bell-switch";
import { loadLineConfig } from "@/lib/line-send";
import { loadDiscordEventSettings } from "@/lib/discord-events-server";
import { loadParentPhotoSettings } from "@/lib/parent-photo-discord-server";
import { loadTaskReadySettings } from "@/lib/task-ready-discord-server";
import { loadReportChannels } from "@/lib/email-report/channels";
import { loadReviewFlow } from "@/lib/task-review-card-server";
import { anyReviewFlow } from "@/lib/task-review-flow";
import type { BuiltinState } from "@/lib/builtin-alerts";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  // ดูได้: ทีมงาน (tasks.view) หรือฝ่ายผลิต (products.view · ป๊อปเส้นทางงาน แดชบอร์ดผลิต)
  const denied = await guardApi(request, "tasks.view");
  if (denied) { const d2 = await guardApi(request, "products.view"); if (d2) return denied; }
  try {
    const admin = supabaseAdmin();
    const can = async (p: string) => (await guardApi(request, p)) === null;
    const [bellOff, line, ds, photo, ready, chans, flow, cBell, cDisc] = await Promise.all([
      bellOffEvents(admin).catch(() => ({})), loadLineConfig(admin), loadDiscordEventSettings(admin), loadParentPhotoSettings(admin),
      loadTaskReadySettings(admin), loadReportChannels(admin).catch(() => null), loadReviewFlow(admin), can("admin.users"), can("admin.email_reports"),
    ]);
    const discord: BuiltinState["discord"] = {};
    for (const [k, r] of Object.entries(ds.rules ?? {})) discord[k] = { on: !!r?.enabled && !!r?.channel_id, channel: r?.channel_name ?? null, channel_id: r?.channel_id ?? null };
    discord.parent_photo = { on: !!photo.enabled && !!photo.channel_id, channel: photo.channel_name ?? null, channel_id: photo.channel_id ?? null };
    const groups = (line as { groups?: Record<string, string> }).groups ?? {};
    const state: BuiltinState = {
      bellOff, lineOff: (line as { disabled_events?: Record<string, boolean> }).disabled_events ?? {},
      lineSlots: { ...Object.fromEntries(Object.entries(groups).filter(([, v]) => !!v).map(([k]) => [k, true])), ...((line as { group_id?: string }).group_id ? { main: true } : {}) },
      discord, ready: { on: !!ready.enabled && !!ready.channel_id, channel: ready.channel_name ?? null, channel_id: ready.channel_id ?? null },
      review: { on: anyReviewFlow(flow, (f) => f.channel === "discord") },
      discordAll: chans?.discord !== false, lineAll: chans?.line !== false,
    };
    return NextResponse.json({ data: { state, can: { bell: cBell, line: cBell, discord: cDisc, review: cBell } } });
  } catch (e) {
    console.error("[builtin-alerts GET]", e);
    return NextResponse.json({ data: null, error: "โหลดสถานะแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
