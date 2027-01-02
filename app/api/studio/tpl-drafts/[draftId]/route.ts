/**
 * 🗂 ดราฟต์ย่อย 1 อัน
 * GET    → { data: TplDraftRow & { data } }
 * PATCH  → { action: "save", rev, data, thumb?, auto? } (rev ไม่ตรง = 409 มีคนบันทึกไปก่อน) · { action: "rename", name } · { action: "restore" }
 * DELETE → ถังขยะ (กู้คืนได้)
 * สิทธิ์ studio.view (ดู) · studio.edit (เขียน)
 * audit ทุกการเขียน · บันทึกเอง (auto) ของคนเดิมต่อเนื่องภายใน 10 นาที จดครั้งแรกครั้งเดียว ไม่งั้นประวัติท่วม
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { isSafeR2Key } from "@/lib/r2";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { DRAFT_BYTES_MAX, TPL_DRAFTS_TABLE, cleanDraftData, cleanDraftName, cleanThumb, sameDraft } from "@/lib/studio-tpl-drafts";
import { loadTplDrafts } from "@/lib/studio-tpl-drafts-server";
import { requestUserId } from "@/lib/studio-psd-templates-server";
import { reqT, reqLang } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ draftId: string }> };
type Row = { id: string; name: string; template_code: string; data: Record<string, unknown>; rev: number; updated_by: string | null; updated_at: string; is_active: boolean };
const bad = (error: string, status = 400, more: Record<string, unknown> = {}) => NextResponse.json({ data: null, error, ...more }, { status });
async function load(ctx: Ctx): Promise<Row | null> {
  const { draftId } = await ctx.params;
  if (!isUuid(draftId)) return null;
  const { data, error } = await supabaseAdmin().from(TPL_DRAFTS_TABLE).select("id, name, template_code, data, rev, updated_by, updated_at, is_active").eq("id", draftId).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Row | null;
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  try {
    const row = await load(ctx);
    if (!row?.is_active) return bad(t("ดราฟต์นี้ถูกลบไปแล้ว", "This draft has been deleted"), 404);
    const head = (await loadTplDrafts(supabaseAdmin(), { id: row.id }))[0];
    return head ? NextResponse.json({ data: { ...head, rev: row.rev, data: row.data }, error: null }) : bad(t("ไม่พบดราฟต์นี้", "Draft not found"), 404);
  } catch (e) { return bad(friendlyDbError((e as Error).message, reqLang(request)), 500); }
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin(), row = await load(ctx).catch(() => undefined);
  if (row === undefined) return bad(t("โหลดดราฟต์ไม่สำเร็จ กรุณาลองใหม่", "Could not load the draft. Please try again"), 500);
  if (!row) return bad(t("ไม่พบดราฟต์นี้", "Draft not found"), 404, { why: "gone" });
  const uid = await requestUserId(request), now = new Date().toISOString();
  const audit = (action: string, before: Record<string, unknown>, after: Record<string, unknown>) => writeAuditFor(request, admin, { action, entityType: TPL_DRAFTS_TABLE, entityId: row.id, metadata: { name: row.name, template_code: row.template_code, changes: auditDiff(before, after) } });

  if (b.action === "restore") {
    const { error } = await admin.from(TPL_DRAFTS_TABLE).update({ is_active: true, deleted_at: null }).eq("id", row.id);
    if (error) return bad(friendlyDbError(error.message, reqLang(request)), 500);
    await audit("restore", { is_active: row.is_active }, { is_active: true });
  } else if (!row.is_active) {
    return bad(t("ดราฟต์นี้ถูกลบไปแล้ว", "This draft has been deleted"), 410, { why: "gone" });
  } else if (b.action === "rename") {
    const name = cleanDraftName(b.name);
    if (!name) return bad(t("ตั้งชื่อดราฟต์ก่อน", "Name the draft first"));
    const { error } = await admin.from(TPL_DRAFTS_TABLE).update({ name }).eq("id", row.id);
    if (error) return bad(friendlyDbError(error.message, reqLang(request)), 500);
    await audit("update", { name: row.name }, { name });
  } else if (b.action === "save") {
    const data = cleanDraftData(b.data, isSafeR2Key), thumb = cleanThumb(b.thumb);
    if (!data || JSON.stringify(data).length > DRAFT_BYTES_MAX) return bad(t("งานนี้ใหญ่เกินไปหรืออ่านไม่ได้ ลดชิ้นส่วนแล้วลองใหม่", "This work is too large or cannot be read. Remove some elements and try again"));
    const clash = async () => { const h = (await loadTplDrafts(admin, { id: row.id }).catch(() => []))[0]; return bad(t("มีคนบันทึกดราฟต์นี้ไปก่อน", "Someone else saved this draft first"), 409, { why: "conflict", by: h?.updated_by_name ?? null }); };
    // ครั้งก่อนบันทึกลงแล้วแต่เน็ตหลุดก่อนได้คำตอบ → เนื้อเดียวกัน ไม่ใช่การชนกัน
    if (b.rev !== row.rev) return sameDraft(row.data, data) ? NextResponse.json({ data: { rev: row.rev }, error: null }) : clash();
    // เช็ก rev ซ้ำตอนเขียน: สองคนกดพร้อมกัน ผ่านได้คนเดียว
    const { data: up, error } = await admin.from(TPL_DRAFTS_TABLE).update({ data, ...(thumb ? { thumb } : {}), rev: row.rev + 1, updated_by: uid, updated_at: now }).eq("id", row.id).eq("rev", row.rev).eq("is_active", true).select("id");
    if (error) return bad(friendlyDbError(error.message, reqLang(request)), 500);
    if (!up?.length) return clash();
    const fresh = row.updated_by === uid && Date.now() - Date.parse(row.updated_at) < 600_000;
    if (b.auto !== true || !fresh) await audit("update", row.data, data);
    return NextResponse.json({ data: { rev: row.rev + 1 }, error: null });
  } else return bad(t("ไม่รู้จักคำสั่งนี้", "Unknown command"));
  return NextResponse.json({ data: (await loadTplDrafts(admin, { id: row.id }))[0] ?? null, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const row = await load(ctx).catch(() => null);
  if (!row) return bad(t("ไม่พบดราฟต์นี้", "Draft not found"), 404);
  const admin = supabaseAdmin(), { error } = await admin.from(TPL_DRAFTS_TABLE).update({ is_active: false, deleted_at: new Date().toISOString() }).eq("id", row.id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)), 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: TPL_DRAFTS_TABLE, entityId: row.id, metadata: { name: row.name, template_code: row.template_code, changes: auditDiff({ is_active: true }, { is_active: false }) } });
  return NextResponse.json({ data: { id: row.id }, error: null });
}
