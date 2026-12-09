/**
 * /api/vector-files/upload — อัปไฟล์เข้า Vector Editor (ไฟล์ลง Google Drive · ตารางเก็บแค่รายการ + ลิงก์)
 *
 * POST { action:"start", name, size, mime, kind:"original"|"version"|"export", file_id?, so_order_id?, brand_id? }
 *   kind=export + file_id = บันทึกไฟล์ที่ได้จากงาน (เช่น รูปที่แยกออกจากไฟล์) ลงโฟลเดอร์ "ส่งออก" — ไม่นับเป็นเวอร์ชัน
 *   → { upload_url, folder_url }   หา/สร้างโฟลเดอร์ <แบรนด์>/Vector Editor/<ใบสั่งขาย>/ต้นฉบับ|เวอร์ชัน แล้วเปิด resumable session
 *   ตัวไฟล์ส่งทีละชิ้นจากเบราว์เซอร์ผ่าน /api/drive/upload-chunk (lib/drive-chunk-upload) → ได้รหัสไฟล์ Drive
 * POST { action:"finish", drive_file_id, name, size, mime, sha256?, kind, file_id?, so_order_id?, brand_id?, customer_id?,
 *        design_sheet_id?, sku_id?, tags?, source_key?, source_label?, source_href? }
 *   source_* = เปิดมาจากไฟล์ที่อื่นในระบบ (lib/open-with · เซสชัน 1b) — กุญแจซ้ำ = คืนงานเดิม ไม่สร้างซ้ำ
 *   → { data: VectorFileRow }      ตรวจว่าไฟล์อยู่ในโฟลเดอร์ของเราจริง · ต้นฉบับ = ล็อกอ่านอย่างเดียวใน Drive · ลงรายการ + ประวัติ
 *   kind=original ไม่มี file_id = งานใหม่ · kind=version + file_id = เวอร์ชันใหม่ของงานเดิม (ต้นฉบับไม่ถูกแตะ) · note? = โน้ตของเวอร์ชัน
 * สิทธิ์ vector.edit · จำกัดชนิด/ขนาด lib/vector-editor/shared (vectorFileProblem)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { driveCreateResumableSession, driveGetEntry, driveSetReadOnly } from "@/lib/google-drive";
import { safeDriveName } from "@/lib/content-drive";
import { MIME_OF, cleanTags, vectorFileProblem, vectorKindOf } from "@/lib/vector-editor/shared";
import { VECTOR_FILE_SELECT, ensureVectorFolders, findVectorFileBySource, isUuid, loadOrder, toVectorFileRow } from "@/lib/vector-editor/server";
import { cleanOriginHref } from "@/lib/open-with";
import { driveTrashFile } from "@/lib/google-drive";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Body = Record<string, unknown>;
const uuidOrNull = (v: unknown) => (isUuid(v) ? v : null);
const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

type Existing = { id: string; so_order_id: string | null; brand_id: string | null; drive_folder_id: string | null; deleted_at: string | null; name: string };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  let b: Body;
  try { b = await request.json(); } catch { return err("invalid JSON"); }
  const admin = supabaseAdmin();

  const name = safeDriveName(String(b.name ?? ""));
  const size = Number(b.size);
  const problem = vectorFileProblem(name, size);
  if (problem) return err(problem);
  const kind = b.kind === "version" ? "version" : b.kind === "export" ? "export" : "original";
  const fileKind = vectorKindOf(name)!;
  const mime = typeof b.mime === "string" && b.mime ? b.mime : MIME_OF[fileKind];

  // งานเดิม (อัปเวอร์ชันใหม่) → ใช้ใบสั่งขาย/แบรนด์/โฟลเดอร์ของงานนั้น
  let existing: Existing | null = null;
  if (b.file_id != null) {
    if (!isUuid(b.file_id)) return err("รหัสไฟล์ไม่ถูกต้อง");
    const { data } = await admin.from("erp_vector_files").select("id, so_order_id, brand_id, drive_folder_id, deleted_at, name").eq("id", b.file_id).maybeSingle();
    existing = (data as Existing | null) ?? null;
    if (!existing) return err("ไม่พบไฟล์นี้ (อาจถูกลบถาวรแล้ว)", 404);
    if (existing.deleted_at) return err("ไฟล์นี้อยู่ในถังขยะ — กู้คืนก่อนจึงอัปเวอร์ชันใหม่ได้");
  }
  if (kind === "version" && !existing) return err("อัปเวอร์ชันใหม่ต้องระบุไฟล์เดิม");
  if (kind === "export" && !existing) return err("บันทึกลงโฟลเดอร์ส่งออกต้องระบุไฟล์เดิม");
  if (kind === "original" && existing) return err("ไฟล์ต้นฉบับของงานนี้มีแล้ว — ห้ามทับ (อัปเป็นเวอร์ชันใหม่แทน)");

  const order = await loadOrder(admin, existing ? existing.so_order_id : uuidOrNull(b.so_order_id));
  if (!existing && b.so_order_id && !order) return err("ไม่พบใบสั่งขายนี้");
  const brandId = existing ? existing.brand_id : uuidOrNull(b.brand_id);

  let folders;
  try { folders = await ensureVectorFolders(admin, { order, brandId, orderFolderId: existing?.drive_folder_id }); }
  catch (e) { return err(`เชื่อม Google Drive ไม่สำเร็จ: ${(e as Error).message}`, 502); }
  const target = kind === "version" ? folders.version : kind === "export" ? folders.export : folders.original;

  if (b.action === "start") {
    try {
      const upload_url = await driveCreateResumableSession(name, mime, target);
      return NextResponse.json({ data: { upload_url, folder_url: folders.orderUrl }, error: null });
    } catch (e) { return err(`เริ่มอัปขึ้น Drive ไม่สำเร็จ: ${(e as Error).message}`, 502); }
  }
  if (b.action !== "finish") return err("action ไม่ถูกต้อง");

  // ── finish: ไฟล์ต้องอยู่ในโฟลเดอร์ที่เราเปิดให้ + ขนาดตรง ──
  const driveId = String(b.drive_file_id ?? "").trim();
  const entry = await driveGetEntry(driveId).catch(() => null);
  if (!entry) return err("ไม่พบไฟล์ใน Google Drive — ลองอัปใหม่");
  if (!entry.parents.includes(target)) return err("ไฟล์ไม่ได้อยู่ในโฟลเดอร์ของ Vector Editor");
  if (entry.size != null && Number(entry.size) !== size) return err("ขนาดไฟล์ใน Drive ไม่ตรงกับที่อัป — ลองอัปใหม่");

  const actor = await requestActor(supabaseFromRequest(request));
  const sha256 = typeof b.sha256 === "string" && /^[0-9a-f]{64}$/.test(b.sha256) ? b.sha256 : null;
  const driveUrl = entry.webViewLink || `https://drive.google.com/file/d/${driveId}/view`;
  const now = new Date().toISOString();
  let fileId: string;
  let versionNo = 0;

  // เปิดจากไฟล์ที่อื่นในระบบ: กุญแจต้นทาง (ตรวจรูปแบบเดียวกับ lib/open-with sourceKeyOf)
  const sourceKey = !existing && typeof b.source_key === "string" && /^[a-z][a-z0-9-]{1,30}:/.test(b.source_key) && b.source_key.length <= 400 ? b.source_key : null;
  const sourceLabel = sourceKey && typeof b.source_label === "string" ? b.source_label.replace(/\s+/g, " ").trim().slice(0, 200) || null : null;
  const sourceHref = sourceKey ? cleanOriginHref(typeof b.source_href === "string" ? b.source_href : null) : null;

  if (!existing) {
    const { data: f, error } = await admin.from("erp_vector_files").insert({
      source_key: sourceKey, source_label: sourceLabel, source_href: sourceHref,
      name, file_kind: fileKind, brand_id: brandId, tags: cleanTags(b.tags),
      so_order_id: order?.id ?? null, customer_id: uuidOrNull(b.customer_id) ?? order?.customer_id ?? null,
      design_sheet_id: uuidOrNull(b.design_sheet_id), sku_id: uuidOrNull(b.sku_id),
      drive_folder_id: folders.orderId, drive_folder_url: folders.orderUrl, version_count: 0, size_bytes: size,
      created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name,
    }).select("id").single();
    if (error || !f) {
      // เปิดไฟล์เดียวกันซ้ำพร้อมกัน → ทิ้งไฟล์ที่เพิ่งอัป แล้วคืนงานเดิม
      const dup = error?.code === "23505" && sourceKey ? await findVectorFileBySource(admin, sourceKey) : null;
      if (dup) {
        await driveTrashFile(driveId).catch(() => false);
        const { data: row } = await admin.from("erp_vector_files").select(VECTOR_FILE_SELECT).eq("id", dup).single();
        return NextResponse.json({ data: toVectorFileRow(row as unknown as Record<string, unknown>), error: null });
      }
      return err("บันทึกรายการไฟล์ไม่สำเร็จ กรุณาลองใหม่", 500);
    }
    fileId = (f as { id: string }).id;
  } else {
    fileId = existing.id;
    const { data: last } = await admin.from("erp_vector_file_versions").select("version_no").eq("file_id", fileId).eq("kind", kind)
      .order("version_no", { ascending: false }).limit(1).maybeSingle();
    versionNo = Number((last as { version_no?: number } | null)?.version_no ?? 0) + 1;
  }

  // ต้นฉบับ = ล็อกอ่านอย่างเดียวใน Drive (ถ้าล็อกไม่ได้ ยังเก็บไว้ แต่ตั้ง locked=false ให้รู้)
  const locked = kind === "original" ? await driveSetReadOnly(driveId, true).catch(() => false) : false;
  const { error: vErr } = await admin.from("erp_vector_file_versions").insert({
    file_id: fileId, kind, version_no: versionNo, drive_file_id: driveId, drive_url: driveUrl,
    file_name: name, mime, size_bytes: size, sha256, locked, created_by: actor.id, created_by_name: actor.name,
    // โน้ตของเวอร์ชัน (เช่น "ส่งลูกค้ารอบ 2" จากปุ่มบันทึกในตัวแก้ไข · เซสชัน 5)
    note: kind === "version" && typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, 200) : null,
  });
  if (vErr) {
    if (!existing) await admin.from("erp_vector_files").delete().eq("id", fileId);
    return err("บันทึกเวอร์ชันไม่สำเร็จ กรุณาลองใหม่", 500);
  }
  // ไฟล์ส่งออก (เช่น รูปที่แยกออกจากไฟล์) ไม่นับเป็นเวอร์ชัน และไม่เปลี่ยนขนาดของงาน
  if (kind === "export") {
    await admin.from("erp_vector_files").update({ updated_at: now, updated_by: actor.id, updated_by_name: actor.name }).eq("id", fileId);
  } else {
    const { count } = await admin.from("erp_vector_file_versions").select("id", { count: "exact", head: true }).eq("file_id", fileId).neq("kind", "export");
    await admin.from("erp_vector_files").update({
      version_count: count ?? 1, size_bytes: size, updated_at: now, updated_by: actor.id, updated_by_name: actor.name,
    }).eq("id", fileId);
  }

  await writeAudit(admin, {
    action: kind === "export" ? "vector.export" : existing ? "vector.version" : sourceKey ? "vector.open_from" : "vector.upload", entityType: "erp_vector_files", entityId: fileId,
    actorId: actor.id, actorName: actor.name,
    metadata: { name: existing?.name ?? name, file: name, size, kind, version_no: versionNo, order_no: order?.order_no ?? null, drive_file_id: driveId, locked, source_key: sourceKey, source_label: sourceLabel, source_href: sourceHref },
  });

  const { data: row } = await admin.from("erp_vector_files").select(VECTOR_FILE_SELECT).eq("id", fileId).single();
  return NextResponse.json({ data: toVectorFileRow(row as unknown as Record<string, unknown>), error: null });
}
