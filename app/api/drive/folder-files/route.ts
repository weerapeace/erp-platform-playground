/**
 * GET /api/drive/folder-files?folder=<folderId หรือ ลิงก์โฟลเดอร์> — ไฟล์ทั้งหมดในโฟลเดอร์ Drive
 *   ไว้โชว์ว่า "ในโฟลเดอร์ต้นฉบับมีไฟล์อะไรบ้าง" + ลิงก์เปิดไฟล์ใน Google Drive
 *   → { files: [{id, name, mimeType, size, webViewLink, modifiedTime}] }
 *   &shortcuts=1 = รวมทางลัดด้วย (เช่น ไฟล์จากกลุ่มไลน์ที่ "บันทึกเข้าใบงาน") → ขนาด/ลิงก์ของไฟล์จริง + shortcutTargetId (ภาพตัวอย่างใช้ไฟล์จริง) + hasThumbnail
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { driveConfigured, driveFileMeta, driveListEntries, driveListFiles, parseDriveFolderId } from "@/lib/google-drive";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  if (!driveConfigured()) return NextResponse.json({ files: [], error: null });   // ไม่ได้ตั้ง Drive = เงียบ ๆ ไม่ต้องโชว์ error

  const raw = (new URL(request.url).searchParams.get("folder") ?? "").trim();
  // รับได้ทั้ง folder id ตรง ๆ และลิงก์เต็ม
  const id = /^[a-zA-Z0-9_-]+$/.test(raw) ? raw : parseDriveFolderId(raw);
  if (!id) return NextResponse.json({ files: [], error: null });

  try {
    if (new URL(request.url).searchParams.get("shortcuts") === "1") {
      const entries = (await driveListEntries(id)).filter((e) => !e.isFolder);
      // ทางลัด: ขนาดเอาจากไฟล์จริง (ทีละไม่เกิน 30 ตัว) · ลิงก์เปิด = ไฟล์จริง
      const metas = new Map<string, number | undefined>();
      await Promise.all(entries.filter((e) => e.shortcutTargetId).slice(0, 30).map(async (e) => {
        metas.set(e.id, (await driveFileMeta(e.shortcutTargetId!))?.size);
      }));
      const files = entries.map((e) => (e.shortcutTargetId
        ? { id: e.id, name: e.name, mimeType: e.shortcutTargetMimeType ?? e.mimeType, size: metas.get(e.id), modifiedTime: e.modifiedTime,
            webViewLink: `https://drive.google.com/file/d/${e.shortcutTargetId}/view`, shortcutTargetId: e.shortcutTargetId }
        : { id: e.id, name: e.name, mimeType: e.mimeType, size: e.size, modifiedTime: e.modifiedTime, webViewLink: e.webViewLink, hasThumbnail: e.hasThumbnail }));
      return NextResponse.json({ files, error: null });
    }
    return NextResponse.json({ files: await driveListFiles(id), error: null });
  } catch (e) {
    return NextResponse.json({ files: [], error: e instanceof Error ? e.message : "Google Drive error" }, { status: 500 });
  }
}
