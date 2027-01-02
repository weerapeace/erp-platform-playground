/**
 * 🖼 งานใส่รูปลงเทมเพลต 1 ชิ้น
 * GET    → { data: PsdJob, spec } spec = สิ่งที่แผง Photoshop ต้องใช้ (ไฟล์ PSD ใน Drive · ลิงก์รูป · คำ · สี)
 * PATCH  → { action: claim | done | fail | png | cancel | requeue | restore | edit, ... } (กติกาเดียวกับคิวเดิม canPsAction · edit = แก้ก่อน Photoshop หยิบไปทำ)
 * DELETE → ถังขยะ · ?hard=1 ลบถาวร (studio.manage · ไฟล์ใน Drive ไม่ถูกลบ)
 * สิทธิ์ studio.view (ดู) · studio.edit (เขียน) · audit ทุกการเขียน
 */
import { lutCurves } from "@/lib/photo-lut";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { driveFileMeta } from "@/lib/google-drive";
import { isSafeR2Key } from "@/lib/r2";
import { r2ImageUrl } from "@/lib/r2-image";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { canPsAction, cleanFontList, cleanMachine, isPsJobStatus, isStaleBuilding, type PsAction, type PsJobStatus } from "@/lib/creative-studio-ps";
import { ALBUM_MAX, PSD_JOBS_TABLE, albumPage, canEditJob, canPutLettering, headPage, cleanJobInput, isDriveId, psdDownloadHref } from "@/lib/studio-psd-templates";
import { gradeOf, type JobLook } from "@/lib/studio-tpl-look";
import type { TplPiece } from "@/lib/studio-tpl-pieces";
import { elementName, elementUrl } from "@/lib/studio-tpl-elements";
import { NO_TONE, toneCurves } from "@/lib/studio-themes";
import { resolveJobTheme } from "@/lib/studio-themes-server";
import { EDGE_COLORS, EDGE_SIZE, isHeadText, jobLetteringFrom } from "@/lib/studio-lettering";
import { resolveJobLettering } from "@/lib/studio-lettering-server";
import { loadPsdJobs, loadPsdTemplates, requestUserId } from "@/lib/studio-psd-templates-server";
import { reqT, reqLang } from "@/lib/lang-server";
import { runInLang } from "@/lib/lang";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ jobId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const ACTIONS: PsAction[] = ["claim", "done", "fail", "cancel", "requeue", "png", "restore"];
async function load(ctx: Ctx) {
  const { jobId } = await ctx.params;
  if (!isUuid(jobId)) return null;
  const { data } = await supabaseAdmin().from(PSD_JOBS_TABLE).select("*").eq("id", jobId).maybeSingle();
  return data as Record<string, unknown> | null;
}
/** โทนที่เลือก → ชั้นปรับของ Photoshop: lut = Channel Mixer + Curves · sat/curves = ปรับเอง · photoOnly = แผงใส่ในช่องรูปแทนทั้งภาพ */
const gradeSpec = (l: JobLook) => {
  const g = gradeOf(l); if (!g) return { tone: null, photoTone: null };
  const tone = g.tone ?? NO_TONE, v = { sat: tone.sat, curves: toneCurves(tone), lut: g.fit && { m: g.fit.m, curves: lutCurves(g.fit) } };
  return g.photoOnly ? { tone: null, photoTone: v } : { tone: v, photoTone: null };
};
/** หน้าตาคำ/โทนทั้งภาพ → ค่าที่แผงทาตามได้เลย (สีคิดเสร็จแล้วใน ink) */
const lookSpec = (l: JobLook, pieces: TplPiece[] | undefined) => {
  return { texts: Object.fromEntries([...new Set([...Object.keys(l.texts), ...Object.keys(l.ink)])].map((id) => { const { color: _c, role: _r, ...x } = l.texts[id] ?? {}; return [id, { ...x, ...(l.ink[id] ? { color: l.ink[id] } : {}) }]; })), ...gradeSpec(l), ...(l.pieces && pieces?.length ? { pieces: { defs: pieces.map((p) => ({ id: p.id, th: p.th, slots: p.slots, layers: p.layers, anchor: p.anchor })), looks: l.pieces } } : {}), ...(l.swatches ? { swatches: l.swatches } : {}) };
};
const one = async (id: string) => (await loadPsdJobs(supabaseAdmin(), { ids: [id] }))[0] ?? null;

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const { jobId } = await ctx.params;
  const job = isUuid(jobId) ? await one(jobId).catch(() => null) : null;
  if (!job) return bad(t("ไม่พบงานนี้", "Job not found"), 404);
  const tpl = (await loadPsdTemplates(supabaseAdmin(), { ids: [job.template_id] }))[0], size = tpl?.sizes.find((s) => s.key === job.size_key);
  if (!tpl || !size) return bad(t("ไม่พบเทมเพลตของงานนี้", "The template of this job was not found"), 404);
  // ตัวหนังสือแต่ง: แผงวาง PNG ตามสัดส่วนนี้ แล้วซ่อนชั้นคำใน hide · อัลบั้ม = เฉพาะแผ่นแรกที่มีหัวเรื่อง
  const jl = job.lettering, cover = jl && job.pages && size.pages ? headPage(job.pages, size.pages) : null;
  const letterFor = (texts: { id: string }[]) => jl && { url: r2ImageUrl(jl.key, 4000), name: jl.label, rect: jl.rect, front: jl.adjust.front, edge: jl.adjust.edge && { color: EDGE_COLORS[jl.adjust.edge], size: EDGE_SIZE }, hide: texts.filter((x) => isHeadText(x.id)).map((x) => x.id) };
  const spec = {
    v: 1, name: `${job.title} ${size.label.replace(/:/g, "x")}`, template: { code: tpl.code, version: tpl.version_no, size: size.key, file_id: size.psd_file_id, bytes: size.psd_bytes, url: psdDownloadHref(size.psd_file_id, tpl.code) },
    album: job.pages && size.pages ? {
      w: size.w, h: size.h,
      pages: job.pages.map(({ uid, page }) => {
        const type = size.pages?.find((p) => p.key === page);
        if (!type) return null;
        const d = albumPage(uid, type, job);
        return { uid, lettering: uid === cover ? letterFor(type.texts) : null, file_id: type.psd_file_id, bytes: type.psd_bytes, url: psdDownloadHref(type.psd_file_id, `${tpl.code} ${type.key}`), words: d.words, photos: Object.fromEntries(Object.entries(d.photos).map(([n, p]) => [n, r2ImageUrl(p.key, 4000)])), cuts: Object.fromEntries(Object.entries(d.photos).map(([n, p]) => [n, { blur: p.blur ?? null, zoom: p.zoom ?? 100 }])) };
      }),
    } : null,
    photos: Object.fromEntries(Object.entries(job.photos).map(([n, p]) => [n, r2ImageUrl(p.key, 4000)])), words: job.words, color: job.color ?? job.theme?.colors.main ?? null,
    lettering: job.pages ? null : letterFor(size.texts),
    // ชิ้นส่วนที่วางเพิ่ม เรียงหลัง → หน้า · x/y = จุดกลาง w = กว้าง เป็นสัดส่วนของแผ่น
    elements: job.pages ? [] : job.elements.map((e) => ({ url: elementUrl(e.key, 2400), name: elementName(e), ratio: e.ratio, x: e.x, y: e.y, w: e.w, rot: e.rot, opacity: e.opacity, flip: e.flip, back: e.back })),
    look: job.pages || !job.look ? null : lookSpec(job.look, size.pieces),
    // ช่องในฉาก 3 มิติ: แผงปรับแสงรูปให้เข้าสีฉากนี้ก่อนวาง
    lit: size.slots.some((x) => x.lit) ? { color: job.color ?? job.theme?.colors.main ?? size.color, slots: Object.fromEntries(size.slots.flatMap((x) => (x.lit ? [[x.n, x.lit]] : []))) } : null,
    theme: job.theme && { name: job.theme.name, colors: job.theme.colors, head: job.theme.head, script: job.theme.script, spacing: job.theme.spacing, ...(gradeOf(job.look) ? { sat: 0, curves: toneCurves(NO_TONE) } : { sat: job.theme.tone.sat, curves: toneCurves(job.theme.tone) }) },
  };
  if (job.pages && (!spec.album || spec.album.pages.some((p) => !p))) return bad(t("แบบแผ่นของงานนี้ไม่มีในเทมเพลตแล้ว ทำงานใหม่จากเว็บ", "This job's page design is no longer in the template. Make a new job from the web"), 409);
  return NextResponse.json({ data: job, spec, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad(t("ไม่พบงานนี้", "Job not found"), 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad(t("ข้อมูลที่ส่งมาไม่ถูกต้อง", "The data sent is not valid")); }
  const id = before.id as string, admin = supabaseAdmin(), now = new Date().toISOString(), action = String(body.action ?? "");
  const uid = await requestUserId(request), status = (isPsJobStatus(before.status) ? before.status : "queued") as PsJobStatus;
  const patch: Record<string, unknown> = {};
  if (action === "restore") Object.assign(patch, { is_active: true, deleted_at: null });
  else if (!before.is_active) return bad(t("งานนี้อยู่ในถังขยะ — กู้คืนก่อน", "This job is in the trash — restore it first"), 409);
  else if (action === "edit") {
    if (!canEditJob(status)) return bad(t("Photoshop หยิบงานนี้ไปทำแล้ว แก้ในไฟล์ PSD หรือทำซ้ำเป็นงานใหม่", "Photoshop has already started this job. Edit the PSD file or duplicate it as a new job"), 409);
    const tpl = (await loadPsdTemplates(admin, { ids: [before.template_id as string] }))[0];
    if (!tpl) return bad(t("ไม่พบเทมเพลตของงานนี้", "The template of this job was not found"), 404);
    const r = runInLang(reqLang(request), () => cleanJobInput(body, tpl, isSafeR2Key));
    if (!r.ok) return bad(r.error);
    const th = await resolveJobTheme(admin, body).catch(() => ({ ok: false as const, error: t("โหลดธีมไม่สำเร็จ กรุณาลองใหม่", "Could not load the theme. Please try again") }));
    if (!th.ok) return bad(th.error);
    const had = jobLetteringFrom(before.lettering), lt = await resolveJobLettering(admin, body.lettering, had, t).catch(() => ({ ok: false as const, error: t("โหลดตัวหนังสือแต่งไม่สำเร็จ กรุณาลองใหม่", "Could not load the lettering. Please try again") }));
    if (!lt.ok) return bad(lt.error);
    if (lt.lettering && !canPutLettering(tpl.sizes.find((z) => z.key === r.input.size_key), r.input.pages)) return bad(t("แบบนี้ไม่มีหัวเรื่องให้แทน เอาตัวหนังสือแต่งออกก่อน", "This design has no headline to replace. Remove the lettering first"));
    Object.assign(patch, r.input, { theme: th.theme }, lt.lettering || had ? { lettering: lt.lettering } : {}, { status: "queued", error: null });
  } else {
    if (!ACTIONS.includes(action as PsAction)) return bad(t("ไม่รู้จักคำสั่งนี้", "Unknown command"));
    const ok = runInLang(reqLang(request), () => canPsAction(status, action as PsAction, { staleBuilding: isStaleBuilding(status, before.claimed_at as string | null) || (!!uid && before.claimed_by === uid) }));
    if (!ok.ok) return bad(ok.error, 409);
    patch.status = ok.to;
    if (action === "claim") Object.assign(patch, { claimed_by: uid, claimed_at: now, machine: cleanMachine(body.machine), error: null });
    else if (action === "done") {
      if (!isDriveId(body.psd_file_id)) return bad(t("ไม่พบไฟล์ PSD ที่อัปขึ้น Drive", "The PSD uploaded to Drive was not found"));
      const meta = await driveFileMeta(body.psd_file_id).catch(() => null);
      if (!meta) return bad(t("ไม่พบไฟล์ PSD ใน Drive — ลองบันทึกกลับใหม่อีกครั้ง", "PSD not found in Drive — try saving it back again"), 404);
      Object.assign(patch, { psd_file_id: body.psd_file_id, psd_link: `https://drive.google.com/file/d/${body.psd_file_id}/view`, psd_bytes: meta.size ?? null, fonts_missing: cleanFontList(body.fonts_missing ?? before.fonts_missing), error: null });
    } else if (action === "fail") Object.assign(patch, { error: String(body.error ?? "").trim().slice(0, 300) || t("ใส่รูปลงเทมเพลตไม่สำเร็จ", "Could not place the photos in the template"), ...(body.fonts_missing ? { fonts_missing: cleanFontList(body.fonts_missing) } : {}) });
    else if (action === "png") {
      // อัลบั้มส่งมาทีละหลายแผ่น (png_asset_ids เรียงซ้าย → ขวา) · แผ่นเดียวส่ง png_asset_id
      const list: unknown[] = Array.isArray(body.png_asset_ids) ? body.png_asset_ids : [body.png_asset_id];
      if (!list.length || list.length > ALBUM_MAX || !list.every(isUuid)) return bad(t("ไม่พบรูป PNG ที่อัปขึ้นคลัง", "The PNG uploaded to the library was not found"));
      const { data: a } = await admin.from("assets").select("id, r2_key").in("id", list as string[]);
      const found = new Map(((a ?? []) as { id: string; r2_key: string | null }[]).map((x) => [x.id, x.r2_key]));
      const pngs = (list as string[]).map((x) => ({ id: x, key: found.get(x) ?? null }));
      if (pngs.some((x) => !x.key)) return bad(t("ไม่พบรูป PNG ในคลัง", "PNG not found in the library"), 404);
      Object.assign(patch, { png_asset_id: pngs[0].id, png_url: pngs[0].key, png_at: now, page_pngs: before.pages ? pngs : null });
    } else if (action === "requeue") Object.assign(patch, { claimed_by: null, claimed_at: null, machine: null, error: null });
  }
  // กันสองเครื่องรับงานเดียวกันพร้อมกัน: เขียนเฉพาะตอนสถานะยังเท่าเดิม
  const { data: done, error } = await admin.from(PSD_JOBS_TABLE).update({ ...patch, updated_at: now }).eq("id", id).eq("status", before.status as string).eq("updated_at", before.updated_at as string).select("id");
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  if (!done?.length) return bad(t("งานนี้เพิ่งถูกเปลี่ยนโดยคนอื่น โหลดใหม่แล้วลองอีกครั้ง", "Someone else just changed this job. Reload and try again"), 409);
  await writeAuditFor(request, admin, { action: action === "done" || action === "edit" ? "update" : action, entityType: PSD_JOBS_TABLE, entityId: id, metadata: { ps_action: action, title: before.title, ...auditChangeMeta(before, patch) } });
  return NextResponse.json({ data: await one(id), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad(t("ไม่พบงานนี้", "Job not found"), 404);
  const admin = supabaseAdmin(), id = before.id as string, now = new Date().toISOString(), hard = new URL(request.url).searchParams.get("hard") === "1";
  if (hard && !(await apiCan(request, STUDIO_MANAGE))) return bad(t("ลบถาวรได้เฉพาะหัวหน้า", "Only managers can delete permanently"), 403);
  if (hard && before.is_active) return bad(t("ลบเข้าถังขยะก่อน แล้วค่อยลบถาวร", "Move it to the trash first, then delete permanently"), 409);
  const { error } = hard ? await admin.from(PSD_JOBS_TABLE).delete().eq("id", id) : await admin.from(PSD_JOBS_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", id);
  if (error) return bad(friendlyDbError(error.message, reqLang(request)));
  await writeAuditFor(request, admin, { action: hard ? "delete" : "archive", entityType: PSD_JOBS_TABLE, entityId: id, metadata: { title: before.title, psd_file_id: before.psd_file_id, ...(hard ? { hard: true, before } : {}) } });
  return NextResponse.json({ data: { id }, error: null });
}
