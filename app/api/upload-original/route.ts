/**
 * POST /api/upload-original — เริ่มส่ง "ต้นฉบับ" รูปขึ้น Google Drive (ของกลาง · ไฟล์ในระบบเป็นตัวย่อแล้ว)
 *   { spot, name, mime, size, asset_ids[] } → { upload_url, folder_url } · ตัวไฟล์ส่งทีละชิ้นที่ /api/drive/upload-chunk
 *   รูปในคลังทุกตัวมีต้นฉบับใน Drive อยู่แล้ว (โยนรูปเดิมซ้ำ) → { already: true, file_id } ไม่ส่งซ้ำ
 *   จบแล้วเรียก /api/upload-original/finish ผูกไฟล์กับรูปในคลัง
 * สิทธิ์ files.upload · เปิด/ปิด + โฟลเดอร์ ตั้งที่ /master/storage-rules?tab=image (lib/image-upload-rules)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { driveConfigured, driveCreateResumableSession } from "@/lib/google-drive";
import { safeDriveName } from "@/lib/content-drive";
import { isUploadSpotKey, keepsOriginalOnDrive } from "@/lib/image-upload-rules";
import { loadSpotRule, resolveOriginalFolder } from "@/lib/upload-original-drive-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_BYTES = 2 * 1024 * 1024 * 1024;   // 2GB ต่อไฟล์ (รูปต้นฉบับ)
const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "files.upload"); if (denied) return denied;
  let body: { spot?: unknown; name?: unknown; mime?: unknown; size?: unknown; asset_ids?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }
  if (!isUploadSpotKey(body.spot)) return NextResponse.json({ error: "ไม่พบจุดอัปรูปนี้" }, { status: 400 });
  const size = Number(body.size);
  if (!Number.isFinite(size) || size <= 0) return NextResponse.json({ error: "ไฟล์ว่าง" }, { status: 400 });
  if (size > MAX_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 2GB" }, { status: 400 });
  const assetIds = Array.isArray(body.asset_ids) ? body.asset_ids.filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 50) : [];
  if (!driveConfigured()) return NextResponse.json({ error: "ระบบยังไม่ได้เชื่อม Google Drive" }, { status: 400 });

  const admin = supabaseAdmin();
  const rule = await loadSpotRule(admin, body.spot);
  if (!keepsOriginalOnDrive(rule)) return NextResponse.json({ error: "จุดนี้ปิดการเก็บต้นฉบับที่ Drive ไว้" }, { status: 400 });

  // รูปเดิมซ้ำ (คลังกันไฟล์ซ้ำให้แล้ว) และมีต้นฉบับใน Drive ครบทุกตัว → ไม่ต้องส่งอีก
  if (assetIds.length) {
    const { data } = await admin.from("assets").select("id, drive_file_id").in("id", assetIds);
    const rows = (data ?? []) as { id: string; drive_file_id: string | null }[];
    if (rows.length === assetIds.length && rows.every((r) => r.drive_file_id)) {
      return NextResponse.json({ data: { already: true, file_id: rows[0].drive_file_id }, error: null });
    }
  }
  const name = safeDriveName(String(body.name ?? "")) || "image";
  const mime = typeof body.mime === "string" && /^image\//.test(body.mime) ? body.mime : "application/octet-stream";
  try {
    const folder = await resolveOriginalFolder(rule);
    const upload_url = await driveCreateResumableSession(name, mime, folder.id);
    return NextResponse.json({ data: { upload_url, folder_url: folder.url }, error: null });
  } catch (e) {
    return NextResponse.json({ error: `เริ่มส่งต้นฉบับขึ้น Drive ไม่สำเร็จ: ${(e as Error).message}` }, { status: 502 });
  }
}
