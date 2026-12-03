/**
 * หน้า "พอร์ทัลลูกค้า" ฝั่งพนักงาน (/sales/customer-portal) — เจ้าของเลือก 2026-12-03 แบบ A + ข้อ 1, 2, 3
 *   GET  → { shops[], global } ร้าน + คนที่ผูกไลน์ + เช็กลิสต์พร้อมใช้ (ไม่มีราคา/ต้นทุน)
 *   POST { partner_id } → { link, short, shop_name } ลิงก์ QR รายร้าน (สแกน = เพิ่มเพื่อน + ผูกร้าน + เปิดพอร์ทัล) + ลิงก์สั้น
 * สิทธิ์ so.view · สร้างลิงก์สั้นลงประวัติ · lib/customer-portal-hub-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { hubLinks, hubList } from "@/lib/customer-portal-hub-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.view"); if (denied) return denied;
  try {
    return NextResponse.json({ ...(await hubList(supabaseAdmin())), error: null }, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 503, headers: NO_STORE });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.view"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const r = await hubLinks(supabaseAdmin(), { partner_id: body.partner_id, actorId: user?.id ?? null, actorName: user?.email ?? null });
    return NextResponse.json({ ...r, error: null }, { headers: NO_STORE });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "สร้างลิงก์ไม่สำเร็จ กรุณาลองใหม่" }, { status: 400, headers: NO_STORE });
  }
}
