/**
 * คลังฟอนต์แบบใหม่ (Vector Editor R-D) — แก้ / ลบ / กู้ ทั้งตระกูลฟอนต์ (ทุกน้ำหนักพร้อมกัน)
 * PATCH  /api/studio/fonts/family  { family, rename?, font_type?, uses?, license?, license_note?, weights?: [{ id, weight, italic }] }
 *        → แก้ค่าระดับตระกูลให้ทุกแถว (+ แก้น้ำหนักรายไฟล์) · เปลี่ยนชื่อตระกูล = เปลี่ยนกุญแจฟอนต์โปรดตามให้ด้วย
 *        { restore_ids: [...] } → กู้แถวที่ระบุจากถังขยะ (ปุ่ม "ย้อนกลับ" หลังลบ)
 * DELETE /api/studio/fonts/family  { family } → ย้ายทุกน้ำหนักเข้าถังขยะ (ลบแบบเก็บไว้ · งานเก่าที่ใช้ยังโหลดไฟล์ได้) → { ids }
 * สิทธิ์ studio.edit หรือ vector.edit · audit ทีละแถว (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { isUuid } from "@/lib/creative-studio";
import { BRAND_FONTS_TABLE, cleanFontUses, isFontLicense, isFontType, type BrandFont } from "@/lib/creative-studio-type";
import { FONT_FAVORITES_TABLE, guardFontAccess, loadBrandFonts, loadFamilyRows } from "@/lib/brand-fonts-server";
import { familyKey, fontRowName } from "@/lib/font-family";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const asRec = (f: BrandFont) => f as unknown as Record<string, unknown>;

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardFontAccess(request, "edit"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const admin = supabaseAdmin();
  const now = new Date().toISOString();

  // กู้จากถังขยะ (ย้อนกลับหลังลบ)
  if (Array.isArray(body.restore_ids)) {
    const ids = body.restore_ids.map(String).filter(isUuid).slice(0, 100);
    if (!ids.length) return bad(t("ไม่มีรายการให้กู้คืน", "Nothing to restore"));
    const before = (await loadBrandFonts(admin, { ids })).filter((f) => f.deleted_at);
    if (!before.length) return bad(t("รายการนี้ไม่ได้อยู่ในถังขยะ", "This item is not in the trash"));
    const { error } = await admin.from(BRAND_FONTS_TABLE).update({ deleted_at: null, updated_at: now }).in("id", before.map((f) => f.id));
    if (error) return bad(t("กู้คืนไม่สำเร็จ กรุณาลองใหม่", "Could not restore. Please try again"), 500);
    for (const f of before) await writeAuditFor(request, admin, { action: "restore", entityType: BRAND_FONTS_TABLE, entityId: f.id, metadata: { name: f.name, family: f.family, changes: auditDiff({ deleted_at: f.deleted_at }, { deleted_at: null }) } });
    return NextResponse.json({ data: await loadBrandFonts(admin, { ids: before.map((f) => f.id) }), error: null });
  }

  const family = String(body.family ?? "").trim();
  const rows = await loadFamilyRows(admin, family);
  if (!rows.length) return bad(t("ไม่พบฟอนต์ตระกูลนี้", "Font family not found"), 404);
  const shared: Record<string, unknown> = {};
  let newFamily: string | null = null;
  if ("rename" in body) {
    const n = String(body.rename ?? "").trim().slice(0, 60);
    if (!n) return bad(t("กรุณาใส่ชื่อฟอนต์", "Please enter a font name"));
    if (familyKey(n) !== familyKey(family)) {
      const clash = await loadFamilyRows(admin, n);
      if (clash.length) return bad(t(`มีฟอนต์ชื่อ "${n}" อยู่แล้ว — ใช้ "เพิ่มน้ำหนัก" ที่ตระกูลนั้นแทน`, `A font named "${n}" already exists — use "Add weight" on that family instead`), 409);
    }
    newFamily = n;
  }
  if ("font_type" in body) { if (body.font_type !== null && !isFontType(body.font_type)) return bad(t("ประเภทฟอนต์ไม่ถูกต้อง", "The font type is not valid")); shared.font_type = body.font_type; }
  if ("uses" in body) shared.uses = cleanFontUses(body.uses);
  if ("license" in body) { if (!isFontLicense(body.license)) return bad(t("สิทธิ์การใช้ไม่ถูกต้อง", "The usage rights are not valid")); shared.license = body.license; }
  if ("license_note" in body) shared.license_note = String(body.license_note ?? "").trim().slice(0, 500) || null;
  const perRow = new Map<string, { weight: number; italic: boolean }>();
  for (const w of Array.isArray(body.weights) ? body.weights : []) {
    const o = (w ?? {}) as Record<string, unknown>;
    const wt = Math.round(Number(o.weight));
    if (!rows.some((r) => r.id === o.id) || !(wt >= 100 && wt <= 1000)) continue;
    perRow.set(String(o.id), { weight: wt, italic: o.italic === true });
  }

  const changedIds: string[] = [];
  for (const r of rows) {
    const p = perRow.get(r.id);
    const fam = newFamily ?? r.family;
    const weight = p?.weight ?? r.weight, italic = p?.italic ?? r.italic;
    const patch: Record<string, unknown> = { ...shared, updated_at: now };
    if (newFamily || p) { patch.family = fam; patch.weight = weight; patch.italic = italic; patch.name = fontRowName(fam, weight, italic); }
    const { error } = await admin.from(BRAND_FONTS_TABLE).update(patch).eq("id", r.id);
    if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
    changedIds.push(r.id);
  }
  if (newFamily && familyKey(newFamily) !== familyKey(family)) {
    // ฟอนต์โปรดเดินตามชื่อใหม่ (ลบของคนที่มีชื่อใหม่อยู่แล้วก่อน กันชนกุญแจ)
    await admin.from(FONT_FAVORITES_TABLE).delete().eq("family_key", familyKey(newFamily));
    await admin.from(FONT_FAVORITES_TABLE).update({ family_key: familyKey(newFamily) }).eq("family_key", familyKey(family));
  }
  const after = await loadBrandFonts(admin, { ids: changedIds });
  for (const a of after) {
    const b = rows.find((r) => r.id === a.id)!;
    const changes = auditDiff(asRec(b), asRec(a));
    if (Object.keys(changes ?? {}).length) await writeAuditFor(request, admin, { action: "update", entityType: BRAND_FONTS_TABLE, entityId: a.id, metadata: { name: a.name, family: a.family, changes } });
  }
  return NextResponse.json({ data: after, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardFontAccess(request, "edit"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const admin = supabaseAdmin();
  const rows = await loadFamilyRows(admin, String(body.family ?? ""));
  if (!rows.length) return bad(t("ไม่พบฟอนต์ตระกูลนี้", "Font family not found"), 404);
  const now = new Date().toISOString();
  const ids = rows.map((r) => r.id);
  const { error } = await admin.from(BRAND_FONTS_TABLE).update({ deleted_at: now, updated_at: now }).in("id", ids);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
  for (const r of rows) await writeAuditFor(request, admin, { action: "delete", entityType: BRAND_FONTS_TABLE, entityId: r.id, metadata: { name: r.name, family: r.family, soft: true, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { ids }, error: null });
}
