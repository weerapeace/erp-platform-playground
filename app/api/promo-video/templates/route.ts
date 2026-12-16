/**
 * /api/promo-video/templates — เทมเพลตของสตูดิโอวิดีโอโปรโมท (erp_promo_video_templates) — tasks.view
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { TEMPLATES, TEMPLATE_SELECT } from "@/lib/promo-video/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { data, error } = await supabaseAdmin().from(TEMPLATES).select(TEMPLATE_SELECT).is("deleted_at", null).order("sort_order").limit(200);
  if (error) return NextResponse.json({ data: null, error: "โหลดเทมเพลตไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  return NextResponse.json({ data: data ?? [], error: null });
}
