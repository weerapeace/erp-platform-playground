/**
 * Master Data v2 — single record operations
 *
 * GET    /api/master-v2/<entity>/<id>      → one record
 * PATCH  /api/master-v2/<entity>/<id>      → update fields
 * DELETE /api/master-v2/<entity>/<id>      → soft delete (is_active=false)
 */

import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { resolveEntity, resolveRelationLabels, friendlyDbError, parseDupError, requiredColumnsFor, stripGenerated, generatedColFromError } from "../route";
import { auditDiff, auditRecordLabel, writeAudit } from "@/lib/audit";
import { guardApi } from "@/lib/api-auth";
import { timeRoute } from "@/lib/api-timing";
import { getFieldAccess, stripHidden, stripReadonly } from "@/lib/field-permissions";
import { r2MoveToTrash } from "@/lib/r2";
import { r2KeyStillReferenced } from "@/lib/r2-refs";
import { captureFieldVersions, diffVersionedFields, editContextFromRequest, versionedColumnsIn } from "@/lib/record-versions";
import { deleteRecordFilesFor } from "@/lib/record-files";
import { hasSecretFields, keepSecretsOnWrite, maskSecretRows } from "@/lib/settings-secrets";
import { syncComputedAfterSave } from "@/lib/parent-computed-sync-server";
import { autoReviewAfterProductSave } from "@/lib/task-auto-review-server";
import { foldTranslationPatch, hasI18nKeys, TRANSLATIONS_COLUMN } from "@/lib/record-translations";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ---- GET — single ----

async function _GET(
  request: NextRequest,
  { params }: { params: Promise<{ entity: string; id: string }> }
): Promise<NextResponse> {
  const { entity, id } = await params;
  // ⚡ ยิงขนาน: ตรวจสิทธิ์ + อ่าน config โมดูล (อิสระต่อกัน) — แทนการรอทีละจังหวะ → เปิด drawer เร็วขึ้นทุกหน้า
  const [denied, cfg] = await Promise.all([
    guardApi(request, "products.view"),   // กันข้อมูล master หลุดให้คนที่ไม่ได้ล็อกอิน
    resolveEntity(entity),
  ]);
  if (denied) return denied;   // ตรวจสิทธิ์ก่อนคืนข้อมูลเสมอ (data fetch อยู่จังหวะถัดไป)
  if (!cfg) return NextResponse.json({ data: null, error: "entity ไม่รองรับ" }, { status: 400 });

  // ตารางที่มีความลับ (เช่น โทเคน LINE) → อ่านฝั่ง server แล้วปิดค่าก่อนส่ง
  const supabase = hasSecretFields(cfg.table) ? supabaseAdmin() : supabaseFromRequest(request);
  // ⚡ ยิงขนาน: ดึงแถว + สิทธิ์ระดับฟิลด์ (ทั้งคู่ใช้ cfg แต่ไม่ขึ้นต่อกัน)
  const [rowRes, access] = await Promise.all([
    supabase.from(cfg.table).select(cfg.selectColumns).eq("id", id).single(),
    getFieldAccess(request, supabaseAdmin(), cfg.table),
  ]);
  const { data, error } = rowRes;
  if (error) return NextResponse.json({ data: null, error: error.message }, { status: 500 });
  const processed = cfg.postProcess ? cfg.postProcess(data as unknown as Record<string, unknown>) : (data as unknown as Record<string, unknown>);
  // relation labels ต้องรอ row ก่อน (ใช้ค่าจากแถว)
  const [row] = await resolveRelationLabels(supabase, cfg, [processed]);
  const [safe] = maskSecretRows(cfg.table, stripHidden([row as Record<string, unknown>], access.hiddenCols));
  return NextResponse.json({ data: safe, error: null });
}

// ---- PATCH — update ----

