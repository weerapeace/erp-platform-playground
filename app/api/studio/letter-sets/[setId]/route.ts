/**
 * 🔤 Creative Studio รอบ 20 — แก้/ลบ ชุดตัวอักษรในคลัง (คำที่วางในแบบร่างแล้วไม่กระทบ เพราะจำชุดของตัวเอง)
 * PATCH  /api/studio/letter-sets/<id> { name?, data?, restore? } → { data } · DELETE → ถังขยะ กู้ได้
 * สิทธิ์ studio.edit · audit studio_letters_update / studio_letters_delete
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, isUuid } from "@/lib/creative-studio";
import { LETTER_SETS_TABLE, cleanLetterSet } from "@/lib/letter-set";
import { cleanSetName, loadLetterSets } from "@/lib/letter-set-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ setId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
async function load(ctx: Ctx) {
  const { setId } = await ctx.params, admin = supabaseAdmin();
  if (!isUuid(setId)) return null;
  const { data } = await admin.from(LETTER_SETS_TABLE).select("id, name, data, deleted_at").eq("id", setId).maybeSingle();
  return data ? { admin, row: data as { id: string; name: string; data: unknown; deleted_at: string | null } } : null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const r = await load(ctx);
  if (!r) return bad(t("ไม่พบชุดตัวอักษรนี้", "Letter set not found"), 404);
  const { admin, row } = r, patch: Record<string, unknown> = {};
  if (b.name !== undefined) { const n = cleanSetName(b.name); if (!n) return bad(t("ตั้งชื่อชุดตัวอักษรก่อน", "Name the letter set first")); patch.name = n; }
  if (b.data !== undefined) { const d = cleanLetterSet(b.data); if (!d) return bad(t("ชุดนี้ไม่มีตัวอักษรให้เก็บ", "This set has no letters to save")); patch.data = d; }
  if (b.restore === true) patch.deleted_at = null;
  if (!Object.keys(patch).length) return bad(t("ไม่มีอะไรเปลี่ยน", "Nothing has changed"));
  if (row.deleted_at && b.restore !== true) return bad(t("ชุดนี้อยู่ในถังขยะ กู้คืนก่อน", "This set is in the trash. Restore it first"), 409);
  const { error } = await admin.from(LETTER_SETS_TABLE).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", row.id);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const before = { name: row.name, data: row.data, deleted_at: row.deleted_at };
  await writeAuditFor(request, admin, { action: "studio_letters_update", entityType: LETTER_SETS_TABLE, entityId: row.id, metadata: { changes: auditDiff(before, { ...before, ...patch }) } });
  return NextResponse.json({ data: (await loadLetterSets(admin, { ids: [row.id] }))[0] ?? null, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad(t("ไม่พบชุดตัวอักษรนี้", "Letter set not found"), 404);
  const { admin, row } = r, now = new Date().toISOString();
  if (row.deleted_at) return NextResponse.json({ data: { id: row.id }, error: null });
  const { error } = await admin.from(LETTER_SETS_TABLE).update({ deleted_at: now, updated_at: now }).eq("id", row.id);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
  await writeAuditFor(request, admin, { action: "studio_letters_delete", entityType: LETTER_SETS_TABLE, entityId: row.id, metadata: { name: row.name, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { id: row.id }, error: null });
}
