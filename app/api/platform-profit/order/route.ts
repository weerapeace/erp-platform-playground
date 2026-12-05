/**
 * กำไร-ขาดทุนของออเดอร์เดียว — GET /api/platform-profit/order?id= (สิทธิ์ platform_orders.view)
 * ใช้ที่: drawer ออเดอร์ตัวกลาง (app/master/platform-orders/order-profit-section) — ศูนย์ออเดอร์ · แดชบอร์ดช่องทางขาย · หน้ากำไร
 * สูตร = lib/order-profit-one (ตัวเดียวกับหน้า /master/platform-profit) · อ่านอย่างเดียว
 * ⚠️ ต้นทุน/กำไร/ค่าแพ็ก = เฉพาะคนมีสิทธิ์ products.cost.view — ไม่มีสิทธิ์ server ไม่ส่งตัวเลขเลย
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { COST_PERM } from "@/lib/cost-access";
import { loadOneOrderProfit } from "@/lib/order-profit-one";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  const id = (new URL(request.url).searchParams.get("id") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "ไม่พบออเดอร์" }, { status: 400 });
  try {
    const costOk = await apiCan(request, COST_PERM);
    const data = await loadOneOrderProfit(supabaseAdmin(), id, costOk);
    if (!data) return NextResponse.json({ error: "ไม่พบออเดอร์" }, { status: 404 });
    return NextResponse.json({ ...data, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/platform-profit/order]", e);
    return NextResponse.json({ error: "โหลดกำไรของออเดอร์ไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
