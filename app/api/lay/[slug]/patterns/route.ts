/** GET /api/lay/[slug]/patterns?ids=&full=1 — แบบกระเป๋าที่พนักงานเปิดให้ลิงก์นี้เท่านั้น (ไม่มีโน้ตภายใน/ใบงาน) */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { UUID } from "@/app/api/fabric-lay/_shared";
import { customerPattern } from "@/lib/fabric-lay-customer";
import { layBad, needLogin, requireLink, type LayCtx } from "../_ctx";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const LIST = "id, code, name, bag_image, piece_count, sizes, is_active, created_at, updated_at";
const FULL = `${LIST}, pieces, bag_views, defaults`;

export async function GET(request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const link = await requireLink(request, (await ctx.params).slug); if (!link) return needLogin();
  const sp = new URL(request.url).searchParams;
  const allow = new Set(link.pattern_ids);
  const want = (sp.get("ids") ?? "").split(",").filter((x) => UUID.test(x) && allow.has(x)).slice(0, 50);
  const ids = sp.get("ids") ? want : [...allow];
  if (!ids.length) return NextResponse.json({ data: [], error: null });
  const { data, error } = await supabaseAdmin().from("fabric_lay_patterns").select(sp.get("full") === "1" ? FULL : LIST).in("id", ids).eq("is_active", true).order("name");
  if (error) return layBad("โหลดแบบกระเป๋าไม่สำเร็จ กรุณาลองใหม่", 500);
  return NextResponse.json({ data: (data ?? []).map((r) => customerPattern(r as unknown as Record<string, unknown>)), error: null });
}
