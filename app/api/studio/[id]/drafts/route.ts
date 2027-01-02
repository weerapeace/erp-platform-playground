/**
 * 🎨 Creative Studio รอบ 3 — แบบร่างของโปรเจกต์
 * GET  /api/studio/<id>/drafts   → { data: StudioDraft[], can: { edit, approve, manage } }   (?trash=1 = ถังขยะ)
 * POST /api/studio/<id>/drafts   → สร้างเวอร์ชันใหม่
 *   { mode: "blank", sizes }                 ผืนผ้าใบเปล่า
 *   { mode: "ref", ref_id, sizes }           เริ่มจากผังรูปตัวอย่าง (ผลอ่าน AI: กล่อง · สี · ฟอนต์)
 *   { mode: "copy", source_id }              บันทึกเป็นเวอร์ชันใหม่ (ก๊อปเวอร์ชันเดิม ไม่ทับ)
 *   { mode: "template", source_id }          เริ่มจากแม่แบบ
 *   + name? (ว่าง = "v<เลข>")
 * สิทธิ์ studio.view (ดู) · studio.edit (สร้าง) · audit ทุกการเขียน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_APPROVE, STUDIO_EDIT, STUDIO_MANAGE, STUDIO_TABLE, STUDIO_VIEW, isUuid, type StudioSize } from "@/lib/creative-studio";
import { STUDIO_REFS_TABLE, normalizeResult } from "@/lib/creative-studio-refs";
import {
  STUDIO_DRAFTS_MAX, STUDIO_DRAFTS_TABLE, cleanDocs, cleanDraftName, cleanDraftSizes, docFromRead, blankDoc, nextVersionNo,
} from "@/lib/creative-studio-drafts";
import { libraryFonts, loadStudioDrafts } from "@/lib/creative-studio-server";
import type { CardDoc } from "@/lib/gift-card-design";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function project(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return null;
  const { data } = await supabaseAdmin().from(STUDIO_TABLE).select("id, name, is_active, brand_id").eq("id", id).maybeSingle();
  return data as { id: string; name: string; is_active: boolean; brand_id: string | null } | null;
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const p = await project(ctx);
  if (!p) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  try {
    const [data, edit, approve, manage] = await Promise.all([
      loadStudioDrafts(supabaseAdmin(), { projectId: p.id, trash }),
      apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_APPROVE), apiCan(request, STUDIO_MANAGE),
    ]);
    return NextResponse.json({ data, can: { edit, approve, manage }, error: null });
  } catch (e) {
    return bad(friendlyDbError((e as Error).message, reqLang(request)), 500);
  }
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const p = await project(ctx);
  if (!p) return bad(t("ไม่พบโปรเจกต์นี้", "Project not found"), 404);
  if (!p.is_active) return bad(t("โปรเจกต์นี้อยู่ในถังขยะ — กู้คืนก่อน", "This project is in the trash — restore it first"), 409);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin();
  const mode = String(body.mode ?? "blank");

  const { data: cur } = await admin.from(STUDIO_DRAFTS_TABLE).select("version_no").eq("project_id", p.id).eq("is_active", true);
  const versions = ((cur ?? []) as { version_no: number }[]).map((r) => r.version_no);
  if (versions.length >= STUDIO_DRAFTS_MAX) return bad(t(`แบบร่างครบ ${STUDIO_DRAFTS_MAX} เวอร์ชันแล้ว — ลบเวอร์ชันที่ไม่ใช้ก่อน`, `The draft limit of ${STUDIO_DRAFTS_MAX} versions is reached — delete one you do not use first`));
  // นับเลขต่อจากทุกเวอร์ชัน (รวมในถังขยะ) — กู้คืนแล้วเลขไม่ชน
  const { data: all } = await admin.from(STUDIO_DRAFTS_TABLE).select("version_no").eq("project_id", p.id);
  const versionNo = nextVersionNo(((all ?? []) as { version_no: number }[]).map((r) => r.version_no));

  let sizes: StudioSize[] = [];
  let docs: Record<string, CardDoc> = {};
  let parentId: string | null = null, fromRefId: string | null = null;

  if (mode === "blank" || mode === "ref") {
    const sz = runInLang(reqLang(request), () => cleanDraftSizes(body.sizes));
    if (!sz.ok) return bad(sz.error);
    sizes = sz.sizes;
    if (mode === "ref") {
      const refId = String(body.ref_id ?? "");
      if (!isUuid(refId)) return bad(t("ต้องเลือกรูปตัวอย่าง", "Pick a reference image"));
      const { data: ref } = await admin.from(STUDIO_REFS_TABLE).select("id, project_id, ai_result, is_active").eq("id", refId).maybeSingle();
      const r = ref as { id: string; project_id: string; ai_result: unknown; is_active: boolean } | null;
      if (!r || r.project_id !== p.id || !r.is_active) return bad(t("ไม่พบรูปตัวอย่างนี้ในโปรเจกต์", "Reference image not found in this project"), 404);
      if (!r.ai_result) return bad(t("รูปนี้ยังไม่ได้ให้ AI อ่าน — กด \"AI อ่านรูป\" ในแท็บรูปตัวอย่างก่อน", "The AI has not read this image yet — press \"Read with AI\" in the References tab first"), 409);
      const read = normalizeResult(r.ai_result);
      const { uploads } = await libraryFonts(admin);
      for (const s of sizes) docs[s.key] = docFromRead(read, s, { uploads });
      fromRefId = r.id;
    } else {
      for (const s of sizes) docs[s.key] = blankDoc(s);
    }
  } else if (mode === "copy" || mode === "template") {
    const sid = String(body.source_id ?? "");
    if (!isUuid(sid)) return bad(mode === "copy" ? t("ต้องเลือกเวอร์ชันที่จะก๊อป", "Pick a version to copy") : t("ต้องเลือกแม่แบบ", "Pick a template"));
    const [src] = await loadStudioDrafts(admin, { ids: [sid] });
    if (!src || src.deleted_at) return bad(mode === "copy" ? t("ไม่พบเวอร์ชันนี้", "Version not found") : t("ไม่พบแม่แบบนี้", "Template not found"), 404);
    if (mode === "copy" && src.project_id !== p.id) return bad(t("เวอร์ชันนี้อยู่คนละโปรเจกต์", "This version belongs to another project"), 400);
    if (mode === "template" && src.kind !== "template") return bad(t("ไม่ใช่แม่แบบ", "This is not a template"), 400);
    sizes = src.sizes; docs = src.docs;
    parentId = src.id;   // copy = เวอร์ชันต้นทาง · template = แม่แบบ (รอบ 7 นับ "ใช้กี่ครั้ง")
    fromRefId = mode === "copy" ? src.from_ref_id : null;
  } else return bad(t("ไม่รู้จักวิธีสร้างแบบร่างนี้", "Unknown way to create a draft"));

  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const name = cleanDraftName(body.name) ?? `v${versionNo}`;
  const { data: ins, error } = await admin.from(STUDIO_DRAFTS_TABLE).insert({
    kind: "draft", project_id: p.id, brand_id: p.brand_id, name, version_no: versionNo, parent_id: parentId, from_ref_id: fromRefId,
    sizes, docs: cleanDocs(docs, sizes), status: "draft", created_by: uid, updated_by: uid,
  }).select("id").single();
  if (error || !ins) return bad(friendlyDbError(error?.message ?? "", reqLang(request)));
  const id = (ins as { id: string }).id;
  await writeAuditFor(request, admin, {
    action: "create", entityType: STUDIO_DRAFTS_TABLE, entityId: id,
    metadata: { project_id: p.id, project: p.name, name, version_no: versionNo, mode, parent_id: parentId, from_ref_id: fromRefId, template_id: mode === "template" ? body.source_id : null, sizes: sizes.map((s) => s.key) },
  });
  return NextResponse.json({ data: (await loadStudioDrafts(admin, { ids: [id] }))[0] ?? null, error: null });
}
