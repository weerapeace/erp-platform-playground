/**
 * อัลบั้ม Contents (คลังไฟล์ › Contents) — รายการ + สร้าง
 * GET  /api/content-albums?brand_id=&trash=1   → { data: ContentAlbum[] } (สถานะคิดสดจากโพสต์ที่ผูก)
 * POST /api/content-albums  body = { name, description?, brand_id?, assignee_ids?, due_date?, planned_platforms?, caption_draft? }
 *
 * สิทธิ์: ดู = assets.view · สร้าง = assets.upload · ไฟล์ตัวจริงอยู่ Drive (lib/content-albums-server)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { runAlbumCreate } from "./run-create";
import { loadContentAlbums } from "@/lib/content-albums-server";
import { isUuid } from "./shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const brandId = sp.get("brand_id");
  try {
    const data = await loadContentAlbums(supabaseAdmin(), { trash: sp.get("trash") === "1", brandId: isUuid(brandId) ? brandId : null });
    return NextResponse.json({ data, error: null });
  } catch (e) {
    return NextResponse.json({ data: [], error: `โหลดอัลบั้มไม่สำเร็จ: ${(e as Error).message}` }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.upload"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  // ตัวสร้างกลาง (หน้าเว็บ + Claude create_content_album ใช้ตัวเดียวกัน)
  const r = await runAlbumCreate(supabaseAdmin(), body, { id: user?.id ?? null, name: user?.email ?? null });
  if (r.error) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ data: r.data ?? null, error: null });
}
