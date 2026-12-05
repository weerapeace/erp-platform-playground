/**
 * ศูนย์โปรโมชันทุกร้าน — ผลลัพธ์ต่อโปร (สเปก 4.3): GET /api/promotions/results?keys=k1,k2…[&detail=1] (สิทธิ์ products.platforms.view)
 *   → { results: { [key]: { window, during, before, verdict, series?, top? } }, with_cost }
 *   ออเดอร์ไม่บอกว่าใช้โปรไหน → นับ "สินค้าในโปร" ที่ขายในช่วงโปร เทียบช่วงก่อนโปรที่ยาวเท่ากัน (เฉพาะโปรลดราคาสินค้า/Flash Sale)
 *   กำไรขั้นต้น = เฉพาะคนมีสิทธิ์ products.cost.view (ยังไม่หักค่าธรรมเนียมร้าน) · กติกา lib/promo-center (resultWindows · worthVerdict) + lib/promo-center-server loadPromoResults
 *   detail=1 (ลิ้นชัก 1 โปร) = + รายวัน + สินค้าขายดี · หน้าโหลดรายการก่อน แล้วค่อยถามตัวนี้ (ไม่ถ่วงหน้า)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { COST_PERM } from "@/lib/cost-access";
import { loadPromoResults } from "@/lib/promo-center-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const KEY_RE = /^[a-z_]+\|[a-z_]+\|[^,|]+$/;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const keys = (sp.get("keys") ?? "").split(",").map((k) => k.trim()).filter((k) => KEY_RE.test(k)).slice(0, 60);
  if (!keys.length) return NextResponse.json({ results: {}, with_cost: false });
  const detail = sp.get("detail") === "1" && keys.length === 1;
  try {
    const withCost = await apiCan(request, COST_PERM);
    const res = await loadPromoResults(supabaseAdmin(), keys, { withCost, detail });
    return NextResponse.json({ results: Object.fromEntries(res), with_cost: withCost }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[api/promotions/results]", e);
    return NextResponse.json({ error: "คำนวณผลลัพธ์โปรไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
