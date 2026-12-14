/**
 * /api/cron/task-ready-discord — เตือน Discord งานพร้อมลงร้าน ทุกวัน 09:00 เวลาไทย (vercel.json 02:00 UTC) · [CH-d2bbd1]
 *   งาน WIP ที่ความพร้อมครบ (ตัวเดียวกับการ์ดงาน) แต่ยังลงร้านที่เลือกไม่ครบ → 1 ข้อความต่องาน + แท็กคนรับผิดชอบ + ปุ่มลงแต่ละร้าน
 *   ลงครบแล้ว → แจ้งครบ 1 ครั้งแล้วหยุด · ตรรกะทั้งหมดอยู่ lib/task-ready-discord-server
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) · แอดมิน (admin.email_reports) เรียกเองเพื่อสั่งรอบทันที (วันละครั้งต่องาน — ยิงซ้ำไม่ส่งซ้ำ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { runTaskReadyDiscord } from "@/lib/task-ready-discord-server";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { runAutoReviewSweep } from "@/lib/task-auto-review-server";
import { runDueReminders } from "@/lib/creative-reminders";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const cron = isTrustedCron(request);
  if (!cron) { const denied = await guardApi(request, "admin.email_reports"); if (denied) return denied; }
  const admin = supabaseAdmin();
  // ตรวจรายวัน กฎ "ความพร้อม 8/8 → รอตรวจ" (ตาข่ายกันพลาด · ทำก่อนเตือน Discord · ไม่ขึ้นกับสวิตช์ Discord)
  let autoReview: { checked: number; moved: number; errors: number } | { error: string } | null = null;
  try { autoReview = await runAutoReviewSweep(admin); } catch (e) { autoReview = { error: e instanceof Error ? e.message : "ตรวจไม่สำเร็จ" }; }
  // เตือนในระบบ "ใกล้/เกินกำหนด" ทุกวัน 09:00 (เจ้าของเลือก 2026-12-14 ข้อ 3 · เดิมส่งเฉพาะตอนมีคนเปิด /tasks · กันซ้ำวันละครั้งในตัว)
  try { await runDueReminders(admin); } catch (e) { console.error("[cron] due reminders", e); }
  try {
    const r = await runTaskReadyDiscord(admin);
    if (cron) await recordWorkerRun(admin, "task-ready-discord", r.error ? { ok: false, error: r.error }
      : { ok: true, summary: r.skipped ? `ข้าม: ${r.skipped}` : `พร้อมลง ${r.ready} งาน · เตือน ${r.reminded} · ลงครบ ${r.done}` });
    return NextResponse.json({ ...r, autoReview });
  } catch (e) {
    const error = e instanceof Error ? e.message : "เตือนไม่สำเร็จ";
    if (cron) await recordWorkerRun(admin, "task-ready-discord", { ok: false, error });
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
