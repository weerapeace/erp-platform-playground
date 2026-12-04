/**
 * /api/cron/parent-photo-discord — แจ้ง Discord เมื่อ Parent SKU ในงานมีรูปแล้ว (vercel.json ทุก 10 นาที)
 *   รวบรูปใหม่ตั้งแต่รอบก่อน → 1 ข้อความต่องาน (กริด 4 รูป + ยังขาดอะไร + ปุ่มทำรายละเอียด/เปิดงาน) เข้าห้องที่ตั้งในหน้า /admin/discord
 *   ปิดแจ้งเตือน = อ่านค่าตั้ง 1 ครั้งแล้วจบ · ตรรกะทั้งหมดอยู่ lib/parent-photo-discord-server
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) · แอดมิน (admin.email_reports) เรียกเองเพื่อสั่งรอบทันที
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { runParentPhotoDiscord } from "@/lib/parent-photo-discord-server";
import { recordWorkerRun } from "@/lib/ai-office-runs";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const cron = isTrustedCron(request);
  if (!cron) { const denied = await guardApi(request, "admin.email_reports"); if (denied) return denied; }
  const admin = supabaseAdmin();
  try {
    const r = await runParentPhotoDiscord(admin);
    // จดผลรอบให้ออฟฟิศทีม AI (แถวเดียว เขียนทับ) — รู้ว่าตัวตั้งเวลายังทำงานอยู่
    if (cron) await recordWorkerRun(admin, "parent-photo-discord", r.error ? { ok: false, error: r.error }
      : { ok: true, summary: r.skipped ? `ข้าม: ${r.skipped}` : r.tasks ? `แจ้ง ${r.tasks} งาน · ${r.photos} รูป` : "ไม่มีรูปใหม่ของงานที่ค้าง" });
    return NextResponse.json({ ...r });
  } catch (e) {
    const error = e instanceof Error ? e.message : "แจ้งเตือนไม่สำเร็จ";
    if (cron) await recordWorkerRun(admin, "parent-photo-discord", { ok: false, error });
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
