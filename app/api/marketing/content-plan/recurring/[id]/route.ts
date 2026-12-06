/**
 * งานประจำเดือน — รายตัว
 * PATCH  { ...ช่องที่แก้ } หรือ { restore: true } (กู้จากถังขยะ)
 * DELETE → ลบแบบเก็บไว้ (deleted_at) — รอบที่สร้างงานไปแล้ว งานยังอยู่ครบ · กู้คืนได้ด้วย PATCH restore
 * สิทธิ์ tasks.edit · audit ใช้ auditDiff
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { cleanPlanRule } from "@/lib/content-plan-recurring-rules";
import { PLAN_RULE_COLS } from "@/lib/content-plan-recurring-server";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: before } = await admin.from("content_plan_recurring").select(`${PLAN_RULE_COLS}, deleted_at`).eq("id", id).maybeSingle();
  if (!before) return NextResponse.json({ error: "ไม่พบงานประจำนี้" }, { status: 404 });
  let row: Record<string, unknown>;
  if (body.restore === true) row = { deleted_at: null };
  else {
    // แก้ day_of_month ของกฎ monthly ต้องรู้ rule_kind เดิม
    const c = cleanPlanRule({ rule_kind: (before as { rule_kind: string }).rule_kind, ...body }, true);
    if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
    row = c.row;
    if (body.rule_kind === undefined) delete row.rule_kind;
  }
  const { data, error } = await admin.from("content_plan_recurring").update({ ...row, updated_at: new Date().toISOString() }).eq("id", id).select(PLAN_RULE_COLS).single();
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่" }, { status: 400 });
  await writeAudit(admin, { action: body.restore === true ? "restore" : "update", entityType: "content_plan_recurring", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { name: (before as { name: string }).name, changes: auditDiff(before as Record<string, unknown>, row) } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { data, error } = await admin.from("content_plan_recurring").update({ deleted_at: now, updated_at: now }).eq("id", id).select("name").maybeSingle();
  if (error || !data) return NextResponse.json({ error: "ลบไม่สำเร็จ" }, { status: 400 });
  await writeAudit(admin, { action: "delete", entityType: "content_plan_recurring", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { name: (data as { name: string }).name, soft: true, changes: { deleted_at: { old: null, new: now } } } });
  return NextResponse.json({ error: null });
}
