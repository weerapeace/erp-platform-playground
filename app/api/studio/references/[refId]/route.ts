/**
 * 🎨 Creative Studio รอบ 2 — รูปตัวอย่าง 1 รูป
 * PATCH  /api/studio/references/<refId>   → { source_url?, ai_result? }  แก้ลิงก์หน้าต้นทาง / แก้ผลอ่าน (สี · กล่อง · ฟอนต์ · อารมณ์)
 *                                          { restore: true } = กู้คืนจากถังขยะ
 * DELETE /api/studio/references/<refId>   → ลบแบบเก็บไว้ก่อน · ?hard=1 = ลบถาวร (ของในถังขยะ + studio.manage) — รูปในคลังกลางไม่ถูกลบ
 * สิทธิ์ studio.edit · audit ทุกการเขียน (changes: จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_MANAGE, isUuid } from "@/lib/creative-studio";
import { STUDIO_REFS_TABLE, cleanSourceUrl, normalizeResult } from "@/lib/creative-studio-refs";
import { loadStudioRefs } from "@/lib/creative-studio-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ refId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function load(ctx: Ctx) {
  const { refId } = await ctx.params;
  if (!isUuid(refId)) return null;
  const { data } = await supabaseAdmin().from(STUDIO_REFS_TABLE).select("*").eq("id", refId).maybeSingle();
  return data ? { id: refId, before: data as Record<string, unknown> } : null;
}

const one = async (projectId: string, id: string) => (await loadStudioRefs(supabaseAdmin(), projectId, { ids: [id] }))[0] ?? null;

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad("ไม่พบรูปตัวอย่างนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const projectId = r.before.project_id as string;

  if (body.restore === true) {
    if (!r.before.is_active) {
      const { error } = await admin.from(STUDIO_REFS_TABLE).update({ is_active: true, deleted_at: null, updated_at: now }).eq("id", r.id);
      if (error) return bad(friendlyDbError(error.message));
      await writeAuditFor(request, admin, { action: "restore", entityType: STUDIO_REFS_TABLE, entityId: r.id, metadata: { project_id: projectId } });
    }
    return NextResponse.json({ data: await one(projectId, r.id), error: null });
  }
  if (!r.before.is_active) return bad("รูปนี้อยู่ในถังขยะ — กู้คืนก่อนแก้", 409);

  const patch: Record<string, unknown> = {};
  if ("source_url" in body) {
    const s = cleanSourceUrl(body.source_url);
    if (!s.ok) return bad(s.error);
    patch.source_url = s.url;
  }
  if ("ai_result" in body) {
    patch.ai_result = body.ai_result === null ? null : normalizeResult(body.ai_result);
    patch.ai_edited_at = now;
  }
  if (!Object.keys(patch).length) return bad("ไม่มีอะไรเปลี่ยน");
  const { error } = await admin.from(STUDIO_REFS_TABLE).update({ ...patch, updated_at: now }).eq("id", r.id);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, {
    action: "update", entityType: STUDIO_REFS_TABLE, entityId: r.id,
    metadata: { project_id: projectId, ...auditChangeMeta(r.before, patch, { opaque: [] }) },
  });
  return NextResponse.json({ data: await one(projectId, r.id), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad("ไม่พบรูปตัวอย่างนี้", 404);
  const admin = supabaseAdmin();
  const projectId = r.before.project_id as string;
  if (new URL(request.url).searchParams.get("hard") === "1") {
    if (!(await apiCan(request, STUDIO_MANAGE))) return bad("ลบถาวรได้เฉพาะหัวหน้า", 403);
    if (r.before.is_active) return bad("ลบเข้าถังขยะก่อน แล้วค่อยลบถาวร", 409);
    const { error } = await admin.from(STUDIO_REFS_TABLE).delete().eq("id", r.id);
    if (error) return bad(friendlyDbError(error.message));
    await writeAuditFor(request, admin, { action: "delete", entityType: STUDIO_REFS_TABLE, entityId: r.id, metadata: { project_id: projectId, hard: true, before: r.before } });
    return NextResponse.json({ data: { id: r.id }, error: null });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from(STUDIO_REFS_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", r.id);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, { action: "archive", entityType: STUDIO_REFS_TABLE, entityId: r.id, metadata: { project_id: projectId, asset_id: r.before.asset_id } });
  return NextResponse.json({ data: { id: r.id }, error: null });
}
