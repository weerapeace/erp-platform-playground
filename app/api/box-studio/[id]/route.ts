/**
 * 📦 Box Studio — งานเดียว
 * GET    /api/box-studio/<id>                 → { data: งานเต็ม + versions (ไม่มี doc ของแต่ละเวอร์ชัน) }
 * GET    /api/box-studio/<id>?version=<vid>   → { data: { version, label, doc } } (ไว้ "เปิดเวอร์ชันนี้")
 * PATCH  /api/box-studio/<id>                 → { doc?, label?, base_version?, name?, owner_name?, note?, status?, trials?, is_active? }
 *          ส่ง doc = บันทึกแบบ → เวอร์ชันใหม่ (base_version ไม่ตรงของล่าสุด = มีคนบันทึกแทรก → 409 ไม่ทับ)
 *          status = ผู้ใช้ยืนยันเอง (ร่าง / ตัดทดลอง / ผ่านการทดลอง) · is_active:true = กู้คืนจากถังขยะ
 * DELETE /api/box-studio/<id>                 → ย้ายเข้าถังขยะ · ?hard=1 = ลบถาวร (เฉพาะของในถังขยะ)
 * สิทธิ์ view / edit · audit ทุกการเขียน (changes: จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { BOX_STUDIO_EDIT, BOX_STUDIO_VIEW, GENERATOR_VERSION, cleanTrials, type BoxDoc } from "@/lib/box-studio";
import { bad, cleanMeta, docDiffText, PROJECT_COLS, readDoc, UUID } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };

async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return null;
  const { data } = await supabaseAdmin().from("box_projects").select(PROJECT_COLS).eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}
const full = (row: Record<string, unknown>) => {
  const c = readDoc(row.doc);
  return { ...row, doc: c.ok ? c.doc : null, trials: cleanTrials(row.trials) };
};

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, BOX_STUDIO_VIEW); if (denied) return denied;
  const row = await load(ctx);
  if (!row) return bad("ไม่พบงานนี้", 404);
  const admin = supabaseAdmin();
  const vid = new URL(request.url).searchParams.get("version");
  if (vid) {
    if (!UUID.test(vid)) return bad("ไม่พบเวอร์ชันนี้", 404);
    const { data: v } = await admin.from("box_project_versions").select("id, version, label, doc, generator_version, created_by, created_at")
      .eq("id", vid).eq("project_id", row.id as string).maybeSingle();
    if (!v) return bad("ไม่พบเวอร์ชันนี้", 404);
    const c = readDoc(v.doc);
    return NextResponse.json({ data: { ...v, doc: c.ok ? c.doc : null }, error: null });
  }
  const { data: versions } = await admin.from("box_project_versions").select("id, version, label, generator_version, created_by, created_at")
    .eq("project_id", row.id as string).order("version", { ascending: false }).limit(200);
  return NextResponse.json({ data: { ...full(row), versions: versions ?? [] }, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, BOX_STUDIO_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบงานนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const meta = cleanMeta(body, true);
  if (!meta.ok) return bad(meta.error);
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();
  const out: Record<string, unknown> = { ...meta.patch, updated_at: now, updated_by: actor.name };
  if (Array.isArray(out.trials)) out.trials = (out.trials as { by: string | null }[]).map((r) => (r.by ? r : { ...r, by: actor.name }));   // ผู้บันทึกผลทดลอง = คนที่ล็อกอิน
  if (meta.patch.is_active === true) out.deleted_at = null;
  if (meta.patch.is_active === false) out.deleted_at = now;

  let diff: string[] | null = null;
  let newVersion: number | null = null;
  let newDoc: BoxDoc | null = null;
  if (body.doc !== undefined) {
    const c = readDoc(body.doc);
    if (!c.ok) return bad(c.error);
    const cur = Number(before.version ?? 0);
    if (typeof body.base_version === "number" && body.base_version !== cur) {
      return bad(`มีคนบันทึกงานนี้แทรก (เวอร์ชัน ${cur}) — เปิดงานใหม่เพื่อดูของล่าสุดก่อน งานของคุณยังอยู่ในหน้าจอ`, 409);
    }
    newDoc = { ...c.doc, generatorVersion: GENERATOR_VERSION };
    const prev = readDoc(before.doc);
    diff = docDiffText(prev.ok ? prev.doc : null, newDoc);
    newVersion = cur + 1;
    out.doc = newDoc;
    out.template_id = newDoc.templateId;
    out.version = newVersion;
  }
  const label = typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 120) : null;

  let q = admin.from("box_projects").update(out).eq("id", before.id as string);
  if (newVersion !== null) q = q.eq("version", Number(before.version ?? 0));   // กันบันทึกชนกัน
  const { data, error } = await q.select(PROJECT_COLS).maybeSingle();
  if (error) return bad(friendlyDbError(error.message));
  if (!data) return bad("มีคนบันทึกงานนี้แทรก — เปิดงานใหม่เพื่อดูของล่าสุดก่อน", 409);
  if (newVersion !== null && newDoc) {
    await admin.from("box_project_versions").insert({ project_id: before.id, version: newVersion, label, doc: newDoc, generator_version: GENERATOR_VERSION, created_by: actor.name });
  }

  const action = meta.patch.is_active === true && before.is_active === false ? "restore"
    : meta.patch.is_active === false && before.is_active ? "archive" : "update";
  const { trials: _t, ...metaForAudit } = meta.patch;
  await writeAuditFor(request, admin, {
    action, entityType: "box_projects", entityId: before.id as string,
    metadata: {
      name: data.name, ...auditChangeMeta(before, metaForAudit),
      ...(meta.patch.trials !== undefined ? { trials: `${(meta.patch.trials as unknown[]).length} รายการ` } : {}),
      ...(diff ? { version: newVersion, doc_changes: diff, label } : {}),
    },
  });
  return NextResponse.json({ data: full(data as Record<string, unknown>), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, BOX_STUDIO_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบงานนี้", 404);
  const hard = new URL(request.url).searchParams.get("hard") === "1";
  const admin = supabaseAdmin();
  const name = before.name as string;
  if (hard) {
    if (before.is_active) return bad("ลบถาวรได้เฉพาะงานที่อยู่ในถังขยะ — ย้ายเข้าถังขยะก่อน", 409);
    const { error } = await admin.from("box_projects").delete().eq("id", before.id as string);
    if (error) return bad(friendlyDbError(error.message));
    await writeAuditFor(request, admin, { action: "delete", entityType: "box_projects", entityId: before.id as string, metadata: { hard: true, name, snapshot: { name, version: before.version, doc: before.doc, trials: before.trials } } });
    return NextResponse.json({ id: before.id, error: null });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from("box_projects").update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", before.id as string);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, { action: "archive", entityType: "box_projects", entityId: before.id as string, metadata: { hard: false, name } });
  return NextResponse.json({ id: before.id, error: null });
}
