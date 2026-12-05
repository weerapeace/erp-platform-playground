/**
 * GET /api/reorder — แนะนำสั่งซื้อ/สั่งผลิตจากยอดขาย (?fresh=1 = อ่านใหม่ทันที)
 *   สิทธิ์ products.platforms.view · อ่านอย่างเดียว · กติกา lib/reorder · ตัวอ่าน lib/reorder-server
 *   แถว (ยอดขาย/ยอดบนร้าน/ของกำลังมา) เก็บไว้ 2 นาทีต่อเครื่อง · ค่าตั้ง (ui_config reorder_rules) อ่านใหม่ทุกครั้ง → แก้แล้วเห็นทันที
 *   (2026-12-05 ย้ายแคชไป lib/reorder-server loadReorderCached — ใช้ร่วมกับการ์ดแดชบอร์ด/ปุ่มสั่งผลิต)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadReorderCached } from "@/lib/reorder-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const fresh = request.nextUrl.searchParams.get("fresh") === "1";
  try {
    const { data, cached } = await loadReorderCached(supabaseAdmin(), fresh);
    return NextResponse.json({ ...data, cached });
  } catch (e) {
    console.error("[reorder]", e);
    return NextResponse.json({ error: "โหลดคำแนะนำไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
