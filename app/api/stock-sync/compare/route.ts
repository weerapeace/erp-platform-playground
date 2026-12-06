/**
 * 🔄 ตารางเทียบยอด (อ่านอย่างเดียว) ของหน้า /master/stock-sync
 * GET ?channel_id=<uuid> → { data: แถวของปลายทางนั้น, total, counts: นับสถานะทุกปลายทาง (ชิปร้าน), fresh: ร้านอัปเดตล่าสุด, error }
 *
 * ใช้สูตรเดียวกับหน้าสต๊อกรวม (ข้อเสนอ 5): ฝั่งระบบ = สต๊อกกลาง · ส่วนต่าง = ร้านโชว์ − (สต๊อกกลาง − กันไว้)
 *   lib/stock-sync/compare-server (ข้อมูล) · lib/stock-sync/compare (กติกา + เทสต์)
 * ⚠️ ไม่มี POST/PATCH/DELETE — จับคู่ผ่าน /api/stock-sync/match · ยอด BigSeller มาจากการนำเข้าไฟล์
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { loadSyncCompare, type SyncChannelLite } from "@/lib/stock-sync/compare-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const channelId = request.nextUrl.searchParams.get("channel_id");
  const admin = supabaseAdmin();
  const { data: chs, error } = await admin.from("stock_sync_channels").select("id, brand_id, provider, buffer_qty").eq("is_active", true);
  if (error) return NextResponse.json({ data: [], total: 0, counts: {}, fresh: {}, error: "โหลดปลายทางซิงค์ไม่สำเร็จ" }, { status: 500 });
  try {
    const result = await loadSyncCompare(admin, (chs ?? []) as SyncChannelLite[]);
    const data = channelId ? result.rows.get(channelId) ?? [] : [];
    return NextResponse.json({ data, total: data.length, counts: result.counts, fresh: result.fresh, error: null });
  } catch (e) {
    console.error("[stock-sync/compare]", e);
    return NextResponse.json({ data: [], total: 0, counts: {}, fresh: {}, error: "เกิดข้อผิดพลาดในการโหลดข้อมูล กรุณาลองใหม่" }, { status: 503 });
  }
}
