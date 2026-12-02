/**
 * 🛋️ แอปจัดร้าน รอบ 4 — คลัง "โมเดลที่อัปเอง" (ใช้ร่วมกันทั้งทีม)
 * GET  /api/shop-planner/models          → โมเดลที่ใช้งาน · ?trash=1 = ในถังขยะ
 * POST /api/shop-planner/models          → { name, model_ref, model_name?, w, d, h, price, color?, model_color?, levels? }
 * สิทธิ์ view: shop_planner.view · เขียน: shop_planner.edit · audit ทุกการเขียน · กติกา lib/shop-planner cleanLibModel
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { requestActor } from "@/lib/request-actor";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { cleanLibModel, SHOP_PLANNER_EDIT, SHOP_PLANNER_VIEW } from "@/lib/shop-planner";
import { bad, LIB_COLS } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;



export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_VIEW); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  let q = supabaseAdmin().from("shop_planner_models").select(LIB_COLS).order("updated_at", { ascending: false }).limit(300);
  q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q;
  if (error) return bad(friendlyDbError(error.message), 500);
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, SHOP_PLANNER_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const c = cleanLibModel(body, false);
  if (!c.ok) return bad(c.error);
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const { data, error } = await admin.from("shop_planner_models").insert({ ...c.patch, created_by: actor.name, updated_by: actor.name }).select(LIB_COLS).single();
  if (error || !data) return bad(friendlyDbError(error?.message ?? "บันทึกไม่ได้"), 500);
  await writeAuditFor(request, admin, { action: "create", entityType: "shop_planner_models", entityId: data.id as string, metadata: { name: data.name } });
  return NextResponse.json({ data, error: null });
}
