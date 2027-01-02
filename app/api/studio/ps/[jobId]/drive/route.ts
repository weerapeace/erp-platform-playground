/**
 * 🎨 Creative Studio รอบ 4 — เริ่มอัป PSD ขึ้น Google Drive (ข้อ 3)
 * POST /api/studio/ps/<id>/drive   → { upload_url, filename, folder_id }
 *   โฟลเดอร์ = [แบรนด์] › Creative Studio › [ชื่อโปรเจกต์] (ของกลาง resolveArtworkDriveFolder)
 *   แผงส่งไฟล์เป็นชิ้นตรงเข้า upload_url (resumable session ของ Google — ลิงก์นี้อัปได้ไฟล์เดียว ไม่ใช่สิทธิ์เข้า Drive)
 *   อัปครบแล้ว → PATCH /api/studio/ps/<id> { action: "done", psd_file_id }
 *   อัปทุกครั้ง = ไฟล์ใหม่ (ไฟล์เก่ายังอยู่ใน Drive)
 * สิทธิ์ studio.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { driveConfigured, driveCreateResumableSession } from "@/lib/google-drive";
import { resolveArtworkDriveFolder } from "@/lib/artwork-drive";
import { STUDIO_EDIT, STUDIO_TABLE, isUuid } from "@/lib/creative-studio";
import { STUDIO_PS_TABLE, psFileBase } from "@/lib/creative-studio-ps";
import { loadPsJobs } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Ctx = { params: Promise<{ jobId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  if (!driveConfigured()) return bad(t("ยังไม่ได้ตั้งค่า Google Drive", "Google Drive is not set up yet"), 503);
  const { jobId } = await ctx.params;
  if (!isUuid(jobId)) return bad(t("ไม่พบงานนี้", "Job not found"), 404);
  const admin = supabaseAdmin();
  const { data: raw } = await admin.from(STUDIO_PS_TABLE).select("id, is_active, status").eq("id", jobId).maybeSingle();
  const row = raw as { id: string; is_active: boolean; status: string } | null;
  if (!row || !row.is_active) return bad(t("ไม่พบงานนี้", "Job not found"), 404);
  if (row.status !== "building" && row.status !== "done") return bad(t("งานนี้ยังไม่ได้เปิดใน Photoshop", "This job has not been opened in Photoshop yet"), 409);
  const [job] = await loadPsJobs(admin, { ids: [jobId] });
  if (!job) return bad(t("ไม่พบงานนี้", "Job not found"), 404);
  const { data: p } = job.project_id ? await admin.from(STUDIO_TABLE).select("name, brand_id").eq("id", job.project_id).maybeSingle() : { data: null };
  const proj = p as { name: string; brand_id: string | null } | null;
  try {
    const folderId = await resolveArtworkDriveFolder(admin, { brandId: proj?.brand_id ?? null, subpathOverride: "Creative Studio", name: proj?.name ?? "Studio" });
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
    const filename = `${psFileBase(job.project_name, job.version_no, job.size)} ${stamp}.psd`;
    const uploadUrl = await driveCreateResumableSession(filename, "image/vnd.adobe.photoshop", folderId);
    return NextResponse.json({ data: { upload_url: uploadUrl, filename, folder_id: folderId }, error: null });
  } catch (e) {
    return bad(t(`เปิดทางอัปขึ้น Drive ไม่สำเร็จ: ${(e as Error).message}`, `Could not start the Drive upload: ${(e as Error).message}`), 502);
  }
}
