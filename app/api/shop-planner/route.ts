/**
 * 🛋️ แอปจัดร้าน — รายการผัง / สร้างผังใหม่
 * GET  /api/shop-planner            → { data: ผังที่ใช้งาน (ไม่มี data ผังเต็ม — มีแค่สรุป) }
 * GET  /api/shop-planner?trash=1    → ผังในถังขยะ
 * POST /api/shop-planner            → { name, branch?, note?, data?, copy_of? } สร้างผัง (copy_of = ทำสำเนาจากผังเดิม) · บันทึกเป็นเวอร์ชัน 1
 * สิทธิ์ view: shop_planner.view · เขียน: shop_planner.edit · audit ทุกการเขียน · กติกา lib/shop-planner
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { cleanPlanData, cleanPlanMeta, defaultPlanData, SHOP_PLANNER_EDIT, SHOP_PLANNER_VIEW, type PlanData } from "@/lib/shop-planner";
import { bad, planListRow, UUID } from "./_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_VIEW); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const { data, error } = await supabaseAdmin().from("shop_plans")
    .select("id, name, branch, note, data, version, created_by, updated_by, is_active, created_at, updated_at, deleted_at")
    .eq("is_active", !trash).order("updated_at", { ascending: false }).limit(500);
  if (error) return bad(friendlyDbError(error.message), 500);
  return NextResponse.json({ data: (data ?? []).map(planListRow), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const meta = cleanPlanMeta(body, false);
  if (!meta.ok) return bad(meta.error);
  const admin = supabaseAdmin();

  let planData: PlanData = defaultPlanData();
  let copyFrom: string | null = null;
  if (typeof body.copy_of === "string" && UUID.test(body.copy_of)) {
    const { data: src } = await admin.from("shop_plans").select("id, name, data").eq("id", body.copy_of).maybeSingle();
    if (!src) return bad("ไม่พบผังต้นฉบับ", 404);
    const c = cleanPlanData(src.data);
    if (c.ok) planData = c.data;
    copyFrom = src.name as string;
  } else if (body.data !== undefined) {
    const c = cleanPlanData(body.data);
    if (!c.ok) return bad(c.error);
    planData = c.data;
  }

  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from("shop_plans").insert({
    ...meta.patch, data: planData, version: 1, created_by: actor.name, updated_by: actor.name,
  }).select("*").single();
  if (error) return bad(friendlyDbError(error.message));
  await admin.from("shop_plan_versions").insert({
    plan_id: data.id, version: 1, label: copyFrom ? `สำเนาจาก ${copyFrom}` : "สร้างผัง", data: planData, item_count: planData.items.length, created_by: actor.name,
  });
  await writeAuditFor(request, admin, {
    action: "create", entityType: "shop_plans", entityId: data.id,
    metadata: { name: data.name, ...(copyFrom ? { copy_of: copyFrom } : {}) },
  });
  return NextResponse.json({ data: planListRow(data), error: null });
}
