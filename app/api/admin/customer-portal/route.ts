/**
 * พอร์ทัลลูกค้า — พนักงาน "ดูแทนลูกค้า" บน PC (ข้อ 4 เจ้าของเลือก 2026-12-03)
 * POST { partner_id, section, op, body? } → ข้อมูลชุดเดียวกับที่ลูกค้าเห็น (อ่านอย่างเดียว — คำสั่งแก้ถูกปฏิเสธใน runPortal)
 * สิทธิ์ so.view · ลงประวัติทุกครั้ง (viewer = staff_preview)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { PortalUserError } from "@/lib/customer-portal";
import { portalCtxForStaff, runPortal } from "@/lib/customer-portal-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.view"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const admin = supabaseAdmin();
    const ctx = await portalCtxForStaff(admin, { partner_id: body.partner_id, actorId: user?.id ?? null, actorName: user?.email ?? null });
    return NextResponse.json({ data: await runPortal(admin, ctx, body), error: null }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 400, headers: NO_STORE });
    console.error("[admin/customer-portal]", e);
    return NextResponse.json({ data: null, error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500, headers: NO_STORE });
  }
}
