/**
 * GET /api/cashflow/plan-vs-actual?company=all|none|<id>&weeks=8 — แผน vs จริง รายสัปดาห์ (สไลด์ 8 หน้ากระแสเงินสด)
 * แผน = ที่ระบบจดไว้ตอนต้นสัปดาห์ · จริง = ยอดที่ปิดไปจากรายการค้าง (จ่าย/รับแล้ว หรือยกเลิก) — lib/cashflow-snapshot
 * วันนี้ยังไม่ได้จด (cron พลาด/วันแรก) → จดให้ก่อนตอบ (ทับแถวเดียวต่อวัน ไม่ซ้ำ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { loadPlanVsActual } from "@/lib/cashflow-snapshot-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view");
  if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const company = (sp.get("company") || "all").slice(0, 64);
  const weeks = Math.min(26, Math.max(1, Number(sp.get("weeks") ?? 8) || 8));
  try {
    const data = await loadPlanVsActual(supabaseAdmin(), company, weeks);
    return NextResponse.json({ data, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/cashflow/plan-vs-actual]", e instanceof Error ? e.message : e);
    return NextResponse.json({ data: null, error: "โหลดแผน vs จริงไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
