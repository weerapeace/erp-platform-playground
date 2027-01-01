/**
 * 🖼 คิว "ใส่รูปลงเทมเพลต Photoshop"
 * GET  /api/studio/psd-jobs            → งานของฉันล่าสุด · ?all=1 ทั้งทีม · ?queue=1 เฉพาะที่รอ/กำลังทำ (แผง Photoshop) · ?trash=1
 * POST /api/studio/psd-jobs            → { template_id, size_key, title, project_id?, photos, words, color, brand_theme_id?, festival_id? } เข้าคิว
 * สิทธิ์ studio.view (ดู) · studio.edit (ส่ง) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { isSafeR2Key } from "@/lib/r2";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { PSD_JOBS_TABLE, cleanJobInput } from "@/lib/studio-psd-templates";
import { resolveJobTheme } from "@/lib/studio-themes-server";
import { hasHead } from "@/lib/studio-lettering";
import { resolveJobLettering } from "@/lib/studio-lettering-server";
import { loadPsdJobs, loadPsdTemplates, requestUserId } from "@/lib/studio-psd-templates-server";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const q = new URL(request.url).searchParams, uid = await requestUserId(request);
  try {
    const data = await loadPsdJobs(supabaseAdmin(), { queue: q.get("queue") === "1", trash: q.get("trash") === "1", mine: q.get("all") === "1" ? null : uid ?? "00000000-0000-0000-0000-000000000000", limit: 60 });
    return NextResponse.json({ data, error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const tpl = isUuid(body.template_id) ? (await loadPsdTemplates(admin, { ids: [body.template_id] }).catch(() => []))[0] : null;
  if (!tpl || tpl.deleted_at) return bad("ไม่พบเทมเพลตนี้", 404);
  const r = cleanJobInput(body, tpl, isSafeR2Key);
  if (!r.ok) return bad(r.error);
  const th = await resolveJobTheme(admin, body).catch(() => ({ ok: false as const, error: "โหลดธีมไม่สำเร็จ กรุณาลองใหม่" }));
  if (!th.ok) return bad(th.error);
  const lt = await resolveJobLettering(admin, body.lettering).catch(() => ({ ok: false as const, error: "โหลดตัวหนังสือแต่งไม่สำเร็จ กรุณาลองใหม่" }));
  if (!lt.ok) return bad(lt.error);
  if (lt.lettering && !hasHead(tpl.sizes.find((z) => z.key === r.input.size_key)?.texts ?? [])) return bad("แบบนี้ไม่มีหัวเรื่องให้แทน เอาตัวหนังสือแต่งออกก่อน");
  const { data: ins, error } = await admin.from(PSD_JOBS_TABLE).insert({ template_id: tpl.id, ...r.input, theme: th.theme, ...(lt.lettering ? { lettering: lt.lettering } : {}), requested_by: await requestUserId(request) }).select("id").single();
  if (error || !ins) return bad(friendlyDbError(error?.message ?? ""));
  const id = (ins as { id: string }).id;
  await writeAuditFor(request, admin, { action: "create", entityType: PSD_JOBS_TABLE, entityId: id, metadata: { template_id: tpl.id, code: tpl.code, title: r.input.title, size: r.input.size_key, project_id: r.input.project_id, theme: th.theme?.name ?? null, lettering: lt.lettering?.label ?? null } });
  return NextResponse.json({ data: (await loadPsdJobs(admin, { ids: [id] }))[0] ?? null, error: null });
}
