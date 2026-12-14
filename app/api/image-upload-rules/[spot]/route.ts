/**
 * /api/image-upload-rules/[spot] — แก้ขนาดรูปตอนอัปโหลดของ 1 จุด (สิทธิ์ assets.manage)
 *   PATCH { mode?, max_px?, quality?, max_kb?, min_quality?, only_over_kb?, format?, keep_drive?, drive_folder? } → บันทึก (ตรวจด้วย validateImageRulePatch + ฐานข้อมูลกันอีกชั้น)
 *     drive_folder = ลิงก์/รหัสโฟลเดอร์ Drive (null = โฟลเดอร์เริ่มต้น) · เช็กว่าระบบเข้าโฟลเดอร์ได้และใส่ไฟล์ได้ก่อนบันทึก
 *   DELETE → กลับค่าเริ่มต้น (ลบแถว)
 *   ทุกการแก้ลง audit_logs (entity_type erp_image_upload_rules · changes = จากอะไรเป็นอะไร) · ไม่แตะรูปที่อัปไปแล้ว
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAudit } from "@/lib/audit";
import { driveConfigured, driveFolderAccess } from "@/lib/google-drive";
import {
  UPLOAD_SPOT_BY_KEY, isUploadSpotKey, mergeRules, validateImageRulePatch,
  type ImageUploadRuleRow, type RulePatch, type UploadSpotKey,
} from "@/lib/image-upload-rules";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const SELECT = "spot_key, mode, max_px, quality, max_kb, min_quality, only_over_kb, format, keep_drive, drive_folder, drive_folder_name, updated_by, updated_at";

async function current(spot: UploadSpotKey) {
  const { data, error } = await supabaseAdmin().from("erp_image_upload_rules").select(SELECT).eq("spot_key", spot).maybeSingle();
  if (error) return { error };
  const rule = mergeRules(data ? [data as ImageUploadRuleRow] : []).find((r) => r.spot === spot)!;
  return { rule };
}

type Vals = { mode: string; max_px: number | null; quality: number; max_kb: number | null; min_quality: number; only_over_kb: number | null; format: string; keep_drive: boolean; drive_folder: string | null; drive_folder_name: string | null };
const pick = (r: Vals) => ({ mode: r.mode, max_px: r.max_px, quality: r.quality, max_kb: r.max_kb, min_quality: r.min_quality, only_over_kb: r.only_over_kb, format: r.format, keep_drive: r.keep_drive, drive_folder: r.drive_folder_name ?? r.drive_folder });

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ spot: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.manage"); if (denied) return denied;
  const { spot } = await params;
  if (!isUploadSpotKey(spot)) return NextResponse.json({ error: "ไม่พบจุดอัปรูปนี้" }, { status: 404 });
  let body: RulePatch;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }

  const cur = await current(spot);
  if ("error" in cur) return NextResponse.json({ error: "โหลดค่าเดิมไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  const checked = validateImageRulePatch(spot, cur.rule, body);
  if (checked.error !== undefined) return NextResponse.json({ error: checked.error }, { status: 400 });

  // โฟลเดอร์ Drive ที่เลือกเอง → ต้องเปิดได้และใส่ไฟล์ได้ (แชร์ให้บัญชีระบบเป็นผู้แก้ไข)
  const v = checked.values;
  if (v.drive_folder && v.drive_folder !== cur.rule.drive_folder) {
    if (!driveConfigured()) return NextResponse.json({ error: "ระบบยังไม่ได้เชื่อม Google Drive" }, { status: 400 });
    const f = await driveFolderAccess(v.drive_folder).catch(() => null);
    if (!f) return NextResponse.json({ error: "เปิดโฟลเดอร์นี้ไม่ได้ — เช็กลิงก์ หรือแชร์โฟลเดอร์ให้บัญชีระบบก่อน" }, { status: 400 });
    if (!f.canAddChildren) return NextResponse.json({ error: `ระบบใส่ไฟล์ในโฟลเดอร์ "${f.name}" ไม่ได้ — แชร์ให้บัญชีระบบเป็นผู้แก้ไข` }, { status: 400 });
    v.drive_folder_name = f.name;
  }

  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("erp_image_upload_rules")
    .upsert({ spot_key: spot, ...checked.values, updated_by: actor.name, updated_at: new Date().toISOString() }, { onConflict: "spot_key" })
    .select(SELECT).single();
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });

  const changes = auditDiff(pick(cur.rule), pick(checked.values));
  if (changes.length) await writeAudit(admin, {
    action: "image_upload_rule.update", entityType: "erp_image_upload_rules", entityId: null,
    actorId: actor.id, actorName: actor.name,
    metadata: { spot_key: spot, label: UPLOAD_SPOT_BY_KEY[spot].label, changes },
  });
  return NextResponse.json({ data: mergeRules([data as ImageUploadRuleRow]).find((r) => r.spot === spot), error: null });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ spot: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.manage"); if (denied) return denied;
  const { spot } = await params;
  if (!isUploadSpotKey(spot)) return NextResponse.json({ error: "ไม่พบจุดอัปรูปนี้" }, { status: 404 });
  const cur = await current(spot);
  if ("error" in cur) return NextResponse.json({ error: "โหลดค่าเดิมไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  if (cur.rule.is_default) return NextResponse.json({ data: cur.rule, error: null });

  const admin = supabaseAdmin();
  const { error } = await admin.from("erp_image_upload_rules").delete().eq("spot_key", spot);
  if (error) return NextResponse.json({ error: "กลับค่าเริ่มต้นไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  const def = mergeRules([]).find((r) => r.spot === spot)!;
  const actor = await requestActor(supabaseFromRequest(request));
  await writeAudit(admin, {
    action: "image_upload_rule.reset", entityType: "erp_image_upload_rules", entityId: null,
    actorId: actor.id, actorName: actor.name,
    metadata: { spot_key: spot, label: UPLOAD_SPOT_BY_KEY[spot].label, changes: auditDiff(pick(cur.rule), pick(def)) },
  });
  return NextResponse.json({ data: def, error: null });
}
