/**
 * 🏷️ เดาแท็กให้สินค้า "ที่กำลังสร้าง" — GET /api/product-tags/suggest/new (เจ้าของสั่ง 2026-11-20)
 *   ?code=&name=&brand_id=&category_id=&parent_sku_id=
 *   → { data: NewItemTagSuggestion[] } · กฎกลาง lib/tag-suggest-rules (suggestTagsForNewItem) · ไม่ใช้ AI · อ่านอย่างเดียว
 * ใช้ที่: ปุ่มแนะนำแท็กในฟอร์มสร้าง SKU / Parent (components/relation-multi)
 * สิทธิ์: products.view
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { suggestTagsForNewItemFromDb } from "@/lib/tag-suggest-server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const denied = await guardApi(req, "products.view");
  if (denied) return denied;
  const sp = req.nextUrl.searchParams;
  const code = (sp.get("code") ?? "").slice(0, 120);
  const name = (sp.get("name") ?? "").slice(0, 300);
  const brandId = sp.get("brand_id") ?? "";
  const categoryId = sp.get("category_id") ?? "";
  const parentId = sp.get("parent_sku_id") ?? "";
  try {
    const data = await suggestTagsForNewItemFromDb(supabaseAdmin(), { code, name, brandId, categoryId, parentId });
    return NextResponse.json({ data, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ data: [], error: "เดาแท็กไม่สำเร็จ ลองใหม่อีกครั้ง" + (e instanceof Error ? ` (${e.message})` : "") }, { status: 500 });
  }
}
