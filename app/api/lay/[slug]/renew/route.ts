/** POST /api/lay/[slug]/renew — ลูกค้าขอรหัสใหม่ (แจ้งพนักงานทางกระดิ่ง · กันกดรัว 10 นาที) */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { LayUserError, requestRenew } from "@/lib/fabric-lay-customer-server";
import { layBad, type LayCtx } from "../_ctx";

export const dynamic = "force-dynamic";

export async function POST(_request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const { slug } = await ctx.params;
  try { await requestRenew(supabaseAdmin(), slug); return NextResponse.json({ data: { ok: true }, error: null }); }
  catch (e) { return layBad(e instanceof LayUserError ? e.message : "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่", e instanceof LayUserError ? 400 : 500); }
}
