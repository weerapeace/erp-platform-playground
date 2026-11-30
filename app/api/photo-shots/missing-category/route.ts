/**
 * Parent SKU (ยังใช้งาน) ที่ยังไม่มี "หมวดกลางสำหรับลงขาย" — แท็บ เช็กลิสต์รูปถ่าย ใน /tasks/settings (เจ้าของเลือกข้อ 13)
 * GET /api/photo-shots/missing-category → { data: [{ id, code, name, created_at }], total }
 * ตั้งหมวดใช้ป๊อปเดิม "ตั้งหมวดกลางให้หลายสินค้า" (BulkCategoryDialog → PATCH /api/product-platforms · ลงประวัติ) — ไม่มีตัวบันทึกใหม่
 * สิทธิ์ tasks.view · อ่านอย่างเดียว
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { data, error, count } = await supabaseAdmin().from("parent_skus_v2")
    .select("id, code, name_th, created_at", { count: "exact" })
    .is("platform_category_id", null).not("is_active", "is", false)
    .order("created_at", { ascending: false }).limit(500);
  if (error) return NextResponse.json({ data: [], total: 0, error: "โหลดรายการไม่สำเร็จ" }, { status: 500 });
  const rows = ((data ?? []) as { id: string; code: string; name_th: string | null; created_at: string }[]).map((r) => ({ id: r.id, code: r.code, name: r.name_th ?? "", created_at: r.created_at }));
  return NextResponse.json({ data: rows, total: count ?? rows.length, error: null }, { headers: { "Cache-Control": "no-store" } });
}
