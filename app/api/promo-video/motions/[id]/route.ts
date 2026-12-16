/**
 * /api/promo-video/motions/<id> — ท่าเคลื่อนไหวที่บันทึกเอง 1 ท่า
 *   PATCH { name?, name_en?, base?, params?, sort_order? } — tasks.edit · audit ค่าเดิม→ใหม่
 *   DELETE → ลงถังขยะ (ลบแบบเก็บไว้ก่อน · ฉากที่ใช้ท่านี้อยู่กลับไปใช้ "ป๊อปเด้ง") — tasks.edit
 *   POST { action: "restore" } กู้คืน — tasks.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { MOTIONS, MOTION_SELECT, cleanMotionPatch, isUuid } from "@/lib/promo-video/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function load(id: string): Promise<Record<string, unknown> | null> {
  if (!isUuid(id)) return null;
  const { data } = await supabaseAdmin().from(MOTIONS).select(MOTION_SELECT).eq("id", id).maybeSingle();
  return (data as Record<string, unknown> | null) ?? null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const before = await load((await ctx.params).id);
  if (!before) return bad("ไม่พบท่านี้", 404);
  if (before.deleted_at) return bad("ท่านี้อยู่ในถังขยะ — กู้คืนก่อนแก้", 409);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const { patch, error } = cleanMotionPatch(b);
  if (error) return bad(error);
  if (!Object.keys(patch).length) return NextResponse.json({ data: before, error: null });
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const { data, error: e } = await admin.from(MOTIONS).update({ ...patch, updated_at: new Date().toISOString(), updated_by: actor.id, updated_by_name: actor.name }).eq("id", before.id as string).select(MOTION_SELECT).single();
  if (e || !data) return bad("บันทึกไม่สำเร็จ", 500);
  const changes = auditDiff(before, patch);
  if (changes.length) await writeAuditFor(request, admin, { action: "update", entityType: MOTIONS, entityId: before.id as string, metadata: { name: before.name, changes } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const m = await load((await ctx.params).id);
  if (!m) return bad("ไม่พบท่านี้", 404);
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const { error } = await admin.from(MOTIONS).update({ deleted_at: new Date().toISOString(), deleted_by: actor.id, deleted_by_name: actor.name }).eq("id", m.id as string);
  if (error) return bad("ลบไม่สำเร็จ", 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: MOTIONS, entityId: m.id as string, metadata: { name: m.name, soft: true } });
  return NextResponse.json({ data: { id: m.id }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const m = await load((await ctx.params).id);
  if (!m) return bad("ไม่พบท่านี้", 404);
  if (b.action !== "restore") return bad("ไม่รู้จักคำสั่งนี้");
  const admin = supabaseAdmin();
  const { error } = await admin.from(MOTIONS).update({ deleted_at: null, deleted_by: null, deleted_by_name: null }).eq("id", m.id as string);
  if (error) return bad("กู้คืนไม่สำเร็จ", 500);
  await writeAuditFor(request, admin, { action: "restore", entityType: MOTIONS, entityId: m.id as string, metadata: { name: m.name } });
  return NextResponse.json({ data: { id: m.id }, error: null });
}
