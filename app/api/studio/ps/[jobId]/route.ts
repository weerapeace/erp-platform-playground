/**
 * 🎨 Creative Studio รอบ 4 — งานส่ง Photoshop 1 ชิ้น (1 ขนาด)
 * GET    /api/studio/ps/<id>   → { data: PsJob, spec: PsSpec }  spec = เลเยอร์เป็นพิกเซล ให้แผงสร้าง PSD
 * PATCH  /api/studio/ps/<id>   → { action, ... }
 *   claim   { machine }                         แผงรับงาน (รอ → กำลังทำ · รับต่องานค้างเกิน 20 นาทีได้)
 *   done    { psd_file_id, fonts_missing? }     บันทึก PSD กลับ ERP แล้ว (อัปซ้ำ = ลิงก์ใหม่ ไฟล์เก่ายังอยู่ใน Drive)
 *   fail    { error }                           สร้างไม่สำเร็จ (บอกสาเหตุเป็นภาษาคน)
 *   png     { png_asset_id }                    ส่ง PNG งานจบให้ตรวจ (รูปอยู่คลังกลาง ป้าย "Studio final")
 *   cancel | requeue | restore
 * DELETE /api/studio/ps/<id>   → ลบเข้าถังขยะ · ?hard=1 = ลบถาวร (ของในถัง + studio.manage · ไฟล์ใน Drive ไม่ถูกลบ)
 * สิทธิ์ studio.view (ดู) · studio.edit (เขียน) · audit ทุกการเขียน
 */
import { NextRequest, NextResponse } from "next/server";
import { cleanPsPalette } from "@/lib/creative-studio-palette";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAuditFor } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { driveFileMeta } from "@/lib/google-drive";
import { cleanDoc } from "@/lib/gift-card-design";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import {
  STUDIO_PS_TABLE, buildPsSpec, canPsAction, cleanFontList, cleanMachine, isPsJobStatus, isStaleBuilding, psFileBase,
  type PsAction, type PsJobStatus,
} from "@/lib/creative-studio-ps";
import { loadBrandFonts } from "@/lib/brand-fonts-server";
import { loadPsJobs } from "@/lib/creative-studio-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ jobId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const ACTIONS: PsAction[] = ["claim", "done", "fail", "cancel", "requeue", "png", "restore"];

