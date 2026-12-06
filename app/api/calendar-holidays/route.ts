/**
 * วันหยุดบริษัทสำหรับปฏิทินกลาง (DocCalendar) — GET /api/calendar-holidays?from=YYYY-MM-DD&to=YYYY-MM-DD
 *   อ่านอย่างเดียวจากตารางวันหยุดเงินเดือน (payroll_holidays · status active) → { data: [{ date, name }] }
 *   ใครล็อกอินก็ดูได้ (แค่วันที่ + ชื่อวันหยุด ไม่มีข้อมูลเงินเดือน) · เพิ่ม/แก้วันหยุดยังทำที่หน้าเงินเดือนเหมือนเดิม
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ data: [], error: "unauthenticated" }, { status: 401 });
  const sp = request.nextUrl.searchParams;
  const from = sp.get("from") ?? "";
  const to = sp.get("to") ?? "";
  if (!YMD.test(from) || !YMD.test(to)) return NextResponse.json({ data: [], error: "ต้องระบุ from/to (YYYY-MM-DD)" }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("payroll_holidays")
    .select("holiday_date, holiday_name").eq("status", "active")
    .gte("holiday_date", from).lte("holiday_date", to).order("holiday_date").limit(400);
  if (error) return NextResponse.json({ data: [], error: "โหลดวันหยุดไม่ได้" }, { status: 500 });
  const rows = (data ?? []).map((r) => ({ date: String(r.holiday_date).slice(0, 10), name: String(r.holiday_name ?? "วันหยุด") }));
  return NextResponse.json({ data: rows, error: null }, { headers: { "Cache-Control": "private, max-age=600" } });
}
