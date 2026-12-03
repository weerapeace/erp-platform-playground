/**
 * 🛋️ แอปจัดร้าน — ขนาด + รูปปกของรุ่นสินค้า สำหรับวางกระเป๋าบนชั้นตามขนาดจริง
 * GET /api/shop-planner/products?ids=<uuid>,<uuid>  (≤ 50 รุ่น)
 * GET /api/shop-planner/products?sku_ids=<uuid>,…  (รอบ 4: เลือกเป็น SKU) → { data: [{ sku_id, id (รุ่นแม่), code (รหัส SKU), name, img (รูป SKU ก่อน), size_* (ของรุ่นแม่) }] }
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
  const sp = new URL(request.url).searchParams;
  const list = (k: string) => [...new Set((sp.get(k) ?? "").split(",").map((s) => s.trim()).filter((s) => UUID.test(s)))].slice(0, 50);
  const skuIds = list("sku_ids");
  if (skuIds.length) {
    const { data: skus, error: e1 } = await supabaseAdmin().from("skus_v2").select("id, code, name_th, cover_image_r2_key, parent_sku_id").in("id", skuIds);
    if (e1) return bad(friendlyDbError(e1.message), 500);
    const pids = [...new Set((skus ?? []).map((s) => s.parent_sku_id as string | null).filter((x): x is string => !!x))];
    const { data: parents, error: e2 } = pids.length
      ? await supabaseAdmin().from("parent_skus_v2").select("id, code, name_th, cover_image_r2_key, png_image_r2_key, size_length_cm, size_height_cm, size_thickness_cm").in("id", pids)
      : { data: [] as Row[], error: null };
    if (e2) return bad(friendlyDbError(e2.message), 500);
    const byId = new Map(((parents ?? []) as Row[]).map((p) => [p.id, p]));
    return NextResponse.json({
      data: (skus ?? []).map((s) => {
        const p = s.parent_sku_id ? byId.get(s.parent_sku_id as string) : undefined;
        return {
          sku_id: s.id, id: p?.id ?? null, parent_code: p?.code ?? null, code: (s.code as string | null) ?? "", name: (s.name_th as string | null) ?? p?.name_th ?? "",
          img: (s.cover_image_r2_key as string | null) || p?.png_image_r2_key || p?.cover_image_r2_key || null,
          size_length_cm: p?.size_length_cm ?? null, size_height_cm: p?.size_height_cm ?? null, size_thickness_cm: p?.size_thickness_cm ?? null,
        };
      }),
      error: null,
    });
  }
  const ids = list("ids");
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
