/**
 * GET /api/reorder — แนะนำสั่งซื้อ/สั่งผลิตจากยอดขาย (?fresh=1 = อ่านใหม่ทันที)
 *   สิทธิ์ products.platforms.view · อ่านอย่างเดียว · กติกา lib/reorder · ตัวอ่าน lib/reorder-server
 *   แถว (ยอดขาย/ยอดบนร้าน/ของกำลังมา) เก็บไว้ 2 นาทีต่อเครื่อง · ค่าตั้ง (ui_config reorder_rules) อ่านใหม่ทุกครั้ง → แก้แล้วเห็นทันที
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadReorder, loadReorderRules, type ReorderResult } from "@/lib/reorder-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const TTL_MS = 2 * 60_000;
let cache: { at: number; data: ReorderResult } | null = null;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const fresh = request.nextUrl.searchParams.get("fresh") === "1";
  try {
    const admin = supabaseAdmin();
    if (fresh || !cache || Date.now() - cache.at > TTL_MS) {
      cache = { at: Date.now(), data: await loadReorder(admin) };
      return NextResponse.json({ ...cache.data, cached: false });
    }
    return NextResponse.json({ ...cache.data, rules: await loadReorderRules(admin), cached: true });
  } catch (e) {
    console.error("[reorder]", e);
    return NextResponse.json({ error: "โหลดคำแนะนำไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
