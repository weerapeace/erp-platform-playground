/**
 * POST /api/studio/psd-templates/drive { filename } → { upload_url, filename }
 * เปิดทางอัปไฟล์ PSD ของเทมเพลตขึ้น Google Drive โดยตรง (โฟลเดอร์ Creative Studio › Photoshop Templates) — ไม่ผ่าน R2
 * สิทธิ์ studio.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { driveConfigured, driveCreateResumableSession } from "@/lib/google-drive";
import { resolveArtworkDriveFolder } from "@/lib/artwork-drive";
import { STUDIO_EDIT } from "@/lib/creative-studio";
import { PSD_TPL_DRIVE_FOLDER } from "@/lib/studio-psd-templates";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  if (!driveConfigured()) return NextResponse.json({ data: null, error: "ยังไม่ได้ตั้งค่า Google Drive" }, { status: 503 });
  const body = (await request.json().catch(() => ({}))) as { filename?: unknown };
  const base = String(body.filename ?? "").replace(/\.psd$/i, "").replace(/[\\/:*?"<>|#%\r\n\t]+/g, " ").trim().slice(0, 80);
  if (!base) return NextResponse.json({ data: null, error: "ไม่มีชื่อไฟล์" }, { status: 400 });
  try {
    const folder = await resolveArtworkDriveFolder(supabaseAdmin(), { brandId: null, subpathOverride: "Creative Studio", name: PSD_TPL_DRIVE_FOLDER });
    const filename = `${base} ${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.psd`;
    return NextResponse.json({ data: { upload_url: await driveCreateResumableSession(filename, "image/vnd.adobe.photoshop", folder), filename }, error: null });
  } catch (e) { return NextResponse.json({ data: null, error: `เปิดทางอัปขึ้น Drive ไม่สำเร็จ: ${(e as Error).message}` }, { status: 502 }); }
}
