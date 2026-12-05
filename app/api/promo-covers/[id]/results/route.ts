/**
 * 🖼 ผลลัพธ์ชุดปกโปร (ข้อ 5.8) — ยอดขาย/ชิ้นของรุ่นในชุด ระหว่างโปร vs ช่วงยาวเท่ากันก่อนโปร (ออเดอร์จริง · เฉพาะร้านในชุด · อ่านอย่างเดียว)
 *  GET → CampaignResults   (products.platforms.view)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { campaignResults } from "@/lib/promo-cover-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "ไม่พบชุดโปร" }, { status: 404 });
  try {
    return NextResponse.json(await campaignResults(supabaseAdmin(), id), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[promo-covers/results]", e);
    return NextResponse.json({ error: "โหลดผลลัพธ์ไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
