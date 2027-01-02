/**
 * 🎉 ใส่/เอาเทมเพลตออกจากเทศกาล
 * PATCH { code, on } → { data: StudioTheme } — studio.edit · audit · สองคนกดพร้อมกันไม่ทับกัน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, isUuid } from "@/lib/creative-studio";
import { THEMES_TABLE, TEMPLATE_CODE, cleanTemplateCodes, withTemplate } from "@/lib/studio-themes";
import { rowToTheme } from "@/lib/studio-themes-server";
import { reqT, reqLang } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ themeId: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const { themeId } = await ctx.params;
  if (!isUuid(themeId)) return bad(t("ไม่พบเทศกาลนี้", "Festival not found"), 404);
  let b: { code?: unknown; on?: unknown };
  try { b = (await request.json()) ?? {}; } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  if (typeof b.code !== "string" || !TEMPLATE_CODE.test(b.code) || typeof b.on !== "boolean") return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid"));
  const admin = supabaseAdmin();
  for (let i = 0; i < 4; i++) {
    const { data: before, error } = await admin.from(THEMES_TABLE).select("*").eq("id", themeId).eq("kind", "festival").eq("is_active", true).maybeSingle();
    if (error) return bad(friendlyDbError(error.message, reqLang(request)), 500);
    if (!before) return bad(t("ไม่พบเทศกาลนี้ อาจถูกลบไปแล้ว", "Festival not found. It may have been deleted"), 404);
    const old = cleanTemplateCodes(before.template_codes), template_codes = withTemplate(old, b.code, b.on);
    if (template_codes.length === old.length) return NextResponse.json({ data: rowToTheme(before), error: null });
    // ไม่แตะ updated_at: คนที่เปิดหน้าแก้ธีมค้างไว้ยังบันทึกได้ · มีคนเปลี่ยนรายการแทรก = อ่านใหม่แล้วลองอีกรอบ
    const r = await admin.from(THEMES_TABLE).update({ template_codes }).eq("id", themeId).eq("template_codes", `{${(before.template_codes as string[]).join(",")}}`).select("*");
    if (r.error) return bad(friendlyDbError(r.error.message, reqLang(request)), 500);
    if (!r.data?.length) continue;
    await writeAuditFor(request, admin, { action: "update", entityType: THEMES_TABLE, entityId: themeId, metadata: { name: before.name, template: b.code, ...auditChangeMeta(before, { template_codes }) } });
    return NextResponse.json({ data: rowToTheme(r.data[0]), error: null });
  }
  return bad(t("มีคนแก้เทศกาลนี้พร้อมกัน ลองใหม่อีกครั้ง", "Someone else is editing this festival. Please try again"), 409);
}
