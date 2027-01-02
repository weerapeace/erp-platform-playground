/**
 * 🎨 Creative Studio รอบ 5 — แก้ / ลบ ฟอนต์แบรนด์ 1 ตัว
 * PATCH  /api/studio/fonts/<fontId>  { name?, license?, license_note?, ps_name?, uses? }  หรือ { restore: true } (กู้จากถังขยะ)
 * DELETE /api/studio/fonts/<fontId>  → ย้ายเข้าถังขยะ (กู้คืนได้)
 *   ไม่มีลบถาวร: การ์ด/แบบร่างเก่าที่ใช้ฟอนต์นี้ยังต้องโหลดไฟล์ได้ (ไฟล์ในถังขยะยังเสิร์ฟอยู่)
 * สิทธิ์ studio.edit หรือ vector.edit · audit (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { isUuid } from "@/lib/creative-studio";
import { BRAND_FONTS_TABLE, cleanFontUses, cleanPsName, isFontLicense } from "@/lib/creative-studio-type";
import { guardFontAccess, loadBrandFonts } from "@/lib/brand-fonts-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ fontId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function current(ctx: Ctx) {
  const { fontId } = await ctx.params;
  if (!isUuid(fontId)) return null;
  return (await loadBrandFonts(supabaseAdmin(), { ids: [fontId] }))[0] ?? null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardFontAccess(request, "edit"); if (denied) return denied;
  const f = await current(ctx);
  if (!f) return bad(t("ไม่พบฟอนต์นี้", "Font not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };
  if (body.restore === true) {
    if (!f.deleted_at) return bad(t("ฟอนต์นี้ไม่ได้อยู่ในถังขยะ", "This font is not in the trash"));
    patch.deleted_at = null;
  } else {
    if (f.deleted_at) return bad(t("ฟอนต์นี้อยู่ในถังขยะ — กู้คืนก่อน", "This font is in the trash — restore it first"), 409);
    if ("name" in body) {
      const name = String(body.name ?? "").trim().slice(0, 60);
      if (!name) return bad(t("กรุณาใส่ชื่อฟอนต์", "Please enter a font name"));
      patch.name = name;
    }
    if ("license" in body) { if (!isFontLicense(body.license)) return bad(t("สิทธิ์การใช้ไม่ถูกต้อง", "The usage rights are not valid")); patch.license = body.license; }
    if ("license_note" in body) patch.license_note = String(body.license_note ?? "").trim().slice(0, 500) || null;
    if ("ps_name" in body) patch.ps_name = cleanPsName(body.ps_name);
    if ("uses" in body) patch.uses = cleanFontUses(body.uses);
  }
  const admin = supabaseAdmin();
  const { error } = await admin.from(BRAND_FONTS_TABLE).update(patch).eq("id", f.id);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const [after] = await loadBrandFonts(admin, { ids: [f.id] });
  await writeAuditFor(request, admin, {
    action: body.restore === true ? "restore" : "update", entityType: BRAND_FONTS_TABLE, entityId: f.id,
    metadata: { name: after.name, changes: auditDiff(f as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>) },
  });
  return NextResponse.json({ data: after, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardFontAccess(request, "edit"); if (denied) return denied;
  const f = await current(ctx);
  if (!f) return bad(t("ไม่พบฟอนต์นี้", "Font not found"), 404);
  if (f.deleted_at) return bad(t("ฟอนต์นี้อยู่ในถังขยะแล้ว", "This font is already in the trash"));
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from(BRAND_FONTS_TABLE).update({ deleted_at: now, updated_at: now }).eq("id", f.id);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: BRAND_FONTS_TABLE, entityId: f.id, metadata: { name: f.name, soft: true, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { ...f, deleted_at: now }, error: null });
}
