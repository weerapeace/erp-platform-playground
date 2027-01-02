/**
 * 🎨 Creative Studio รอบ 4 — ส่งแบบร่างเวอร์ชันนี้ไป Photoshop
 * GET  /api/studio/drafts/<id>/ps            → { data: PsJob[] }  ไฟล์ PSD / คิวของเวอร์ชันนี้ (?trash=1 = ถังขยะ)
 * POST /api/studio/drafts/<id>/ps            → { size_keys: string[], palette?: PsPalette }  เข้าคิว 1 แถวต่อขนาด (สำเนางานตอนนี้ · ไม่ทับของเก่า)
 *   รอบ 12: palette = ใส่ชุดสีใน Swatches / แถบสี "Palette" / ปรับโทนรูป (lib/creative-studio-palette cleanPsPalette)
 * สิทธิ์ studio.view (ดู) · studio.edit (ส่ง) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { PS_SEND_MAX, STUDIO_PS_TABLE } from "@/lib/creative-studio-ps";
import { cleanPsPalette } from "@/lib/creative-studio-palette";
import { loadPsJobs, loadStudioDrafts } from "@/lib/creative-studio-server";
import { reqT, reqLang } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ draftId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const { draftId } = await ctx.params;
  if (!isUuid(draftId)) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  try {
    const data = await loadPsJobs(supabaseAdmin(), { draftId, trash: new URL(request.url).searchParams.get("trash") === "1" });
    return NextResponse.json({ data, error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message, reqLang(request)), 500); }
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const { draftId } = await ctx.params;
  if (!isUuid(draftId)) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin();
  const [draft] = await loadStudioDrafts(admin, { ids: [draftId] });
  if (!draft || draft.deleted_at || draft.kind !== "draft") return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  const keys = Array.isArray(body.size_keys) ? [...new Set(body.size_keys.map(String))] : [];
  const sizes = draft.sizes.filter((s) => keys.includes(s.key)).slice(0, PS_SEND_MAX);
  if (!sizes.length) return bad(t("เลือกขนาดที่จะส่งอย่างน้อย 1 ขนาด", "Pick at least 1 size to send"));
  const palette = cleanPsPalette(body.palette);
  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const rows = sizes.map((s) => ({
    draft_id: draft.id, project_id: draft.project_id, version_no: draft.version_no,
    size_key: s.key, size: s, doc_snapshot: draft.docs[s.key], status: "queued", requested_by: uid, palette,
  }));
  const { data: ins, error } = await admin.from(STUDIO_PS_TABLE).insert(rows).select("id");
  if (error || !ins) return bad(friendlyDbError(error?.message ?? "", reqLang(request)));
  const ids = (ins as { id: string }[]).map((r) => r.id);
  for (const [i, id] of ids.entries()) {
    await writeAuditFor(request, admin, {
      action: "create", entityType: STUDIO_PS_TABLE, entityId: id,
      metadata: { draft_id: draft.id, project_id: draft.project_id, version_no: draft.version_no, size: sizes[i].key, palette: palette ? { colors: palette.colors.length, swatches: palette.swatches, bar: palette.bar, tone: palette.tone } : null },
    });
  }
  return NextResponse.json({ data: await loadPsJobs(admin, { ids }), error: null });
}
