/**
 * ซิงก์รูประหว่าง "อัลบั้ม Contents" กับ "โพสต์" (erp_creative_content) — ฝั่งเซิร์ฟเวอร์ (เจ้าของเลือก 2026-12-14 ข้อ 1-8)
 *
 *   อัลบั้ม → โพสต์  : pickAlbumFilesIntoPost — ปุ่ม "เลือกจากอัลบั้ม" ในป๊อปโพสต์ (ไม่ก๊อปไฟล์ ชี้ไฟล์เดิม · ข้ามไฟล์ที่แนบแล้ว)
 *   โพสต์ → อัลบั้ม  : syncAttachmentToAlbum — รูป/วิดีโอที่อัปในโพสต์ เก็บเข้าอัลบั้มให้ (ช่องติ๊ก ค่าเริ่มติ๊ก)
 *                       ไฟล์ = assets (source "content") แถวเดียวกับไฟล์ในอัลบั้ม · ป้าย "จากโพสต์" = asset_usages field "post_upload"
 *   เอารูปออกจากโพสต์ : unlinkAttachmentUsage — ลบแค่ป้าย "ใช้แล้ว" ของโพสต์นั้น รูปในอัลบั้มยังอยู่ (ข้อ 6)
 *   โพสต์ไม่มีอัลบั้ม : setPostAlbum / createAlbumForPost — ถามเลือกอัลบั้ม หรือสร้างใหม่ชื่อตามโพสต์ (ข้อ 5)
 *
 * ทุกอย่างลง audit (creative_content + content_album)
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { insertAlbumAttachments } from "@/lib/content-albums-server";

type Admin = ReturnType<typeof supabaseAdmin>;
type Actor = { id: string | null; name: string | null };
type Post = { id: string; content_no: string | null; title: string | null; brand_id: string | null; album_id: string | null };

export const POST_UPLOAD_FIELD = "post_upload";

async function loadPost(admin: Admin, contentId: string): Promise<Post | null> {
  const { data } = await admin.from("erp_creative_content").select("id, content_no, title, brand_id, album_id").eq("id", contentId).maybeSingle();
  return (data as Post | null) ?? null;
}

async function albumUsable(admin: Admin, albumId: string): Promise<string | null> {
  const { data } = await admin.from("content_albums").select("id, trashed_at").eq("id", albumId).maybeSingle();
  if (!data) return "ไม่พบอัลบั้ม";
  if ((data as { trashed_at: string | null }).trashed_at) return "อัลบั้มนี้อยู่ในถังขยะ — กู้คืนก่อน";
  return null;
}

/** ผูกโพสต์กับอัลบั้ม (เฉพาะโพสต์ที่ยังไม่มีอัลบั้ม · มีแล้วไม่เปลี่ยน) */
export async function setPostAlbum(admin: Admin, contentId: string, albumId: string, actor: Actor): Promise<{ error?: string }> {
  const post = await loadPost(admin, contentId);
  if (!post) return { error: "ไม่พบโพสต์" };
  if (post.album_id === albumId) return {};
  if (post.album_id) return { error: "โพสต์นี้ผูกอัลบั้มอื่นอยู่แล้ว" };
  const bad = await albumUsable(admin, albumId); if (bad) return { error: bad };
  const { error } = await admin.from("erp_creative_content").update({ album_id: albumId }).eq("id", contentId).is("album_id", null);
  if (error) return { error: error.message };
  await writeAudit(admin, { action: "update", entityType: "creative_content", entityId: contentId, actorId: actor.id, actorName: actor.name,
    metadata: { changes: { album_id: { old: null, new: albumId } }, via: "album_sync" } });
  return {};
}

