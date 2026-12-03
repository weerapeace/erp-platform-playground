/**
 * /api/cron/sample-discord — แจ้ง Discord เมื่อ SAMPLE Image มีอัลบั้ม/รูปใหม่ (vercel.json ทุก 10 นาที) · [CH-c1925f]
 *   รวบของใหม่ตั้งแต่รอบก่อน → 1 ข้อความต่ออัลบั้ม (กริด 4 รูป) เข้าห้องที่ตั้งในหน้า /admin/discord
 *   ปิดแจ้งเตือน = อ่านค่าตั้ง 1 ครั้งแล้วจบ (ไม่แตะอย่างอื่น) · ตรรกะทั้งหมดอยู่ lib/sample-discord-server
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) · แอดมิน (admin.email_reports) เรียกเองเพื่อสั่งรอบทันที
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { runSampleDiscord } from "@/lib/sample-discord-server";
import { recordWorkerRun } from "@/lib/ai-office-runs";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const cron = isTrustedCron(request);
  if (!cron) { const denied = await guardApi(request, "admin.email_reports"); if (denied) return denied; }
  const admin = supabaseAdmin();
  try {
    const r = await runSampleDiscord(admin);
    // จดผลรอบให้ออฟฟิศทีม AI (แถวเดียว เขียนทับ) — รู้ว่าตัวตั้งเวลายังทำงานอยู่
    if (cron) await recordWorkerRun(admin, "sample-discord", r.error ? { ok: false, error: r.error }
      : { ok: true, summary: r.skipped ? `ข้าม: ${r.skipped}` : r.albums ? `แจ้ง ${r.albums} อัลบั้ม · ${r.photos} รูป` : "ไม่มีรูปใหม่" });
    return NextResponse.json({ ...r });
  } catch (e) {
    const error = e instanceof Error ? e.message : "แจ้งเตือนไม่สำเร็จ";
    if (cron) await recordWorkerRun(admin, "sample-discord", { ok: false, error });
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
