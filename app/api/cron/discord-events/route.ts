/**
 * /api/cron/discord-events — แจ้ง Discord ตามเหตุการณ์ (vercel.json ทุก 5 นาที)
 *   1) จับเหตุการณ์ข้อ 3 (รายละเอียดเสร็จ) + ข้อ 4 (ลงสินค้าแล้ว) → ลงคิว (lib/discord-events-detect-server)
 *   1b) ทีวีโรงงานเงียบเกินเวลา → เหตุการณ์ข้อ 9 (lib/tv-dashboard-server detectTvOffline)
 *   2) ส่งของในคิว: ข้ามช่วงเวลาเงียบ · สรุปรายวัน · ลองใหม่เมื่อพลาด (lib/discord-events-server flushDiscordOutbox)
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) · แอดมิน (admin.email_reports) เรียกเองเพื่อสั่งรอบทันที
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { detectDiscordEvents } from "@/lib/discord-events-detect-server";
import { flushDiscordOutbox } from "@/lib/discord-events-server";
import { detectTvOffline } from "@/lib/tv-dashboard-server";
import { remindTaskReviews } from "@/lib/task-review-card-server";
import { recordWorkerRun } from "@/lib/ai-office-runs";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const cron = isTrustedCron(request);
  if (!cron) { const denied = await guardApi(request, "admin.email_reports"); if (denied) return denied; }
  const admin = supabaseAdmin();
  try {
    const d = await detectDiscordEvents(admin).catch((e) => { console.error("[discord-events] detect", e); return null; });
    const tv = await detectTvOffline(admin).catch((e) => { console.error("[discord-events] tv", e); return 0; });
    const rv = await remindTaskReviews(admin).catch((e) => { console.error("[discord-events] task review remind", e); return 0; });   // งานรออนุมัติเกินเวลา (lib/task-review-flow)
    const f = await flushDiscordOutbox(admin);
    if (cron) await recordWorkerRun(admin, "discord-events", f.error ? { ok: false, error: f.error }
      : { ok: true, summary: f.skipped ? `ข้าม: ${f.skipped}` : `ส่ง ${f.sent} เรื่อง (${f.messages} ข้อความ)${f.held ? ` · เก็บไว้ ${f.held}` : ""}${d ? ` · จับใหม่ ${d.desc + d.posted + d.due + d.published}` : ""}` });
    return NextResponse.json({ detect: d, tv_offline: tv, review_reminders: rv, ...f });
  } catch (e) {
    const error = e instanceof Error ? e.message : "แจ้งเตือนไม่สำเร็จ";
    if (cron) await recordWorkerRun(admin, "discord-events", { ok: false, error });
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
