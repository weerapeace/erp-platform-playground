/**
 * 📦 ของของฉัน — โหลดข้อมูลทั้งชุดของผู้ใช้ (ของ · กล่อง/ชั้น · สถานะ — รวมถังขยะ หน้าเว็บแยกเอง)
 * GET /api/stuff → { data: { items, boxes, statuses } } · ครั้งแรกสร้างสถานะเริ่มต้นให้ 4 ตัว
 * สิทธิ์ stuff.use · เห็นแค่ของตัวเอง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { loadStuff } from "@/lib/stuff-server";
import { bad, me } from "./_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const u = await me(request); if (u instanceof NextResponse) return u;
  const { data, error } = await loadStuff(supabaseAdmin(), u.id);
  if (error) return bad(friendlyDbError(error), 500);
  return NextResponse.json({ data, error: null }, { headers: { "Cache-Control": "no-store" } });
}
