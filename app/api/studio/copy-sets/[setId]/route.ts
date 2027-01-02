/**
 * 🎨 Creative Studio รอบ 10 — แก้/ลบ ชุดในคลังข้อความ
 * PATCH  /api/studio/copy-sets/<id> { starred?, note?, values?, restore? } → { data: CopyLibItem }  (restore = กู้จากถังขยะ)
 * DELETE /api/studio/copy-sets/<id> → ย้ายไปถังขยะ (deleted_at) · กู้ได้
 * สิทธิ์ studio.edit · audit studio_copy_update / studio_copy_delete (changes จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { STUDIO_EDIT, isUuid } from "@/lib/creative-studio";
import { COPY_SETS_TABLE, cleanLibValues } from "@/lib/creative-studio-copy";
import { loadCopyLib } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ setId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function load(id: string) {
  const admin = supabaseAdmin();
  const { data } = await admin.from(COPY_SETS_TABLE).select("id, starred, note, values, deleted_at").eq("id", id).maybeSingle();
  return { admin, row: data as { id: string; starred: boolean; note: string; values: unknown; deleted_at: string | null } | null };
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const { setId } = await ctx.params;
  if (!isUuid(setId)) return bad(t("ไม่พบชุดข้อความนี้", "Text set not found"), 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const { admin, row } = await load(setId);
  if (!row) return bad(t("ไม่พบชุดข้อความนี้", "Text set not found"), 404);
  const patch: Record<string, unknown> = {};
  if (typeof b.starred === "boolean") patch.starred = b.starred;
  if (typeof b.note === "string") patch.note = b.note.slice(0, 200);
  if (b.values !== undefined) { const v = cleanLibValues(b.values); if (!v) return bad(t("ชุดนี้ไม่มีข้อความ", "This set has no text")); patch.values = v; }
  if (b.restore === true) patch.deleted_at = null;
  if (!Object.keys(patch).length) return bad(t("ไม่มีอะไรเปลี่ยน", "Nothing has changed"));
  if (row.deleted_at && b.restore !== true) return bad(t("ชุดนี้อยู่ในถังขยะ — กู้คืนก่อน", "This set is in the trash — restore it first"), 409);
  const { error } = await admin.from(COPY_SETS_TABLE).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", setId);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const before = { starred: row.starred, note: row.note, values: row.values, deleted_at: row.deleted_at };
  await writeAuditFor(request, admin, { action: "studio_copy_update", entityType: COPY_SETS_TABLE, entityId: setId, metadata: { changes: auditDiff(before, { ...before, ...patch }) } });
  return NextResponse.json({ data: (await loadCopyLib(admin, { ids: [setId] }))[0] ?? null, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const { setId } = await ctx.params;
  if (!isUuid(setId)) return bad(t("ไม่พบชุดข้อความนี้", "Text set not found"), 404);
  const { admin, row } = await load(setId);
  if (!row) return bad(t("ไม่พบชุดข้อความนี้", "Text set not found"), 404);
  if (row.deleted_at) return NextResponse.json({ data: { id: setId }, error: null });
  const now = new Date().toISOString();
  const { error } = await admin.from(COPY_SETS_TABLE).update({ deleted_at: now, updated_at: now }).eq("id", setId);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
  await writeAuditFor(request, admin, { action: "studio_copy_delete", entityType: COPY_SETS_TABLE, entityId: setId, metadata: { changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { id: setId }, error: null });
}
