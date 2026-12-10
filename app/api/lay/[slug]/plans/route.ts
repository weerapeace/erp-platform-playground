/**
 * ✂️ โหมดลูกค้า — แผนวางของลูกค้า
 * GET  ?trash=1 → แผนของลิงก์นี้ (+ ชื่อ/รูปผ้า)     POST { name, fabric_id, bags? } → สร้างแผน (ผ้าต้องเป็นของลิงก์นี้ · แบบกระเป๋าต้องอยู่ในที่เปิดให้)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { customerActor } from "@/lib/fabric-lay-customer-server";
import { FABRICS, PLANS, auditSummary, knownDbError } from "@/app/api/fabric-lay/_shared";
import { layBad, needLogin, requireLink, type LayCtx } from "../_ctx";
import { patternsAllowed, pickCustomerPlan } from "./_own";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const link = await requireLink(request, (await ctx.params).slug); if (!link) return needLogin();
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const admin = supabaseAdmin();
  const { data, error } = await admin.from(PLANS.table).select(PLANS.listCols).eq("customer_link_id", link.id).eq("is_active", !trash).order("updated_at", { ascending: false }).limit(300);
  if (error) return layBad("โหลดแผนไม่สำเร็จ กรุณาลองใหม่", 500);
  const rows = (data ?? []) as unknown as { fabric_id: string }[];
  const fids = [...new Set(rows.map((r) => r.fabric_id))];
  const fabs = fids.length ? (await admin.from(FABRICS.table).select("id, name, image_key, width_cm, height_cm").in("id", fids)).data ?? [] : [];
  const fm = new Map(fabs.map((f) => [f.id, f]));
  return NextResponse.json({ data: rows.map((r) => ({ ...r, fabric: fm.get(r.fabric_id) ?? null })), error: null });
}

export async function POST(request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const link = await requireLink(request, (await ctx.params).slug); if (!link) return needLogin();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return layBad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const input = pickCustomerPlan(body, true);
  if (!patternsAllowed(link, input.bags)) return layBad("มีแบบกระเป๋าที่ไม่ได้เปิดให้เลือก");
  const admin = supabaseAdmin();
  const { data: fab } = await admin.from(FABRICS.table).select("id, image_key, width_cm").eq("id", String(input.fabric_id ?? "")).eq("customer_link_id", link.id).eq("is_active", true).maybeSingle();
  if (!fab) return layBad("เลือกผ้าจากอัลบั้มของคุณก่อน");
  if (!fab.image_key || !fab.width_cm) return layBad("ผ้านี้ยังไม่มีรูป/ขนาด — แก้ผ้าก่อน");
  const v = PLANS.clean(input, false, null);
  if (!v.ok) return layBad(v.error);
  const { data, error } = await admin.from(PLANS.table).insert({ ...v.patch, customer_link_id: link.id, is_active: true }).select("*").single();
  if (error) return layBad(knownDbError(error.message) ?? friendlyDbError(error.message));
  await writeAudit(admin, { action: "create", entityType: PLANS.entity, entityId: data.id, ...customerActor(link), metadata: { code: data.code, name: data.name, customer_link: link.id, ...auditSummary(PLANS, data) } });
  return NextResponse.json({ data, error: null });
}
