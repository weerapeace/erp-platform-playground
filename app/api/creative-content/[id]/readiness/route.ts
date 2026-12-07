/**
 * ✅ เช็คความพร้อมก่อนโพสต์ของคอนเทนต์ 1 ชิ้น — GET /api/creative-content/[id]/readiness?platforms=facebook,instagram
 *   → { data: { ok, blocks, warns, items:[{ key, level ok|warn|block, th, en, platform?, fix?, fix_link? }], platforms } }
 *   ตัวเช็คเดียวกับผู้ช่วย AI (MCP check_post_readiness) — lib/social-publish/readiness-server · อ่านอย่างเดียว · สิทธิ์ tasks.view
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { loadReadiness } from "@/lib/social-publish/readiness-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่พบคอนเทนต์" }, { status: 404 });
  const platforms = (request.nextUrl.searchParams.get("platforms") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z_]{2,30}$/.test(s));
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await loadReadiness(supabaseAdmin(), id, { platforms, userId: user?.id ?? null });
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: 404 });
  return NextResponse.json({ data: { ...r.readiness, platforms: r.platforms }, error: null });
}
