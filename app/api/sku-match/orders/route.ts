/**
 * GET /api/sku-match/orders — รายการในออเดอร์ (ร้านที่ต่อ API · 120 วัน) ที่ยังไม่รู้ SKU รวมตามร้าน+รหัส + ตัวเดา
 *   หน้าจับคู่สินค้า (/master/sku-match) แท็บ "รายการในออเดอร์" · สิทธิ์ platform_orders.view · อ่านอย่างเดียว
 *   บันทึกคู่ใช้ POST /api/online-stock/match ตัวเดิม (เก็บคู่ที่เดียว + เติม SKU ให้รายการออเดอร์ให้เอง)
 *   ออเดอร์จากเมลไม่อยู่ที่นี่ — มีตัวจับคู่ของตัวเองที่ /admin/platform-email?tab=pending
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadOrderMatchQueue } from "@/lib/sku-match-orders-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  try {
    const admin = supabaseAdmin();
    const [q, email] = await Promise.all([
      loadOrderMatchQueue(admin),
      admin.from("platform_order_items").select("id, po:platform_orders!inner(source)", { count: "exact", head: true }).is("matched_sku_id", null).is("matched_parent_sku_id", null).eq("po.source", "email"),
    ]);
    return NextResponse.json({ ...q, email_unmatched: email.count ?? null });
  } catch (e) {
    console.error("[sku-match/orders]", e);
    return NextResponse.json({ error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