/** อัลบั้ม → โพสต์: แนบไฟล์ที่เลือกจากอัลบั้ม · คืน id ไฟล์แนบที่สร้าง (ให้ปุ่ม "ย้อนกลับ" ลบทิ้ง) */
export async function pickAlbumFilesIntoPost(admin: Admin, p: { contentId: string; albumId: string; assetIds: string[]; actor: Actor }): Promise<{ data?: { attachment_ids: string[]; skipped: number }; error?: string }> {
  const post = await loadPost(admin, p.contentId);
  if (!post) return { error: "ไม่พบโพสต์" };
  const bad = await albumUsable(admin, p.albumId); if (bad) return { error: bad };
  if (!post.album_id) { const r = await setPostAlbum(admin, p.contentId, p.albumId, p.actor); if (r.error) return r; }
  const ids = [...new Set(p.assetIds)].slice(0, 100);
  const made = await insertAlbumAttachments(admin, { contentId: p.contentId, contentNo: post.content_no, albumId: p.albumId, assetIds: ids, userId: p.actor.id });
  await writeAudit(admin, { action: "attachment:from_album", entityType: "creative_content", entityId: p.contentId, actorId: p.actor.id, actorName: p.actor.name,
    metadata: { album_id: p.albumId, asset_ids: made.map((m) => m.asset_id), attachment_ids: made.map((m) => m.attachment_id), skipped: ids.length - made.length } });
  return { data: { attachment_ids: made.map((m) => m.attachment_id), skipped: ids.length - made.length } };
}

type Att = { id: string; content_id: string; kind: string; r2_key: string | null; url: string | null; drive_file_id: string | null; file_name: string | null; label: string | null; content_type: string | null; size_bytes: number | null };

/** หาแถวคลัง (assets) ที่เป็นไฟล์เดียวกับไฟล์แนบ — ต้นฉบับ Drive เดียวกัน หรือรูปย่อเดียวกัน */
async function findAssetFor(admin: Admin, att: Pick<Att, "r2_key" | "url" | "drive_file_id">): Promise<{ id: string; drive_file_id: string | null } | null> {
  const driveId = att.drive_file_id || ((att.url ?? "").startsWith("drive:") ? (att.url as string).slice(6) : null);
  if (driveId) {
    const { data } = await admin.from("assets").select("id, drive_file_id").eq("drive_file_id", driveId).eq("status", "active").limit(1).maybeSingle();
    if (data) return data as { id: string; drive_file_id: string | null };
  }
  const key = att.r2_key || (att.url && !/^https?:/i.test(att.url) ? att.url : null);
  if (key) {
    const { data } = await admin.from("assets").select("id, drive_file_id").eq("r2_key", key).eq("status", "active").limit(1).maybeSingle();
    if (data) return data as { id: string; drive_file_id: string | null };
  }
  return null;
}

