/**
 * Vector Editor — ตัวช่วยฝั่งเซิร์ฟเวอร์ (อ่าน/เขียนตาราง erp_vector_files + โฟลเดอร์ Google Drive)
 *   โฟลเดอร์: <แบรนด์ (ของกลาง brandBaseFolder)>/Vector Editor/<เลขใบสั่งขาย ลูกค้า>/ต้นฉบับ | เวอร์ชัน | ส่งออก
 *   ไม่ผูกใบสั่งขาย = โฟลเดอร์ "ไม่ผูกออเดอร์"
 * ใช้ที่: app/api/vector-files/* · app/api/cron/vector-trash-purge
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { driveConfigured, driveEnsureFolder, driveGetFolder, driveSetReadOnly, driveTrashFile } from "@/lib/google-drive";
import { brandBaseFolder } from "@/lib/design-sheet-drive-server";
import {
  VECTOR_DRIVE_ROOT, VECTOR_SUBFOLDER, vectorOrderFolderName, cleanFontMap,
  type VectorFileRow, type VectorVersionKind, type VectorVersionRow, type VectorKind,
} from "@/lib/vector-editor/shared";

type Admin = ReturnType<typeof supabaseAdmin>;

export const VECTOR_FILE_SELECT =
  "id, name, file_kind, tags, note, brand_id, so_order_id, customer_id, design_sheet_id, sku_id, drive_folder_id, drive_folder_url, version_count, size_bytes, font_map, has_cut_line, missing_fonts, live_text_count, job_status, job_status_at, job_status_by_name, source_key, source_label, source_href, " +
  "created_by_name, updated_by_name, created_at, updated_at, deleted_at, deleted_by_name, " +
  "brands(name), so_orders(order_no, customer_name), partners_v2(display_name, name_th), design_sheets(code, name), skus_v2(code), " +
  "erp_vector_file_versions(kind, sha256)";

export const VECTOR_VERSION_SELECT =
  "id, file_id, kind, version_no, drive_file_id, drive_url, file_name, mime, size_bytes, sha256, locked, note, created_by_name, created_at";

const one = <T,>(v: unknown): T | null => (Array.isArray(v) ? (v[0] as T) ?? null : (v as T) ?? null);

/** แถวดิบจากฐานข้อมูล → หน้าตาที่หน้าเว็บใช้ */
export function toVectorFileRow(r: Record<string, unknown>): VectorFileRow {
  const brand = one<{ name?: string }>(r.brands);
  const so = one<{ order_no?: string; customer_name?: string }>(r.so_orders);
  const cust = one<{ display_name?: string; name_th?: string }>(r.partners_v2);
  const ds = one<{ code?: string; name?: string }>(r.design_sheets);
  const sku = one<{ code?: string }>(r.skus_v2);
  const vers = (Array.isArray(r.erp_vector_file_versions) ? r.erp_vector_file_versions : []) as { kind: string; sha256: string | null }[];
  return {
    id: String(r.id), name: String(r.name ?? ""), file_kind: r.file_kind as VectorKind,
    tags: Array.isArray(r.tags) ? (r.tags as string[]) : [], note: (r.note as string | null) ?? null,
    brand_id: (r.brand_id as string | null) ?? null, brand_name: brand?.name ?? null,
    so_order_id: (r.so_order_id as string | null) ?? null, order_no: so?.order_no ?? null,
    customer_id: (r.customer_id as string | null) ?? null, customer_name: cust?.display_name || cust?.name_th || so?.customer_name || null,
    design_sheet_id: (r.design_sheet_id as string | null) ?? null, design_sheet_code: ds?.code ?? null, design_sheet_name: ds?.name ?? null,
    sku_id: (r.sku_id as string | null) ?? null, sku_code: sku?.code ?? null,
    drive_folder_url: (r.drive_folder_url as string | null) ?? null,
    version_count: Number(r.version_count ?? 0), size_bytes: r.size_bytes == null ? null : Number(r.size_bytes),
    font_map: cleanFontMap(r.font_map),
    original_sha256: vers.find((v) => v.kind === "original")?.sha256 ?? null,
    kind_counts: { original: vers.filter((v) => v.kind === "original").length, version: vers.filter((v) => v.kind === "version").length, export: vers.filter((v) => v.kind === "export").length },
    has_cut_line: typeof r.has_cut_line === "boolean" ? r.has_cut_line : null,
    missing_fonts: Array.isArray(r.missing_fonts) ? (r.missing_fonts as string[]) : null,
    live_text_count: r.live_text_count == null ? null : Number(r.live_text_count),
    job_status: (r.job_status as string | null) ?? null, job_status_at: (r.job_status_at as string | null) ?? null, job_status_by_name: (r.job_status_by_name as string | null) ?? null,
    source_key: (r.source_key as string | null) ?? null, source_label: (r.source_label as string | null) ?? null, source_href: (r.source_href as string | null) ?? null,
    created_by_name: (r.created_by_name as string | null) ?? null, updated_by_name: (r.updated_by_name as string | null) ?? null,
    created_at: String(r.created_at), updated_at: String(r.updated_at),
    deleted_at: (r.deleted_at as string | null) ?? null, deleted_by_name: (r.deleted_by_name as string | null) ?? null,
  };
}

