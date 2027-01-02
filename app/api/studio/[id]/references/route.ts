/**
 * 🎨 Creative Studio รอบ 2 — รูปตัวอย่างของโปรเจกต์
 * GET  /api/studio/<id>/references          → { data: StudioRef[], can: { edit, manage } }   (?trash=1 = ถังขยะ)
 * POST /api/studio/<id>/references          → { asset_id, source_url? }  เพิ่มรูปจากคลังกลาง (อัปโหลดผ่าน /api/assets ก่อน = ไม่เก็บซ้ำ)
 * PUT  /api/studio/<id>/references          → { ids: [...] } เรียงลำดับใหม่ (ทั้งชุด)
 * สิทธิ์ studio.view (ดู) · studio.edit (เพิ่ม/เรียง) · audit ทุกการเขียน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_TABLE, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { STUDIO_REFS_MAX, STUDIO_REFS_TABLE, cleanSourceUrl, reorderIds } from "@/lib/creative-studio-refs";
import { loadStudioRefs } from "@/lib/creative-studio-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function project(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return null;
  const { data } = await supabaseAdmin().from(STUDIO_TABLE).select("id, name, is_active, cover_r2_key").eq("id", id).maybeSingle();
  return data as { id: string; name: string; is_active: boolean; cover_r2_key: string | null } | null;
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const p = await project(ctx);
  if (!p) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const [data, edit, manage] = await Promise.all([
    loadStudioRefs(supabaseAdmin(), p.id, { trash }),
    apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_MANAGE),
  ]);
  return NextResponse.json({ data, can: { edit, manage }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const p = await project(ctx);
  if (!p) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  if (!p.is_active) return bad(t("โปรเจกต์นี้อยู่ในถังขยะ — กู้คืนก่อน", "This project is in the trash — restore it first"), 409);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const assetId = String(body.asset_id ?? "");
  if (!isUuid(assetId)) return bad(t("ต้องเลือกรูป", "Pick an image"));
  const src = runInLang(reqLang(request), () => cleanSourceUrl(body.source_url));
  if (!src.ok) return bad(src.error);
  const admin = supabaseAdmin();

  const [{ data: asset }, { data: existing }] = await Promise.all([
    admin.from("assets").select("id, r2_key, asset_type, title").eq("id", assetId).maybeSingle(),
    admin.from(STUDIO_REFS_TABLE).select("id, asset_id, sort_order").eq("project_id", p.id).eq("is_active", true),
  ]);
  if (!asset) return bad(t("ไม่พบรูปนี้ในคลัง", "Image not found in the library"), 404);
  if ((asset as { asset_type: string }).asset_type !== "image") return bad(t("ใช้ได้เฉพาะไฟล์รูป", "Image files only"));
  const rows = (existing ?? []) as { id: string; asset_id: string; sort_order: number }[];
  const dup = rows.find((r) => r.asset_id === assetId);
  if (dup) return NextResponse.json({ data: (await loadStudioRefs(admin, p.id, { ids: [dup.id] }))[0] ?? null, duplicate: true, error: null });
  if (rows.length >= STUDIO_REFS_MAX) return bad(t(`รูปตัวอย่างครบ ${STUDIO_REFS_MAX} รูปแล้ว — ลบรูปที่ไม่ใช้ก่อน`, `The limit of ${STUDIO_REFS_MAX} reference images is reached — delete one you do not use first`));

  // รูปเดียวกันเคยอ่านด้วย AI ในโปรเจกต์อื่น = ยกผลมาให้เลย (ไม่เสียเงินซ้ำ)
  const { data: prevRead } = await admin.from(STUDIO_REFS_TABLE).select("ai_result, ai_model, ai_read_at")
    .eq("asset_id", assetId).not("ai_result", "is", null).order("ai_read_at", { ascending: false }).limit(1).maybeSingle();

  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const sort = rows.reduce((m, r) => Math.max(m, r.sort_order), -1) + 1;
  const prev = prevRead as { ai_result: unknown; ai_model: string | null; ai_read_at: string | null } | null;
  const { data: ins, error } = await admin.from(STUDIO_REFS_TABLE).insert({
    project_id: p.id, asset_id: assetId, source_url: src.url, sort_order: sort, created_by: uid,
    ...(prev ? { ai_result: prev.ai_result, ai_model: prev.ai_model, ai_read_at: prev.ai_read_at, ai_cost_thb: 0 } : {}),
  }).select("id").single();
  if (error || !ins) return bad(friendlyDbError(error?.message ?? "", reqLang(request)));
  const refId = (ins as { id: string }).id;
  // โปรเจกต์ยังไม่มีปก = ใช้รูปตัวอย่างแรกเป็นปก
  if (!p.cover_r2_key) await admin.from(STUDIO_TABLE).update({ cover_r2_key: (asset as { r2_key: string }).r2_key }).eq("id", p.id);
  await writeAuditFor(request, admin, {
    action: "create", entityType: STUDIO_REFS_TABLE, entityId: refId,
    metadata: { project_id: p.id, project: p.name, asset_id: assetId, title: (asset as { title: string | null }).title, source_url: src.url, reused_ai: !!prev },
  });
  return NextResponse.json({ data: (await loadStudioRefs(admin, p.id, { ids: [refId] }))[0] ?? null, error: null });
}

export async function PUT(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const p = await project(ctx);
  if (!p) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from(STUDIO_REFS_TABLE).select("id, sort_order").eq("project_id", p.id).eq("is_active", true).order("sort_order");
  const before = ((cur ?? []) as { id: string }[]).map((r) => r.id);
  const ids = reorderIds(before, body.ids);
  if (!ids) return bad(t("รายการรูปเปลี่ยนไปแล้ว — โหลดหน้าใหม่แล้วลองอีกครั้ง", "The image list has changed — reload the page and try again"), 409);
  for (let i = 0; i < ids.length; i++) {
    const { error } = await admin.from(STUDIO_REFS_TABLE).update({ sort_order: i, updated_at: new Date().toISOString() }).eq("id", ids[i]);
    if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  }
  await writeAuditFor(request, admin, {
    action: "update", entityType: STUDIO_TABLE, entityId: p.id,
    metadata: { name: p.name, changes: { reference_order: { from: before, to: ids } } },
  });
  return NextResponse.json({ data: await loadStudioRefs(admin, p.id), error: null });
}
