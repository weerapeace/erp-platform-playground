/**
 * อัลบั้ม Contents 1 อัลบั้ม
 * GET    /api/content-albums/[id]          → { data: ContentAlbum & { files: AlbumFile[] } }
 * PATCH  /api/content-albums/[id]          body = ช่องที่จะเปลี่ยน (ชื่อ/แบรนด์/ผู้รับผิดชอบ/วันที่ต้องลง/แพลตฟอร์ม/แคปชั่นร่าง (+ caption_drafts แยกแพลตฟอร์ม)/รูปที่เลือก/ลำดับไฟล์ file_order/ปก/closed) · { restore: true } = กู้จากถังขยะ
 * DELETE /api/content-albums/[id]          → ย้ายไปถังขยะ (ไฟล์ใน Drive ไม่ถูกแตะ · กู้คืนได้)
 *
 * สิทธิ์: ดู = assets.view · แก้ = assets.upload · ลบ = assets.manage · ทุกการเปลี่ยนลง audit_logs (content_album)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { loadContentAlbums, loadAlbumFiles, loadAlbumRefs } from "@/lib/content-albums-server";
import { isUuid } from "../shared";
import { runAlbumPatch } from "./run-patch";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.view"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
  const admin = supabaseAdmin();
  try {
    const [album] = await loadContentAlbums(admin, { ids: [id] });
    if (!album) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
    // ?lite=1 = แค่ชื่อ/สถานะ (ป้าย "จากอัลบั้ม" ในป๊อปโพสต์) ไม่ต้องโหลดไฟล์
    const lite = new URL(request.url).searchParams.get("lite") === "1";
    const [files, refs] = lite ? [[], []] : await Promise.all([loadAlbumFiles(admin, id, album.picked_asset_ids, album.file_order), loadAlbumRefs(admin, id)]);
    return NextResponse.json({ data: { ...album, files, refs }, error: null });
  } catch (e) {
    return NextResponse.json({ error: `โหลดอัลบั้มไม่สำเร็จ: ${(e as Error).message}` }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.upload"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await runAlbumPatch(id, body, user ? { id: user.id, email: user.email ?? null } : null, (perm) => apiCan(request, perm));
  return NextResponse.json(r.body, { status: r.status });
}

export async function DELETE(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.manage"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
  const admin = supabaseAdmin();
  const { data: col } = await admin.from("asset_collections").select("name").eq("id", id).maybeSingle();
  if (!col) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
  const { error } = await admin.from("content_albums").update({ trashed_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: `ลบไม่สำเร็จ: ${error.message}` }, { status: 500 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  await writeAudit(admin, { action: "trash", entityType: "content_album", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { name: (col as { name: string }).name } });
  return NextResponse.json({ data: { id }, error: null });
}
