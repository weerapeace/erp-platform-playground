/**
 * 🎨 ธีมประจำ 1 ใบ
 * PATCH  { ...ThemeInput, updated_at } แก้ทั้งใบ (updated_at ไม่ตรง = มีคนแก้ก่อน) · { action: "restore" } กู้จากถังขยะ
 * DELETE → ถังขยะ · ?hard=1 ลบถาวร (studio.manage) — งานที่ส่งไปแล้วเก็บสำเนาธีมไว้เอง ไม่พัง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_APPROVE, STUDIO_MANAGE, isUuid } from "@/lib/creative-studio";
import { requestUserId } from "@/lib/studio-psd-templates-server";
import { THEMES_TABLE, cleanTheme } from "@/lib/studio-themes";
import { rowToTheme } from "@/lib/studio-themes-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ themeId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
async function load(ctx: Ctx) {
  const { themeId } = await ctx.params;
  if (!isUuid(themeId)) return null;
  return (await supabaseAdmin().from(THEMES_TABLE).select("*").eq("id", themeId).maybeSingle()).data as Record<string, unknown> | null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_APPROVE); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad(t("ไม่พบธีมนี้", "Theme not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const restore = body?.action === "restore", admin = supabaseAdmin(), id = before.id as string;
  let patch: Record<string, unknown> = { is_active: true, deleted_at: null };
  if (!restore) {
    if (!before.is_active) return bad(t("ธีมนี้อยู่ในถังขยะ กู้คืนก่อน", "This theme is in the trash. Restore it first"), 409);
    if (body.updated_at !== before.updated_at) return bad(t("ธีมนี้เพิ่งถูกแก้โดยคนอื่น โหลดใหม่แล้วลองอีกครั้ง", "Someone else just edited this theme. Reload and try again"), 409);
    const r = runInLang(reqLang(request), () => cleanTheme(body));
    if (!r.ok) return bad(r.error);
    patch = r.theme;
  }
  const { data, error } = await admin.from(THEMES_TABLE).update({ ...patch, updated_by: await requestUserId(request), updated_at: new Date().toISOString() }).eq("id", id).eq("updated_at", before.updated_at as string).select("*");
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  if (!data?.length) return bad(t("ธีมนี้เพิ่งถูกแก้โดยคนอื่น โหลดใหม่แล้วลองอีกครั้ง", "Someone else just edited this theme. Reload and try again"), 409);
  await writeAuditFor(request, admin, { action: restore ? "restore" : "update", entityType: THEMES_TABLE, entityId: id, metadata: { name: before.name, ...auditChangeMeta(before, patch) } });
  return NextResponse.json({ data: rowToTheme(data[0] as Record<string, unknown>), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_APPROVE); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad(t("ไม่พบธีมนี้", "Theme not found"), 404);
  const admin = supabaseAdmin(), id = before.id as string, now = new Date().toISOString(), hard = new URL(request.url).searchParams.get("hard") === "1";
  if (hard && !(await apiCan(request, STUDIO_MANAGE))) return bad(t("ลบถาวรได้เฉพาะหัวหน้า", "Only managers can delete permanently"), 403);
  if (hard && before.is_active) return bad(t("ลบเข้าถังขยะก่อน แล้วค่อยลบถาวร", "Move it to the trash first, then delete permanently"), 409);
  const { error } = hard ? await admin.from(THEMES_TABLE).delete().eq("id", id) : await admin.from(THEMES_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  await writeAuditFor(request, admin, { action: hard ? "delete" : "archive", entityType: THEMES_TABLE, entityId: id, metadata: { name: before.name, ...(hard ? { hard: true, before } : {}) } });
  return NextResponse.json({ data: { id }, error: null });
}
