/**
 * 🎨 Creative Studio รอบ 9 — ผล AI อ่านรูปทุกครั้งของรูปนี้ + เทียบกับที่คนแก้
 * GET   /api/studio/references/<refId>/reads → { data: { reads: StudioRead[], changes: ReadChange[], fonts: string[] } }  fonts = คลังฟอนต์เรา (+ฟอนต์แบรนด์)
 *         changes = ผล AI ที่ใช้อยู่ (chosen) เทียบกับผลปัจจุบันที่คนแก้แล้ว
 * PATCH /api/studio/references/<refId>/reads { read_id, ai_result? } → ใช้ผลอ่านแถวนี้ (จากหน้าเทียบโมเดล)
 *         ai_result = ใส่ผลนี้แทนผลดิบ (ใช้ตอน "ย้อนกลับ" ให้ได้ผลที่คนแก้ไว้คืน)
 * สิทธิ์ ดู = studio.view · ใช้ผล = studio.edit · audit ai_read_choose (changes จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { STUDIO_READS_TABLE, STUDIO_REFS_TABLE, diffRead, normalizeResult } from "@/lib/creative-studio-refs";
import { chooseRead, libraryFonts, loadReads, loadStudioRefs } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ refId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const { refId } = await ctx.params;
  if (!isUuid(refId)) return bad(t("ไม่พบรูปตัวอย่างนี้", "Reference image not found"), 404);
  const admin = supabaseAdmin();
  const [{ data: ref }, reads, canSeeCost, lib] = await Promise.all([
    admin.from(STUDIO_REFS_TABLE).select("id, ai_result").eq("id", refId).maybeSingle(),
    loadReads(admin, refId),
    apiCan(request, "admin.paid_services"),
    libraryFonts(admin),
  ]);
  if (!ref) return bad(t("ไม่พบรูปตัวอย่างนี้", "Reference image not found"), 404);
  const base = reads.find((r) => r.chosen);
  const cur = (ref as { ai_result: unknown }).ai_result;
  const changes = base && cur ? diffRead(base.result, normalizeResult(cur)) : [];
  return NextResponse.json({ data: { reads: canSeeCost ? reads : reads.map((r) => ({ ...r, cost_thb: null })), changes, fonts: lib.names }, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const { refId } = await ctx.params;
  if (!isUuid(refId)) return bad(t("ไม่พบรูปตัวอย่างนี้", "Reference image not found"), 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const readId = String(b.read_id ?? "");
  if (!isUuid(readId)) return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid"));
  const admin = supabaseAdmin();
  const [{ data: ref }, { data: read }] = await Promise.all([
    admin.from(STUDIO_REFS_TABLE).select("id, project_id, is_active, ai_result, ai_model, ai_edited_at").eq("id", refId).maybeSingle(),
    admin.from(STUDIO_READS_TABLE).select("id, ref_id, model, result").eq("id", readId).maybeSingle(),
  ]);
  if (!ref || !read || (read as { ref_id: string }).ref_id !== refId) return bad(t("ไม่พบผลอ่านนี้", "Reading result not found"), 404);
  const r = ref as { id: string; project_id: string; is_active: boolean; ai_result: unknown; ai_model: string | null; ai_edited_at: string | null };
  if (!r.is_active) return bad(t("รูปนี้อยู่ในถังขยะ — กู้คืนก่อน", "This image is in the trash — restore it first"), 409);
  const rd = read as { model: string | null; result: unknown };
  const restore = b.ai_result !== undefined ? normalizeResult(b.ai_result) : null;
  const next = restore ?? normalizeResult(rd.result);
  const now = new Date().toISOString();
  const before = { ai_result: r.ai_result, ai_model: r.ai_model };
  const { error } = await admin.from(STUDIO_REFS_TABLE).update({
    ai_result: next, ai_model: rd.model, ai_edited_at: restore ? (b.edited === true ? now : null) : null, updated_at: now,
  }).eq("id", refId);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  await chooseRead(admin, refId, readId);
  await writeAuditFor(request, admin, { action: "ai_read_choose", entityType: STUDIO_REFS_TABLE, entityId: refId, metadata: { project_id: r.project_id, read_id: readId, model: rd.model, changes: auditDiff(before, { ai_result: next, ai_model: rd.model }) } });
  return NextResponse.json({ data: (await loadStudioRefs(admin, r.project_id, { ids: [refId] }))[0] ?? null, error: null });
}
