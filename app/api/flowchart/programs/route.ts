/**
 * รายชื่อโปรแกรมในระบบ สำหรับกล่อง "โปรแกรม" บนกระดาน flowchart — GET /api/flowchart/programs
 *   ทุกคนที่ล็อกอินอ่านได้ · เฉพาะตัวที่แอดมินไม่ได้ซ่อน/ลบ (หน้า /admin/downloads) · อ่านอย่างเดียว
 */
import { NextRequest, NextResponse } from "next/server";
import type { FlowProgram } from "@/lib/flow-programs";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ data: null, error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  const { data, error } = await supabaseAdmin().from("erp_programs")
    .select("id, kind, name, name_en, url, nas_path, platform, version, howto, howto_en, howto_url")
    .is("deleted_at", null).eq("hidden", false).order("sort_order").order("name").limit(300);
  if (error) return NextResponse.json({ data: null, error: "โหลดรายชื่อโปรแกรมไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  return NextResponse.json({ data: (data ?? []) as FlowProgram[], error: null }, { headers: { "Cache-Control": "no-store" } });
}
