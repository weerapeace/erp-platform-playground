/**
 * POST /api/assets/split-pieces — งานหลังแยกชิ้น (ตัวแยกชิ้นจากไฟล์ออกแบบ · lib/split-pieces-server)
 *   { action: "album", name, parent_id? }              → อัลบั้มชื่อไฟล์ต้นทาง (มีอยู่แล้วใช้ตัวเดิม) → { id, name, parent_id }
 *   { action: "finalize", source_id?, piece_ids, drive, folder_name }
 *        → ป้าย "แยกชิ้นแล้ว" ที่ไฟล์ต้นทาง (split_at) + ชิ้นที่จะขึ้น Drive ตั้งสถานะ "รออัป" · link_source = ผูกชิ้นกับต้นทาง (ชิ้นจาก .psd)
 *   { action: "push", id }                              → อัปชิ้นนี้ขึ้น Drive (กดลองใหม่ก็เรียกตัวนี้) → piece_drive
 *   { action: "retry" }                                 → ลองอัปชิ้นที่ค้าง/พังให้เอง (สูงสุด 8 ชิ้น/ครั้ง · พังเกิน 5 ครั้ง = รอกดเอง)
 *   { action: "trash_set", source_id }                  → ย้ายชิ้นทั้งชุดของไฟล์นี้ลงถังขยะ (ข้ามชิ้นที่ถูกใช้อยู่) → { ids, skipped }
 *   { action: "restore", ids }                          → ย้อนกลับ (กู้ชิ้นจากถังขยะ)
 *   { action: "original_start", brand_id?, folder_name, name, size, sha256?, mime? }
 *        → ไฟล์ต้นฉบับที่ลากจากเครื่องขึ้น Drive โฟลเดอร์เดียวกับชิ้น · เนื้อไฟล์ซ้ำ = { reused:true, file_id } · ไม่ซ้ำ = { upload_url } (ส่งต่อ lib/drive-chunk-upload)
 *   { action: "original_done", id, file_id, name, folder_id, size, reused? } → บันทึกลิงก์ต้นฉบับบนการ์ดต้นทาง (piece_drive kind original + master_url)
 *   { action: "original_failed", id, folder_name, error } → ป้าย "Drive รอลองใหม่" (ลองใหม่จากเครื่องที่ลากไฟล์)
 * ทุกการเปลี่ยนแปลงลง audit log
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { driveConfigured } from "@/lib/google-drive";
import { pushPieceToDrive, startOriginalUpload, driveFileUrl, driveFolderUrl, PIECE_DRIVE_MAX_AUTO_TRIES, type PieceDrive } from "@/lib/split-pieces-server";
import { actorId } from "../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const UUID = /^[0-9a-f-]{36}$/i;
type Body = { action?: string; name?: string; parent_id?: string | null; source_id?: string | null; piece_ids?: string[]; ids?: string[]; id?: string; drive?: boolean; folder_name?: string; link_source?: boolean;
  brand_id?: string | null; size?: number; sha256?: string | null; mime?: string | null; file_id?: string; folder_id?: string; reused?: boolean; error?: string };

export async function POST(request: NextRequest) {
  let b: Body;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const action = b.action ?? "";
  const denied = await guardApi(request, action === "trash_set" || action === "restore" ? "assets.delete" : "assets.upload");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const who = await actorId(request);

  if (action === "album") {
    const name = String(b.name ?? "").trim().slice(0, 120);
    if (!name) return NextResponse.json({ error: "ต้องมีชื่ออัลบั้ม" }, { status: 400 });
    const parentId = b.parent_id && UUID.test(b.parent_id) ? b.parent_id : null;
    let q = admin.from("asset_collections").select("id, name, parent_id").eq("name", name).is("deleted_at", null).limit(1);
    q = parentId ? q.eq("parent_id", parentId) : q.is("parent_id", null);
    const { data: ex } = await q.maybeSingle();
    if (ex) return NextResponse.json({ data: ex, created: false, error: null });
    const { data, error } = await admin.from("asset_collections").insert({ name, parent_id: parentId, description: "ชิ้นจากตัวแยกชิ้นไฟล์ออกแบบ" }).select("id, name, parent_id").maybeSingle();
    if (error || !data) return NextResponse.json({ error: `สร้างอัลบั้มไม่สำเร็จ: ${error?.message ?? ""}` }, { status: 500 });
    await writeAudit(admin, { action: "create", entityType: "asset_collection", entityId: data.id as string, actorId: who, metadata: { name, parent_id: parentId, via: "split" } });
    return NextResponse.json({ data, created: true, error: null });
  }

  if (action === "finalize") {
    const pieceIds = (b.piece_ids ?? []).filter((x) => UUID.test(x)).slice(0, 500);
    const sourceId = b.source_id && UUID.test(b.source_id) ? b.source_id : null;
    if (sourceId) await admin.from("assets").update({ split_at: new Date().toISOString() }).eq("id", sourceId);
    // ตัวแยกเลเยอร์ .psd บันทึกชิ้นเองโดยไม่รู้ต้นทาง → ผูกให้ทีหลัง (เฉพาะชิ้นที่ยังไม่มีต้นทาง)
    if (sourceId && b.link_source && pieceIds.length) await admin.from("assets").update({ source_asset_id: sourceId }).in("id", pieceIds).is("source_asset_id", null);
    const wantDrive = !!b.drive && driveConfigured();
    if (wantDrive && pieceIds.length) {
      const pending: PieceDrive = { status: "pending", folder_name: String(b.folder_name ?? "").slice(0, 200) || null, tries: 0, at: new Date().toISOString() };
      await admin.from("assets").update({ piece_drive: pending }).in("id", pieceIds);
    }
    await writeAudit(admin, { action: "split", entityType: "asset", entityId: sourceId ?? pieceIds[0] ?? "-", actorId: who, metadata: { pieces: pieceIds.length, drive: wantDrive } });
    return NextResponse.json({ ok: true, drive: wantDrive, drive_off: !!b.drive && !wantDrive, error: null });
  }

  if (action === "push") {
    if (!b.id || !UUID.test(b.id)) return NextResponse.json({ error: "ไม่พบชิ้น" }, { status: 400 });
    if (!driveConfigured()) return NextResponse.json({ error: "ยังไม่ได้ต่อ Google Drive ของบริษัท" }, { status: 503 });
    const pd = await pushPieceToDrive(admin, b.id);
    if (pd.status === "ok") await writeAudit(admin, { action: "drive_upload", entityType: "asset", entityId: b.id, actorId: who, metadata: { file: pd.name, folder: pd.folder_url } });
    return NextResponse.json({ data: pd, error: null });
  }

  if (action === "original_start") {
    if (!driveConfigured()) return NextResponse.json({ error: "ยังไม่ได้ต่อ Google Drive ของบริษัท" }, { status: 503 });
    const size = Number(b.size);
    if (!b.name || !Number.isFinite(size) || size <= 0) return NextResponse.json({ error: "ข้อมูลไฟล์ไม่ครบ" }, { status: 400 });
    const brandId = b.brand_id && UUID.test(b.brand_id) ? b.brand_id : null;
    const sha = typeof b.sha256 === "string" && /^[0-9a-f]{64}$/i.test(b.sha256) ? b.sha256 : null;
    try {
      const r = await startOriginalUpload(admin, { brandId, folderName: String(b.folder_name || b.name), name: String(b.name), size, sha256: sha, mime: b.mime ?? null });
      return NextResponse.json({ data: r, error: null });
    } catch (e) { return NextResponse.json({ error: `เตรียมอัปขึ้น Drive ไม่ได้: ${e instanceof Error ? e.message : String(e)}` }, { status: 502 }); }
  }

  if (action === "original_done" || action === "original_failed") {
    if (!b.id || !UUID.test(b.id)) return NextResponse.json({ error: "ไม่พบการ์ดต้นฉบับ" }, { status: 400 });
    const { data: a } = await admin.from("assets").select("id, master_url, piece_drive").eq("id", b.id).maybeSingle();
    if (!a) return NextResponse.json({ error: "ไม่พบการ์ดต้นฉบับ" }, { status: 404 });
    const prev = (a.piece_drive ?? {}) as PieceDrive;
    const now = new Date().toISOString();
    if (action === "original_failed") {
      const pd: PieceDrive = { ...prev, kind: "original", status: "failed", folder_name: String(b.folder_name ?? prev.folder_name ?? "").slice(0, 200) || null, size: Number(b.size) || prev.size || null, error: String(b.error ?? "").slice(0, 300) || null, tries: (prev.tries ?? 0) + 1, at: now };
      await admin.from("assets").update({ piece_drive: pd }).eq("id", b.id);
      return NextResponse.json({ data: pd, error: null });
    }
    if (!b.file_id || !b.folder_id) return NextResponse.json({ error: "ไม่มีรหัสไฟล์ Drive" }, { status: 400 });
    const pd: PieceDrive = { kind: "original", status: "ok", file_id: b.file_id, url: driveFileUrl(b.file_id), name: String(b.name ?? "").slice(0, 200), folder_id: b.folder_id, folder_url: driveFolderUrl(b.folder_id), folder_name: String(b.folder_name ?? prev.folder_name ?? "").slice(0, 200) || null, size: Number(b.size) || null, reused: !!b.reused, error: null, tries: prev.tries ?? 0, at: now };
    const masterEmpty = !a.master_url || !/drive.google.com/.test(String(a.master_url));
    await admin.from("assets").update({ piece_drive: pd, ...(masterEmpty ? { master_url: pd.folder_url } : {}) }).eq("id", b.id);
    await writeAudit(admin, { action: "drive_upload", entityType: "asset", entityId: b.id, actorId: who, metadata: { original: true, file: pd.name, folder: pd.folder_url, reused: pd.reused, ...(masterEmpty ? { changes: { master_url: { from: a.master_url ?? null, to: pd.folder_url } } } : {}) } });
    return NextResponse.json({ data: pd, error: null });
  }

  if (action === "retry") {
    if (!driveConfigured()) return NextResponse.json({ data: { tried: 0, ok: 0, left: 0 }, error: null });
    const { data: rows } = await admin.from("assets").select("id, piece_drive").eq("status", "active")
      .not("piece_drive", "is", null).neq("piece_drive->>status", "ok").order("created_at", { ascending: true }).limit(40);
    const due = ((rows ?? []) as { id: string; piece_drive: PieceDrive }[]).filter((r) => r.piece_drive?.kind !== "original" && (r.piece_drive?.tries ?? 0) < PIECE_DRIVE_MAX_AUTO_TRIES);
    const t0 = Date.now();
    let tried = 0, ok = 0;
    for (const r of due.slice(0, 8)) {
      if (Date.now() - t0 > 40_000) break;
      tried++;
      if ((await pushPieceToDrive(admin, r.id)).status === "ok") ok++;
    }
    const failedLeft = ((rows ?? []) as { piece_drive: PieceDrive }[]).length - ok;
    return NextResponse.json({ data: { tried, ok, left: Math.max(0, failedLeft) }, error: null });
  }

  if (action === "trash_set") {
    if (!b.source_id || !UUID.test(b.source_id)) return NextResponse.json({ error: "ไม่พบไฟล์ต้นทาง" }, { status: 400 });
    const { data: kids } = await admin.from("assets").select("id").eq("source_asset_id", b.source_id).eq("status", "active").limit(1000);
    const all = ((kids ?? []) as { id: string }[]).map((k) => k.id);
    if (!all.length) return NextResponse.json({ data: { ids: [], skipped: 0 }, error: null });
    const { data: used } = await admin.from("asset_usages").select("asset_id").in("asset_id", all);
    const usedSet = new Set(((used ?? []) as { asset_id: string }[]).map((u) => u.asset_id));
    const ids = all.filter((x) => !usedSet.has(x));
    if (ids.length) {
      const { error } = await admin.from("assets").update({ status: "trashed", trashed_at: new Date().toISOString() }).in("id", ids);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    await writeAudit(admin, { action: "delete", entityType: "asset", entityId: b.source_id, actorId: who, metadata: { split_set: true, trashed: ids, skipped_in_use: usedSet.size } });
    return NextResponse.json({ data: { ids, skipped: usedSet.size }, error: null });
  }

  if (action === "restore") {
    const ids = (b.ids ?? []).filter((x) => UUID.test(x)).slice(0, 1000);
    if (!ids.length) return NextResponse.json({ error: "ไม่มีรายการ" }, { status: 400 });
    const { error } = await admin.from("assets").update({ status: "active", trashed_at: null }).in("id", ids);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await writeAudit(admin, { action: "restore", entityType: "asset", entityId: ids[0], actorId: who, metadata: { split_set: true, ids } });
    return NextResponse.json({ ok: true, error: null });
  }

  return NextResponse.json({ error: "action ไม่ถูกต้อง" }, { status: 400 });
}
