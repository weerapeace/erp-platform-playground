/**
 * ซิงก์รูปโพสต์ ↔ อัลบั้ม Contents (ตัวช่วย lib/content-album-post-sync)
 * POST /api/creative-content/[id]/album
 *   { op: "pick", album_id, asset_ids }   → อัลบั้ม → โพสต์ (ปุ่ม "เลือกจากอัลบั้ม") · คืน { attachment_ids, skipped } ไว้ "ย้อนกลับ"
 *   { op: "sync", attachment_id }         → โพสต์ → อัลบั้ม (รูปที่อัปในโพสต์ เก็บเข้าอัลบั้มของโพสต์)
 *   { op: "link", album_id }              → ผูกโพสต์ที่ยังไม่มีอัลบั้มกับอัลบั้มที่เลือก
 *   { op: "create" }                      → สร้างอัลบั้มใหม่ชื่อตามโพสต์ (แบรนด์เดียวกัน) แล้วผูก
 * สิทธิ์ tasks.edit (แก้โพสต์) · สร้างอัลบั้ม/ใส่ไฟล์เข้าอัลบั้มต้อง assets.upload ด้วย · audit ทุกขั้น
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { pickAlbumFilesIntoPost, syncAttachmentToAlbum, setPostAlbum } from "@/lib/content-album-post-sync";
import { runAlbumCreate } from "@/app/api/content-albums/run-create";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "ไม่พบโพสต์" }, { status: 404 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const op = String(body.op ?? "");
  const needUpload = op === "sync" || op === "create";
  if (needUpload && !(await apiCan(request, "assets.upload"))) return NextResponse.json({ error: "ไม่มีสิทธิ์เพิ่มไฟล์เข้าอัลบั้ม" }, { status: 403 });

  if (op === "pick") {
    if (!isUuid(body.album_id) || !Array.isArray(body.asset_ids)) return NextResponse.json({ error: "ต้องระบุอัลบั้มและรูป" }, { status: 400 });
    const r = await pickAlbumFilesIntoPost(admin, { contentId: id, albumId: body.album_id, assetIds: body.asset_ids.filter(isUuid), actor });
    return r.error ? NextResponse.json({ error: r.error }, { status: 400 }) : NextResponse.json({ data: r.data, error: null });
  }
  if (op === "sync") {
    if (!isUuid(body.attachment_id)) return NextResponse.json({ error: "ต้องระบุไฟล์" }, { status: 400 });
    const r = await syncAttachmentToAlbum(admin, { contentId: id, attachmentId: body.attachment_id, actor });
    return r.error ? NextResponse.json({ error: r.error }, { status: 400 }) : NextResponse.json({ data: r.data, error: null });
  }
  if (op === "link") {
    if (!isUuid(body.album_id)) return NextResponse.json({ error: "ต้องระบุอัลบั้ม" }, { status: 400 });
    const r = await setPostAlbum(admin, id, body.album_id, actor);
    return r.error ? NextResponse.json({ error: r.error }, { status: 400 }) : NextResponse.json({ data: { album_id: body.album_id }, error: null });
  }
  if (op === "create") {
    const { data: post } = await admin.from("erp_creative_content").select("title, content_no, brand_id, album_id").eq("id", id).maybeSingle();
    const p = post as { title: string | null; content_no: string | null; brand_id: string | null; album_id: string | null } | null;
    if (!p) return NextResponse.json({ error: "ไม่พบโพสต์" }, { status: 404 });
    if (p.album_id) return NextResponse.json({ data: { album_id: p.album_id }, error: null });
    const name = (p.title || p.content_no || "โพสต์").trim().slice(0, 120);
    const c = await runAlbumCreate(admin, { name, brand_id: p.brand_id }, actor);
    if (c.error || !c.data) return NextResponse.json({ error: c.error ?? "สร้างอัลบั้มไม่สำเร็จ" }, { status: c.status || 500 });
    const r = await setPostAlbum(admin, id, c.data.id, actor);
    return r.error ? NextResponse.json({ error: r.error }, { status: 400 }) : NextResponse.json({ data: { album_id: c.data.id, name: c.data.name }, error: null });
  }
  return NextResponse.json({ error: "op ไม่ถูกต้อง" }, { status: 400 });
}
