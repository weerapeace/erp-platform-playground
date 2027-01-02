/**
 * 🖼 คิว "ใส่รูปลงเทมเพลต Photoshop"
 * GET  /api/studio/psd-jobs            → งานของฉันล่าสุด · ?all=1 ทั้งทีม · ?queue=1 เฉพาะที่รอ/กำลังทำ (แผง Photoshop) · ?trash=1
 * POST /api/studio/psd-jobs            → { template_id, size_key, title, project_id?, photos, words, color, brand_theme_id?, festival_id? } เข้าคิว
 *   + sizes: [{ size_key, words, lettering, elements, look }] (2–8) = ส่งหลายขนาดครั้งเดียว ได้งานละขนาด batch_id เดียวกัน → data เป็นรายการ
 * สิทธิ์ studio.view (ดู) · studio.edit (ส่ง) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { isSafeR2Key } from "@/lib/r2";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { PSD_JOBS_TABLE, canPutLettering, cleanJobInput, type JobInput } from "@/lib/studio-psd-templates";
import { resolveJobTheme } from "@/lib/studio-themes-server";
import type { JobLettering } from "@/lib/studio-lettering";
import { resolveJobLettering } from "@/lib/studio-lettering-server";
import { loadPsdJobs, loadPsdTemplates, requestUserId } from "@/lib/studio-psd-templates-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const q = new URL(request.url).searchParams, uid = await requestUserId(request);
  try {
    const data = await loadPsdJobs(supabaseAdmin(), { queue: q.get("queue") === "1", trash: q.get("trash") === "1", mine: q.get("all") === "1" ? null : uid ?? "00000000-0000-0000-0000-000000000000", limit: 60 });
    return NextResponse.json({ data, error: null });
  } catch (e) { return bad(friendlyDbError((e as Error).message, reqLang(request)), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const admin = supabaseAdmin();
  const tpl = isUuid(body.template_id) ? (await loadPsdTemplates(admin, { ids: [body.template_id] }).catch(() => []))[0] : null;
  if (!tpl || tpl.deleted_at) return bad(t("ไม่พบเทมเพลตนี้", "Template not found"), 404);
  const many = Array.isArray(body.sizes) ? (body.sizes as unknown[]).map((x) => (x ?? {}) as Record<string, unknown>) : null;
  if (many && (!many.length || many.length > 8 || new Set(many.map((x) => x.size_key)).size !== many.length)) return bad(t("เลือกขนาดอย่างน้อย 1 ขนาด", "Pick at least 1 size"));
  const th = await resolveJobTheme(admin, body).catch(() => ({ ok: false as const, error: t("โหลดธีมไม่สำเร็จ กรุณาลองใหม่", "Could not load the theme. Please try again") }));
  if (!th.ok) return bad(th.error);
  // ตรวจทุกขนาดให้ผ่านก่อน แล้วค่อยบันทึกครั้งเดียว — ไม่มีขนาดไหนเข้าคิวไปครึ่งเดียว
  const list: { input: JobInput; lettering: JobLettering | null }[] = [];
  for (const one of many ?? [body]) {
    const r = runInLang(reqLang(request), () => cleanJobInput({ ...body, size_key: one.size_key, words: one.words, elements: one.elements, look: one.look }, tpl, isSafeR2Key)), at = many ? `${tpl.sizes.find((z) => z.key === one.size_key)?.label ?? ""}: ` : "";
    if (!r.ok) return bad(at + r.error);
    const lt = await resolveJobLettering(admin, one.lettering, null, t).catch(() => ({ ok: false as const, error: t("โหลดตัวหนังสือแต่งไม่สำเร็จ กรุณาลองใหม่", "Could not load the lettering. Please try again") }));
    if (!lt.ok) return bad(at + lt.error);
    if (lt.lettering && !canPutLettering(tpl.sizes.find((z) => z.key === r.input.size_key), r.input.pages)) return bad(t(`${at}แบบนี้ไม่มีหัวเรื่องให้แทน เอาตัวหนังสือแต่งออกก่อน`, `${at}This design has no headline to replace. Remove the lettering first`));
    list.push({ input: r.input, lettering: lt.lettering });
  }
  const uid = await requestUserId(request), batch = list.length > 1 ? crypto.randomUUID() : null;
  const { data: ins, error } = await admin.from(PSD_JOBS_TABLE).insert(list.map((x) => ({ template_id: tpl.id, ...x.input, theme: th.theme, lettering: x.lettering, batch_id: batch, requested_by: uid }))).select("id, size_key");
  if (error || !ins?.length) return bad(friendlyDbError(error?.message ?? "", reqLang(request)));
  const rows = ins as { id: string; size_key: string }[];
  await Promise.all(rows.map((row) => { const x = list.find((y) => y.input.size_key === row.size_key) ?? list[0]; return writeAuditFor(request, admin, { action: "create", entityType: PSD_JOBS_TABLE, entityId: row.id, metadata: { template_id: tpl.id, code: tpl.code, title: x.input.title, size: row.size_key, batch_id: batch, project_id: x.input.project_id, theme: th.theme?.name ?? null, lettering: x.lettering?.label ?? null } }); }));
  const data = await loadPsdJobs(admin, { ids: rows.map((x) => x.id) });
  return NextResponse.json({ data: many ? data : data[0] ?? null, error: null });
}