async function _PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ entity: string; id: string }> }
): Promise<NextResponse> {
  const { entity, id } = await params;
  // ตรวจสิทธิ์แก้ไขข้อมูล master ก่อน (ไม่ล็อกอิน/ไม่มีสิทธิ์ → 401)
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const cfg = await resolveEntity(entity);
  if (!cfg) return NextResponse.json({ error: "entity ไม่รองรับ" }, { status: 400 });

  // ดึง user object ไว้ใช้ทำ audit (สิทธิ์ตรวจแล้วด้านบน)
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้อง login" }, { status: 401 });

  let body: Record<string, unknown>;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  // strip 'actor' (audit metadata, not a column)
  const { actor: _actor, id: _id, ...fields } = body;
  void _id;
  const actorName = typeof _actor === "string" ? _actor : (user.email ?? null);

  // drop undefined values
  let patch: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) patch[k] = v;
  }
  // คำแปลภาษาอื่น (ช่องเสมือน i18n_<ภาษา>_<ช่อง>) → รวมเข้าคอลัมน์ translations เดิม ไม่ทับภาษา/ช่องอื่น (lib/record-translations)
  if (hasI18nKeys(patch)) {
    const { data: cur, error: trErr } = await supabaseAdmin().from(cfg.table).select(TRANSLATIONS_COLUMN).eq("id", id).maybeSingle();
    if (trErr) return NextResponse.json({ error: "รายการนี้ยังไม่รองรับคำแปลภาษาอื่น" }, { status: 400 });
    patch = foldTranslationPatch(patch, (cur as Record<string, unknown> | null)?.[TRANSLATIONS_COLUMN]);
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: "ไม่มี field ที่ต้อง update" }, { status: 400 });
  }

  // ใช้ supabaseAdmin (service-role bypass RLS)
  const admin = supabaseAdmin();

  // กันตั้งฟิลด์บังคับ (ทะเบียน field กลาง) เป็นค่าว่าง — เดิมเช็กแค่ฝั่งฟอร์ม
  const requiredCols = await requiredColumnsFor(admin, cfg.table);
  const blanked = requiredCols.filter((k) => k in patch && (patch[k] === null || patch[k] === ""));
  if (blanked.length) return NextResponse.json({ error: `ฟิลด์บังคับห้ามเว้นว่าง: ${blanked.join(", ")}` }, { status: 400 });

  // สิทธิ์ระดับฟิลด์ (ของกลาง) — ตัดคอลัมน์ที่ role นี้แก้ไม่ได้ออกก่อนเขียน
  const access = await getFieldAccess(request, admin, cfg.table);
  const { clean: cleanPatch0, skipped } = stripReadonly(patch, access.readonlyCols);
  // คอลัมน์ที่ DB คำนวณเอง ห้ามส่งไป (ไม่งั้น Postgres ปฏิเสธทั้งคำสั่ง) · ค่าความลับที่ส่งกลับมาเป็น •••• = คงค่าเดิม
  const cleanPatch = await keepSecretsOnWrite(admin, cfg.table, id, stripGenerated(cleanPatch0));
  if (Object.keys(cleanPatch).length === 0) {
    return NextResponse.json({ error: "คุณไม่มีสิทธิ์แก้ไขฟิลด์ที่ส่งมา" }, { status: 403 });
  }

  // ของกลาง: อ่านค่าเดิมก่อนบันทึก — (1) รูปปกเก่า → ย้ายเข้าถังขยะ R2 หลังบันทึก (2) 🕘 จดเวอร์ชันเก่า (lib/record-versions)
  //   (3) ประวัติ "จากอะไรเป็นอะไร" ทุกช่องที่แก้ (lib/audit auditDiff) — อ่านรอบเดียวรวมกัน
  const verCols = versionedColumnsIn(cfg.table, cleanPatch);
  const prevCols = [...new Set([...verCols, ...("cover_image_r2_key" in cleanPatch ? ["cover_image_r2_key"] : [])])];
  const auditCols = Object.keys(cleanPatch).filter((k) => /^[a-z_][a-z0-9_]*$/i.test(k));
  let before: Record<string, unknown> = {};
  const readCols = [...new Set([...prevCols, ...auditCols])];
  if (readCols.length) {
    const { data: prev, error: prevErr } = await admin.from(cfg.table).select(readCols.join(",")).eq("id", id).maybeSingle();
    if (!prevErr) before = (prev as unknown as Record<string, unknown>) ?? {};
    else if (prevCols.length) {
      // มีช่องที่ไม่ใช่คอลัมน์จริง → อ่านเฉพาะที่จำเป็นต่อรูป/เวอร์ชันเหมือนเดิม (ประวัติจะไม่มีค่าเดิม แต่บันทึกไม่พัง)
      const { data: prev2 } = await admin.from(cfg.table).select(prevCols.join(",")).eq("id", id).maybeSingle();
      before = (prev2 as unknown as Record<string, unknown>) ?? {};
    }
  }
  const hadBefore = Object.keys(before).length > 0;
  const oldCoverKey: string | null = (before.cover_image_r2_key as string) || null;

  let { data, error } = await admin
    .from(cfg.table)
    .update(cleanPatch)
    .eq("id", id)
    .select(cfg.selectColumns)
    .single();

  // เผื่อมีคอลัมน์คำนวณตัวใหม่ที่ยังไม่รู้จัก → ตัดตัวที่ error บอกแล้วลองใหม่ 1 ครั้ง
  const genCol = error ? generatedColFromError(error.message) : null;
  if (genCol) {
    const retry: Record<string, unknown> = { ...cleanPatch };
    delete retry[genCol];
    ({ data, error } = await admin.from(cfg.table).update(retry).eq("id", id).select(cfg.selectColumns).single());
  }

  if (error) return NextResponse.json({ error: friendlyDbError(error.message), dup: parseDupError(error) }, { status: 400 });

  // 🕘 จดเวอร์ชันเก่า (ชื่อ/คำอธิบาย/รูปปก) — ต้องทำ "ก่อน" เช็กย้ายรูปปกเก่า → ไฟล์ปกเก่าถูกนับว่ายังใช้อยู่ ไม่ถูกทิ้ง
  if (verCols.length) {
    await captureFieldVersions(admin, {
      table: cfg.table, id, changes: diffVersionedFields(cfg.table, before, cleanPatch),
      actorId: user.id, actorName, ...editContextFromRequest(request),
    });
  }

  // รูปปกเปลี่ยน/ลบ → ย้ายไฟล์เก่าเข้าถังขยะ R2 (ลบจริงด้วย lifecycle rule) ไม่ปล่อยขยะค้าง · ไม่ขวางการบันทึก
  // ⚠️ เช็กก่อนว่ายังมีที่อื่นอ้างอิงไฟล์เดิมอยู่ไหม — ไฟล์ R2 หนึ่งไฟล์ถูกใช้ร่วมกันได้หลายที่
  //    (เคสจริง 2026-07-29: SKU TML10-02 รูปแตกเพราะไฟล์ถูกย้ายเข้าถังจากอีกทาง ทั้งที่ทะเบียนยังชี้ไฟล์นั้นอยู่)
  if (oldCoverKey && oldCoverKey !== cleanPatch.cover_image_r2_key) {
    try {
      if (!(await r2KeyStillReferenced(admin, oldCoverKey, { table: cfg.table, id })))
        await r2MoveToTrash(oldCoverKey);
    } catch { /* best-effort */ }
  }

  // audit (ของกลาง — ลง audit_logs, ไม่ throw) · changes = จากอะไรเป็นอะไร (ค่าลับในตารางตั้งค่าไม่จดค่า)
  const changes = hadBefore
    ? auditDiff(before, cleanPatch, { secret: hasSecretFields(cfg.table) ? Object.keys(cleanPatch) : [] })
    : undefined;
  const label = auditRecordLabel(data as unknown as Record<string, unknown>);
  await writeAudit(admin, {
    action: "update", entityType: cfg.table, entityId: id,
    actorId: user.id, actorName,
    metadata: {
      entity, changed_fields: Object.keys(cleanPatch),
      ...(changes ? { changes } : {}),
      ...label,
      ...(skipped.length ? { skipped_no_permission: skipped } : {}),
    },
  });
  // Parent SKU: เขียน Platform Description / สรุปขนาด ล่าสุดลงคอลัมน์ตามหลัง (ระบบอื่นอ่านคอลัมน์ · lib/parent-computed-sync)
  syncComputedAfterSave(cfg.table, [id], { actorId: user.id, actorName });
  // งานที่ผูกสินค้านี้: ความพร้อมครบ 8/8 → ย้ายไปรอตรวจ (เบื้องหลัง · lib/task-auto-review-server)
  autoReviewAfterProductSave(cfg.table, [id]);

  const processed = cfg.postProcess ? cfg.postProcess(data as unknown as Record<string, unknown>) : (data as unknown as Record<string, unknown>);
  // คืนชื่อ relation (label) ด้วย → หน้า detail โชว์ชื่อทันทีหลังบันทึก (ไม่ใช่รหัส)
  const [row] = await resolveRelationLabels(supabaseFromRequest(request), cfg, [processed]);
  const [safe] = maskSecretRows(cfg.table, stripHidden([row as Record<string, unknown>], access.hiddenCols));
  return NextResponse.json({ data: safe, error: null });
}

