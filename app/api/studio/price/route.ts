/**
 * 🎨 Creative Studio รอบ 8 — ดึงราคาจาก Parent SKU ใส่กล่องราคา
 * GET /api/studio/price?parent=<parent_sku_id>  → { data: { price, compare?, range, skus } | null }
 *   ราคาขายต่ำสุดของ SKU ลูกที่ยังใช้งาน (skus_v2.list_price) + ราคาเต็มขีดฆ่า (fake_price) ถ้าสูงกว่า · ราคาขายหน้าร้าน (ไม่ใช่ต้นทุน)
 * สิทธิ์ studio.view · อ่านอย่างเดียว
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { priceFromSkus } from "@/lib/creative-studio-refs";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const parent = new URL(request.url).searchParams.get("parent") ?? "";
  if (!isUuid(parent)) return NextResponse.json({ data: null, error: t("เลือก Parent SKU ก่อน", "Pick a Parent SKU first") }, { status: 400 });
  const { data, error } = await supabaseAdmin().from("skus_v2").select("list_price, fake_price").eq("parent_sku_id", parent).eq("is_active", true).limit(500);
  if (error) return NextResponse.json({ data: null, error: t("โหลดราคาไม่สำเร็จ กรุณาลองใหม่", "Could not load the price. Please try again") }, { status: 500 });
  const rows = (data ?? []) as { list_price: number | null; fake_price: number | null }[];
  const p = priceFromSkus(rows);
  return NextResponse.json({ data: p ? { ...p, skus: rows.length } : null, error: p ? null : t("สินค้านี้ยังไม่มีราคาขาย — ใส่ราคาเองในกล่องได้", "This product has no selling price yet — you can type a price in the box") });
}
