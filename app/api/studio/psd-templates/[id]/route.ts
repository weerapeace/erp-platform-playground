/**
 * PATCH  /api/studio/psd-templates/<id>  → { name?, name_en?, note?, note_en?, lesson? } แก้ข้อมูล
 *          | { action: "approve" }   เปิดให้ทีมใช้ (รุ่นเก่ารหัสเดียวกันย้ายไปถังขยะ กู้คืนได้) — studio.approve
 *          | { action: "unpublish" } เอากลับเป็นร่าง — studio.approve
 *          | { action: "restore" }   กู้จากถังขยะ (กลับมาเป็นร่าง)
 * DELETE /api/studio/psd-templates/<id>  → ถังขยะ · ?hard=1 = ลบถาวร (studio.manage · เฉพาะที่ไม่มีงานใช้อยู่ · ไฟล์ใน Drive ไม่ถูกลบ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_APPROVE, STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { PSD_JOBS_TABLE, PSD_TEMPLATES_TABLE, cleanTplEdit } from "@/lib/studio-psd-templates";
import { finishSizeRequests, reopenSizeRequests } from "@/lib/studio-size-requests-server";
import { loadPsdTemplates, requestUserId } from "@/lib/studio-psd-templates-server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return null;
  const { data } = await supabaseAdmin().from(PSD_TEMPLATES_TABLE).select("*").eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบเทมเพลตนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const action = body.action == null ? "update" : String(body.action);
  if (!["update", "approve", "unpublish", "restore"].includes(action)) return bad("ไม่รู้จักคำสั่งนี้");
  const need = action === "approve" || action === "unpublish" ? STUDIO_APPROVE : STUDIO_EDIT;
  if (!(await apiCan(request, need))) return bad(need === STUDIO_APPROVE ? "เปิดใช้เทมเพลตได้เฉพาะคนที่มีสิทธิ์อนุมัติ" : "ไม่มีสิทธิ์แก้เทมเพลต", 403);
  const admin = supabaseAdmin(), id = before.id as string, now = new Date().toISOString();
  if (action !== "restore" && !before.is_active) return bad("เทมเพลตนี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
  let patch: Record<string, unknown>;
  if (action === "approve") patch = { status: "live", approved_by: await requestUserId(request), approved_at: now };
  else if (action === "unpublish") patch = { status: "draft", approved_by: null, approved_at: null };
  else if (action === "restore") patch = { is_active: true, deleted_at: null, status: "draft", approved_by: null, approved_at: null };
  else { const r = cleanTplEdit(body); if (!r.ok) return bad(r.error); patch = r.patch; }
  if (!Object.keys(patch).length) return bad("ไม่มีอะไรให้บันทึก");
  const { error } = await admin.from(PSD_TEMPLATES_TABLE).update({ ...patch, updated_at: now }).eq("id", id);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, { action, entityType: PSD_TEMPLATES_TABLE, entityId: id, metadata: { code: before.code, version_no: before.version_no, ...auditChangeMeta(before, patch) } });
  let replaced: string[] = [];
  if (action === "unpublish") await reopenSizeRequests(admin, id);
  if (action === "approve") {
    const { data: old } = await admin.from(PSD_TEMPLATES_TABLE).update({ is_active: false, deleted_at: now, updated_at: now })
      .eq("code", before.code as string).eq("status", "live").eq("is_active", true).neq("id", id).select("id");
    replaced = ((old ?? []) as { id: string }[]).map((x) => x.id);
    for (const o of replaced) await writeAuditFor(request, admin, { action: "archive", entityType: PSD_TEMPLATES_TABLE, entityId: o, metadata: { code: before.code, replaced_by: id } });
    await finishSizeRequests(request, admin, { id, code: String(before.code), name: String(before.name), sizes: Array.isArray(before.sizes) ? (before.sizes as { key: string }[]) : [] }, patch.approved_by as string | null);
  }
  return NextResponse.json({ data: (await loadPsdTemplates(admin, { ids: [id] }))[0] ?? null, replaced, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบเทมเพลตนี้", 404);
  const admin = supabaseAdmin(), id = before.id as string, now = new Date().toISOString();
  if (new URL(request.url).searchParams.get("hard") === "1") {
    if (!(await apiCan(request, STUDIO_MANAGE))) return bad("ลบถาวรได้เฉพาะหัวหน้า", 403);
    if (before.is_active) return bad("ลบเข้าถังขยะก่อน แล้วค่อยลบถาวร", 409);
    const { count } = await admin.from(PSD_JOBS_TABLE).select("id", { count: "exact", head: true }).eq("template_id", id);
    if (count) return bad(`มีงาน ${count} ชิ้นที่ทำจากเทมเพลตนี้ — ลบถาวรไม่ได้ เก็บไว้ในถังขยะแทน`, 409);
    const { error } = await admin.from(PSD_TEMPLATES_TABLE).delete().eq("id", id);
    if (error) return bad(friendlyDbError(error.message));
    await writeAuditFor(request, admin, { action: "delete", entityType: PSD_TEMPLATES_TABLE, entityId: id, metadata: { hard: true, before } });
    return NextResponse.json({ data: { id }, error: null });
  }
  if (before.status === "live" && !(await apiCan(request, STUDIO_APPROVE))) return bad("เทมเพลตที่เปิดใช้แล้ว ลบได้เฉพาะคนที่มีสิทธิ์อนุมัติ", 403);
  const { error } = await admin.from(PSD_TEMPLATES_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", id);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, { action: "archive", entityType: PSD_TEMPLATES_TABLE, entityId: id, metadata: { code: before.code, version_no: before.version_no, name: before.name } });
  return NextResponse.json({ data: { id }, error: null });
}
