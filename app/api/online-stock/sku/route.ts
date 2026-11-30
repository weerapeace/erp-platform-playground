/**
 * GET /api/online-stock/sku?id=<skus_v2.id> — ลิ้นชัก SKU ในหน้าสต็อกขายออนไลน์
 *   ยอดแต่ละรายการบนร้าน · ออเดอร์รอส่ง · ประวัติ 90 วัน (ขายออก / ยกเลิก / รับคืน / ปรับ-โอนคลัง) · ยอดในระบบรายคลัง
 *   สิทธิ์ products.platforms.view · อ่านอย่างเดียว
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadOnlineStockSku } from "@/lib/online-stock-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 400 });
  try {
    const data = await loadOnlineStockSku(supabaseAdmin(), id);
    if (!data) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 404 });
    return NextResponse.json(data);
  } catch (e) {
    console.error("[online-stock/sku]", e);
    return NextResponse.json({ error: "โหลดประวัติไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
