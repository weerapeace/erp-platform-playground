/**
 * 🎨 Creative Studio รอบ 11 — แก้ผลทดสอบ 1 ครั้ง
 * PATCH  /api/studio/effects/reads/<id>  → { verdict: "pass" | "fail" | null }  คนตัดสินทับคะแนนอัตโนมัติ (null = กลับไปใช้คะแนนอัตโนมัติ)
 *                                        → { restore: true }  กู้จากถังขยะ
 * DELETE /api/studio/effects/reads/<id>  → ลบแบบเก็บไว้ก่อน (deleted_at) · กู้คืนได้
 * สิทธิ์ studio.edit · audit studio_effect_verdict / studio_effect_read_delete / _restore (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, isUuid } from "@/lib/creative-studio";
import { EFFECT_READS_TABLE, isVerdict } from "@/lib/creative-studio-effects";
import { loadEffects } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ readId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function load(ctx: Ctx) {
  const { readId } = await ctx.params;
  if (!isUuid(readId)) return null;
  const { data } = await supabaseAdmin().from(EFFECT_READS_TABLE).select("id, case_no, verdict, deleted_at").eq("id", readId).maybeSingle();
  return data as { id: string; case_no: number; verdict: string | null; deleted_at: string | null } | null;
}
async function out(request: NextRequest, id: string) {
  const r = (await loadEffects(supabaseAdmin(), { readIds: [id] })).reads[0] ?? null;
  if (r && !(await apiCan(request, "admin.paid_services"))) r.cost_thb = null;
  return NextResponse.json({ data: r, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const row = await load(ctx);
  if (!row) return bad(t("ไม่พบผลทดสอบนี้", "Test result not found"), 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  if (b.restore === true) {
    const { error } = await admin.from(EFFECT_READS_TABLE).update({ deleted_at: null }).eq("id", row.id);
    if (error) return bad(t("กู้คืนไม่สำเร็จ กรุณาลองใหม่", "Could not restore. Please try again"));
    await writeAuditFor(request, admin, { action: "studio_effect_read_restore", entityType: EFFECT_READS_TABLE, entityId: row.id, metadata: { case_no: row.case_no, changes: auditDiff({ deleted_at: row.deleted_at }, { deleted_at: null }) } });
    return out(request, row.id);
  }
  if (!("verdict" in b) || !(b.verdict === null || isVerdict(b.verdict))) return bad(t("เลือก ผ่าน / พลาด", "Pick Pass or Miss"));
  if (row.deleted_at) return bad(t("ผลนี้อยู่ในถังขยะ — กู้คืนก่อน", "This result is in the trash — restore it first"), 409);
  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const verdict = b.verdict as string | null;
  const { error } = await admin.from(EFFECT_READS_TABLE).update({ verdict, verdict_by: verdict ? uid : null, verdict_at: verdict ? now : null }).eq("id", row.id);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"));
  await writeAuditFor(request, admin, { action: "studio_effect_verdict", entityType: EFFECT_READS_TABLE, entityId: row.id, metadata: { case_no: row.case_no, changes: auditDiff({ verdict: row.verdict }, { verdict }) } });
  return out(request, row.id);
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const row = await load(ctx);
  if (!row) return bad(t("ไม่พบผลทดสอบนี้", "Test result not found"), 404);
  if (row.deleted_at) return NextResponse.json({ data: { id: row.id }, error: null });
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from(EFFECT_READS_TABLE).update({ deleted_at: now }).eq("id", row.id);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"));
  await writeAuditFor(request, admin, { action: "studio_effect_read_delete", entityType: EFFECT_READS_TABLE, entityId: row.id, metadata: { case_no: row.case_no, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { id: row.id }, error: null });
}
