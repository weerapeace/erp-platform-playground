/**
 * 🧭 คู่มือประจำหน้า — GET /api/page-guides (ทุกคนที่ล็อกอินอ่านได้ · อ่านอย่างเดียว)
 *   ไม่มี ?key   → ดัชนี [{ key, title, updated_at }] ของคู่มือที่ guide_key ขึ้นต้น "page:" (เชลล์ใช้จับคู่กับหน้าที่เปิด)
 *   ?key=page:/… → คู่มือเดียว + ขั้นตอน (รูปแบบเดียวกับ /api/help-guides — แสดงด้วย GuideReader)
 * เนื้อหา = erp_help_guides (kind help) · แก้ที่ /master/help-guides · กติกา lib/page-guide · หน้าตา components/page-guide
 * แยกจาก /api/help-guides เพราะตัวนั้นต้องมีสิทธิ์ assets.view (คู่มือคลังไฟล์) — คู่มือประจำหน้าต้องให้พนักงานทุกคนอ่านได้
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { PAGE_GUIDE_PREFIX, isPageGuideKey, type PageGuideIndexRow } from "@/lib/page-guide";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ data: [], error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  const key = (request.nextUrl.searchParams.get("key") ?? "").trim();
  const admin = supabaseAdmin();

  if (!key) {
    const { data, error } = await admin.from("erp_help_guides").select("guide_key, title, updated_at")
      .eq("is_active", true).eq("kind", "help").like("guide_key", `${PAGE_GUIDE_PREFIX}/%`).limit(1000);
    if (error) return NextResponse.json({ data: [], error: "โหลดคู่มือไม่สำเร็จ" }, { status: 500 });
    const rows: PageGuideIndexRow[] = ((data ?? []) as { guide_key: string; title: string; updated_at: string | null }[])
      .filter((r) => isPageGuideKey(r.guide_key)).map((r) => ({ key: r.guide_key, title: r.title, updated_at: r.updated_at }));
    return NextResponse.json({ data: rows, error: null }, { headers: { "Cache-Control": "private, max-age=60" } });
  }

  if (!isPageGuideKey(key)) return NextResponse.json({ data: null, error: "key ไม่ถูกต้อง" }, { status: 400 });
  const { data: g, error } = await admin.from("erp_help_guides").select("id, guide_key, title, icon, description, category, sort_order")
    .eq("is_active", true).eq("kind", "help").eq("guide_key", key).maybeSingle();
  if (error) return NextResponse.json({ data: null, error: "โหลดคู่มือไม่สำเร็จ" }, { status: 500 });
  if (!g) return NextResponse.json({ data: null, error: null });
  const { data: steps } = await admin.from("erp_help_guide_steps").select("id, step_no, title, body, image_r2_key, link_url, sort_order")
    .eq("guide_id", (g as { id: string }).id).order("sort_order", { ascending: true }).order("step_no", { ascending: true });
  return NextResponse.json({ data: { ...g, steps: steps ?? [] }, error: null });
}
