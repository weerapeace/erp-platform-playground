/**
 * ⚡ /api/cron/automation — ระบบอัตโนมัติ "สถานะต่อกัน" (ทุก 5 นาที · vercel.json)
 *   อ่านการเปลี่ยนสถานะเอกสารที่ trigger จดไว้ (erp_status_events) → ทำตามกฎในหน้า /master/automation
 *   ตัวทำงานจริง lib/automation-chain-server processChainEvents (รอยืนยัน = การ์ด · ทำให้เลย = ประตูสถานะเดิมในนามคนตั้งกฎ)
 * เรียกได้: Vercel Cron (lib/cron-auth) · แอดมิน (guardApi admin.users)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { processChainEvents } from "@/lib/automation-chain-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isTrustedCron(request)) {
    const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  }
  try {
    return NextResponse.json({ ok: true, ...(await processChainEvents(supabaseAdmin())), error: null });
  } catch (e) {
    console.error("[cron/automation]", e);
    return NextResponse.json({ ok: false, error: "ทำงานระบบอัตโนมัติไม่สำเร็จ" }, { status: 500 });
  }
}
