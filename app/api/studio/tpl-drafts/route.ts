/**
 * 🗂 ดราฟต์ย่อยของเทมเพลต Photoshop (ทั้งทีมเห็นและแก้ต่อได้)
 * GET  /api/studio/tpl-drafts                 → { counts: { [รหัสเทมเพลต]: จำนวน } }
 * GET  /api/studio/tpl-drafts?code=x[&trash=1] → { data: TplDraftRow[] } (ไม่มีเนื้องาน มีแค่รูปย่อ)
 * POST /api/studio/tpl-drafts                 → { template_code, name, data, thumb } หรือ { copy_of, name } → { data: TplDraftRow }
 * สิทธิ์ studio.view (ดู) · studio.edit (เขียน) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { isSafeR2Key } from "@/lib/r2";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { PSD_TEMPLATES_TABLE } from "@/lib/studio-psd-templates";
import { DRAFT_BYTES_MAX, TPL_DRAFTS_TABLE, cleanDraftData, cleanDraftName, cleanThumb } from "@/lib/studio-tpl-drafts";
import { countTplDrafts, loadTplDrafts } from "@/lib/studio-tpl-drafts-server";
import { requestUserId } from "@/lib/studio-psd-templates-server";
import { reqT, reqLang } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const q = new URL(request.url).searchParams, code = q.get("code");
  try {
    if (!code) return NextResponse.json({ counts: await countTplDrafts(supabaseAdmin()), error: null });
    return NextResponse.json({ data: await loadTplDrafts(supabaseAdmin(), { code, trash: q.get("trash") === "1" }), error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message, reqLang(request)), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin(), name = cleanDraftName(b.name);
  if (!name) return bad(t("ตั้งชื่อดราฟต์ก่อน", "Name the draft first"));
  let row: { template_code: string; data: unknown; thumb: string | null };
  if (b.copy_of) {
    const { data } = isUuid(b.copy_of) ? await admin.from(TPL_DRAFTS_TABLE).select("template_code, data, thumb").eq("id", b.copy_of).eq("is_active", true).maybeSingle() : { data: null };
    if (!data) return bad(t("ไม่พบดราฟต์ที่จะทำสำเนา", "The draft to copy was not found"), 404);
    row = data as typeof row;
  } else {
    const data = cleanDraftData(b.data, isSafeR2Key), code = typeof b.template_code === "string" ? b.template_code.slice(0, 80) : "";
    if (!data || JSON.stringify(data).length > DRAFT_BYTES_MAX) return bad(t("งานนี้ใหญ่เกินไปหรืออ่านไม่ได้ ลดชิ้นส่วนแล้วลองใหม่", "This work is too large or cannot be read. Remove some elements and try again"));
    const { data: tpl } = await admin.from(PSD_TEMPLATES_TABLE).select("id").eq("code", code).eq("is_active", true).limit(1);
    if (!tpl?.length) return bad(t("ไม่พบเทมเพลตนี้", "Template not found"), 404);
    row = { template_code: code, data, thumb: cleanThumb(b.thumb) };
  }
  const uid = await requestUserId(request);
  const { data: ins, error } = await admin.from(TPL_DRAFTS_TABLE).insert({ ...row, name, created_by: uid, updated_by: uid }).select("id").maybeSingle();
  if (error || !ins) return bad(friendlyDbError(error?.message ?? "", reqLang(request)), 500);
  const id = (ins as { id: string }).id;
  await writeAuditFor(request, admin, { action: "create", entityType: TPL_DRAFTS_TABLE, entityId: id, metadata: { name, template_code: row.template_code, copy_of: b.copy_of ?? null } });
  return NextResponse.json({ data: (await loadTplDrafts(admin, { id }))[0] ?? null, error: null });
}
