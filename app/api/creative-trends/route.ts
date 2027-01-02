/**
 * เทรนด์ Creative (Trends) — รายการ + สร้างใหม่
 * GET  /api/creative-trends            → รายการเทรนด์ (+ รูปปกจากกระดาน + % ความครบของเช็คลิสต์)
 *      ?ids=a,b   → เอาเฉพาะ id ที่ระบุ (ใช้ตอนวางการ์ดบนกระดานแคมเปญ)
 *      ?all=1     → รวมที่เก็บเข้ากรุแล้ว
 * POST /api/creative-trends            → สร้างเทรนด์ใหม่
 *
 * สิทธิ์: tasks.view / tasks.edit (ชุดเดียวกับคลังความรู้) · audit → audit_logs
 * รูปปก = ภาพถ่ายกระดาน (erp_canvas_sketches.preview_r2_key, entity_type='creative_trend')
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { cleanTrendRefMeta } from "@/lib/creative-trends-meta";
import { friendlyDbError } from "../master-v2/[entity]/route";
import { trendThemeCards } from "@/lib/trend-themes-server";
import { THEME_CARD_PREFIX } from "@/lib/trend-themes";
import { decorateTrends, TREND_COLS, cleanTrendRefs, cleanTrendColors } from "@/lib/creative-trends-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const allIds = (searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const all = searchParams.get("all") === "1";
  // การ์ดหมวดย่อยบนกระดานแคมเปญ ใช้ทางเดียวกัน (id = theme:<รหัสหมวด>)
  const themeIds = allIds.filter((s) => s.startsWith(THEME_CARD_PREFIX)).map((s) => s.slice(THEME_CARD_PREFIX.length));
  const idList = allIds.filter((s) => !s.startsWith(THEME_CARD_PREFIX));

  const admin = supabaseAdmin();
  let themeCards: Awaited<ReturnType<typeof trendThemeCards>> = [];
  if (themeIds.length) {
    try { themeCards = await trendThemeCards(admin, themeIds); }
    catch (e) { return NextResponse.json({ data: [], error: (e as Error).message }, { status: 503 }); }
    if (!idList.length) return NextResponse.json({ data: themeCards, error: null });
  }
  let q = admin.from("erp_creative_trends")
    .select(TREND_COLS)
    .order("sort_order", { ascending: true }).order("updated_at", { ascending: false }).limit(300);
  if (idList.length) q = q.in("id", idList);
  else if (!all) q = q.eq("is_active", true);

  const { data, error } = await q;
  if (error) return NextResponse.json({ data: [], error: friendlyDbError(error.message) }, { status: 500 });
  return NextResponse.json({ data: [...(await decorateTrends(admin, (data ?? []) as Row[])), ...themeCards], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const title = String(body.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "กรุณาใส่ชื่อเทรนด์" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data, error } = await admin.from("erp_creative_trends").insert({
    title,
    summary: (body.summary as string)?.trim() || null,
    heat: String(body.heat ?? "rising"),
    brand_id: (body.brand_id as string) || null,
    platforms: Array.isArray(body.platforms) ? (body.platforms as string[]) : [],
    tags: Array.isArray(body.tags) ? (body.tags as string[]) : [],
    source_url: (body.source_url as string)?.trim() || null,
    start_date: (body.start_date as string) || null,
    end_date: (body.end_date as string) || null,
    ref_images: cleanTrendRefs(body.ref_images),
    ref_meta: cleanTrendRefMeta(body.ref_meta),
    colors: cleanTrendColors(body.colors),
    how_to_use: (body.how_to_use as string)?.trim()?.slice(0, 2000) || null,
    created_by: user?.id ?? null,
  }).select(TREND_COLS).single();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });

  await writeAudit(admin, {
    action: "create", entityType: "creative_trend", entityId: String(data.id),
    actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { title },
  });
  const [item] = await decorateTrends(admin, [data as Row]);
  return NextResponse.json({ data: item, error: null });
}
