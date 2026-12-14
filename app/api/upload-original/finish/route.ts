/**
 * POST /api/upload-original/finish — ต้นฉบับขึ้น Drive ครบแล้ว → ผูกกับรูปในคลัง (assets.drive_file_id + master_url ถ้ายังว่าง)
 *   { spot, file_id, asset_ids[] } · ไม่ทับต้นฉบับเดิมที่ผูกไว้แล้ว · audit "asset:drive_original"
 * สิทธิ์ files.upload · ของกลางคู่กับ /api/upload-original
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { driveFileMeta } from "@/lib/google-drive";
import { isUploadSpotKey } from "@/lib/image-upload-rules";
import { driveFileLink } from "@/lib/upload-original-drive-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "files.upload"); if (denied) return denied;
  let body: { spot?: unknown; file_id?: unknown; asset_ids?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }
  const fileId = String(body.file_id ?? "");
  if (!/^[A-Za-z0-9_-]{10,}$/.test(fileId)) return NextResponse.json({ error: "รหัสไฟล์ Drive ไม่ถูกต้อง" }, { status: 400 });
  const assetIds = Array.isArray(body.asset_ids) ? body.asset_ids.filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 50) : [];
  const meta = await driveFileMeta(fileId);
  if (!meta) return NextResponse.json({ error: "ไม่พบไฟล์ใน Drive" }, { status: 404 });

  const admin = supabaseAdmin();
  let updated = 0;
  if (assetIds.length) {
    const { data, error } = await admin.from("assets").update({ drive_file_id: fileId }).in("id", assetIds).is("drive_file_id", null).select("id");
    if (error) return NextResponse.json({ error: "ผูกต้นฉบับกับรูปในคลังไม่สำเร็จ — ไฟล์ยังอยู่ใน Drive" }, { status: 500 });
    updated = (data ?? []).length;
    await admin.from("assets").update({ master_url: driveFileLink(fileId) }).in("id", assetIds).is("master_url", null);
  }
  const actor = await requestActor(supabaseFromRequest(request));
  await writeAudit(admin, {
    action: "asset:drive_original", entityType: "assets", entityId: assetIds[0] ?? null,
    actorId: actor.id, actorName: actor.name,
    metadata: { spot: isUploadSpotKey(body.spot) ? body.spot : null, drive_file_id: fileId, name: meta.name, size: meta.size ?? null, asset_ids: assetIds },
  });
  return NextResponse.json({ data: { file_id: fileId, url: driveFileLink(fileId), updated }, error: null });
}
