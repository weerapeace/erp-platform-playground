/**
 * 📦 Box Studio — รายการงาน / สร้างงานใหม่
 * GET  /api/box-studio            → { data: งานที่ใช้งาน (สรุป ไม่มี doc เต็ม) }
 * GET  /api/box-studio?trash=1    → งานในถังขยะ
 * POST /api/box-studio            → { name, owner_name?, note?, doc?, copy_of? } สร้างงาน (copy_of = ทำสำเนา) · บันทึกเป็นเวอร์ชัน 1
 * สิทธิ์ view: box_studio.view · เขียน: box_studio.edit · audit ทุกการเขียน · สูตร lib/box-studio
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { BOX_STUDIO_EDIT, BOX_STUDIO_VIEW, defaultDoc, GENERATOR_VERSION, type BoxDoc } from "@/lib/box-studio";
import { bad, cleanMeta, PROJECT_COLS, projectListRow, readDoc, UUID } from "./_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, BOX_STUDIO_VIEW); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const { data, error } = await supabaseAdmin().from("box_projects").select(PROJECT_COLS)
    .eq("is_active", !trash).order("updated_at", { ascending: false }).limit(500);
  if (error) return bad(friendlyDbError(error.message), 500);
  return NextResponse.json({ data: (data ?? []).map((r) => projectListRow(r as Record<string, unknown>)), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, BOX_STUDIO_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const meta = cleanMeta(body, false);
  if (!meta.ok) return bad(meta.error);
  const admin = supabaseAdmin();

  let doc: BoxDoc = defaultDoc();
  let copyFrom: string | null = null;
  if (typeof body.copy_of === "string" && UUID.test(body.copy_of)) {
    const { data: src } = await admin.from("box_projects").select("id, name, doc").eq("id", body.copy_of).maybeSingle();
    if (!src) return bad("ไม่พบงานต้นฉบับ", 404);
    const c = readDoc(src.doc);
    if (c.ok) doc = c.doc;
    copyFrom = src.name as string;
  } else if (body.doc !== undefined) {
    const c = readDoc(body.doc);
    if (!c.ok) return bad(c.error);
    doc = c.doc;
  }
  doc.generatorVersion = GENERATOR_VERSION;

  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from("box_projects").insert({
    name: meta.patch.name, owner_name: meta.patch.owner_name ?? actor.name, note: meta.patch.note ?? null,
    doc, template_id: doc.templateId, version: 1, status: "draft", created_by: actor.name, updated_by: actor.name,
  }).select(PROJECT_COLS).single();
  if (error) return bad(friendlyDbError(error.message));
  await admin.from("box_project_versions").insert({
    project_id: data.id, version: 1, label: copyFrom ? `สำเนาจาก ${copyFrom}` : "สร้างแบบ", doc, generator_version: GENERATOR_VERSION, created_by: actor.name,
  });
  await writeAuditFor(request, admin, {
    action: "create", entityType: "box_projects", entityId: data.id,
    metadata: { name: data.name, ...(copyFrom ? { copy_of: copyFrom } : {}) },
  });
  return NextResponse.json({ data: projectListRow(data as Record<string, unknown>), error: null });
}
