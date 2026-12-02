/**
 * 🛋️ แอปจัดร้าน — ขนาด + รูปปกของรุ่นสินค้า สำหรับวางกระเป๋าบนชั้นตามขนาดจริง
 * GET /api/shop-planner/products?ids=<uuid>,<uuid>  (≤ 50 รุ่น)
 *   → { data: [{ id, code, name, img, size_length_cm, size_height_cm, size_thickness_cm }] }
 * อ่านอย่างเดียว · สิทธิ์ shop_planner.view (ไม่ส่งต้นทุน/ราคา) · เลือกรุ่นในหน้าจอด้วย ParentSkuPicker (ของกลาง)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { SHOP_PLANNER_VIEW } from "@/lib/shop-planner";
import { bad, UUID } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = { id: string; code: string | null; name_th: string | null; cover_image_r2_key: string | null; png_image_r2_key: string | null; size_length_cm: number | null; size_height_cm: number | null; size_thickness_cm: number | null };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_VIEW); if (denied) return denied;
  const ids = [...new Set((new URL(request.url).searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter((s) => UUID.test(s)))].slice(0, 50);
  if (!ids.length) return NextResponse.json({ data: [], error: null });
  const { data, error } = await supabaseAdmin().from("parent_skus_v2")
    .select("id, code, name_th, cover_image_r2_key, png_image_r2_key, size_length_cm, size_height_cm, size_thickness_cm")
    .in("id", ids);
  if (error) return bad(friendlyDbError(error.message), 500);
  return NextResponse.json({
    data: ((data ?? []) as Row[]).map((r) => ({
      id: r.id, code: r.code ?? "", name: r.name_th ?? r.code ?? "",
      // รูปพื้นใส (PNG) ดูดีกว่าบนชั้น — ไม่มีค่อยใช้รูปปก
      img: r.png_image_r2_key || r.cover_image_r2_key || null,
      size_length_cm: r.size_length_cm, size_height_cm: r.size_height_cm, size_thickness_cm: r.size_thickness_cm,
    })),
    error: null,
  });
}
