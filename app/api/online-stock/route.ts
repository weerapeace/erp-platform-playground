/**
 * GET /api/online-stock — ตารางสต็อกขายออนไลน์ (ยอดที่แต่ละร้านแสดง + ขาย 30 วัน + รอส่ง + คลังออนไลน์ในระบบ)
 *   สิทธิ์ products.platforms.view · อ่านอย่างเดียว ไม่แตะร้าน · กติกา lib/online-stock · ตัวอ่าน lib/online-stock-server
 *   เก็บผลไว้ 60 วินาทีต่อเครื่อง (?fresh=1 = อ่านใหม่ทันที เช่น หลังกดดึงยอดจากร้าน)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadOnlineStock, type OnlineStockResult } from "@/lib/online-stock-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const TTL_MS = 60_000;
let cache: { at: number; data: OnlineStockResult } | null = null;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const fresh = request.nextUrl.searchParams.get("fresh") === "1";
  try {
    if (!fresh && cache && Date.now() - cache.at < TTL_MS) return NextResponse.json({ ...cache.data, codes: undefined, cached: true });
    const data = await loadOnlineStock(supabaseAdmin());
    cache = { at: Date.now(), data };
    return NextResponse.json({ ...data, codes: undefined, cached: false });
  } catch (e) {
    console.error("[online-stock]", e);
    return NextResponse.json({ error: "โหลดสต็อกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
