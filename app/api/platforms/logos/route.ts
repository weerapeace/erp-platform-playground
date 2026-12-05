/**
 * GET /api/platforms/logos — โลโก้ + ชื่อ + สี ของทุกแพลตฟอร์ม (erp_platforms) ให้ไอคอนกลาง PlatformIcon หาโลโก้เอง
 *   ต้องล็อกอินอย่างเดียว (พนักงานทุกคนเห็นโลโก้ได้ ไม่ต้องมีสิทธิ์จัดการแพลตฟอร์ม) · ไม่มีข้อมูลลับ
 *   แก้โลโก้/สีที่หน้าตั้งค่าแพลตฟอร์ม (/api/platforms PATCH) → ทุกหน้าที่ใช้ PlatformIcon เปลี่ยนตาม
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ data: [], error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  const { data, error } = await supabaseAdmin().from("erp_platforms")
    .select("code, name_th, icon_key, color").order("sort_order", { ascending: true });
  if (error) return NextResponse.json({ data: [], error: "โหลดโลโก้ช่องทางไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ data: data ?? [], error: null }, { headers: { "Cache-Control": "private, max-age=300" } });
}
