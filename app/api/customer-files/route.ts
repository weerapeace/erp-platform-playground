/**
 * GET /api/customer-files — อัลบั้ม "ไฟล์จากลูกค้า" (คลังไฟล์ · หน้าใบสั่งขาย)
 *   ?partner=<id> · ?group=<id> · ?so=<id> · ?unlinked=1 · ?album=<id> · ?q=คำค้น · ?trash=1 · ?sidebar=1 (แถบลูกค้าซ้าย)
 *   สิทธิ์ customer_files.view (ไฟล์ส่วนตัวของลูกค้า)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { customerFileSidebar, listCustomerFileAlbums } from "@/lib/customer-files-api";

export const dynamic = "force-dynamic";
const uuid = (v: string | null) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "customer_files.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const admin = supabaseAdmin();
  try {
    const [albums, sidebar, canManage] = await Promise.all([
      listCustomerFileAlbums(admin, {
        partnerId: uuid(sp.get("partner")), groupId: uuid(sp.get("group")), soOrderId: uuid(sp.get("so")), albumId: uuid(sp.get("album")),
        unlinked: sp.get("unlinked") === "1", q: sp.get("q"), trash: sp.get("trash") === "1", limit: Number(sp.get("limit")) || 60,
      }),
      sp.get("sidebar") === "1" ? customerFileSidebar(admin) : Promise.resolve(null),
      apiCan(request, "customer_files.manage"),
    ]);
    return NextResponse.json({ albums, sidebar, can_manage: canManage }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ" }, { status: 500 });
  }
}
