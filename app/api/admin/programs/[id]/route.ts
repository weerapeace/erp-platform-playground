/**
 * /api/admin/programs/[id] — แก้ / ซ่อน / ลบ (ย้ายถังขยะ) / กู้คืน โปรแกรม · สิทธิ์ admin.users · audit ทุกครั้ง (changes: auditDiff)
 *   PATCH body = ช่องที่แก้ (lib/programs PROGRAM_EDIT_FIELDS) · { restore: true } = กู้จากถังขยะ
 *   DELETE = ลบแบบเก็บไว้ก่อน (deleted_at) — ประวัติการส่งยังอยู่ · กู้คืนได้ (ปุ่มย้อนกลับ / แท็บถังขยะ)
 */
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { cleanProgramPatch } from "@/lib/programs";
import { PROGRAM_COLS, loadProgram } from "@/lib/programs-server";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };
const err = (msg: string, status: number) => NextResponse.json({ data: null, error: msg }, { status, headers: noStore });
type Ctx = { params: Promise<{ id: string }> };

async function actor(request: Request) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  return { id: user?.id ?? null, name: user?.email ?? null };
}

export async function PATCH(request: Request, ctx: Ctx) {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const { id } = await ctx.params;
  const admin = supabaseAdmin();
  const before = await loadProgram(admin, id).catch(() => null);
  if (!before) return err("ไม่พบโปรแกรมนี้", 404);
  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const who = await actor(request);

  if (body.restore === true) {
    const { data, error } = await admin.from("erp_programs").update({ deleted_at: null, updated_at: new Date().toISOString() }).eq("id", id).select(PROGRAM_COLS).single();
    if (error) return err("กู้คืนไม่สำเร็จ", 500);
    await writeAudit(admin, { action: "restore", entityType: "erp_programs", entityId: id, actorId: who.id, actorName: who.name, metadata: { name: before.name } });
    return NextResponse.json({ data, error: null }, { headers: noStore });
  }

  const { patch, error } = cleanProgramPatch(body);
  if (error) return err(error.split("|")[0], 400);
  const merged = { ...before, ...patch };
  if (merged.kind === "download" && !merged.url) return err("โปรแกรมดาวน์โหลดต้องมีลิงก์ไฟล์", 400);
  if (merged.kind === "nas" && !merged.nas_path) return err("โปรแกรมบน NAS ต้องมีที่อยู่โฟลเดอร์", 400);
  const changes = auditDiff(before as unknown as Record<string, unknown>, patch as Record<string, unknown>);
  if (!changes.length) return NextResponse.json({ data: before, error: null }, { headers: noStore });
  const { data, error: e } = await admin.from("erp_programs").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select(PROGRAM_COLS).single();
  if (e) return err("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  await writeAudit(admin, { action: "update", entityType: "erp_programs", entityId: id, actorId: who.id, actorName: who.name, metadata: { name: before.name, changes } });
  return NextResponse.json({ data, error: null }, { headers: noStore });
}

export async function DELETE(request: Request, ctx: Ctx) {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const { id } = await ctx.params;
  const admin = supabaseAdmin();
  const before = await loadProgram(admin, id).catch(() => null);
  if (!before) return err("ไม่พบโปรแกรมนี้", 404);
  const { error } = await admin.from("erp_programs").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) return err("ลบไม่สำเร็จ", 500);
  const who = await actor(request);
  await writeAudit(admin, { action: "delete", entityType: "erp_programs", entityId: id, actorId: who.id, actorName: who.name, metadata: { name: before.name, soft: true } });
  return NextResponse.json({ data: { id }, error: null }, { headers: noStore });
}
