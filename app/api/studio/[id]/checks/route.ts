/**
 * 🎨 Creative Studio รอบ 6 — ข้อมูลสำหรับ "ตรวจก่อนส่ง" ของโปรเจกต์
 * GET /api/studio/<id>/checks?draft=<draftId>
 *   → { data: { ctx: { brandName, logoKey, prices[], fonts[] }, task, subtask }, error }
 *   ตัวตรวจจริงอยู่หน้าเว็บ (lib/creative-studio-check · runChecks) — ตรวจสดทุกครั้งที่แก้ ไม่ต้องยิง API ซ้ำ
 * สิทธิ์ studio.view · ราคาที่ส่ง = ราคาขาย/ราคาก่อนลดของ SKU ในสินค้าที่ผูก (ราคาหน้าร้าน ไม่ใช่ต้นทุน)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { loadCheckContext } from "@/lib/creative-studio-review-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ data: null, error: t("ไม่พบโปรเจกต์นี้", "Project not found") }, { status: 404 });
  const draft = new URL(request.url).searchParams.get("draft");
  const data = await loadCheckContext(supabaseAdmin(), id, isUuid(draft) ? draft : null);
  if (!data) return NextResponse.json({ data: null, error: t("ไม่พบโปรเจกต์นี้", "Project not found") }, { status: 404 });
  return NextResponse.json({ data, error: null });
}