// ---- DELETE — soft delete (set is_active=false) ----

async function _DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ entity: string; id: string }> }
): Promise<NextResponse> {
  const { entity, id } = await params;
  const hard = new URL(request.url).searchParams.get("hard") === "1";
  // ลบถาวร (hard) = อันตราย → ต้องมีสิทธิ์ products.delete (admin);
  // ลบชั่วคราว (soft/archive) → products.edit ก็พอ (กู้คืนได้)
  const denied = await guardApi(request, hard ? "products.delete" : "products.edit"); if (denied) return denied;
  const cfg = await resolveEntity(entity);
  if (!cfg) return NextResponse.json({ error: "entity ไม่รองรับ" }, { status: 400 });

  // ดึง user object ไว้ใช้ทำ audit (สิทธิ์ตรวจแล้วด้านบน)
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้อง login" }, { status: 401 });

  const admin = supabaseAdmin();

  if (hard) {
    // ลบถาวร — ลบจริงออกจาก Supabase
    const { error } = await admin.from(cfg.table).delete().eq("id", id);
    if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 409 });
    // ลบไฟล์แนบ (Supabase Storage + ทะเบียน) ของ record นี้ตามไปด้วย — เฉพาะลบถาวร (cascade)
    let filesDeleted = 0;
    try { filesDeleted = await deleteRecordFilesFor(admin, cfg.table, id); } catch { /* best-effort */ }
    await writeAudit(admin, {
      action: "delete_permanent", entityType: cfg.table, entityId: id,
      actorId: user.id, actorName: user.email ?? null, metadata: { entity, files_deleted: filesDeleted },
    });
    return NextResponse.json({ data: { deleted: true }, error: null });
  }

  // ลบชั่วคราว — soft delete (ซ่อน กู้คืนได้)
  const col = cfg.softDeleteColumn ?? "is_active";
  const { error } = await admin.from(cfg.table).update({ [col]: false }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAudit(admin, {
    action: "archive", entityType: cfg.table, entityId: id,
    actorId: user.id, actorName: user.email ?? null, metadata: { entity, soft_delete_column: col },
  });
  return NextResponse.json({ data: { archived: true }, error: null });
}

// Phase 0 — ครอบ timing log
/* eslint-disable @typescript-eslint/no-explicit-any */
export const GET = timeRoute("master-v2:detail", _GET as any) as any;
export const PATCH = timeRoute("master-v2:update", _PATCH as any) as any;
export const DELETE = timeRoute("master-v2:delete", _DELETE as any) as any;

