/**
 * /api/promo-video/<id> — งานวิดีโอ 1 งาน
 *   GET    → งาน — tasks.view
 *   PATCH  { name?, template_key?, aspect?, items?, texts?, options?, note? } — tasks.edit (audit ค่าเดิม→ใหม่ เฉพาะชื่อ/เทมเพลต/ขนาด/สินค้า/โน้ต)
 *   DELETE → ย้ายลงถังขยะ (ลบแบบเก็บไว้ก่อน) — tasks.edit
 *   POST   { action: "restore" } กู้คืน · { action: "duplicate" } ทำสำเนา — tasks.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { AUDITED_FIELDS, PROJECTS, PROJECT_SELECT, cleanProjectPatch, sceneAuditShape, toProject } from "@/lib/promo-video/server";
import type { PromoProject } from "@/lib/promo-video/types";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const isUuid = (v: string) => /^[0-9a-f-]{36}$/i.test(v);

async function load(id: string): Promise<PromoProject | null> {
  if (!isUuid(id)) return null;
  const { data } = await supabaseAdmin().from(PROJECTS).select(PROJECT_SELECT).eq("id", id).maybeSingle();
  return data ? toProject(data as Record<string, unknown>) : null;
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const p = await load((await ctx.params).id);
  if (!p) return bad("ไม่พบงานวิดีโอนี้", 404);
  return NextResponse.json({ data: p, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const before = await load((await ctx.params).id);
  if (!before) return bad("ไม่พบงานวิดีโอนี้", 404);
  if (before.deleted_at) return bad("งานนี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const { patch, error } = cleanProjectPatch(b);
  if (error) return bad(error);
  if (!Object.keys(patch).length) return NextResponse.json({ data: before, error: null });
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const { data, error: e } = await admin.from(PROJECTS).update({ ...patch, updated_at: new Date().toISOString(), updated_by: actor.id, updated_by_name: actor.name })
    .eq("id", before.id).select(PROJECT_SELECT).single();
  if (e || !data) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  const audited = Object.fromEntries(Object.entries(patch).filter(([k]) => AUDITED_FIELDS.includes(k)));
  const changes = auditDiff(before as unknown as Record<string, unknown>, audited);
  if ("scenes" in patch && sceneAuditShape(before.scenes) !== sceneAuditShape(patch.scenes)) {
    changes.push(...auditDiff({ scenes: sceneAuditShape(before.scenes) || "-" }, { scenes: sceneAuditShape(patch.scenes) || "-" }));
  }
  if (changes.length) await writeAuditFor(request, admin, { action: "update", entityType: PROJECTS, entityId: before.id, metadata: { name: before.name, changes } });
  return NextResponse.json({ data: toProject(data as Record<string, unknown>), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const p = await load((await ctx.params).id);
  if (!p) return bad("ไม่พบงานวิดีโอนี้", 404);
  const actor = await requestActor(supabaseFromRequest(request));
  const admin = supabaseAdmin();
  const { error } = await admin.from(PROJECTS).update({ deleted_at: new Date().toISOString(), deleted_by: actor.id, deleted_by_name: actor.name }).eq("id", p.id);
  if (error) return bad("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: PROJECTS, entityId: p.id, metadata: { name: p.name, soft: true } });
  return NextResponse.json({ data: { id: p.id }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const p = await load((await ctx.params).id);
  if (!p) return bad("ไม่พบงานวิดีโอนี้", 404);
  const admin = supabaseAdmin();
  if (b.action === "restore") {
    const { error } = await admin.from(PROJECTS).update({ deleted_at: null, deleted_by: null, deleted_by_name: null }).eq("id", p.id);
    if (error) return bad("กู้คืนไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAuditFor(request, admin, { action: "restore", entityType: PROJECTS, entityId: p.id, metadata: { name: p.name } });
    return NextResponse.json({ data: { id: p.id }, error: null });
  }
  if (b.action === "duplicate") {
    const actor = await requestActor(supabaseFromRequest(request));
    const { data, error } = await admin.from(PROJECTS).insert({
      name: `${p.name} (สำเนา)`.slice(0, 120), template_key: p.template_key, aspect: p.aspect, items: p.items, texts: p.texts, options: p.options, scenes: p.scenes, note: p.note, album_id: p.album_id, caption: p.caption,
      created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name,
    }).select(PROJECT_SELECT).single();
    if (error || !data) return bad("ทำสำเนาไม่สำเร็จ กรุณาลองใหม่", 500);
    const row = toProject(data as Record<string, unknown>);
    await writeAuditFor(request, admin, { action: "create", entityType: PROJECTS, entityId: row.id, metadata: { name: row.name, copied_from: p.id } });
    return NextResponse.json({ data: row, error: null });
  }
  return bad("ไม่รู้จักคำสั่งนี้");
}
