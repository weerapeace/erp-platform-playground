/**
 * /api/puppet/<id> — ตัวละคร 1 ตัว
 *   GET    → งานเต็ม — tasks.view
 *   PATCH  { rev, name, doc, images, thumb } · rev ไม่ตรง = มีคนบันทึกไปก่อน → 409 — tasks.edit
 *   DELETE → ลงถังขยะ · POST { action: "restore" | "duplicate" } — tasks.edit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { cleanPub } from "@/lib/puppet2d/clean";
import { PUPPETS, PUPPET_FULL, cleanPuppet, isUuid, puppetAudit, type PuppetBody } from "@/lib/puppet2d/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };
type Row = PuppetBody & { id: string; rev: number; deleted_at: string | null; updated_by_name: string | null };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

/** null = ไม่พบ · โยน error ถ้าฐานข้อมูลมีปัญหา (ไม่บอกผิดว่าไม่พบ) */
async function load(id: string): Promise<Row | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await supabaseAdmin().from(PUPPETS).select(PUPPET_FULL).eq("id", id).maybeSingle();
  if (error) throw new Error("db");
  return data as unknown as Row | null;
}
async function open(request: NextRequest, ctx: Ctx, perm: string): Promise<Row | NextResponse> {
  const denied = await guardApi(request, perm); if (denied) return denied;
  try { return (await load((await ctx.params).id)) ?? bad("ไม่พบตัวละครนี้", 404); } catch { return bad("โหลดตัวละครไม่สำเร็จ กรุณาลองใหม่", 500); }
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const p = await open(request, ctx, "tasks.view"); if (p instanceof NextResponse) return p;
  if (p.deleted_at) return bad("ตัวละครนี้อยู่ในถังขยะ กู้คืนก่อนเปิด", 409);
  return NextResponse.json({ data: p, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const p = await open(request, ctx, "tasks.edit"); if (p instanceof NextResponse) return p;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const { row, error } = cleanPuppet(b); if (!row) return bad(error!);
  row.doc.pub = cleanPub(p.doc?.pub);   // ชุดบนเว็บร้านคงเดิม (เขียนที่ /publish เท่านั้น)
  const actor = await requestActor(supabaseFromRequest(request)), admin = supabaseAdmin(), rev = Number(b.rev) || 0;
  const { data, error: e } = await admin.from(PUPPETS).update({ ...row, rev: rev + 1, updated_at: new Date().toISOString(), updated_by: actor.id, updated_by_name: actor.name })
    .eq("id", p.id).eq("rev", rev).is("deleted_at", null).select("id, rev").maybeSingle();
  if (e) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  if (!data) return bad(p.deleted_at ? "ตัวละครนี้ถูกย้ายลงถังขยะไปแล้ว" : `${p.updated_by_name || "คนอื่น"} บันทึกงานนี้ไปก่อนแล้ว`, 409);
  const changes = auditDiff(puppetAudit(p), puppetAudit(row));
  await writeAuditFor(request, admin, { action: "update", entityType: PUPPETS, entityId: p.id, metadata: { name: row.name, changes } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const p = await open(request, ctx, "tasks.edit"); if (p instanceof NextResponse) return p;
  const actor = await requestActor(supabaseFromRequest(request)), admin = supabaseAdmin();
  const { error } = await admin.from(PUPPETS).update({ deleted_at: new Date().toISOString(), deleted_by: actor.id, deleted_by_name: actor.name }).eq("id", p.id);
  if (error) return bad("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: PUPPETS, entityId: p.id, metadata: { name: p.name, soft: true } });
  return NextResponse.json({ data: { id: p.id }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const p = await open(request, ctx, "tasks.edit"); if (p instanceof NextResponse) return p;
  const b = (await request.json().catch(() => ({}))) as { action?: string }, admin = supabaseAdmin();
  if (b?.action === "restore") {
    const { error } = await admin.from(PUPPETS).update({ deleted_at: null, deleted_by: null, deleted_by_name: null }).eq("id", p.id);
    if (error) return bad("กู้คืนไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAuditFor(request, admin, { action: "restore", entityType: PUPPETS, entityId: p.id, metadata: { name: p.name } });
    return NextResponse.json({ data: { id: p.id }, error: null });
  }
  if (b?.action === "duplicate") {   // ใช้ไฟล์รูปชุดเดียวกัน (ไฟล์ไม่เคยถูกแก้/ลบ)
    const actor = await requestActor(supabaseFromRequest(request)), name = `${p.name} (สำเนา)`.slice(0, 120);
    const { data, error } = await admin.from(PUPPETS).insert({ name, doc: { ...p.doc, pub: null }, images: p.images, thumb: p.thumb, created_by: actor.id, created_by_name: actor.name, updated_by: actor.id, updated_by_name: actor.name }).select("id, rev").single();
    if (error || !data) return bad("ทำสำเนาไม่สำเร็จ กรุณาลองใหม่", 500);
    await writeAuditFor(request, admin, { action: "create", entityType: PUPPETS, entityId: data.id, metadata: { name, copied_from: p.id } });
    return NextResponse.json({ data, error: null });
  }
  return bad("ไม่รู้จักคำสั่งนี้");
}
