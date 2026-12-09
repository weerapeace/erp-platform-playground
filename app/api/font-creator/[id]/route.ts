/**
 * /api/font-creator/<id> — ฟอนต์ที่กำลังสร้าง 1 ตัว
 *   GET    → { project, glyphs[] } — vector.view
 *   PATCH  { name?, style_desc?, style_prompt?, style_tags?, weight?, ref_glyph?, sets?, test_text?, note? } — vector.edit (audit ค่าเดิม→ใหม่)
 *   DELETE → ย้ายลงถังขยะ (ลบแบบเก็บไว้ก่อน) — vector.edit
 *   POST   { action: "restore" } → กู้คืนจากถังขยะ — vector.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { PROJECTS, PROJECT_SELECT, cleanProjectPatch, loadGlyphRows, loadProject, toGlyph, toProject } from "@/lib/font-creator/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.view"); if (denied) return denied;
  const { id } = await ctx.params;
  const admin = supabaseAdmin();
  const project = await loadProject(admin, id);
  if (!project) return bad("ไม่พบฟอนต์นี้", 404);
  try {
    const glyphs = (await loadGlyphRows(admin, project.id)).map(toGlyph);
    return NextResponse.json({ data: { project, glyphs }, error: null });
  } catch { return bad("โหลดตัวอักษรไม่สำเร็จ กรุณาลองใหม่", 500); }
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { id } = await ctx.params;
  const admin = supabaseAdmin();
  const before = await loadProject(admin, id);
  if (!before) return bad("ไม่พบฟอนต์นี้", 404);
  if (before.deleted_at) return bad("ฟอนต์นี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const { patch, error } = cleanProjectPatch(b);
  if (error) return bad(error);
  if (!Object.keys(patch).length) return NextResponse.json({ data: before, error: null });
  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error: e } = await admin.from(PROJECTS).update({ ...patch, updated_at: new Date().toISOString(), updated_by: actor.id, updated_by_name: actor.name })
    .eq("id", before.id).select(PROJECT_SELECT).single();
  if (e || !data) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  const changes = auditDiff(before as unknown as Record<string, unknown>, patch);
  if (changes.length && !(changes.length === 1 && "test_text" in patch)) {
    await writeAuditFor(request, admin, { action: "update", entityType: PROJECTS, entityId: before.id, metadata: { name: before.name, changes } });
  }
  return NextResponse.json({ data: toProject(data as Record<string, unknown>), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { id } = await ctx.params;
  const admin = supabaseAdmin();
  const p = await loadProject(admin, id);
  if (!p) return bad("ไม่พบฟอนต์นี้", 404);
  const actor = await requestActor(supabaseFromRequest(request));
  const { error } = await admin.from(PROJECTS).update({ deleted_at: new Date().toISOString(), deleted_by: actor.id, deleted_by_name: actor.name }).eq("id", p.id);
  if (error) return bad("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: PROJECTS, entityId: p.id, metadata: { name: p.name, soft: true } });
  return NextResponse.json({ data: { id: p.id }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { id } = await ctx.params;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  if (b.action !== "restore") return bad("ไม่รู้จักคำสั่งนี้");
  const admin = supabaseAdmin();
  const p = await loadProject(admin, id);
  if (!p) return bad("ไม่พบฟอนต์นี้", 404);
  const { error } = await admin.from(PROJECTS).update({ deleted_at: null, deleted_by: null, deleted_by_name: null }).eq("id", p.id);
  if (error) return bad("กู้คืนไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: "restore", entityType: PROJECTS, entityId: p.id, metadata: { name: p.name } });
  return NextResponse.json({ data: { id: p.id }, error: null });
}
