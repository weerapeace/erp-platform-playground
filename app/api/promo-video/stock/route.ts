/**
 * POST /api/promo-video/stock  { sku_ids: string[] } → { data: { [sku_id]: { on_hand, available } } }
 *   ยอดสต๊อกของสินค้าในวิดีโอ (เตือน "หมดสต๊อก" ในสตูดิโอ) · ตัวจริงจากของกลาง lib/sku-stock (ledger รวมทุกคลัง)
 *   SKU ที่ไม่อยู่ในผล = ยังไม่มีข้อมูลสต๊อก (อย่าตีความเป็นหมด) · สิทธิ์ tasks.view · อ่านอย่างเดียว ไม่ลง audit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadSkuStock } from "@/lib/sku-stock";
import { isUuid } from "@/lib/promo-video/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  let b: { sku_ids?: unknown };
  try { b = await request.json(); } catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const ids = [...new Set(Array.isArray(b.sku_ids) ? b.sku_ids.filter(isUuid) : [])].slice(0, 60);
  if (!ids.length) return NextResponse.json({ data: {}, error: null });
  try {
    const m = await loadSkuStock(supabaseAdmin(), ids);
    const out: Record<string, { on_hand: number; available: number }> = {};
    for (const [id, s] of m) out[id] = { on_hand: s.onHand, available: s.onHand - s.reserved };
    return NextResponse.json({ data: out, error: null });
  } catch {
    return NextResponse.json({ data: null, error: "โหลดสต๊อกไม่สำเร็จ" }, { status: 500 });
  }
}
