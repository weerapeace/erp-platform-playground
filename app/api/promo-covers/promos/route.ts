/**
 * 🖼 โปรจริงที่ผูกกับชุดปกได้ (ข้อ 5.7) — โปรของร้านที่เปิดใช้ ที่ยังไม่จบ (จากศูนย์โปรโมชัน marketing_promotions · อ่านอย่างเดียว)
 *  GET → { promos: LinkablePromo[] }   (products.platforms.view)
 *  ผูก = PATCH ชุด { note } ใส่ promo:<key> (setPromoLink) + เวลาเริ่ม/จบตามโปร — ตัวเดียวกับปุ่ม "ทำปกโปร" ในหน้าโปรโมชัน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { listLinkablePromos } from "@/lib/promo-cover-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  try {
    return NextResponse.json({ promos: await listLinkablePromos(supabaseAdmin()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[promo-covers/promos]", e);
    return NextResponse.json({ error: "โหลดรายการโปรไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
