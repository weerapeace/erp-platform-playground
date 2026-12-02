/**
 * 🛋️ แอปจัดร้าน รอบ 4 — แก้ / ลบ / กู้คืน โมเดลในคลังของทีม
 * PATCH  /api/shop-planner/models/<id>   → แก้ช่อง (name · w/d/h · price · color · model_color · levels · model_ref) · { restore: true } = กู้จากถังขยะ
 * DELETE /api/shop-planner/models/<id>   → ย้ายลงถังขยะ (deleted_at) — ผังที่ใช้โมเดลนี้อยู่ไม่พัง (ชิ้นในผังเก็บ ref ไฟล์ของตัวเอง)
 * สิทธิ์ shop_planner.edit · audit ทุกครั้ง (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { cleanLibModel, SHOP_PLANNER_EDIT } from "@/lib/shop-planner";
import { bad, LIB_COLS, UUID } from "../../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ id: string }> };

async function load(ctx: Ctx) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return null;
  const { data } = await supabaseAdmin().from("shop_planner_models").select(LIB_COLS).eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบโมเดลนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const now = new Date().toISOString();
  if (body.restore === true) {
    const { data, error } = await admin.from("shop_planner_models").update({ deleted_at: null, updated_at: now, updated_by: actor.name }).eq("id", before.id as string).select(LIB_COLS).single();
    if (error) return bad(friendlyDbError(error.message), 500);
    await writeAuditFor(request, admin, { action: "restore", entityType: "shop_planner_models", entityId: before.id as string, metadata: { name: before.name } });
    return NextResponse.json({ data, error: null });
  }
  const c = cleanLibModel(body, true);
  if (!c.ok) return bad(c.error);
  if (!Object.keys(c.patch).length) return bad("ไม่มีอะไรเปลี่ยน");
  const { data, error } = await admin.from("shop_planner_models").update({ ...c.patch, updated_at: now, updated_by: actor.name }).eq("id", before.id as string).select(LIB_COLS).single();
  if (error) return bad(friendlyDbError(error.message), 500);
  await writeAuditFor(request, admin, { action: "update", entityType: "shop_planner_models", entityId: before.id as string, metadata: { name: data?.name ?? before.name, changes: auditDiff(before, c.patch) } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_EDIT); if (denied) return denied;
  const before = await load(ctx);
  if (!before) return bad("ไม่พบโมเดลนี้", 404);
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from("shop_planner_models").update({ deleted_at: now, updated_at: now }).eq("id", before.id as string);
  if (error) return bad(friendlyDbError(error.message), 500);
  await writeAuditFor(request, admin, { action: "archive", entityType: "shop_planner_models", entityId: before.id as string, metadata: { name: before.name } });
  return NextResponse.json({ id: before.id, error: null });
}
