/**
 * ศูนย์โปรโมชันทุกร้าน — สินค้าในโปร 1 ตัว: GET /api/promotions/items?key=<platform|kind|promo_id> (สิทธิ์ products.platforms.view)
 *   → { promo, items[{ ชื่อบนร้าน · ตัวเลือก · รหัส SKU · ราคาตั้ง · ราคาโปร · ทุน (เฉพาะสิทธิ์ products.cost.view) · flag · ทับกับโปรไหน }], with_cost }
 *   ข้อมูลจาก marketing_promotion_items (ตัวดึงเก็บไว้เฉพาะโปรลดราคา/Flash Sale ที่ยังไม่จบ) · กติกา lib/promo-center-server loadPromoItems
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { COST_PERM } from "@/lib/cost-access";
import { loadPromoItems } from "@/lib/promo-center-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const key = (request.nextUrl.searchParams.get("key") ?? "").trim();
  if (!/^[a-z_]+\|[a-z_]+\|.+$/.test(key)) return NextResponse.json({ error: "ไม่รู้ว่าโปรไหน" }, { status: 400 });
  try {
    const withCost = await apiCan(request, COST_PERM);
    const data = await loadPromoItems(supabaseAdmin(), key, withCost);
    if (!data) return NextResponse.json({ error: "ไม่พบโปรนี้ (อาจถูกลบที่ร้านแล้ว — กดดึงโปรใหม่)" }, { status: 404 });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/promotions/items]", e);
    return NextResponse.json({ error: "โหลดสินค้าในโปรไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
