/**
 * 🎨 Creative Studio รอบ 6 ข้อ 3 — ส่งตรวจแบบร่างเข้าคิวใบงาน Creative
 * POST /api/studio/drafts/<id>/review  { images: [{ r2_key, file_name, label }] }   (รูปทุกขนาด อัปขึ้น R2 จากหน้าเว็บก่อน)
 *   → โปรเจกต์ผูกใบงาน: งานย่อย "Studio: <โปรเจกต์> · <เวอร์ชัน>" สถานะรออนุมัติ + แนบรูป · แบบร่าง = ส่งตรวจ
 *     อนุมัติ/ขอแก้ในคิวรอตรวจเดิม (/tasks/review) แล้วแบบร่างเปลี่ยนตามเอง
 *   → ไม่ผูกใบงาน = 400 (หน้าเว็บใช้ PATCH status: "review" แทน)
 * สิทธิ์ studio.edit + tasks.edit (สร้าง/ส่งงานย่อยในใบงาน) · audit studio:submit_review + subtask:*
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { STUDIO_EDIT, STUDIO_TABLE, isUuid } from "@/lib/creative-studio";
import { STUDIO_DRAFTS_TABLE } from "@/lib/creative-studio-drafts";
import { loadStudioDrafts } from "@/lib/creative-studio-server";
import { reviewActorFrom, submitDraftReview, type ReviewImage } from "@/lib/creative-studio-review-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest, ctx: { params: Promise<{ draftId: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const deniedTask = await guardApi(request, "tasks.edit"); if (deniedTask) return deniedTask;
  const { draftId } = await ctx.params;
  if (!isUuid(draftId)) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin();
  const { data: d } = await admin.from(STUDIO_DRAFTS_TABLE).select("id, kind, name, version_no, project_id, is_active").eq("id", draftId).maybeSingle();
  const draft = d as { id: string; kind: string; name: string; version_no: number; project_id: string | null; is_active: boolean } | null;
  if (!draft || draft.kind !== "draft" || !draft.project_id) return bad(t("ไม่พบแบบร่างนี้", "Draft not found"), 404);
  if (!draft.is_active) return bad(t("แบบร่างนี้อยู่ในถังขยะ — กู้คืนก่อน", "This draft is in the trash — restore it first"), 409);
  const { data: p } = await admin.from(STUDIO_TABLE).select("id, name, creative_task_id").eq("id", draft.project_id).maybeSingle();
  const project = p as { id: string; name: string; creative_task_id: string | null } | null;
  if (!project?.creative_task_id) return bad(t("โปรเจกต์นี้ยังไม่ได้ผูกใบงาน Creative", "This project is not linked to a Creative task yet"));

  const raw = Array.isArray(body.images) ? body.images : [];
  const images: ReviewImage[] = raw.slice(0, 6).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    return { r2_key: String(o.r2_key ?? "").trim(), file_name: String(o.file_name ?? "").slice(0, 200), label: String(o.label ?? "").slice(0, 60) };
  }).filter((i) => /^studio-review\/[\w-]+\/[\w.-]+$/.test(i.r2_key));
  if (!images.length || images.length !== raw.length) return bad(t("รูปที่แนบไม่ถูกต้อง — ลองส่งตรวจใหม่", "The attached image is not valid — try sending for review again"));

  const { actor, can } = await reviewActorFrom(request);
  const r = await submitDraftReview(admin, { draft, project: { id: project.id, name: project.name, creative_task_id: project.creative_task_id }, images, actor, can });
  if (!r.ok) return bad(r.error, r.status);
  const [fresh] = await loadStudioDrafts(admin, { ids: [draftId] });
  return NextResponse.json({ data: fresh ?? null, subtask_id: r.subtaskId, error: null });
}
