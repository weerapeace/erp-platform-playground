/**
 * พอร์ทัลลูกค้า — พนักงานตั้งรหัสเข้าใช้ให้ร้าน (หน้า /sales/customer-portal · เจ้าของเลือก 2026-12-03 ข้อ 1,3)
 *   POST { partner_id, action: "set_pin" }  → ออกรหัสลูกค้า (ครั้งแรก) + สุ่มรหัสผ่าน 6 หลัก → { pin (ครั้งเดียว), access }
 *        { partner_id, action: "disable" | "enable" } → ปิด/เปิดการเข้าใช้ (ปิด = เครื่องที่จำไว้หลุดทันที)
 * สิทธิ์ so.edit · ลงประวัติ (changes: auditDiff · ไม่เก็บรหัสผ่าน/hash ในประวัติ)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { PortalLoginError, setEnabled, setPin } from "@/lib/customer-portal-access-server";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.edit"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const pid = String(body.partner_id ?? "");
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };
    const admin = supabaseAdmin();
    if (body.action === "set_pin") {
      const r = await setPin(admin, pid, actor);
      return NextResponse.json({ ...r, error: null }, { headers: NO_STORE });
    }
    if (body.action === "disable" || body.action === "enable") {
      return NextResponse.json({ access: await setEnabled(admin, pid, body.action === "enable", actor), error: null }, { headers: NO_STORE });
    }
    return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  } catch (e) {
    if (e instanceof PortalLoginError) return NextResponse.json({ error: e.message }, { status: 400, headers: NO_STORE });
    console.error("[admin/customer-portal/access]", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "บันทึกไม่สำเร็จ" }, { status: 500, headers: NO_STORE });
  }
}
