/**
 * /api/promo-video/motions — คลังท่าเคลื่อนไหวที่ผู้ใช้บันทึกเอง (ท่าตั้งต้นอยู่ในโค้ด lib/promo-video/motions.ts)
 *   GET  (?trash=1 = ถังขยะ) — tasks.view
 *   POST { name, name_en?, base, params } → ท่าใหม่ — tasks.edit · audit create
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAuditFor } from "@/lib/audit";
import { MOTIONS, MOTION_SELECT, cleanMotionPatch } from "@/lib/promo-video/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  let q = supabaseAdmin().from(MOTIONS).select(MOTION_SELECT).order("sort_order").order("created_at").limit(200);
  q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q;
  if (error) return bad("โหลดคลังท่าไม่สำเร็จ", 500);
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const { patch, error } = cleanMotionPatch({ params: {}, ...b }, true);
  if (error) return bad(error);
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const { data, error: e } = await admin.from(MOTIONS).insert({ ...patch, created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name }).select(MOTION_SELECT).single();
  if (e || !data) return bad("บันทึกท่าไม่สำเร็จ", 500);
  await writeAuditFor(request, admin, { action: "create", entityType: MOTIONS, entityId: (data as { id: string }).id, metadata: { name: patch.name, base: patch.base } });
  return NextResponse.json({ data, error: null });
}
