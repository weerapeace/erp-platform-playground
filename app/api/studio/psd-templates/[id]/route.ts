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
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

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
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad(t("ไม่พบเทมเพลตนี้", "Template not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const action = body.action == null ? "update" : String(body.action);
  if (!["update", "approve", "unpublish", "restore"].includes(action)) return bad(t("ไม่รู้จักคำสั่งนี้", "Unknown command"));
  const need = action === "approve" || action === "unpublish" ? STUDIO_APPROVE : STUDIO_EDIT;
  if (!(await apiCan(request, need))) return bad(need === STUDIO_APPROVE ? t("เปิดใช้เทมเพลตได้เฉพาะคนที่มีสิทธิ์อนุมัติ", "Only people who can approve may turn templates on") : t("ไม่มีสิทธิ์แก้เทมเพลต", "You do not have permission to edit templates"), 403);
  const admin = supabaseAdmin(), id = before.id as string, now = new Date().toISOString();
  if (action !== "restore" && !before.is_active) return bad(t("เทมเพลตนี้อยู่ในถังขยะ — กู้คืนก่อน", "This template is in the trash — restore it first"), 409);
  let patch: Record<string, unknown>;
  if (action === "approve") patch = { status: "live", approved_by: await requestUserId(request), approved_at: now };
  else if (action === "unpublish") patch = { status: "draft", approved_by: null, approved_at: null };
  else if (action === "restore") patch = { is_active: true, deleted_at: null, status: "draft", approved_by: null, approved_at: null };
  else { const r = runInLang(reqLang(request), () => cleanTplEdit(body)); if (!r.ok) return bad(r.error); patch = r.patch; }
  if (!Object.keys(patch).length) return bad(t("ไม่มีอะไรให้บันทึก", "Nothing to save"));
  const { error } = await admin.from(PSD_TEMPLATES_TABLE).update({ ...patch, updated_at: now }).eq("id", id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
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
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad(t("ไม่พบเทมเพลตนี้", "Template not found"), 404);
  const admin = supabaseAdmin(), id = before.id as string, now = new Date().toISOString();
  if (new URL(request.url).searchParams.get("hard") === "1") {
    if (!(await apiCan(request, STUDIO_MANAGE))) return bad(t("ลบถาวรได้เฉพาะหัวหน้า", "Only managers can delete permanently"), 403);
    if (before.is_active) return bad(t("ลบเข้าถังขยะก่อน แล้วค่อยลบถาวร", "Move it to the trash first, then delete permanently"), 409);
    const { count } = await admin.from(PSD_JOBS_TABLE).select("id", { count: "exact", head: true }).eq("template_id", id);
    if (count) return bad(t(`มีงาน ${count} ชิ้นที่ทำจากเทมเพลตนี้ — ลบถาวรไม่ได้ เก็บไว้ในถังขยะแทน`, `${count} job(s) were made from this template — it cannot be deleted permanently. Keep it in the trash instead`), 409);
    const { error } = await admin.from(PSD_TEMPLATES_TABLE).delete().eq("id", id);
    if (error) return bad(friendlyDbError(error.message, reqLang(request)));
    await writeAuditFor(request, admin, { action: "delete", entityType: PSD_TEMPLATES_TABLE, entityId: id, metadata: { hard: true, before } });
    return NextResponse.json({ data: { id }, error: null });
  }
  if (before.status === "live" && !(await apiCan(request, STUDIO_APPROVE))) return bad(t("เทมเพลตที่เปิดใช้แล้ว ลบได้เฉพาะคนที่มีสิทธิ์อนุมัติ", "Only people who can approve may delete a template in use"), 403);
  const { error } = await admin.from(PSD_TEMPLATES_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  await writeAuditFor(request, admin, { action: "archive", entityType: PSD_TEMPLATES_TABLE, entityId: id, metadata: { code: before.code, version_no: before.version_no, name: before.name } });
  return NextResponse.json({ data: { id }, error: null });
}