async function load(ctx: Ctx) {
  const { jobId } = await ctx.params;
  if (!isUuid(jobId)) return null;
  const { data } = await supabaseAdmin().from(STUDIO_PS_TABLE).select("*").eq("id", jobId).maybeSingle();
  return data ? { id: jobId, before: data as Record<string, unknown> } : null;
}
const one = async (id: string) => (await loadPsJobs(supabaseAdmin(), { ids: [id] }))[0] ?? null;

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad("ไม่พบงานนี้", 404);
  const job = await one(r.id);
  if (!job) return bad("ไม่พบงานนี้", 404);
  const doc = cleanDoc(r.before.doc_snapshot);
  // รอบ 5: ฟอนต์แบรนด์ที่ตั้งชื่อ Photoshop ไว้ → ใช้ฟอนต์จริงแทน Kanit
  const upIds = [...new Set(doc.els.map((e) => (e.kind === "text" ? e.style?.font ?? "" : "")).filter((f) => f.startsWith("upload:")).map((f) => f.slice(7)))];
  const psNames: Record<string, string> = {};
  if (upIds.length) for (const f of await loadBrandFonts(supabaseAdmin(), { ids: upIds })) if (f.ps_name) psNames[f.id] = f.ps_name;
  const spec = buildPsSpec(doc, job.size, psFileBase(job.project_name, job.version_no, job.size), psNames, cleanPsPalette(r.before.palette));
  return NextResponse.json({ data: job, spec, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad("ไม่พบงานนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const action = String(body.action ?? "") as PsAction;
  if (!ACTIONS.includes(action)) return bad("ไม่รู้จักคำสั่งนี้");
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const meta = { draft_id: r.before.draft_id, project_id: r.before.project_id, version_no: r.before.version_no, size: r.before.size_key };

  if (action === "restore") {
    if (!r.before.is_active) {
      const { error } = await admin.from(STUDIO_PS_TABLE).update({ is_active: true, deleted_at: null, updated_at: now }).eq("id", r.id);
      if (error) return bad(friendlyDbError(error.message));
      await writeAuditFor(request, admin, { action: "restore", entityType: STUDIO_PS_TABLE, entityId: r.id, metadata: meta });
    }
    return NextResponse.json({ data: await one(r.id), error: null });
  }
  if (!r.before.is_active) return bad("งานนี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
  const status = (isPsJobStatus(r.before.status) ? r.before.status : "queued") as PsJobStatus;
  // รับต่อได้: งานค้างเกิน 20 นาที หรือคนเดิมกดสร้างใหม่ (Photoshop ปิดกลางคัน)
  const ok = canPsAction(status, action, { staleBuilding: isStaleBuilding(status, r.before.claimed_at as string | null) || (!!uid && r.before.claimed_by === uid) });
  if (!ok.ok) return bad(ok.error, 409);

  const patch: Record<string, unknown> = { status: ok.to };
  if (action === "claim") {
    Object.assign(patch, { claimed_by: uid, claimed_at: now, machine: cleanMachine(body.machine), error: null });
  } else if (action === "done") {
    const fileId = String(body.psd_file_id ?? "");
    if (!/^[A-Za-z0-9_-]{10,200}$/.test(fileId)) return bad("ไม่พบไฟล์ PSD ที่อัปขึ้น Drive");
    const meta2 = await driveFileMeta(fileId).catch(() => null);
    if (!meta2) return bad("ไม่พบไฟล์ PSD ใน Drive — ลองบันทึกกลับใหม่อีกครั้ง", 404);
    Object.assign(patch, {
      psd_file_id: fileId, psd_link: `https://drive.google.com/file/d/${fileId}/view`, psd_bytes: meta2.size ?? null,
      fonts_missing: cleanFontList(body.fonts_missing ?? r.before.fonts_missing), error: null,
    });
  } else if (action === "fail") {
    const msg = String(body.error ?? "").trim().slice(0, 300) || "สร้าง PSD ไม่สำเร็จ";
    Object.assign(patch, { error: msg, ...(body.fonts_missing ? { fonts_missing: cleanFontList(body.fonts_missing) } : {}) });
  } else if (action === "png") {
    const aid = String(body.png_asset_id ?? "");
    if (!isUuid(aid)) return bad("ไม่พบรูป PNG ที่อัปขึ้นคลัง");
    const { data: a } = await admin.from("assets").select("id, r2_key").eq("id", aid).maybeSingle();
    const asset = a as { id: string; r2_key: string | null } | null;
    if (!asset?.r2_key) return bad("ไม่พบรูป PNG ในคลัง", 404);
    Object.assign(patch, { png_asset_id: asset.id, png_url: asset.r2_key, png_at: now });
  } else if (action === "requeue") {
    Object.assign(patch, { claimed_by: null, claimed_at: null, machine: null, error: null });
  }
  const { error } = await admin.from(STUDIO_PS_TABLE).update({ ...patch, updated_at: now }).eq("id", r.id);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, {
    action: action === "done" ? "update" : action, entityType: STUDIO_PS_TABLE, entityId: r.id,
    metadata: { ...meta, ps_action: action, ...auditChangeMeta(r.before, patch) },
  });
  return NextResponse.json({ data: await one(r.id), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(ctx);
  if (!r) return bad("ไม่พบงานนี้", 404);
  const admin = supabaseAdmin();
  const meta = { draft_id: r.before.draft_id, project_id: r.before.project_id, version_no: r.before.version_no, size: r.before.size_key, psd_file_id: r.before.psd_file_id };
  if (new URL(request.url).searchParams.get("hard") === "1") {
    if (!(await apiCan(request, STUDIO_MANAGE))) return bad("ลบถาวรได้เฉพาะหัวหน้า", 403);
    if (r.before.is_active) return bad("ลบเข้าถังขยะก่อน แล้วค่อยลบถาวร", 409);
    const { error } = await admin.from(STUDIO_PS_TABLE).delete().eq("id", r.id);
    if (error) return bad(friendlyDbError(error.message));
    const { doc_snapshot: _snap, ...rest } = r.before;
    void _snap;
    await writeAuditFor(request, admin, { action: "delete", entityType: STUDIO_PS_TABLE, entityId: r.id, metadata: { ...meta, hard: true, before: rest } });
    return NextResponse.json({ data: { id: r.id }, error: null });
  }
  const now = new Date().toISOString();
  const { error } = await admin.from(STUDIO_PS_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", r.id);
  if (error) return bad(friendlyDbError(error.message));
  await writeAuditFor(request, admin, { action: "archive", entityType: STUDIO_PS_TABLE, entityId: r.id, metadata: meta });
  return NextResponse.json({ data: { id: r.id }, error: null });
}
