/**
 * ศูนย์ร้านออนไลน์ — GET /api/channel-portal/today : ตัวนับ "งานวันนี้" จากหน้าอื่น (อ่านอย่างเดียว · ไม่แตะร้าน)
 * โหลดแยกจาก /api/channel-portal เพื่อให้การ์ดร้านขึ้นก่อน · ต้องล็อกอิน
 * สิทธิ์ต่อกลุ่ม = สิทธิ์ของหน้าต้นทาง: สต็อก products.platforms.view · รีวิว reviews.view · คืน/ซ่อม order_ops.view — ไม่มีสิทธิ์ = null
 * ตัวนับ = lib/channel-portal-today-server · การ์ด = lib/channel-portal buildPortalTodos
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan } from "@/lib/api-auth";
import { loadPortalToday } from "@/lib/channel-portal-today-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  const [stock, reviews, orderOps] = await Promise.all([
    apiCan(request, "products.platforms.view"),
    apiCan(request, "reviews.view"),
    apiCan(request, "order_ops.view"),
  ]);
  const today = await loadPortalToday(supabaseAdmin(), { stock, reviews, orderOps });
  return NextResponse.json({ ok: true, today }, { headers: { "Cache-Control": "no-store" } });
}
