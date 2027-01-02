/**
 * 🖼 คลังเทมเพลต Photoshop (Creative Studio)
 * GET  /api/studio/psd-templates            → { data: PsdTemplate[], can }  ที่เปิดใช้ + ร่าง (ร่างเห็นเฉพาะคนที่แก้/อนุมัติได้) · ?trash=1 = ถังขยะ
 * POST /api/studio/psd-templates            → { code, name, name_en, note, note_en, lesson, sizes, source }  ส่งเทมเพลตเข้าคลังเป็น "ร่าง" รออนุมัติ
 *   รหัส (code) เดิม = รุ่นใหม่ (version_no + 1) ตัวที่ใช้อยู่ไม่เปลี่ยนจนกว่าจะอนุมัติ
 * สิทธิ์ studio.view (ดู) · studio.edit (ส่ง) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { driveFileMeta } from "@/lib/google-drive";
import { STUDIO_APPROVE, STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW } from "@/lib/creative-studio";
import { PSD_TEMPLATES_TABLE, cleanCode, cleanTplEdit, cleanTplSizes } from "@/lib/studio-psd-templates";
import { loadPsdTemplates, requestUserId } from "@/lib/studio-psd-templates-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const [edit, approve, manage] = await Promise.all([apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_APPROVE), apiCan(request, STUDIO_MANAGE)]);
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  if (trash && !edit) return bad(t("ไม่มีสิทธิ์ดูถังขยะ", "You do not have permission to see the trash"), 403);
  try {
    return NextResponse.json({ data: await loadPsdTemplates(supabaseAdmin(), { drafts: edit || approve, trash }), can: { edit, approve, manage }, error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message, reqLang(request)), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const code = cleanCode(body.code);
  if (!code) return bad(t("รหัสเทมเพลตใช้ได้เฉพาะ a-z 0-9 และขีดกลาง", "Template codes can only use a-z, 0-9 and hyphens"));
  const ed = runInLang(reqLang(request), () => cleanTplEdit({ name: body.name ?? "", name_en: body.name_en, note: body.note, note_en: body.note_en, lesson: body.lesson }));
  if (!ed.ok) return bad(ed.error);
  const z = runInLang(reqLang(request), () => cleanTplSizes(body.sizes));
  if (!z.ok) return bad(z.error);
  // อัลบั้ม = PSD ต่อแผ่น + ไฟล์ตัวอย่างทั้งชุด · ตรวจทุกไฟล์
  const files = z.sizes.flatMap((s) => [{ at: s as { psd_file_id: string; psd_bytes: number | null }, label: s.label }, ...(s.pages ?? []).map((p) => ({ at: p as { psd_file_id: string; psd_bytes: number | null }, label: `${s.label} ${p.label}` }))]);
  const metas = await Promise.all(files.map((f) => driveFileMeta(f.at.psd_file_id).catch(() => null)));
  for (let i = 0; i < files.length; i++) {
    const meta = metas[i];
    if (!meta) return bad(t(`ไม่พบไฟล์ PSD ${files[i].label} ใน Google Drive`, `PSD file ${files[i].label} was not found in Google Drive`), 404);
    files[i].at.psd_bytes = meta.size ?? files[i].at.psd_bytes;
  }
  const admin = supabaseAdmin();
  const { data: last } = await admin.from(PSD_TEMPLATES_TABLE).select("version_no").eq("code", code).order("version_no", { ascending: false }).limit(1).maybeSingle();
  const version = (Number((last as { version_no?: number } | null)?.version_no) || 0) + 1;
  const source = ["claude", "codex", "staff"].includes(String(body.source)) ? String(body.source) : "claude";
  const { data: ins, error } = await admin.from(PSD_TEMPLATES_TABLE).insert({ code, version_no: version, ...ed.patch, kind: z.sizes[0].pages ? "album" : "single", sizes: z.sizes, status: "draft", source, submitted_by: await requestUserId(request) }).select("id").single();
  if (error || !ins) return bad(friendlyDbError(error?.message ?? "", reqLang(request)));
  const id = (ins as { id: string }).id;
  await writeAuditFor(request, admin, { action: "create", entityType: PSD_TEMPLATES_TABLE, entityId: id, metadata: { code, version_no: version, name: ed.patch.name, source, sizes: z.sizes.map((s) => s.key) } });
  return NextResponse.json({ data: (await loadPsdTemplates(admin, { ids: [id] }))[0] ?? null, error: null });
}
