/**
 * 🎨 Creative Studio — แก้ / ลบ โปรเจกต์เดียว
 * PATCH  /api/studio/<id>          → ส่งเฉพาะช่องที่แก้ · restore:true = กู้คืนจากถังขยะ
 *                                    เปลี่ยนสถานะเป็น/จาก อนุมัติ·ส่งแล้ว ต้องมี studio.approve (lib/creative-studio canSetStatus)
 * DELETE /api/studio/<id>          → ลบแบบเก็บไว้ก่อน (ย้ายเข้าถังขยะ)
 * DELETE /api/studio/<id>?hard=1   → ลบถาวร — เฉพาะของในถังขยะ + สิทธิ์ studio.manage
 * สิทธิ์ studio.edit · audit ทุกการเขียน (changes: จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_APPROVE, STUDIO_EDIT, STUDIO_MANAGE, STUDIO_TABLE, canSetStatus, cleanProjectBody, isStudioStatus, isUuid } from "@/lib/creative-studio";
import { loadStudioProjects } from "@/lib/creative-studio-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return null;
  const { data } = await supabaseAdmin().from(STUDIO_TABLE).select("*").eq("id", id).maybeSingle();
  return data ? { id, before: data as Record<string, unknown> } : null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin();
  const now = new Date().toISOString();

  // กู้คืนจากถังขยะ
  if (body.restore === true) {
    if (r.before.is_active) return NextResponse.json({ data: (await loadStudioProjects(admin, { ids: [r.id] }))[0] ?? null, error: null });
    const { error } = await admin.from(STUDIO_TABLE).update({ is_active: true, deleted_at: null, updated_at: now }).eq("id", r.id);
    if (error) return bad(friendlyDbError(error.message, reqLang(request)));
    await writeAuditFor(request, admin, { action: "restore", entityType: STUDIO_TABLE, entityId: r.id, metadata: { name: r.before.name } });
    return NextResponse.json({ data: (await loadStudioProjects(admin, { ids: [r.id] }))[0] ?? null, error: null });
  }
  if (!r.before.is_active) return bad(t("โปรเจกต์นี้อยู่ในถังขยะ — กู้คืนก่อนแก้", "This project is in the trash — restore it before editing"), 409);

  const v = runInLang(reqLang(request), () => cleanProjectBody(body, true));
  if (!v.ok) return bad(v.error);
  const patch: Record<string, unknown> = { ...v.patch };
  if (!Object.keys(patch).length) return bad(t("ไม่มีอะไรเปลี่ยน", "Nothing has changed"));

  if (v.patch.status && v.patch.status !== r.before.status) {
    const from = isStudioStatus(r.before.status) ? r.before.status : "draft";
    const approve = await apiCan(request, STUDIO_APPROVE);
    const can = runInLang(reqLang(request), () => canSetStatus(from, v.patch.status!, { approve }));
    if (!can.ok) return bad(can.error, 403);
    if (v.patch.status === "approved") {
      let uid: string | null = null;
      try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
      patch.approved_by = uid; patch.approved_at = now;
    } else if (from === "approved" && v.patch.status !== "sent") {
      patch.approved_by = null; patch.approved_at = null;
    }
  }

  const { error } = await admin.from(STUDIO_TABLE).update({ ...patch, updated_at: now }).eq("id", r.id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  const action = v.patch.status === "approved" && r.before.status !== "approved" ? "approve" : "update";
  await writeAuditFor(request, admin, {
    action, entityType: STUDIO_TABLE, entityId: r.id,
    metadata: { name: (patch.name as string) ?? r.before.name, ...auditChangeMeta(r.before, v.patch, { opaque: ["sizes"] }) },
  });
  return NextResponse.json({ data: (await loadStudioProjects(admin, { ids: [r.id] }))[0] ?? null, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  const hard = new URL(request.url).searchParams.get("hard") === "1";
  const admin = supabaseAdmin();
  const name = r.before.name;
  if (hard) {
    const deniedManage = await guardApi(request, STUDIO_MANAGE); if (deniedManage) return deniedManage;
    if (r.before.is_active) return bad(t("ลบถาวรได้เฉพาะโปรเจกต์ที่อยู่ในถังขยะ — ย้ายเข้าถังขยะก่อน", "Only projects in the trash can be deleted permanently — move it to the trash first"), 409);
    const { error } = await admin.from(STUDIO_TABLE).delete().eq("id", r.id);
    if (error) return bad(friendlyDbError(error.message, reqLang(request)));
    await writeAuditFor(request, admin, { action: "delete", entityType: STUDIO_TABLE, entityId: r.id, metadata: { hard: true, name, snapshot: r.before } });
    return NextResponse.json({ id: r.id, error: null });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from(STUDIO_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", r.id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  await writeAuditFor(request, admin, { action: "archive", entityType: STUDIO_TABLE, entityId: r.id, metadata: { name } });
  return NextResponse.json({ id: r.id, error: null });
}
