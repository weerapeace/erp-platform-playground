/**
 * ✂️ โหมดลูกค้า — ผ้าของลูกค้า (เห็น/แก้ได้แค่ของลิงก์ตัวเอง)
 * GET  ?trash=1 → { data: rows[] } (+ ผ้าของร้านที่แชร์ให้ลิงก์นี้ shared: true · ใช้วางแผนได้ แก้/ลบไม่ได้)      POST → เพิ่มผ้า (ตรวจค่าเหมือนฝั่งพนักงาน FABRICS.clean)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { customerActor } from "@/lib/fabric-lay-customer-server";
import { MAX_CUSTOMER_FABRICS, customerPrefix } from "@/lib/fabric-lay-customer";
import { FABRICS, auditSummary, knownDbError } from "@/app/api/fabric-lay/_shared";
import { layBad, needLogin, requireLink, type LayCtx } from "../_ctx";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const link = await requireLink(request, (await ctx.params).slug); if (!link) return needLogin();
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const admin = supabaseAdmin();
  const [own, shared] = await Promise.all([
    admin.from(FABRICS.table).select(FABRICS.listCols).eq("customer_link_id", link.id).eq("is_active", !trash).order("updated_at", { ascending: false }).limit(MAX_CUSTOMER_FABRICS),
    !trash && link.fabric_ids?.length ? admin.from(FABRICS.table).select(FABRICS.listCols).in("id", link.fabric_ids).eq("is_active", true) : Promise.resolve({ data: [], error: null }),
  ]);
  if (own.error || shared.error) return layBad("โหลดผ้าไม่สำเร็จ กรุณาลองใหม่", 500);
  // ผ้าที่แชร์: ไม่ส่งโน้ตภายในของร้าน
  const sh = ((shared.data ?? []) as unknown as Record<string, unknown>[]).map((r) => ({ ...r, note: null, shared: true }));
  return NextResponse.json({ data: [...sh, ...((own.data ?? []) as unknown as Record<string, unknown>[])], error: null });
}

export async function POST(request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const link = await requireLink(request, (await ctx.params).slug); if (!link) return needLogin();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return layBad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const v = FABRICS.clean(body, false, null);
  if (!v.ok) return layBad(v.error);
  for (const k of ["photo_key", "image_key"]) { const key = v.patch[k]; if (typeof key === "string" && !key.startsWith(customerPrefix(link.id))) return layBad("รูปไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const { count } = await admin.from(FABRICS.table).select("id", { count: "exact", head: true }).eq("customer_link_id", link.id);
  if ((count ?? 0) >= MAX_CUSTOMER_FABRICS) return layBad("อัลบั้มผ้าเต็มแล้ว — แจ้งพนักงานให้ช่วยล้างผ้าเก่า");
  const { data, error } = await admin.from(FABRICS.table).insert({ ...v.patch, customer_link_id: link.id, is_active: true }).select("*").single();
  if (error) return layBad(knownDbError(error.message) ?? friendlyDbError(error.message));
  await writeAudit(admin, { action: "create", entityType: FABRICS.entity, entityId: data.id, ...customerActor(link), metadata: { code: data.code, name: data.name, customer_link: link.id, ...auditSummary(FABRICS, data) } });
  return NextResponse.json({ data, error: null });
}
