/**
 * /api/promo-video — สตูดิโอวิดีโอโปรโมท · ตาราง erp_promo_video_projects (docs/promo-video.md)
 *   GET  ?trash=1 → รายการงานวิดีโอ (ถังขยะ) — tasks.view
 *        ?kind=reveal → เฉพาะงานภาพขยับของ Creative Studio (หน้าวิดีโอปกติไม่เห็นงานพวกนี้)
 *   POST { name, template_key?, aspect?, items?, texts?, options? } → สร้างงานใหม่ — tasks.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAuditFor } from "@/lib/audit";
import { MOTION_KEYS } from "@/lib/studio-motion";
import { PROJECTS, PROJECT_SELECT, cleanProjectPatch, toProject } from "@/lib/promo-video/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const trash = request.nextUrl.searchParams.get("trash") === "1";
  let q = supabaseAdmin().from(PROJECTS).select(PROJECT_SELECT);
  q = request.nextUrl.searchParams.get("kind") === "reveal" ? q.in("template_key", MOTION_KEYS) : q.not("template_key", "in", `(${MOTION_KEYS.join(",")})`);
  q = trash ? q.not("deleted_at", "is", null).order("deleted_at", { ascending: false }) : q.is("deleted_at", null).order("updated_at", { ascending: false });
  const { data, error } = await q.limit(300);
  if (error) return bad("โหลดรายการวิดีโอไม่สำเร็จ กรุณาลองใหม่", 500);
  return NextResponse.json({ data: (data ?? []).map((r) => toProject(r as Record<string, unknown>)), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const { patch, error } = cleanProjectPatch(b, { creating: true });
  if (error) return bad(error);
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const { data, error: e } = await admin.from(PROJECTS).insert({
    ...patch, created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name,
  }).select(PROJECT_SELECT).single();
  if (e || !data) return bad("สร้างงานวิดีโอไม่สำเร็จ กรุณาลองใหม่", 500);
  const row = toProject(data as Record<string, unknown>);
  await writeAuditFor(request, admin, { action: "create", entityType: PROJECTS, entityId: row.id, metadata: { name: row.name, template_key: row.template_key, items: row.items.length } });
  return NextResponse.json({ data: row, error: null });
}
