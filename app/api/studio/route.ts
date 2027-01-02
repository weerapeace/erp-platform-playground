/**
 * 🎨 Creative Studio — รายการโปรเจกต์ + สร้างใหม่
 * GET  /api/studio            → { data: โปรเจกต์ที่ใช้อยู่, sizes: ชุดขนาด, brands, can: {edit, approve, manage} }
 * GET  /api/studio?trash=1    → โปรเจกต์ในถังขยะ
 * GET  /api/studio?task=<id>  → เฉพาะโปรเจกต์ที่ผูกใบงานนี้ (กล่องในลิ้นชักงาน) → { data, can }
 * POST /api/studio            body = ช่องโปรเจกต์ (lib/creative-studio cleanProjectBody) → { data: row }
 * POST /api/studio {duplicate_of: id} → ทำซ้ำโปรเจกต์ (เริ่มเป็นร่าง)
 * สิทธิ์ studio.view (อ่าน) · studio.edit (สร้าง) · audit create
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_APPROVE, STUDIO_EDIT, STUDIO_MANAGE, STUDIO_TABLE, STUDIO_VIEW, cleanProjectBody, duplicateBody, isUuid } from "@/lib/creative-studio";
import { loadStudioProjects, loadStudioSizes } from "@/lib/creative-studio-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const trash = sp.get("trash") === "1";
  const admin = supabaseAdmin();
  const taskId = sp.get("task");
  if (taskId !== null) {
    if (!isUuid(taskId)) return bad(t("ใบงานไม่ถูกต้อง", "The task is not valid"));
    try {
      const [rows, edit] = await Promise.all([loadStudioProjects(admin, { taskId }), apiCan(request, STUDIO_EDIT)]);
      return NextResponse.json({ data: rows, can: { edit }, error: null });
    } catch { return NextResponse.json({ data: [], error: t("โหลดโปรเจกต์ไม่สำเร็จ", "Could not load projects") }, { status: 500 }); }
  }
  try {
    const [rows, sizes, brands, edit, approve, manage] = await Promise.all([
      loadStudioProjects(admin, { trash }),
      loadStudioSizes(admin),
      admin.from("brands").select("id, name").eq("is_active", true).order("name"),
      apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_APPROVE), apiCan(request, STUDIO_MANAGE),
    ]);
    return NextResponse.json({ data: rows, sizes, brands: brands.data ?? [], can: { edit, approve, manage }, error: null });
  } catch (e) {
    return NextResponse.json({ data: [], error: t("โหลดโปรเจกต์ไม่สำเร็จ กรุณาลองใหม่", "Could not load projects. Please try again"), details: (e as Error).message }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin();
  let userId: string | null = null;
  try { userId = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* ไม่มีตัวตน */ }

  let insert: Record<string, unknown>;
  let fromId: string | null = null;
  if (body.duplicate_of !== undefined) {
    if (!isUuid(body.duplicate_of)) return bad(t("ไม่พบโปรเจกต์ต้นฉบับ", "Original project not found"), 404);
    const { data: src } = await admin.from(STUDIO_TABLE).select("*").eq("id", body.duplicate_of).maybeSingle();
    if (!src) return bad(t("ไม่พบโปรเจกต์ต้นฉบับ", "Original project not found"), 404);
    insert = duplicateBody(src as Record<string, unknown>);
    fromId = String(src.id);
  } else {
    const v = runInLang(reqLang(request), () => cleanProjectBody(body, false));
    if (!v.ok) return bad(v.error);
    insert = { ...v.patch, status: "draft" };
  }
  const { data, error } = await admin.from(STUDIO_TABLE).insert({ ...insert, created_by: userId, is_active: true }).select("id, name").single();
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  await writeAuditFor(request, admin, {
    action: "create", entityType: STUDIO_TABLE, entityId: data.id,
    metadata: { name: data.name, ...(fromId ? { duplicated_from: fromId } : {}) },
  });
  const [row] = await loadStudioProjects(admin, { ids: [data.id] });
  return NextResponse.json({ data: row ?? null, error: null });
}
