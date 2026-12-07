/**
 * /api/vector-files — คลังไฟล์ Vector Editor (ตาราง erp_vector_files · ไฟล์จริงอยู่ Google Drive)
 *   GET ?so_order_id=&search=&trash=1 → รายการงาน (ล่าสุดก่อน) — vector.view
 *     trash=1 = เฉพาะที่อยู่ในถังขยะ · ปกติ = ไม่รวมถังขยะ
 * สร้างงานใหม่ = /api/vector-files/upload (อัปขึ้น Drive ก่อนแล้วค่อยลงรายการ)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { VECTOR_FILE_SELECT, isUuid, toVectorFileRow } from "@/lib/vector-editor/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const trash = sp.get("trash") === "1";
  let q = supabaseAdmin().from("erp_vector_files").select(VECTOR_FILE_SELECT);
  q = trash ? q.not("deleted_at", "is", null).order("deleted_at", { ascending: false }) : q.is("deleted_at", null).order("updated_at", { ascending: false });
  const so = sp.get("so_order_id");
  if (so) { if (!isUuid(so)) return NextResponse.json({ data: [], error: null }); q = q.eq("so_order_id", so); }
  const search = (sp.get("search") ?? "").trim().replace(/[%,()*]/g, " ").trim();
  if (search) q = q.ilike("name", `%${search}%`);
  const { data, error } = await q.limit(1000);
  if (error) return NextResponse.json({ data: [], error: "โหลดคลังไฟล์ไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  return NextResponse.json({ data: (data ?? []).map((r) => toVectorFileRow(r as unknown as Record<string, unknown>)), error: null });
}
