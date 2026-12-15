/**
 * POST /api/assets/[id]/drive-session — เริ่มส่ง "ไฟล์ต้นฉบับ" (AI / PSD / PDF ใหญ่ได้ถึง 5GB) ของรูปในคลังขึ้นโฟลเดอร์ Drive
 *   body { name, mime, size, brand_id?, artwork_type?, folder_name? }
 *   → { data: { upload_url, folder_url, created } } · ตัวไฟล์ส่งทีละชิ้นที่ /api/drive/upload-chunk (ของกลาง DriveUploadBox / lib/drive-chunk-upload)
 *   - รูปนี้มีโฟลเดอร์แล้ว (master_url มี /folders/) → ใช้โฟลเดอร์นั้น
 *   - ยังไม่มี → หา/สร้างโฟลเดอร์ตามแบรนด์/ชนิด (ของกลาง resolveArtworkDriveFolder) + ก็อปรูปตัวอย่างเข้าไป + เก็บ master_url ทันที (created=true)
 * ต่างจาก /api/drive/upload เดิม (ส่งไฟล์ผ่านแอป ≤4MB) — ตัวนี้ไม่ผ่านแอป เลยไม่ติดลิมิต
 * สิทธิ์ assets.upload · ลงประวัติทุกไฟล์ (asset.drive_upload)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { driveConfigured, driveCreateResumableSession, driveGetFolder, parseDriveFolderId } from "@/lib/google-drive";
import { safeDriveName } from "@/lib/content-drive";
import { resolveArtworkDriveFolder, copyAssetPreviewToDrive } from "@/lib/artwork-drive";
import { actorId } from "../../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const MAX_BYTES = 5 * 1024 * 1024 * 1024;   // 5GB ต่อไฟล์

export async function POST(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.upload"); if (denied) return denied;
  if (!driveConfigured()) return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า Google Drive" }, { status: 503 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });

  let body: { name?: unknown; mime?: unknown; size?: unknown; brand_id?: unknown; artwork_type?: unknown; folder_name?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }
  const name = safeDriveName(String(body.name ?? "")) || "file";
  const mime = typeof body.mime === "string" && body.mime ? body.mime : "application/octet-stream";
  const size = Number(body.size);
  if (!Number.isFinite(size) || size <= 0) return NextResponse.json({ error: "ไฟล์ว่าง" }, { status: 400 });
  if (size > MAX_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 5GB" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: a } = await admin.from("assets").select("id, title, file_name, r2_key, content_type, master_url, brand_id, artwork_type").eq("id", id).maybeSingle();
  if (!a) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
  const row = a as { id: string; title: string | null; file_name: string; r2_key: string | null; content_type: string | null; master_url: string | null; brand_id: string | null; artwork_type: string | null };

  try {
    let folderId = parseDriveFolderId(row.master_url ?? "");
    let folderUrl = row.master_url ?? "";
    let created = false;
    if (!folderId) {
      const brandId = String(body.brand_id ?? "").trim() || row.brand_id || "";
      if (!brandId) return NextResponse.json({ error: "เลือกแบรนด์ก่อน (ไว้จัดโฟลเดอร์)" }, { status: 400 });
      const workName = String(body.folder_name ?? "").trim() || (row.title || row.file_name || "artwork").trim();
      folderId = await resolveArtworkDriveFolder(admin, { brandId, artworkType: String(body.artwork_type ?? "").trim() || row.artwork_type, name: workName });
      const info = await driveGetFolder(folderId).catch(() => null);
      folderUrl = info?.webViewLink ?? `https://drive.google.com/drive/folders/${folderId}`;
      // ก็อปรูปตัวอย่างเข้าโฟลเดอร์ใหม่ (พังไม่เป็นไร) + เก็บลิงก์ทันที (ผู้ใช้ไม่ต้องกดบันทึก)
      if (row.r2_key) { try { await copyAssetPreviewToDrive(folderId, { r2_key: row.r2_key, name: workName, content_type: row.content_type }); } catch { /* ปล่อยผ่าน */ } }
      await admin.from("assets").update({ master_url: folderUrl }).eq("id", id);
      created = true;
    }
    const upload_url = await driveCreateResumableSession(name, mime, folderId);
    await writeAudit(admin, {
      action: "asset.drive_upload", entityType: "asset", entityId: id, actorId: await actorId(request),
      metadata: { file: name, size, folder_url: folderUrl, ...(created ? { folder_created: true, changes: { master_url: { old: row.master_url, new: folderUrl } } } : {}) },
    });
    return NextResponse.json({ data: { upload_url, folder_url: folderUrl, created }, error: null });
  } catch (e) {
    return NextResponse.json({ error: `เชื่อม Google Drive ไม่สำเร็จ: ${(e as Error).message}` }, { status: 502 });
  }
}
