/**
 * ตัวแก้อัลบั้ม Contents (ย้ายจาก PATCH ./route.ts · 2026-12-03) — หน้าเว็บกับประตู Claude ใช้ตัวเดียวกัน · ตัวตรวจสิทธิ์หลักอยู่ที่ผู้เรียก
 *   ใช้ที่: PATCH ./route.ts · lib/mcp/erp-content-edit-tools-server
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { loadContentAlbums } from "@/lib/content-albums-server";
import { cleanAlbumFields } from "../shared";

type RunResult = { status: number; body: Record<string, unknown> };
const J = (body: Record<string, unknown>, init?: { status?: number; headers?: Record<string, string> }): RunResult => ({ status: init?.status ?? 200, body });

export async function runAlbumPatch(id: string, body: Record<string, unknown>, user: { id: string; email?: string | null } | null, can: (perm: string) => boolean | Promise<boolean>): Promise<RunResult> {
  void can;
  const admin = supabaseAdmin();
  const [{ data: curAlbum }, { data: curCol }] = await Promise.all([
    admin.from("content_albums").select("*").eq("id", id).maybeSingle(),
    admin.from("asset_collections").select("name, description, cover_asset_id").eq("id", id).maybeSingle(),
  ]);
  if (!curAlbum || !curCol) return J({ error: "ไม่พบอัลบั้ม" }, { status: 404 });

  const restore = body.restore === true;
  const clean = cleanAlbumFields(body);
  if ("error" in clean) return J({ error: clean.error }, { status: 400 });
  const albumPatch: Record<string, unknown> = { ...clean.album, ...(restore ? { trashed_at: null } : {}) };
  // ย้อนอัลบั้มกลับเป็น "รายการที่อยากได้" ได้เฉพาะตอนยังไม่มีไฟล์ (ไฟล์จากการถ่ายต้องอยู่ในอัลบั้ม)
  if (albumPatch.phase === "wish" && (curAlbum as { phase?: string }).phase !== "wish") {
    const { count } = await admin.from("asset_collection_map").select("asset_id", { count: "exact", head: true }).eq("collection_id", id);
    if (count) return J({ error: "อัลบั้มนี้มีไฟล์แล้ว ย้อนกลับเป็นรายการที่อยากได้ไม่ได้" }, { status: 400 });
  }
  // เปลี่ยนแบรนด์หลังมีโฟลเดอร์ Drive แล้ว = ไฟล์เดิมยังอยู่โฟลเดอร์เดิม (ไม่ย้ายให้) · ไฟล์ใหม่ก็ไปที่เดิม เพื่อให้อยู่ด้วยกัน
  if (!Object.keys(albumPatch).length && !Object.keys(clean.collection).length) {
    const [same] = await loadContentAlbums(admin, { ids: [id] });
    return J({ data: same ?? null, error: null });
  }
  const now = new Date().toISOString();
  if (Object.keys(clean.collection).length) {
    const { error } = await admin.from("asset_collections").update(clean.collection).eq("id", id);
    if (error) return J({ error: `บันทึกไม่สำเร็จ: ${error.message}` }, { status: 500 });
  }
  const { error } = await admin.from("content_albums").update({ ...albumPatch, updated_at: now }).eq("id", id);
  if (error) return J({ error: `บันทึกไม่สำเร็จ: ${error.message}` }, { status: 500 });

  // เก็บเฉพาะช่องที่เปลี่ยนจริงลงประวัติ (เก่า → ใหม่)
  const before = { ...(curAlbum as Record<string, unknown>), ...(curCol as Record<string, unknown>) };
  const after = { ...albumPatch, ...clean.collection };
  const changes = Object.fromEntries(Object.entries(after)
    .filter(([k, v]) => k !== "closed_at" || !!v !== !!before[k])
    .filter(([k, v]) => JSON.stringify(before[k] ?? null) !== JSON.stringify(v ?? null))
    .map(([k, v]) => [k, k === "file_order" ? { old: `${((before[k] as string[] | null) ?? []).length} ไฟล์`, new: `จัดลำดับใหม่ ${(v as string[]).length} ไฟล์` }
      : k === "caption_drafts" ? { old: Object.keys((before[k] as object | null) ?? {}).join(", ") || null, new: `แก้แคปชั่น: ${Object.keys((v as object) ?? {}).join(", ") || "-"}` }
      : { old: before[k] ?? null, new: v ?? null }]));
  if (Object.keys(changes).length) {
    await writeAudit(admin, { action: restore ? "restore" : "update", entityType: "content_album", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { name: (curCol as { name: string }).name, changes } });
  }
  const [album] = await loadContentAlbums(admin, { ids: [id] });
  return J({ data: album ?? null, error: null });
}
