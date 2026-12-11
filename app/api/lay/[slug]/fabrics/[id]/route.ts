/**
 * ✂️ โหมดลูกค้า — ผ้า 1 ผืนของลูกค้า
 * GET → ผ้าเต็ม (มุม/จุดตรวจ) · PATCH → แก้ (is_active=true = กู้คืน) · DELETE → เข้าถังขยะ (กู้คืนได้)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { customerActor, type LinkRow } from "@/lib/fabric-lay-customer-server";
import { FABRICS, UUID, knownDbError } from "@/app/api/fabric-lay/_shared";
import { layBad, needLogin, requireLink } from "../../_ctx";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ slug: string; id: string }> };

async function own(link: LinkRow, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await supabaseAdmin().from(FABRICS.table).select("*").eq("id", id).eq("customer_link_id", link.id).maybeSingle();
  return data as Record<string, unknown> | null;
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { slug, id } = await ctx.params;
  const link = await requireLink(request, slug); if (!link) return needLogin();
  const row = await own(link, id);
  if (row) return NextResponse.json({ data: row, error: null });
  // ผ้าของร้านที่แชร์ให้ (ดูอย่างเดียว)
  if (UUID.test(id) && link.fabric_ids?.includes(id)) {
    const { data } = await supabaseAdmin().from(FABRICS.table).select("*").eq("id", id).eq("is_active", true).maybeSingle();
    if (data) return NextResponse.json({ data: { ...data, note: null, shared: true }, error: null });
  }
  return layBad("ไม่พบผ้านี้", 404);
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { slug, id } = await ctx.params;
  const link = await requireLink(request, slug); if (!link) return needLogin();
  const before = await own(link, id); if (!before) return layBad("ไม่พบผ้านี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return layBad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const restore = body.is_active === true;
  const rest = { ...body }; delete rest.is_active;
  const v = Object.keys(rest).length ? FABRICS.clean(rest, true, before) : { ok: true as const, patch: {} };
  if (!v.ok) return layBad(v.error);
  for (const k of ["photo_key", "image_key"]) { const key = v.patch[k]; if (typeof key === "string" && key !== before[k] && !key.startsWith(`fabric-lay/customer/${link.id}/`)) return layBad("รูปไม่ถูกต้อง"); }
  const patch: Record<string, unknown> = { ...v.patch, updated_at: new Date().toISOString() };
  if (restore) { patch.is_active = true; patch.deleted_at = null; }
  const admin = supabaseAdmin();
  const { data, error } = await admin.from(FABRICS.table).update(patch).eq("id", id).select("*").single();
  if (error) return layBad(knownDbError(error.message) ?? friendlyDbError(error.message));
  await writeAudit(admin, { action: restore ? "restore" : "update", entityType: FABRICS.entity, entityId: id, ...customerActor(link), metadata: { code: before.code, customer_link: link.id, changes: auditDiff(before, data as Record<string, unknown>, { secret: FABRICS.opaque }) } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { slug, id } = await ctx.params;
  const link = await requireLink(request, slug); if (!link) return needLogin();
  const before = await own(link, id); if (!before) return layBad("ไม่พบผ้านี้", 404);
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from(FABRICS.table).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", id);
  if (error) return layBad("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, { action: "delete", entityType: FABRICS.entity, entityId: id, ...customerActor(link), metadata: { code: before.code, name: before.name, customer_link: link.id } });
  return NextResponse.json({ data: { id }, error: null });
}
