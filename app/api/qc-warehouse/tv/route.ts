/**
 * GET /api/qc-warehouse/tv — จอทีวีแผนก QC สำหรับเซกชันบนแดชบอร์ดโกดัง QC (สิทธิ์ qc.view · อ่านอย่างเดียว)
 *   ก้อนเดียวกับที่ทีวีจริงได้ (buildTvFeed onlyDept=qc · ใช้สิทธิ์ของทีวี tvCan ไม่มีต้นทุน/ราคา) — แก้จอ = ตัวแก้ทีวีกลาง (tv.manage)
 *   hasDraft = มีร่างที่ยังไม่ขึ้นจอ (ร่าง ≠ ที่เผยแพร่)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { buildTvFeed, loadLayoutRows } from "@/lib/tv-dashboard-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.view"); if (denied) return denied;
  try {
    const admin = supabaseAdmin();
    const [feed, rows] = await Promise.all([buildTvFeed(admin, { onlyDept: "qc" }), loadLayoutRows(admin)]);
    const screen = feed.screens.find((s) => s.dept === "qc") ?? null;
    const row = rows.get("qc");
    const hasDraft = !!row && JSON.stringify(row.draft) !== JSON.stringify(row.published);
    return NextResponse.json({
      data: { screen, settings: feed.settings, today: feed.today, goal: feed.goal ?? null, serverTime: feed.serverTime, hasDraft, publishedAt: row?.published_at ?? null },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[qc-warehouse/tv]", e);
    return NextResponse.json({ error: "โหลดจอทีวีไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