export function toVersionRow(r: Record<string, unknown>): VectorVersionRow {
  return {
    id: String(r.id), file_id: String(r.file_id), kind: r.kind as VectorVersionKind, version_no: Number(r.version_no ?? 0),
    drive_file_id: String(r.drive_file_id), drive_url: (r.drive_url as string | null) ?? null, file_name: String(r.file_name ?? ""),
    mime: (r.mime as string | null) ?? null, size_bytes: r.size_bytes == null ? null : Number(r.size_bytes),
    sha256: (r.sha256 as string | null) ?? null, locked: !!r.locked, note: (r.note as string | null) ?? null,
    created_by_name: (r.created_by_name as string | null) ?? null, created_at: String(r.created_at),
  };
}

export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

/**
 * เคยเปิดไฟล์ต้นทางนี้เข้าคลังแล้วไหม (เซสชัน 1b · lib/open-with) → id งานเดิม (ยังไม่อยู่ในถังขยะ) หรือ null
 *   drive:<id> ที่เป็นไฟล์ของคลัง Vector เองอยู่แล้ว (ต้นฉบับ/เวอร์ชัน) = คืนงานนั้น ไม่ทำสำเนาซ้ำ
 */
export async function findVectorFileBySource(admin: Admin, sourceKey: string): Promise<string | null> {
  const { data } = await admin.from("erp_vector_files").select("id").eq("source_key", sourceKey).is("deleted_at", null).limit(1).maybeSingle();
  if (data) return (data as { id: string }).id;
  if (sourceKey.startsWith("drive:")) {
    const { data: v } = await admin.from("erp_vector_file_versions").select("file_id, erp_vector_files!inner(deleted_at)")
      .eq("drive_file_id", sourceKey.slice(6)).is("erp_vector_files.deleted_at", null).limit(1).maybeSingle();
    if (v) return String((v as { file_id: string }).file_id);
  }
  return null;
}

export type VectorOrder = { id: string; order_no: string | null; customer_id: string | null; customer_name: string | null };

export async function loadOrder(admin: Admin, id: string | null | undefined): Promise<VectorOrder | null> {
  if (!isUuid(id)) return null;
  const { data } = await admin.from("so_orders").select("id, order_no, customer_id, customer_name").eq("id", id).maybeSingle();
  return (data as VectorOrder | null) ?? null;
}

export type VectorFolders = { orderId: string; orderUrl: string } & Record<VectorVersionKind, string>;

/** หา/สร้างโฟลเดอร์ของใบสั่งขาย + ต้นฉบับ/เวอร์ชัน/ส่งออก (สร้างครบ 3 ตั้งแต่แรก ให้คนเปิด Drive แล้วเห็นโครงเดียวกันทุกใบ) */
export async function ensureVectorFolders(admin: Admin, opts: { order: VectorOrder | null; brandId: string | null; orderFolderId?: string | null }): Promise<VectorFolders> {
  if (!driveConfigured()) throw new Error("ยังไม่ได้เชื่อม Google Drive (แจ้งผู้ดูแลระบบ)");
  let orderId = (opts.orderFolderId ?? "").trim();
  if (orderId && !(await driveGetFolder(orderId).catch(() => null))) orderId = "";   // โฟลเดอร์เดิมถูกลบ → สร้างใหม่
  if (!orderId) {
    const root = await driveEnsureFolder(VECTOR_DRIVE_ROOT, await brandBaseFolder(admin, opts.brandId));
    orderId = await driveEnsureFolder(vectorOrderFolderName(opts.order?.order_no, opts.order?.customer_name), root);
  }
  const [original, version, exp] = await Promise.all([
    driveEnsureFolder(VECTOR_SUBFOLDER.original, orderId),
    driveEnsureFolder(VECTOR_SUBFOLDER.version, orderId),
    driveEnsureFolder(VECTOR_SUBFOLDER.export, orderId),
  ]);
  const f = await driveGetFolder(orderId).catch(() => null);
  return { orderId, orderUrl: f?.webViewLink || `https://drive.google.com/drive/folders/${orderId}`, original, version, export: exp };
}

/** ลบถาวร 1 งาน: ปลดล็อกต้นฉบับ → ย้ายทุกไฟล์ใน Drive ไปถังขยะ Drive (กู้ได้อีก 30 วันใน Drive) → ลบแถว */
export async function purgeVectorFile(admin: Admin, fileId: string): Promise<{ ok: boolean; driveFailed: number; name: string | null }> {
  const { data: f } = await admin.from("erp_vector_files").select("id, name").eq("id", fileId).maybeSingle();
  if (!f) return { ok: false, driveFailed: 0, name: null };
  const { data: vers } = await admin.from("erp_vector_file_versions").select("drive_file_id, locked").eq("file_id", fileId);
  let driveFailed = 0;
  if (driveConfigured()) {
    for (const v of (vers ?? []) as { drive_file_id: string; locked: boolean }[]) {
      try {
        if (v.locked) await driveSetReadOnly(v.drive_file_id, false);
        if (!(await driveTrashFile(v.drive_file_id))) driveFailed++;
      } catch { driveFailed++; }
    }
  }
  const { error } = await admin.from("erp_vector_files").delete().eq("id", fileId);
  return { ok: !error, driveFailed, name: (f as { name: string }).name };
}
