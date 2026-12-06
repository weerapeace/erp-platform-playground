/**
 * GET /api/tv/preview?draft=1&dept=<แผนก> — ข้อมูลจอทีวีสำหรับ "ดูตัวอย่างทีวี" ใน ERP (สิทธิ์ tv.manage)
 *   ก้อนเดียวกับที่ทีวีได้ (buildTvFeed) · draft=1 = ใช้ร่างที่ยังไม่เผยแพร่ · dept = ดูจอเดียว
 *   ใช้สิทธิ์ของทีวี (tvCan) ไม่ใช่สิทธิ์ของคนดู → เห็นเหมือนทีวีจริงทุกอย่าง · ไม่นับเป็นสัญญาณทีวี
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { deptByKey } from "@/lib/dept-status";
import { buildTvFeed } from "@/lib/tv-dashboard-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const dept = sp.get("dept");
  const only = dept ? deptByKey(dept)?.key ?? null : null;
  try {
    const feed = await buildTvFeed(supabaseAdmin(), { draft: sp.get("draft") === "1", onlyDept: only, noCache: sp.get("draft") === "1" });
    return NextResponse.json({ data: { ...feed, device: { name: "ดูตัวอย่างใน ERP" } } }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[tv/preview]", e);
    return NextResponse.json({ error: "โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
