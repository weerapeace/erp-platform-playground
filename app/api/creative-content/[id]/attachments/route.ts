/**
 * Creative Content — ไฟล์/วิดีโอ/ลิงก์แนบ (ของคอนเทนต์)
 * GET    /api/creative-content/[id]/attachments
 * POST   /api/creative-content/[id]/attachments  body = { kind?: 'image'|'video'|'link', label?, url?, r2_key?, file_name?, content_type?, size_bytes? }
 * DELETE /api/creative-content/[id]/attachments?attachment_id=...[&drive=1 = ต้นฉบับใน Drive ไปถังขยะด้วย]
 *        → เอาออกจากโพสต์อย่างเดียว · ไฟล์ที่อยู่ในอัลบั้ม Contents ยังอยู่ในอัลบั้ม (ลบแค่ป้าย "ใช้แล้ว" ของโพสต์นี้ · ต้นฉบับ Drive ไม่ถูกลบแม้ส่ง drive=1)
 *
 * ใช้ตารางกลาง erp_creative_attachments (คอลัมน์ content_id) — อัปไฟล์จริงผ่าน /api/admin/upload แล้วส่ง r2_key มาเก็บ
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { friendlyDbError } from "../../../master-v2/[entity]/route";
import { driveTrashFile } from "@/lib/google-drive";
import { unlinkAttachmentUsage } from "@/lib/content-album-post-sync";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("erp_creative_attachments").select("*").eq("content_id", id).order("created_at", { ascending: true });
  if (error) return NextResponse.json({ data: [], error: friendlyDbError(error.message) }, { status: 500 });
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const kind = String(body.kind ?? "image");
  const url = String(body.url ?? "").trim();
  const r2Key = String(body.r2_key ?? "").trim();
  if (!url && !r2Key) return NextResponse.json({ error: "ต้องมีลิงก์หรือไฟล์" }, { status: 400 });

  const admin = supabaseAdmin();
  const { data: row, error } = await admin.from("erp_creative_attachments").insert({
    content_id: id, kind, label: (body.label as string)?.trim() || null,
    url: url || null, r2_key: r2Key || null,
    file_name: (body.file_name as string) || null, content_type: (body.content_type as string) || null,
    size_bytes: typeof body.size_bytes === "number" ? body.size_bytes : null, uploaded_by: user?.id ?? null,
  }).select("*").single();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  await writeAudit(admin, { action: "attachment:add", entityType: "creative_content", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { kind, label: body.label } });
  return NextResponse.json({ data: row, error: null });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const attId = new URL(request.url).searchParams.get("attachment_id") ?? "";
  if (!attId) return NextResponse.json({ error: "attachment_id required" }, { status: 400 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  // ?drive=1 = ย้ายต้นฉบับใน Google Drive ไปถังขยะด้วย (กู้คืนได้ใน Drive) · ไม่ส่ง = เก็บต้นฉบับไว้ (ค่าเริ่มที่เจ้าของเลือก)
  const trashDrive = new URL(request.url).searchParams.get("drive") === "1";
  const { data: cur } = await admin.from("erp_creative_attachments").select("drive_file_id, url, r2_key").eq("id", attId).eq("content_id", id).maybeSingle();
  const { error } = await admin.from("erp_creative_attachments").delete().eq("id", attId).eq("content_id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  const c = cur as { drive_file_id?: string | null; url?: string | null; r2_key?: string | null } | null;
  const driveId = c?.drive_file_id || ((c?.url ?? "").startsWith("drive:") ? (c?.url as string).slice(6) : "");
  // รูปที่อยู่ในอัลบั้ม = อัลบั้มยังใช้ → ไม่ลบต้นฉบับใน Drive (เจ้าของเลือก 2026-12-14 ข้อ 6)
  const inAlbum = c ? await unlinkAttachmentUsage(admin, id, { r2_key: c.r2_key ?? null, url: c.url ?? null, drive_file_id: c.drive_file_id ?? null }).catch(() => false) : false;
  const driveTrashed = trashDrive && driveId && !inAlbum ? await driveTrashFile(driveId).catch(() => false) : false;
  await writeAudit(admin, { action: "attachment:remove", entityType: "creative_content", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { attachment_id: attId, ...(inAlbum ? { kept_in_album: true } : {}), ...(driveId ? { drive_file_id: driveId, drive_trashed: driveTrashed } : {}) } });
  return NextResponse.json({ success: true, drive_trashed: driveTrashed, kept_in_album: inAlbum, error: null });
}
