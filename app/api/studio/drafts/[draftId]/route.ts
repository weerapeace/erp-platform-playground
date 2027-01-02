/**
 * 🎨 Creative Studio รอบ 3 — แบบร่าง / แม่แบบ 1 ชิ้น
 * GET    /api/studio/drafts/<id>   → { data: StudioDraft }
 * PATCH  /api/studio/drafts/<id>   → { docs?, sizes?, name?, status?, expected_updated_at? }   บันทึกงาน / เพิ่ม-ลดขนาด / เปลี่ยนชื่อ / ส่งตรวจ
 *                                    { restore: true } = กู้คืนจากถังขยะ
 *   expected_updated_at = เวลาที่โหลดมา · มีคนบันทึกทับไปก่อน = 409 (ไม่ทับงานคนอื่นเงียบ ๆ)
 * DELETE /api/studio/drafts/<id>   → ลบแบบเก็บไว้ก่อน · ?hard=1 = ลบถาวร (ของในถังขยะ + studio.manage)
 * สิทธิ์ studio.edit · อนุมัติ/ส่งกลับแก้ = studio.approve · audit ทุกการเขียน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_APPROVE, STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW, cleanSizes, isUuid } from "@/lib/creative-studio";
import { STUDIO_DRAFTS_TABLE, canSetDraftStatus, cleanDocs, cleanDraftName, cleanDraftSizes, isDraftStatus, type DraftStatus } from "@/lib/creative-studio-drafts";
import { loadStudioDrafts } from "@/lib/creative-studio-server";
import { reviewActorFrom, syncSubtaskFromDraft } from "@/lib/creative-studio-review-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ draftId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function load(ctx: Ctx) {
  const { draftId } = await ctx.params;
  if (!isUuid(draftId)) return null;
  const { data } = await supabaseAdmin().from(STUDIO_DRAFTS_TABLE).select("*").eq("id", draftId).maybeSingle();
  return data ? { id: draftId, before: data as Record<string, unknown> } : null;
}
const one = async (id: string) => (await loadStudioDrafts(supabaseAdmin(), { ids: [id] }))[0] ?? null;
const label = (b: Record<string, unknown>) => (b.kind === "template" ? { th: "แม่แบบ", en: "template" } : { th: "แบบร่าง", en: "draft" });

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  return NextResponse.json({ data: await one(r.id), error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const meta = { project_id: r.before.project_id, kind: r.before.kind, name: r.before.name, version_no: r.before.version_no };

  if (body.restore === true) {
    if (!r.before.is_active) {
      const { error } = await admin.from(STUDIO_DRAFTS_TABLE).update({ is_active: true, deleted_at: null, updated_at: now, updated_by: uid }).eq("id", r.id);
      if (error) return bad(friendlyDbError(error.message, reqLang(request)));
      await writeAuditFor(request, admin, { action: "restore", entityType: STUDIO_DRAFTS_TABLE, entityId: r.id, metadata: meta });
    }
    return NextResponse.json({ data: await one(r.id), error: null });
  }
  if (!r.before.is_active) return bad(t(`${label(r.before).th}นี้อยู่ในถังขยะ — กู้คืนก่อนแก้`, `This ${label(r.before).en} is in the trash — restore it before editing`), 409);
  if (typeof body.expected_updated_at === "string" && new Date(body.expected_updated_at).getTime() !== new Date(r.before.updated_at as string).getTime()) {
    return bad(t("มีคนบันทึกแบบร่างนี้ไปก่อนแล้ว — โหลดใหม่ก่อน (งานที่ยังไม่บันทึกจะยังอยู่ในหน้าจนกว่าจะกดโหลดใหม่)", "Someone else saved this draft first — reload first (your unsaved work stays on the page until you press Reload)"), 409);
  }

  const patch: Record<string, unknown> = {};
  if ("name" in body) {
    const n = cleanDraftName(body.name);
    if (!n) return bad(t("ต้องมีชื่อ", "A name is required"));
    patch.name = n;
  }
  let sizes = (() => { const s = runInLang(reqLang(request), () => cleanSizes(r.before.sizes, { allowEmpty: true })); return s.ok ? s.sizes : []; })();
  if ("sizes" in body) {
    const s = runInLang(reqLang(request), () => cleanDraftSizes(body.sizes));
    if (!s.ok) return bad(s.error);
    sizes = s.sizes; patch.sizes = sizes;
  }
  if ("docs" in body || "sizes" in body) patch.docs = cleanDocs("docs" in body ? body.docs : r.before.docs, sizes);
  if ("status" in body) {
    if (r.before.kind !== "draft") return bad(t("แม่แบบไม่มีสถานะ", "Templates have no status"));
    if (!isDraftStatus(body.status)) return bad(t("สถานะไม่ถูกต้อง", "The status is not valid"));
    const from = (isDraftStatus(r.before.status) ? r.before.status : "draft") as DraftStatus;
    const to = body.status, approve = await apiCan(request, STUDIO_APPROVE);
    const ok = runInLang(reqLang(request), () => canSetDraftStatus(from, to, { approve }));
    if (!ok.ok) return bad(ok.error, 403);
    patch.status = body.status;
    // รอบ 6: แบบร่างที่ส่งตรวจในใบงาน Creative → งานย่อยเปลี่ยนตาม (อนุมัติ/ขอแก้ ใช้กติกาสิทธิ์งานย่อยเดิม · ไม่ผ่าน = ไม่เปลี่ยนทั้งคู่)
    if (from !== body.status) {
      const { actor, can } = await reviewActorFrom(request);
      const s = await syncSubtaskFromDraft(admin, r.id, body.status, actor, can, typeof body.comment === "string" ? body.comment.slice(0, 500) : null);
      if (!s.ok) return bad(s.error, s.status);
    }
  }
  if (!Object.keys(patch).length) return bad(t("ไม่มีอะไรเปลี่ยน", "Nothing has changed"));
  const { error } = await admin.from(STUDIO_DRAFTS_TABLE).update({ ...patch, updated_at: now, updated_by: uid }).eq("id", r.id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  await writeAuditFor(request, admin, {
    action: "update", entityType: STUDIO_DRAFTS_TABLE, entityId: r.id,
    metadata: { ...meta, ...auditChangeMeta(r.before, patch, { opaque: ["docs"] }) },
  });
  return NextResponse.json({ data: await one(r.id), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  const admin = supabaseAdmin();
  const meta = { project_id: r.before.project_id, kind: r.before.kind, name: r.before.name, version_no: r.before.version_no };
  if (new URL(request.url).searchParams.get("hard") === "1") {
    if (!(await apiCan(request, STUDIO_MANAGE))) return bad(t("ลบถาวรได้เฉพาะหัวหน้า", "Only managers can delete permanently"), 403);
    if (r.before.is_active) return bad(t("ลบเข้าถังขยะก่อน แล้วค่อยลบถาวร", "Move it to the trash first, then delete permanently"), 409);
    const { error } = await admin.from(STUDIO_DRAFTS_TABLE).delete().eq("id", r.id);
    if (error) return bad(friendlyDbError(error.message, reqLang(request)));
    await writeAuditFor(request, admin, { action: "delete", entityType: STUDIO_DRAFTS_TABLE, entityId: r.id, metadata: { ...meta, hard: true, before: r.before } });
    return NextResponse.json({ data: { id: r.id }, error: null });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from(STUDIO_DRAFTS_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", r.id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  await writeAuditFor(request, admin, { action: "archive", entityType: STUDIO_DRAFTS_TABLE, entityId: r.id, metadata: meta });
  return NextResponse.json({ data: { id: r.id }, error: null });
}
