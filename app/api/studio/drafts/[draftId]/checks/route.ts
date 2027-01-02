/**
 * 🎨 Creative Studio รอบ 6 — บันทึกการ "ข้ามข้อเตือน" ตอนตรวจก่อนส่ง (ลงประวัติว่าใครข้ามข้อไหน เพราะอะไร)
 * POST /api/studio/drafts/<id>/checks  { action: "png"|"jpg"|"photoshop"|"review", skipped: [{ key, label }], reason }
 *   ข้อ "ต้องแก้" (block) ข้ามไม่ได้ — หน้าเว็บไม่ให้ไปต่อ · ที่นี่บันทึกเฉพาะข้อเตือน
 * สิทธิ์ studio.view (คนที่ส่งออกรูปได้) · audit action studio:check_skip
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { STUDIO_DRAFTS_TABLE } from "@/lib/creative-studio-drafts";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ACTIONS = new Set(["png", "jpg", "photoshop", "review"]);

export async function POST(request: NextRequest, ctx: { params: Promise<{ draftId: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const { draftId } = await ctx.params;
  if (!isUuid(draftId)) return NextResponse.json({ error: t("ไม่พบแบบร่างนี้", "Draft not found") }, { status: 404 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid") }, { status: 400 }); }
  const action = String(body.action ?? "");
  const reason = String(body.reason ?? "").trim().slice(0, 500);
  const skipped = (Array.isArray(body.skipped) ? body.skipped : []).slice(0, 10).map((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    return { key: String(o.key ?? "").slice(0, 30), label: String(o.label ?? "").slice(0, 200) };
  });
  if (!ACTIONS.has(action) || !skipped.length) return NextResponse.json({ error: t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid") }, { status: 400 });
  if (!reason) return NextResponse.json({ error: t("ใส่เหตุผลที่ข้ามก่อน", "Give a reason for skipping first") }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: d } = await admin.from(STUDIO_DRAFTS_TABLE).select("project_id, name, version_no").eq("id", draftId).maybeSingle();
  if (!d) return NextResponse.json({ error: t("ไม่พบแบบร่างนี้", "Draft not found") }, { status: 404 });
  await writeAuditFor(request, admin, { action: "studio:check_skip", entityType: STUDIO_DRAFTS_TABLE, entityId: draftId, metadata: { ...(d as Record<string, unknown>), export_action: action, skipped, reason } });
  return NextResponse.json({ ok: true, error: null });
}
