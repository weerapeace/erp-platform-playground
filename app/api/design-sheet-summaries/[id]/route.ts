/**
 * 📋 สรุปงาน — เปิด / แก้ไข / ลบ
 * GET    /api/design-sheet-summaries/:id → { data: SavedSummary }       สิทธิ์ products.view
 * PATCH  /api/design-sheet-summaries/:id body: SummaryDoc (ทั้งชุด)    สิทธิ์ products.edit · audit "update" (ก่อน/หลัง)
 * DELETE /api/design-sheet-summaries/:id → ลบแบบเก็บประวัติ (is_active=false) · สิทธิ์ products.edit · audit "delete"
 * POST   /api/design-sheet-summaries/:id  body {action:"restore"}   → กู้จากถังขยะ · audit "restore"
 *                                         body {action:"duplicate"} → ทำสำเนา (ชื่อ "สำเนา — …") คืน { data: SavedSummary } · audit "create"
 *   สิทธิ์ products.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { normalizeSummaryDoc, type SavedSummary } from "@/lib/design-sheet-summary";
import { toSavedSummary } from "../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const brief = (s: SavedSummary) => ({ title: s.title, audience: s.audience, columns: s.columns, items: s.items.length, sheet_ids: s.items.map((i) => i.sheet_id), note: s.note });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const { id } = await params;
  const { data } = await supabaseAdmin().from("design_sheet_summaries").select("*").eq("id", id).eq("is_active", true).maybeSingle();
  if (!data) return NextResponse.json({ data: null, error: "ไม่พบสรุปนี้ (อาจถูกลบไปแล้ว)" }, { status: 404 });
  return NextResponse.json({ data: toSavedSummary(data as Record<string, unknown>), error: null });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  const parsed = normalizeSummaryDoc(await request.json().catch(() => null));
  if ("error" in parsed) return NextResponse.json({ data: null, error: parsed.error }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: before } = await admin.from("design_sheet_summaries").select("*").eq("id", id).eq("is_active", true).maybeSingle();
  if (!before) return NextResponse.json({ data: null, error: "ไม่พบสรุปนี้ (อาจถูกลบไปแล้ว)" }, { status: 404 });
  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from("design_sheet_summaries")
    .update({ ...parsed.value, updated_by: actor.id, updated_at: new Date().toISOString() })
    .eq("id", id).select("*").single();
  if (error || !data) return NextResponse.json({ data: null, error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  const saved = toSavedSummary(data as Record<string, unknown>);
  await writeAudit(admin, {
    action: "update", entityType: "design_sheet_summary", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { title: saved.title, before: brief(toSavedSummary(before as Record<string, unknown>)), after: brief(saved) },
  });
  return NextResponse.json({ data: saved, error: null });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: string };
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  if (body.action === "restore") {
    const { data, error } = await admin.from("design_sheet_summaries")
      .update({ is_active: true, updated_by: actor.id, updated_at: new Date().toISOString() })
      .eq("id", id).eq("is_active", false).select("id, title").maybeSingle();
    if (error) return NextResponse.json({ ok: false, error: "กู้คืนไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
    if (!data) return NextResponse.json({ ok: false, error: "ไม่พบสรุปนี้ในถังขยะ" }, { status: 404 });
    await writeAudit(admin, { action: "restore", entityType: "design_sheet_summary", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { title: (data as { title: string }).title } });
    return NextResponse.json({ ok: true, error: null });
  }
  if (body.action === "duplicate") {
    const { data: src } = await admin.from("design_sheet_summaries").select("*").eq("id", id).eq("is_active", true).maybeSingle();
    if (!src) return NextResponse.json({ data: null, error: "ไม่พบสรุปนี้ (อาจถูกลบไปแล้ว)" }, { status: 404 });
    const s = toSavedSummary(src as Record<string, unknown>);
    const parsed = normalizeSummaryDoc({ title: `สำเนา — ${s.title}`.slice(0, 120), audience: s.audience, columns: s.columns, items: s.items, note: s.note });
    if ("error" in parsed) return NextResponse.json({ data: null, error: parsed.error }, { status: 400 });
    const { data, error } = await admin.from("design_sheet_summaries")
      .insert({ ...parsed.value, created_by: actor.id, created_by_name: actor.name, updated_by: actor.id }).select("*").single();
    if (error || !data) return NextResponse.json({ data: null, error: "ทำสำเนาไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
    const saved = toSavedSummary(data as Record<string, unknown>);
    await writeAudit(admin, { action: "create", entityType: "design_sheet_summary", entityId: saved.id, actorId: actor.id, actorName: actor.name, metadata: { ...brief(saved), duplicated_from: id } });
    return NextResponse.json({ data: saved, error: null });
  }
  return NextResponse.json({ ok: false, error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from("design_sheet_summaries")
    .update({ is_active: false, updated_by: actor.id, updated_at: new Date().toISOString() })
    .eq("id", id).eq("is_active", true).select("id, title").maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: "ลบไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, error: "ไม่พบสรุปนี้ (อาจถูกลบไปแล้ว)" }, { status: 404 });
  await writeAudit(admin, { action: "delete", entityType: "design_sheet_summary", entityId: id, actorId: actor.id, actorName: actor.name, metadata: { title: (data as { title: string }).title } });
  return NextResponse.json({ ok: true, error: null });
}
