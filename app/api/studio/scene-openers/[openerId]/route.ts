/**
 * 🎭 แก้/ลบ ตัวเปิดฉากที่เก็บไว้ (งานที่ใช้ไปแล้วไม่กระทบ เพราะจำสำเนาของตัวเอง)
 * PATCH  /api/studio/scene-openers/<id> { name?, name_en?, data?, restore? } → { data } · DELETE → ถังขยะ กู้ได้
 * สิทธิ์ studio.edit · audit studio_opener_update / studio_opener_delete
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, isUuid } from "@/lib/creative-studio";
import { OPENERS_TABLE, cleanOpener } from "@/lib/studio-opener";
import { cleanOpenerName, loadOpeners } from "@/lib/studio-opener-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ openerId: string }> };
type Row = { id: string; name: string; name_en: string; data: unknown; deleted_at: string | null };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
async function load(ctx: Ctx) {
  const { openerId } = await ctx.params, admin = supabaseAdmin(); if (!isUuid(openerId)) return null;
  const { data } = await admin.from(OPENERS_TABLE).select("id, name, name_en, data, deleted_at").eq("id", openerId).maybeSingle();
  return data ? { admin, row: data as Row } : null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const r = await load(ctx); if (!r) return bad(t("ไม่พบตัวเปิดฉากนี้", "Opener not found"), 404);
  const { admin, row } = r, patch: Partial<Row> = {};
  if (b.name !== undefined) { const n = cleanOpenerName(b.name); if (!n) return bad(t("ตั้งชื่อตัวเปิดฉากก่อน", "Name the opener first")); patch.name = n; }
  if (b.name_en !== undefined) patch.name_en = cleanOpenerName(b.name_en);
  if (b.data !== undefined) { if (!b.data || typeof b.data !== "object") return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); patch.data = cleanOpener(b.data); }
  if (b.restore === true) patch.deleted_at = null;
  if (!Object.keys(patch).length) return bad(t("ไม่มีอะไรเปลี่ยน", "Nothing has changed"));
  if (row.deleted_at && b.restore !== true) return bad(t("ตัวเปิดนี้อยู่ในถังขยะ กู้คืนก่อน", "This opener is in the trash. Restore it first"), 409);
  const { error } = await admin.from(OPENERS_TABLE).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", row.id);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const { id: _, ...before } = row;
  await writeAuditFor(request, admin, { action: "studio_opener_update", entityType: OPENERS_TABLE, entityId: row.id, metadata: { changes: auditDiff(before, { ...before, ...patch }) } });
  return NextResponse.json({ data: (await loadOpeners(admin, { ids: [row.id] }))[0] ?? null, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx); if (!r) return bad(t("ไม่พบตัวเปิดฉากนี้", "Opener not found"), 404);
  const { admin, row } = r, now = new Date().toISOString();
  if (row.deleted_at) return NextResponse.json({ data: { id: row.id }, error: null });
  const { error } = await admin.from(OPENERS_TABLE).update({ deleted_at: now, updated_at: now }).eq("id", row.id);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
  await writeAuditFor(request, admin, { action: "studio_opener_delete", entityType: OPENERS_TABLE, entityId: row.id, metadata: { name: row.name, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { id: row.id }, error: null });
}
