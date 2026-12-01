/**
 * GET /api/parent-skus/[id]/stock — แท็บ "📦 สต็อก" ของ Parent SKU (อ่านอย่างเดียว)
 *   ยอดคลังในระบบแยกคลัง · จอง · ยอดบนร้าน · ขาย 30 วัน · รอส่ง ของ SKU ลูกทุกตัว (lib/online-stock-server → loadParentStock)
 *   สิทธิ์ products.view · ต้นทุนเฉลี่ยส่งเฉพาะคนมี products.cost.view
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadParentStock } from "@/lib/online-stock-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบสินค้า" }, { status: 400 });
  try {
    const withCost = await apiCan(request, "products.cost.view");
    return NextResponse.json({ data: await loadParentStock(supabaseAdmin(), id, { withCost }) });
  } catch (e) {
    console.error("[parent-skus/stock]", e);
    return NextResponse.json({ error: "โหลดสต็อกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
