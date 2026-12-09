/**
 * /api/font-creator — "สร้างฟอนต์เอง" (Vector Editor R-E) · ตาราง erp_font_creator_projects
 *   GET  ?trash=1 → รายการฟอนต์ที่กำลังสร้าง + จำนวนตัวที่อนุมัติ/มีเส้น — vector.view
 *   POST { name, style_desc?, style_prompt?, style_tags?, weight?, ref_glyph?, sets? } → สร้างใหม่ — vector.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAuditFor } from "@/lib/audit";
import { glyphsOfSets } from "@/lib/font-creator/glyphs";
import { GLYPHS, PROJECTS, PROJECT_SELECT, cleanProjectPatch, toProject } from "@/lib/font-creator/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.view"); if (denied) return denied;
  const trash = request.nextUrl.searchParams.get("trash") === "1";
  const admin = supabaseAdmin();
  let q = admin.from(PROJECTS).select(PROJECT_SELECT);
  q = trash ? q.not("deleted_at", "is", null).order("deleted_at", { ascending: false }) : q.is("deleted_at", null).order("updated_at", { ascending: false });
  const { data, error } = await q.limit(300);
  if (error) return bad("โหลดรายการฟอนต์ไม่สำเร็จ กรุณาลองใหม่", 500);
  const rows = (data ?? []).map((r) => toProject(r as Record<string, unknown>));
  if (rows.length) {
    const { data: gs } = await admin.from(GLYPHS).select("project_id, status, ch").in("project_id", rows.map((r) => r.id)).gt("status", 0).limit(20000);
    for (const p of rows) {
      const mine = (gs ?? []).filter((g) => g.project_id === p.id);
      const inSets = new Set(glyphsOfSets(p.sets).map((g) => g.ch));
      p.counts = { approved: mine.filter((g) => g.status === 3 && inSets.has(g.ch)).length, drawn: mine.length, total: inSets.size };
    }
  }
  return NextResponse.json({ data: rows, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const { patch, error } = cleanProjectPatch({ name: b.name ?? "", ...b });
  if (error) return bad(error);
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const { data, error: e } = await admin.from(PROJECTS).insert({
    ...patch, created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name,
  }).select(PROJECT_SELECT).single();
  if (e || !data) return bad("สร้างฟอนต์ไม่สำเร็จ กรุณาลองใหม่", 500);
  const row = toProject(data as Record<string, unknown>);
  await writeAuditFor(request, admin, { action: "create", entityType: PROJECTS, entityId: row.id, metadata: { name: row.name, weight: row.weight, sets: row.sets } });
  return NextResponse.json({ data: row, error: null });
}
