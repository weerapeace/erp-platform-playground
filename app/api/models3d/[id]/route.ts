/**
 * คลังโมเดล 3D กลาง — แก้ / ลบ (ถังขยะ) / กู้คืน โมเดลเดียว
 * PATCH  /api/models3d/:id  → { name?, name_en?, category?, w?, d?, h?, thumb_ref?, wind?, price? } · { restore: true } = กู้จากถังขยะ
 * DELETE /api/models3d/:id  → ย้ายลงถังขยะ · โมเดลที่ยังใช้อยู่ = ไม่ให้ลบ (409 + บอกว่าใช้ที่ไหน)
 * แก้ของตัวเอง = models3d.upload · ของคนอื่น/ลบ/กู้ = models3d.manage (หรือคนอัปเอง) · audit changes: auditDiff
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { cleanModel3d, M3D_COLS, M3D_MANAGE, M3D_TABLE, M3D_UPLOAD } from "@/lib/models3d";
import { bad, priceAccess, stripPrice, usesOf, UUID } from "../_shared";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function load(request: NextRequest, id: string) {
  const admin = supabaseAdmin();
  const { data } = await admin.from(M3D_TABLE).select(M3D_COLS).eq("id", id).maybeSingle();
  const row = data as unknown as Record<string, unknown> | null;
  const [manage, actor] = await Promise.all([apiCan(request, M3D_MANAGE), requestActor(supabaseFromRequest(request))]);
  const own = !!row && !!actor.name && row.created_by === actor.name;
  return { admin, row, can: manage || own, actor };
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, M3D_UPLOAD); if (denied) return denied;
  const { id } = await ctx.params; if (!UUID.test(id)) return bad("ไม่พบโมเดล", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const { admin, row, can, actor } = await load(request, id);
  if (!row) return bad("ไม่พบโมเดล", 404);
  // เติมรูปตัวอย่างที่ยังไม่มี (วาดอัตโนมัติจากการ์ด · 2026-12-11) = ใครมีสิทธิ์อัปก็เติมได้ · เปลี่ยนรูปที่มีอยู่แล้ว = กติกาเดิม
  const fillThumb = Object.keys(body).length === 1 && typeof body.thumb_ref === "string" && !!body.thumb_ref && !row.thumb_ref;
  if (!can && !fillThumb) return bad("แก้ได้เฉพาะโมเดลที่คุณอัปเอง (หรือต้องมีสิทธิ์จัดการคลังโมเดล)", 403);
  const price = await priceAccess(request);
  if (body.restore === true) {
    const { data, error } = await admin.from(M3D_TABLE).update({ deleted_at: null, updated_by: actor.name, updated_at: new Date().toISOString() }).eq("id", id).select(M3D_COLS).single();
    if (error || !data) return bad("กู้คืนไม่ได้ ลองใหม่อีกครั้ง", 500);
    await writeAuditFor(request, admin, { action: "restore", entityType: M3D_TABLE, entityId: id, metadata: { name: row.name } });
    return NextResponse.json({ data: stripPrice(data as unknown as Record<string, unknown>, price.view), error: null });
  }
  const c = cleanModel3d(body, true, price.edit);
  if (!c.ok) return bad(c.error);
  delete c.patch.model_ref;   // เปลี่ยนไฟล์ = อัปเป็นโมเดลใหม่ (แผนร้าน/คลัง 3D อ้างไฟล์เดิมอยู่)
  const changes = auditDiff(row, c.patch);
  if (!changes.length) return NextResponse.json({ data: stripPrice(row, price.view), error: null });
  const { data, error } = await admin.from(M3D_TABLE).update({ ...c.patch, updated_by: actor.name, updated_at: new Date().toISOString() }).eq("id", id).select(M3D_COLS).single();
  if (error || !data) return bad("บันทึกไม่ได้ ลองใหม่อีกครั้ง", 500);
  await writeAuditFor(request, admin, { action: "update", entityType: M3D_TABLE, entityId: id, metadata: { name: (data as { name?: string }).name, changes } });
  return NextResponse.json({ data: stripPrice(data as unknown as Record<string, unknown>, price.view), error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, M3D_UPLOAD); if (denied) return denied;
  const { id } = await ctx.params; if (!UUID.test(id)) return bad("ไม่พบโมเดล", 404);
  const { admin, row, can, actor } = await load(request, id);
  if (!row || row.deleted_at) return bad("ไม่พบโมเดล", 404);
  if (!can) return bad("ลบได้เฉพาะโมเดลที่คุณอัปเอง (หรือต้องมีสิทธิ์จัดการคลังโมเดล)", 403);
  const uses = (await usesOf(admin, [String(row.model_ref)])).get(String(row.model_ref)) ?? [];
  if (uses.length) return NextResponse.json({ data: { uses }, error: `ยังใช้อยู่ ${uses.length} ที่ (${uses.slice(0, 3).map((u) => u.label).join(", ")}${uses.length > 3 ? " …" : ""}) — เอาออกจากที่ใช้ก่อนแล้วค่อยลบ` }, { status: 409 });
  const { error } = await admin.from(M3D_TABLE).update({ deleted_at: new Date().toISOString(), updated_by: actor.name }).eq("id", id);
  if (error) return bad("ลบไม่ได้ ลองใหม่อีกครั้ง", 500);
  await writeAuditFor(request, admin, { action: "delete", entityType: M3D_TABLE, entityId: id, metadata: { name: row.name } });
  return NextResponse.json({ data: { ok: true }, error: null });
}
