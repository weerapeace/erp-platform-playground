/**
 * /api/vector-files/[id] — ไฟล์งาน 1 ชิ้นของ Vector Editor
 *   GET  ?open=1                 → { data: VectorFileDetail } (รวมเวอร์ชันทั้งหมด) — vector.view · open=1 = ลงประวัติ "เปิดไฟล์"
 *   PATCH { name?, tags?, note?, brand_id?, so_order_id?, customer_id?, design_sheet_id?, sku_id?, font_map? } → แก้ข้อมูลไฟล์ — vector.edit
 *        (ลงประวัติค่าเดิม→ใหม่ auditDiff · ไม่ย้ายไฟล์ใน Drive — ต้นฉบับอยู่ที่เดิมเสมอ)
 *   DELETE                       → ย้ายลงถังขยะ (deleted_at) — vector.edit · ไฟล์ใน Drive ยังอยู่ครบ
 *   POST { action:"restore" }    → กู้จากถังขยะ — vector.edit
 *   POST { action:"purge" }      → ลบถาวรทันที (ต้องอยู่ในถังขยะก่อน) — vector.manage · ไฟล์ Drive ย้ายไปถังขยะ Drive
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAudit } from "@/lib/audit";
import { safeDriveName } from "@/lib/content-drive";
import { cleanTags, vectorKindOf, cleanFontMap } from "@/lib/vector-editor/shared";
import { cleanImportMeta } from "@/lib/vector-editor/import-meta";
import { isVectorJobStatus } from "@/lib/vector-editor/job-status";
import { VECTOR_FILE_SELECT, VECTOR_VERSION_SELECT, isUuid, loadOrder, purgeVectorFile, toVectorFileRow, toVersionRow } from "@/lib/vector-editor/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };
const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });

async function loadDetail(id: string) {
  const admin = supabaseAdmin();
  const { data } = await admin.from("erp_vector_files").select(VECTOR_FILE_SELECT).eq("id", id).maybeSingle();
  if (!data) return null;
  const { data: vers } = await admin.from("erp_vector_file_versions").select(VECTOR_VERSION_SELECT).eq("file_id", id).order("created_at", { ascending: false });
  return { ...toVectorFileRow(data as unknown as Record<string, unknown>), versions: (vers ?? []).map((v) => toVersionRow(v as Record<string, unknown>)) };
}

export async function GET(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.view"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return err("ไม่พบไฟล์", 404);
  const d = await loadDetail(id);
  if (!d) return err("ไม่พบไฟล์ (อาจถูกลบถาวรแล้ว)", 404);
  if (request.nextUrl.searchParams.get("open") === "1") {
    const actor = await requestActor(supabaseFromRequest(request));
    await writeAudit(supabaseAdmin(), { action: "vector.open", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { name: d.name } });
  }
  return NextResponse.json({ data: d, error: null });
}

const EDITABLE = ["name", "tags", "note", "brand_id", "so_order_id", "customer_id", "design_sheet_id", "sku_id", "font_map"] as const;

export async function PATCH(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return err("ไม่พบไฟล์", 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return err("invalid JSON"); }
  const admin = supabaseAdmin();
  const { data: before } = await admin.from("erp_vector_files").select("id, name, file_kind, tags, note, brand_id, so_order_id, customer_id, design_sheet_id, sku_id, font_map, deleted_at").eq("id", id).maybeSingle();
  if (!before) return err("ไม่พบไฟล์", 404);
  if ((before as { deleted_at: string | null }).deleted_at) return err("ไฟล์นี้อยู่ในถังขยะ — กู้คืนก่อนจึงแก้ได้");

  const patch: Record<string, unknown> = {};
  for (const k of EDITABLE) {
    if (!(k in b)) continue;
    const v = b[k];
    if (k === "name") {
      const n = safeDriveName(String(v ?? ""));
      if (!n) return err("ใส่ชื่อไฟล์ก่อนบันทึก");
      patch.name = vectorKindOf(n) ? n : `${n}.${(before as { file_kind: string }).file_kind}`;   // คงนามสกุลไว้
    } else if (k === "tags") patch.tags = cleanTags(v);
    else if (k === "font_map") patch.font_map = cleanFontMap(v);
    else if (k === "note") patch.note = v == null ? null : String(v).slice(0, 2000) || null;
    else {
      if (v != null && v !== "" && !isUuid(v)) return err(`ค่า ${k} ไม่ถูกต้อง`);
      patch[k] = v || null;
    }
  }
  if ("so_order_id" in patch && patch.so_order_id) {
    const order = await loadOrder(admin, patch.so_order_id as string);
    if (!order) return err("ไม่พบใบสั่งขายนี้");
    if (!("customer_id" in patch) && order.customer_id) patch.customer_id = order.customer_id;
  }
  const changes = auditDiff(before as Record<string, unknown>, patch);
  if (!changes.length) return NextResponse.json({ data: await loadDetail(id), error: null });

  const actor = await requestActor(supabaseFromRequest(request));
  const { error } = await admin.from("erp_vector_files").update({ ...patch, updated_at: new Date().toISOString(), updated_by: actor.id, updated_by_name: actor.name }).eq("id", id);
  if (error) return err("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, { action: "update", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { name: (patch.name as string) ?? (before as { name: string }).name, changes } });
  return NextResponse.json({ data: await loadDetail(id), error: null });
}

export async function DELETE(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return err("ไม่พบไฟล์", 404);
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();
  const { data, error } = await admin.from("erp_vector_files")
    .update({ deleted_at: now, deleted_by: actor.id, deleted_by_name: actor.name }).eq("id", id).is("deleted_at", null).select("id, name").maybeSingle();
  if (error) return err("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
  if (!data) return err("ไม่พบไฟล์ หรืออยู่ในถังขยะแล้ว", 404);
  await writeAudit(admin, { action: "vector.delete", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { name: (data as { name: string }).name, changes: [{ field: "deleted_at", old: null, new: now }] } });
  return NextResponse.json({ data: { id, deleted_at: now }, error: null });
}

export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const { id } = await params;
  if (!isUuid(id)) return err("ไม่พบไฟล์", 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return err("invalid JSON"); }
  const admin = supabaseAdmin();

  if (b.action === "restore") {
    const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
    const actor = await requestActor(supabaseFromRequest(request));
    const { data: before } = await admin.from("erp_vector_files").select("deleted_at, name").eq("id", id).maybeSingle();
    if (!before) return err("ไม่พบไฟล์ (อาจถูกลบถาวรแล้ว)", 404);
    const was = (before as { deleted_at: string | null }).deleted_at;
    if (!was) return NextResponse.json({ data: { id }, error: null });
    const { error } = await admin.from("erp_vector_files").update({ deleted_at: null, deleted_by: null, deleted_by_name: null, updated_at: new Date().toISOString(), updated_by: actor.id, updated_by_name: actor.name }).eq("id", id);
    if (error) return err("กู้คืนไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAudit(admin, { action: "vector.restore", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name,
      metadata: { name: (before as { name: string }).name, changes: [{ field: "deleted_at", old: was, new: null }] } });
    return NextResponse.json({ data: { id }, error: null });
  }

  // ข้อมูลจากตัวนำเข้า (เบราว์เซอร์คำนวณตอนเปิดไฟล์) — คนดูอย่างเดียวก็เปิดแล้วเก็บได้ · ไม่ใช่การแก้งาน จึงไม่ลง audit / ไม่เปลี่ยน updated_by
  if (b.action === "import-meta") {
    const denied = await guardApi(request, "vector.view"); if (denied) return denied;
    const meta = cleanImportMeta(b.meta);
    if (!meta) return err("ข้อมูลไม่ถูกต้อง");
    const { error } = await admin.from("erp_vector_files").update({ ...meta, import_checked_at: new Date().toISOString() }).eq("id", id);
    if (error) return err("บันทึกไม่สำเร็จ", 500);
    return NextResponse.json({ data: { id }, error: null });
  }

  // สถานะงานต่อไฟล์ (lib/vector-editor/job-status) — status null = ล้าง
  if (b.action === "job-status") {
    const denied = await guardApi(request, "vector.edit"); if (denied) return denied;
    const status = b.status == null ? null : isVectorJobStatus(b.status) ? b.status : undefined;
    if (status === undefined) return err("สถานะไม่ถูกต้อง");
    const { data: before } = await admin.from("erp_vector_files").select("name, job_status, deleted_at").eq("id", id).maybeSingle();
    if (!before) return err("ไม่พบไฟล์", 404);
    const bf = before as { name: string; job_status: string | null; deleted_at: string | null };
    if (bf.deleted_at) return err("ไฟล์นี้อยู่ในถังขยะ — กู้คืนก่อนจึงแก้ได้");
    const actor = await requestActor(supabaseFromRequest(request));
    const now = new Date().toISOString();
    const row = { job_status: status, job_status_at: status ? now : null, job_status_by_name: status ? actor.name : null };
    if (bf.job_status !== status) {
      const { error } = await admin.from("erp_vector_files").update(row).eq("id", id);
      if (error) return err("บันทึกสถานะไม่สำเร็จ กรุณาลองใหม่", 500);
      await writeAudit(admin, { action: "vector.job_status", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name,
        metadata: { name: bf.name, changes: [{ field: "job_status", old: bf.job_status, new: status }] } });
    }
    return NextResponse.json({ data: { id, ...row }, error: null });
  }

  if (b.action === "purge") {
    const denied = await guardApi(request, "vector.manage"); if (denied) return denied;
    const { data: f } = await admin.from("erp_vector_files").select("deleted_at, name").eq("id", id).maybeSingle();
    if (!f) return err("ไม่พบไฟล์", 404);
    if (!(f as { deleted_at: string | null }).deleted_at) return err("ลบถาวรได้เฉพาะไฟล์ที่อยู่ในถังขยะ");
    if (String(b.confirm_name ?? "").trim() !== (f as { name: string }).name) return err("พิมพ์ชื่อไฟล์ให้ตรงก่อนลบถาวร");
    const actor = await requestActor(supabaseFromRequest(request));
    const r = await purgeVectorFile(admin, id);
    if (!r.ok) return err("ลบถาวรไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAudit(admin, { action: "vector.purge", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name,
      metadata: { name: r.name, by: "manual", drive_failed: r.driveFailed } });
    return NextResponse.json({ data: { id, drive_failed: r.driveFailed }, error: null });
  }
  return err("action ไม่ถูกต้อง");
}
