/**
 * 🎨 Creative Studio รอบ 3 — แม่แบบตั้งต้น (ข้อ 5)
 * GET  /api/studio/templates?brand_id=   → { data: StudioDraft[] (kind=template), meta: { [id]: TemplateMeta } (รอบ 7) }  ไม่ส่ง brand = ทุกแบรนด์ · ?trash=1 = ถังขยะ
 * POST /api/studio/templates             → { draft_id, name, brand_id? }  บันทึกแบบร่างเป็นแม่แบบ (ก๊อปทุกขนาด · แบบร่างเดิมไม่เปลี่ยน)
 * แก้ชื่อ/ลบ/กู้คืน แม่แบบ = /api/studio/drafts/<id> (ตัวเดียวกับแบบร่าง)
 * สิทธิ์ studio.view (ดู) · studio.edit (บันทึก) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { STUDIO_DRAFTS_TABLE, STUDIO_TEMPLATES_MAX, cleanDraftName } from "@/lib/creative-studio-drafts";
import { loadStudioDrafts } from "@/lib/creative-studio-server";
import { loadTemplateMeta } from "@/lib/creative-studio-presets-server";
import { reqT, reqLang } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const brand = sp.get("brand_id");
  try {
    const admin = supabaseAdmin();
    const data = await loadStudioDrafts(admin, { templates: true, brandId: isUuid(brand) ? brand : null, trash: sp.get("trash") === "1" });
    // รอบ 7: ป้ายแม่แบบ (ใช้กี่ครั้ง · มาจากงานไหน · ของต้นทางไว้เติม) — พังก็ยังได้รายการแม่แบบ
    const meta = await loadTemplateMeta(admin, data).catch(() => ({}));
    return NextResponse.json({ data, meta, error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message, reqLang(request)), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const name = cleanDraftName(body.name);
  if (!name) return bad(t("ตั้งชื่อแม่แบบก่อน", "Name the template first"));
  const draftId = String(body.draft_id ?? "");
  if (!isUuid(draftId)) return bad(t("ต้องเลือกแบบร่าง", "Pick a draft"));
  const admin = supabaseAdmin();
  const [src] = await loadStudioDrafts(admin, { ids: [draftId] });
  if (!src || src.deleted_at) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  const { count } = await admin.from(STUDIO_DRAFTS_TABLE).select("id", { count: "exact", head: true }).eq("kind", "template").eq("is_active", true);
  if ((count ?? 0) >= STUDIO_TEMPLATES_MAX) return bad(t(`แม่แบบครบ ${STUDIO_TEMPLATES_MAX} ชิ้นแล้ว — ลบแม่แบบที่ไม่ใช้ก่อน`, `The template limit of ${STUDIO_TEMPLATES_MAX} is reached — delete one you do not use first`));
  const brandId = body.brand_id === null ? null : isUuid(body.brand_id) ? body.brand_id : src.brand_id;
  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const { data: ins, error } = await admin.from(STUDIO_DRAFTS_TABLE).insert({
    kind: "template", project_id: null, brand_id: brandId, name, version_no: 1, parent_id: src.id,
    sizes: src.sizes, docs: src.docs, status: "draft", created_by: uid, updated_by: uid,
  }).select("id").single();
  if (error || !ins) return bad(friendlyDbError(error?.message ?? "", reqLang(request)));
  const id = (ins as { id: string }).id;
  await writeAuditFor(request, admin, { action: "create", entityType: STUDIO_DRAFTS_TABLE, entityId: id, metadata: { kind: "template", name, brand_id: brandId, from_draft: src.id, project_id: src.project_id } });
  return NextResponse.json({ data: (await loadStudioDrafts(admin, { ids: [id] }))[0] ?? null, error: null });
}
