/**
 * /api/vector-files/cut-profiles — โปรไฟล์เครื่องตัด/เลเซอร์ (หน้า /admin/cut-machines · เลือกตอนส่งออกไฟล์เครื่องตัด)
 *   GET  [?trash=1]                             → รายการ (vector.view · ถังขยะ = vector.manage)
 *   POST { name, note?, profile, is_default? }  → สร้าง (vector.manage)
 *   POST { action:"restore", id }               → กู้จากถังขยะ (vector.manage)
 *   PATCH { id, name?, note?, profile?, is_default?, sort? } → แก้ (vector.manage)
 *   DELETE ?id=                                 → ย้ายไปถังขยะ (vector.manage)
 *   ทุกการเปลี่ยน audit (changes: auditDiff) · ตั้งค่าเริ่มได้ทีละตัว
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAudit } from "@/lib/audit";
import { isUuid } from "@/lib/vector-editor/server";
import { cleanCutProfile } from "@/lib/vector-editor/cut-export";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const T = "erp_cut_machine_profiles";
const SELECT = "id, name, note, profile, is_default, sort, created_at, created_by_name, updated_at, updated_by_name, deleted_at, deleted_by_name";
const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const cleanName = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
const cleanNote = (v: unknown) => (v == null ? null : String(v).trim().slice(0, 1000) || null);
/** เก็บเฉพาะชั้น/ลำดับ (ชื่อโปรไฟล์อยู่ที่คอลัมน์ name) */
const cleanProfileJson = (v: unknown) => { const p = cleanCutProfile(v); return { layers: p.layers, order: p.order }; };

async function clearDefault(admin: ReturnType<typeof supabaseAdmin>, exceptId: string | null) {
  let q = admin.from(T).update({ is_default: false }).eq("is_default", true);
  if (exceptId) q = q.neq("id", exceptId);
  await q;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const trash = request.nextUrl.searchParams.get("trash") === "1";
  const denied = await guardApi(request, trash ? "vector.manage" : "vector.view"); if (denied) return denied;
  let q = supabaseAdmin().from(T).select(SELECT);
  q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q.order("sort").order("created_at");
  if (error) return err("โหลดโปรไฟล์ไม่สำเร็จ", 500);
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.manage"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return err("invalid JSON"); }
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));

  if (b.action === "restore") {
    if (!isUuid(b.id)) return err("ไม่พบโปรไฟล์", 404);
    const { data, error } = await admin.from(T).update({ deleted_at: null, deleted_by_name: null, is_default: false, updated_at: new Date().toISOString(), updated_by: actor.id, updated_by_name: actor.name })
      .eq("id", b.id).not("deleted_at", "is", null).select(SELECT).maybeSingle();
    if (error) return err("กู้คืนไม่สำเร็จ", 500);
    if (!data) return err("ไม่พบโปรไฟล์ในถังขยะ", 404);
    await writeAudit(admin, { action: "restore", entityType: T, entityId: b.id as string, actorId: actor.id, actorName: actor.name, metadata: { name: (data as { name: string }).name, changes: [{ field: "deleted_at", old: "(ถังขยะ)", new: null }] } });
    return NextResponse.json({ data, error: null });
  }

  const name = cleanName(b.name);
  if (!name) return err("ตั้งชื่อเครื่องก่อนบันทึก");
  const isDefault = b.is_default === true;
  if (isDefault) await clearDefault(admin, null);
  const row = { name, note: cleanNote(b.note), profile: cleanProfileJson(b.profile), is_default: isDefault, sort: Number.isFinite(Number(b.sort)) ? Math.trunc(Number(b.sort)) : 0,
    created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name };
  const { data, error } = await admin.from(T).insert(row).select(SELECT).single();
  if (error || !data) return err("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, { action: "create", entityType: T, entityId: (data as { id: string }).id, actorId: actor.id, actorName: actor.name, metadata: { name } });
  return NextResponse.json({ data, error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.manage"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return err("invalid JSON"); }
  if (!isUuid(b.id)) return err("ไม่พบโปรไฟล์", 404);
  const admin = supabaseAdmin();
  const { data: before } = await admin.from(T).select(SELECT).eq("id", b.id).maybeSingle();
  if (!before) return err("ไม่พบโปรไฟล์", 404);
  if ((before as { deleted_at: string | null }).deleted_at) return err("โปรไฟล์นี้อยู่ในถังขยะ — กู้คืนก่อนจึงแก้ได้");
  const patch: Record<string, unknown> = {};
  if ("name" in b) { const n = cleanName(b.name); if (!n) return err("ตั้งชื่อเครื่องก่อนบันทึก"); patch.name = n; }
  if ("note" in b) patch.note = cleanNote(b.note);
  if ("profile" in b) patch.profile = cleanProfileJson(b.profile);
  if ("sort" in b && Number.isFinite(Number(b.sort))) patch.sort = Math.trunc(Number(b.sort));
  if ("is_default" in b) patch.is_default = b.is_default === true;
  const changes = auditDiff(before as Record<string, unknown>, patch);
  if (!changes.length) return NextResponse.json({ data: before, error: null });
  if (patch.is_default === true) await clearDefault(admin, b.id as string);
  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from(T).update({ ...patch, updated_at: new Date().toISOString(), updated_by: actor.id, updated_by_name: actor.name }).eq("id", b.id).select(SELECT).single();
  if (error || !data) return err("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, { action: "update", entityType: T, entityId: b.id as string, actorId: actor.id, actorName: actor.name, metadata: { name: (data as { name: string }).name, changes } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.manage"); if (denied) return denied;
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return err("ไม่พบโปรไฟล์", 404);
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();
  const { data, error } = await admin.from(T).update({ deleted_at: now, deleted_by_name: actor.name, is_default: false }).eq("id", id).is("deleted_at", null).select("id, name").maybeSingle();
  if (error) return err("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
  if (!data) return err("ไม่พบโปรไฟล์ หรืออยู่ในถังขยะแล้ว", 404);
  await writeAudit(admin, { action: "delete", entityType: T, entityId: id, actorId: actor.id, actorName: actor.name, metadata: { name: (data as { name: string }).name, changes: [{ field: "deleted_at", old: null, new: now }] } });
  return NextResponse.json({ data: { id, deleted_at: now }, error: null });
}
