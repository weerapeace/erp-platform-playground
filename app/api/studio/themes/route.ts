/**
 * 🎨 ธีมประจำ (แบรนด์/เทศกาล)
 * GET  /api/studio/themes[?trash=1] → { data: StudioTheme[], can: { edit, manage } }
 * POST /api/studio/themes  { ...ThemeInput } → สร้างธีม
 * สิทธิ์ studio.view (ดู/ใช้) · studio.approve (สร้าง/แก้/ลบ เพราะเป็นมาตรฐานของแบรนด์) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_APPROVE, STUDIO_MANAGE, STUDIO_VIEW } from "@/lib/creative-studio";
import { requestUserId } from "@/lib/studio-psd-templates-server";
import { THEMES_TABLE, cleanTheme } from "@/lib/studio-themes";
import { loadThemes, rowToTheme } from "@/lib/studio-themes-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  try {
    const [data, edit, manage] = await Promise.all([loadThemes(supabaseAdmin(), { trash: new URL(request.url).searchParams.get("trash") === "1" }), apiCan(request, STUDIO_APPROVE), apiCan(request, STUDIO_MANAGE)]);
    return NextResponse.json({ data, can: { edit, manage }, error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message, reqLang(request)), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_APPROVE); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const r = runInLang(reqLang(request), () => cleanTheme(body ?? {}));
  if (!r.ok) return bad(r.error);
  const admin = supabaseAdmin(), uid = await requestUserId(request);
  const { data, error } = await admin.from(THEMES_TABLE).insert({ ...r.theme, created_by: uid, updated_by: uid }).select("*").single();
  if (error || !data) return bad(friendlyDbError(error?.message ?? "", reqLang(request)));
  await writeAuditFor(request, admin, { action: "create", entityType: THEMES_TABLE, entityId: (data as { id: string }).id, metadata: { name: r.theme.name, kind: r.theme.kind } });
  return NextResponse.json({ data: rowToTheme(data as Record<string, unknown>), error: null });
}
