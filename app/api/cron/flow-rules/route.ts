/**
 * ⏰ /api/cron/flow-rules — กฎตามเวลาของเส้นทางงาน (รอบ 3 · ทุกเช้า 08:00 เวลาไทย · vercel.json)
 *   "schedule"     ทุกวัน (เลือกวันในสัปดาห์ได้): สรุปเอกสารที่ครบกำหนดวันนี้
 *   "doc_overdue"  เอกสารที่ยังไม่เสร็จและเลยวันครบกำหนดมาแล้ว ≥ N วัน
 *   "doc_due_soon" เอกสารที่จะครบกำหนดภายใน N วันข้างหน้า
 *   ส่ง 1 ข้อความสรุปต่อกฎต่อวัน (ไม่มีรายการ = ไม่ส่ง) · เตือนซ้ำใบเดิมได้ไม่ถี่กว่าทุก N วัน (ถ้าตั้ง) — ตัวทำงานจริง lib/flow-steps-server runTimeRules
 *   (fireFlowRules ใช้กับเหตุการณ์ทันที · ตัวนี้ใช้ runRule ตัวเดียวกันผ่าน runTimeRules — @/lib/flow-steps-server)
 * เรียกได้: Vercel Cron (lib/cron-auth) · แอดมินกดทดสอบ (guardApi admin.users) · ?dry=1 = ดูอย่างเดียวไม่ส่ง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { runTimeRules } from "@/lib/flow-steps-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isTrustedCron(request)) {
    const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  }
  const dry = request.nextUrl.searchParams.get("dry") === "1";
  try {
    const results = await runTimeRules(supabaseAdmin(), { dry });
    return NextResponse.json({ ok: true, dry, results, error: null });
  } catch (e) {
    console.error("[cron/flow-rules]", e);
    return NextResponse.json({ ok: false, error: "ทำงานกฎตามเวลาไม่สำเร็จ" }, { status: 500 });
  }
}
