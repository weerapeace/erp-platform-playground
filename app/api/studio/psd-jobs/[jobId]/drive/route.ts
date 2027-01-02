/** POST /api/studio/psd-jobs/<id>/drive → { upload_url, filename } แผงอัป PSD ผลงานขึ้น Google Drive ตรง · สิทธิ์ studio.edit */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { driveConfigured, driveCreateResumableSession } from "@/lib/google-drive";
import { resolveArtworkDriveFolder } from "@/lib/artwork-drive";
import { STUDIO_EDIT, STUDIO_TABLE, isUuid } from "@/lib/creative-studio";
import { loadPsdJobs } from "@/lib/studio-psd-templates-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest, ctx: { params: Promise<{ jobId: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  if (!driveConfigured()) return bad(t("ยังไม่ได้ตั้งค่า Google Drive", "Google Drive is not set up yet"), 503);
  const { jobId } = await ctx.params, admin = supabaseAdmin();
  const job = isUuid(jobId) ? (await loadPsdJobs(admin, { ids: [jobId] }).catch(() => []))[0] : null;
  if (!job || job.deleted_at) return bad(t("ไม่พบงานนี้", "Job not found"), 404);
  if (job.status !== "building" && job.status !== "done") return bad(t("งานนี้ยังไม่ได้เปิดใน Photoshop", "This job has not been opened in Photoshop yet"), 409);
  const { data: p } = job.project_id ? await admin.from(STUDIO_TABLE).select("brand_id").eq("id", job.project_id).maybeSingle() : { data: null };
  try {
    const folder = await resolveArtworkDriveFolder(admin, { brandId: (p as { brand_id: string | null } | null)?.brand_id ?? null, subpathOverride: "Creative Studio", name: job.project_name ?? "งานจากเทมเพลต" });
    const base = `${job.title} ${job.size_key}`.replace(/[\\/:*?"<>|#%\r\n\t]+/g, " ").trim();
    const filename = `${base} ${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.psd`;
    return NextResponse.json({ data: { upload_url: await driveCreateResumableSession(filename, "image/vnd.adobe.photoshop", folder), filename }, error: null });
  } catch (e) { return bad(t(`เปิดทางอัปขึ้น Drive ไม่สำเร็จ: ${(e as Error).message}`, `Could not start the Drive upload: ${(e as Error).message}`), 502); }
}
