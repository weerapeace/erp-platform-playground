/**
 * GET /api/parent-skus/[id]/size-chart-image — รูปตารางไซส์ของ Parent (มาจากคำอธิบายขนาดที่เลือกไว้)
 *   ใช้ต่อท้ายรูปสินค้าอัตโนมัติในแกลเลอรี Parent (master-crud) · ซ่อนรายสินค้าได้ด้วย parent_skus_v2.hide_size_image
 *   → { r2_key, name, hidden } หรือ { r2_key: null }
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ r2_key: null, error: null });

  const { data, error } = await supabaseAdmin().from("parent_skus_v2")
    .select("hide_size_image, size_descriptions(name, image_r2_key)")
    .eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ r2_key: null, error: "โหลดรูปตารางไซส์ไม่สำเร็จ" }, { status: 500 });
  const row = data as { hide_size_image?: boolean | null; size_descriptions?: { name?: string | null; image_r2_key?: string | null } | null } | null;
  const key = row?.size_descriptions?.image_r2_key?.trim() || null;
  if (!key) return NextResponse.json({ r2_key: null, error: null });
  return NextResponse.json({ r2_key: key, name: row?.size_descriptions?.name ?? null, hidden: row?.hide_size_image === true, error: null });
}