/** โพสต์ → อัลบั้ม: เก็บไฟล์แนบ (รูป/วิดีโอที่อัปในโพสต์) เข้าอัลบั้มของโพสต์ · เรียกซ้ำได้ (ไม่สร้างซ้ำ · ต้นฉบับ Drive มาทีหลังก็เติมให้) */
export async function syncAttachmentToAlbum(admin: Admin, p: { contentId: string; attachmentId: string; actor: Actor }): Promise<{ data?: { asset_id: string; album_id: string; added: boolean }; error?: string }> {
  const post = await loadPost(admin, p.contentId);
  if (!post) return { error: "ไม่พบโพสต์" };
  if (!post.album_id) return { error: "โพสต์นี้ยังไม่มีอัลบั้ม" };
  const bad = await albumUsable(admin, post.album_id); if (bad) return { error: bad };
  const { data: a } = await admin.from("erp_creative_attachments").select("id, content_id, kind, r2_key, url, drive_file_id, file_name, label, content_type, size_bytes")
    .eq("id", p.attachmentId).eq("content_id", p.contentId).maybeSingle();
  const att = a as Att | null;
  if (!att) return { error: "ไม่พบไฟล์แนบ" };
  if (att.kind !== "image" && att.kind !== "video") return { error: "เก็บเข้าอัลบั้มได้เฉพาะรูป/วิดีโอ" };
  const driveId = att.drive_file_id || ((att.url ?? "").startsWith("drive:") ? (att.url as string).slice(6) : null);
  const key = att.r2_key || (driveId ? `drive:${driveId}` : null);
  if (!key) return { error: "ไฟล์นี้เป็นลิงก์ภายนอก — เก็บเข้าอัลบั้มไม่ได้" };

  let asset = await findAssetFor(admin, att);
  if (asset && driveId && !asset.drive_file_id) await admin.from("assets").update({ drive_file_id: driveId }).eq("id", asset.id);
  if (!asset) {
    const name = att.file_name || att.label || "file";
    const ext = (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? "").toLowerCase() || null;
    const { data: ins, error } = await admin.from("assets").insert({
      title: name.replace(/\.[^.]+$/, "").trim() || name, file_name: name, r2_key: key,
      asset_type: att.kind === "video" ? "video" : "image", content_type: att.content_type, ext, size_bytes: att.size_bytes,
      status: "active", source: "content", brand_id: post.brand_id, drive_file_id: driveId, uploaded_by: p.actor.name ?? p.actor.id,
    }).select("id").single();
    if (error || !ins) return { error: `เก็บเข้าอัลบั้มไม่สำเร็จ: ${error?.message ?? ""}` };
    asset = { id: ins.id as string, drive_file_id: driveId };
  }
  const { data: had } = await admin.from("asset_collection_map").select("asset_id").eq("collection_id", post.album_id).eq("asset_id", asset.id).maybeSingle();
  if (!had) {
    const { error } = await admin.from("asset_collection_map").upsert({ asset_id: asset.id, collection_id: post.album_id }, { onConflict: "asset_id,collection_id", ignoreDuplicates: true });
    if (error) return { error: `ใส่เข้าอัลบั้มไม่สำเร็จ: ${error.message}` };
  }
  await admin.from("asset_usages").upsert({ asset_id: asset.id, module: "creative_content", record_id: p.contentId, record_label: post.content_no, field: POST_UPLOAD_FIELD, sort_order: 0 },
    { onConflict: "asset_id,module,record_id,field", ignoreDuplicates: true });
  if (!had) await writeAudit(admin, { action: "file_add", entityType: "content_album", entityId: post.album_id, actorId: p.actor.id, actorName: p.actor.name,
    metadata: { asset_id: asset.id, file_name: att.file_name, from_post: post.content_no ?? p.contentId, attachment_id: att.id, changes: { in_album: { old: false, new: true } } } });
  return { data: { asset_id: asset.id, album_id: post.album_id, added: !had } };
}

/** ต้นฉบับ Drive ของรูปมาถึงทีหลัง (อัปเบื้องหลัง) → เติม drive_file_id ให้แถวคลังที่ซิงก์ไว้แล้ว */
export async function fillSyncedAssetDrive(admin: Admin, att: { r2_key: string | null; drive_file_id: string | null }): Promise<void> {
  if (!att.r2_key || !att.drive_file_id) return;
  await admin.from("assets").update({ drive_file_id: att.drive_file_id }).eq("r2_key", att.r2_key).eq("source", "content").is("drive_file_id", null);
}

/**
 * เอาไฟล์ออกจากโพสต์ → ลบแค่ป้าย "ใช้แล้ว" ของโพสต์นี้ (ถ้าโพสต์ไม่มีไฟล์แนบอื่นชี้ไฟล์เดียวกัน) · รูปในอัลบั้มยังอยู่
 * คืน true = ไฟล์นี้อยู่ในอัลบั้ม (ผู้เรียกต้องไม่ลบต้นฉบับใน Drive)
 */
export async function unlinkAttachmentUsage(admin: Admin, contentId: string, att: Pick<Att, "r2_key" | "url" | "drive_file_id">): Promise<boolean> {
  const asset = await findAssetFor(admin, att);
  if (!asset) return false;
  const { data: inAlbum } = await admin.from("asset_collection_map").select("collection_id").eq("asset_id", asset.id).limit(1);
  const { data: rest } = await admin.from("erp_creative_attachments").select("r2_key, url, drive_file_id").eq("content_id", contentId);
  const still = ((rest ?? []) as Pick<Att, "r2_key" | "url" | "drive_file_id">[]).some((r) =>
    (att.r2_key && r.r2_key === att.r2_key) || (asset.drive_file_id && (r.drive_file_id === asset.drive_file_id || r.url === `drive:${asset.drive_file_id}`)));
  if (!still) await admin.from("asset_usages").delete().eq("asset_id", asset.id).eq("module", "creative_content").eq("record_id", contentId);
  return (inAlbum ?? []).length > 0;
}
