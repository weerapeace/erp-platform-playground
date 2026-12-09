/**
 * /api/vector-files/from-source — "เปิดใน Vector Editor" จากไฟล์ที่อยู่ที่อื่นในระบบ (เซสชัน 1b · ทะเบียน lib/open-with)
 *
 * POST { action:"lookup", source_key }
 *   → { data: { id } | null }   เคยเปิดไฟล์นี้แล้ว (และยังไม่อยู่ในถังขยะ) = คืนงานเดิม · ไฟล์ Drive ที่เป็นไฟล์ของคลัง Vector เองอยู่แล้ว = คืนงานนั้น
 * POST { action:"copy-drive", drive_file_id, origin_label?, origin_href? }
 *   → { data: { id, reused } }  ทำสำเนาไฟล์ Drive เข้าโฟลเดอร์ "ต้นฉบับ" ของคลัง (ฝั่ง Google ทั้งหมด) แล้วล็อกอ่านอย่างเดียว
 *   ไฟล์ต้นทางไม่ถูกแตะ · ทางลัด = ทำสำเนาไฟล์จริง · เปิดซ้ำ = งานเดิม (source_key ไม่ซ้ำ — ดัชนี uq_vector_files_source_key)
 * ไฟล์ที่เบราว์เซอร์โหลดได้ (ไฟล์แนบเอกสาร · คลังรูป) ใช้ /api/vector-files/upload ตามเดิม + ส่ง source_key/source_label/source_href ตอน finish
 * สิทธิ์ vector.edit (ทำสำเนา = สร้างงานในคลัง) · ลงประวัติ vector.open_from
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { driveCopyFile, driveGetEntry, driveSetReadOnly, driveTrashFile } from "@/lib/google-drive";
import { safeDriveName } from "@/lib/content-drive";
import { cleanOriginHref, sourceKeyOf } from "@/lib/open-with";
import { MIME_OF, vectorFileProblem, vectorKindOf } from "@/lib/vector-editor/shared";
import { ensureVectorFolders, findVectorFileBySource, isUuid, loadOrder } from "@/lib/vector-editor/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const SHORTCUT = "application/vnd.google-apps.shortcut";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return err("invalid JSON"); }
  const admin = supabaseAdmin();

  if (b.action === "lookup") {
    const key = typeof b.source_key === "string" ? b.source_key.trim() : "";
    if (!key || key.length > 400) return err("กุญแจต้นทางไม่ถูกต้อง");
    const id = await findVectorFileBySource(admin, key);
    return NextResponse.json({ data: id ? { id } : null, error: null });
  }
  if (b.action !== "copy-drive") return err("action ไม่ถูกต้อง");

  // ── ทำสำเนาไฟล์ Drive ──
  let entry = await driveGetEntry(String(b.drive_file_id ?? "")).catch(() => null);
  if (!entry) return err("ไม่พบไฟล์ใน Google Drive (อาจถูกลบ หรือระบบไม่มีสิทธิ์เข้าถึง)", 404);
  if (entry.mimeType === SHORTCUT) {
    if (!entry.shortcutTargetId) return err("ทางลัดนี้ไม่ได้ชี้ไปไฟล์ใด");
    const target = await driveGetEntry(entry.shortcutTargetId).catch(() => null);
    if (!target) return err("ไฟล์จริงของทางลัดนี้ถูกลบหรือเข้าถึงไม่ได้", 404);
    entry = target;
  }
  if (entry.isFolder) return err("เลือกได้เฉพาะไฟล์ ไม่ใช่โฟลเดอร์");
  const key = sourceKeyOf({ type: "drive", driveFileId: entry.id })!;
  const already = await findVectorFileBySource(admin, key);
  if (already) return NextResponse.json({ data: { id: already, reused: true }, error: null });

  const name = safeDriveName(entry.name);
  const size = entry.size ?? 0;
  const problem = vectorFileProblem(name, size || 1);
  if (problem) return err(problem);
  if (entry.size == null) return err("ไฟล์นี้เป็นเอกสาร Google (ไม่ใช่ไฟล์จริง) — เปิดใน Vector Editor ไม่ได้");
  const fileKind = vectorKindOf(name)!;

  // เปิดจากใบสั่งขาย → ผูกใบนั้น + เก็บในโฟลเดอร์ของใบ (ไม่พบใบ = ไม่ผูก ไม่ล้ม)
  const order = isUuid(b.so_order_id) ? await loadOrder(admin, b.so_order_id as string).catch(() => null) : null;
  const customerId = isUuid(b.customer_id) ? (b.customer_id as string) : order?.customer_id ?? null;
  let folders;
  try { folders = await ensureVectorFolders(admin, { order, brandId: null }); }
  catch (e) { return err(`เชื่อม Google Drive ไม่สำเร็จ: ${(e as Error).message}`, 502); }

  let copy;
  try { copy = await driveCopyFile(entry.id, name, folders.original); }
  catch (e) { return err((e as Error).message, 502); }

  const actor = await requestActor(supabaseFromRequest(request));
  const label = typeof b.origin_label === "string" ? b.origin_label.replace(/\s+/g, " ").trim().slice(0, 200) || null : null;
  const href = cleanOriginHref(typeof b.origin_href === "string" ? b.origin_href : null);
  const { data: f, error } = await admin.from("erp_vector_files").insert({
    name, file_kind: fileKind, tags: [], so_order_id: order?.id ?? null, customer_id: customerId, drive_folder_id: folders.orderId, drive_folder_url: folders.orderUrl,
    version_count: 1, size_bytes: copy.size ?? size, source_key: key, source_label: label, source_href: href,
    created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name,
  }).select("id").single();
  if (error || !f) {
    await driveTrashFile(copy.id).catch(() => false);   // ไม่ทิ้งสำเนาค้างใน Drive
    // อีกคนกดเปิดไฟล์เดียวกันพร้อมกัน → ใช้งานของเขา
    const raced = error?.code === "23505" ? await findVectorFileBySource(admin, key) : null;
    if (raced) return NextResponse.json({ data: { id: raced, reused: true }, error: null });
    return err("บันทึกรายการไฟล์ไม่สำเร็จ กรุณาลองใหม่", 500);
  }
  const fileId = (f as { id: string }).id;
  const locked = await driveSetReadOnly(copy.id, true).catch(() => false);
  const { error: vErr } = await admin.from("erp_vector_file_versions").insert({
    file_id: fileId, kind: "original", version_no: 0, drive_file_id: copy.id, drive_url: copy.webViewLink,
    file_name: name, mime: copy.mimeType || MIME_OF[fileKind], size_bytes: copy.size ?? size, sha256: null, locked,
    note: label ? `เปิดจาก: ${label}` : "เปิดจากไฟล์ในระบบ", created_by: actor.id, created_by_name: actor.name,
  });
  if (vErr) {
    await admin.from("erp_vector_files").delete().eq("id", fileId);
    if (locked) await driveSetReadOnly(copy.id, false).catch(() => false);
    await driveTrashFile(copy.id).catch(() => false);
    return err("บันทึกเวอร์ชันไม่สำเร็จ กรุณาลองใหม่", 500);
  }
  await writeAudit(admin, {
    action: "vector.open_from", entityType: "erp_vector_files", entityId: fileId, actorId: actor.id, actorName: actor.name,
    metadata: { name, size: copy.size ?? size, source_key: key, source_label: label, source_href: href, drive_file_id: copy.id, locked },
  });
  return NextResponse.json({ data: { id: fileId, reused: false }, error: null });
}
