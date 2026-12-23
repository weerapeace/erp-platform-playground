/**
 * ✂️ โหมดลูกค้า — แผน 1 แผนของลูกค้า
 * GET → แผนเต็ม (+ ผ้า + แบบกระเป๋าที่ใช้ + ส่วนที่ตัดไปแล้วของผ้าผืนนี้)  PATCH → แก้ (ชื่อ/โน้ต/กระเป๋า/ชิ้น · is_active=true = กู้คืน)  DELETE → ถังขยะ
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { friendlyDbError } from "@/app/api/master-v2/[entity]/route";
import { customerActor, type LinkRow } from "@/lib/fabric-lay-customer-server";
import { cutPlanView, customerPattern, keepOwnImages } from "@/lib/fabric-lay-customer";
import { FABRICS, PLANS, UUID, knownDbError } from "@/app/api/fabric-lay/_shared";
import { layBad, needLogin, requireLink } from "../../_ctx";
import { patternsAllowed, pickCustomerPlan } from "../_own";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ slug: string; id: string }> };

async function own(link: LinkRow, id: string) {
  if (!UUID.test(id)) return null;
  const { data } = await supabaseAdmin().from(PLANS.table).select("*").eq("id", id).eq("customer_link_id", link.id).maybeSingle();
  return data as Record<string, unknown> | null;
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { slug, id } = await ctx.params;
  const link = await requireLink(request, slug); if (!link) return needLogin();
  const plan = await own(link, id); if (!plan) return layBad("ไม่พบแผนนี้", 404);
  const admin = supabaseAdmin();
  const [fab, others] = await Promise.all([
    admin.from(FABRICS.table).select("*").eq("id", String(plan.fabric_id)).maybeSingle(),
    admin.from(PLANS.table).select("id, code, name, bags, items, settings").eq("fabric_id", String(plan.fabric_id)).eq("is_active", true).not("cut_done_at", "is", null).neq("id", id),
  ]);
  const mine = new Set(((plan.bags ?? []) as { pattern_id: string }[]).map((b) => b.pattern_id));
  // โน้ตภายในของผ้าร้าน (ที่แชร์ให้) ไม่ส่งไปหน้าลูกค้า
  const fabric = fab.data ? { ...fab.data, note: fab.data.customer_link_id === link.id ? fab.data.note : null } : null;
  const bagsOf = (rows: { bags?: unknown }[]) => rows.flatMap((r) => ((r.bags ?? []) as { pattern_id: string }[]).map((b) => b.pattern_id));
  const pids = [...new Set([...bagsOf([plan]), ...bagsOf(others.data ?? [])])].filter((x) => UUID.test(x));
  const pats = pids.length ? (await admin.from("fabric_lay_patterns").select("id, code, name, bag_image, bag_views, defaults, pieces, sizes, is_active").in("id", pids)).data ?? [] : [];
  return NextResponse.json({ data: { ...plan, fabric, patterns: pats.map((p) => customerPattern(p, !mine.has(p.id))), cut_plans: (others.data ?? []).map(cutPlanView) }, error: null });
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { slug, id } = await ctx.params;
  const link = await requireLink(request, slug); if (!link) return needLogin();
  const before = await own(link, id); if (!before) return layBad("ไม่พบแผนนี้", 404);
  if (before.cut_done_at) return layBad("แผนนี้ตัดผ้าแล้ว แก้ไม่ได้ — ติดต่อพนักงาน");
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return layBad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const restore = body.is_active === true;
  const input = pickCustomerPlan(body, false);
  if ("bags" in input) {
    // ใบเดิมที่แบบกระเป๋าถูกปิดภายหลัง ยังแก้ได้ · ใบใหม่ต้องอยู่ในที่เปิดให้
    const had = new Set(((before.bags ?? []) as { pattern_id: string }[]).map((b) => b.pattern_id));
    const fresh = (Array.isArray(input.bags) ? input.bags : []).filter((b) => !had.has(String((b as { pattern_id?: unknown })?.pattern_id ?? "")));
    if (!patternsAllowed(link, fresh)) return layBad("มีแบบกระเป๋าที่ไม่ได้เปิดให้เลือก");
  }
  if ("bags" in input) input.bags = keepOwnImages(input.bags, link.id, before.bags);
  const v = Object.keys(input).length ? PLANS.clean(input, true, before) : { ok: true as const, patch: {} };
  if (!v.ok) return layBad(v.error);
  const patch: Record<string, unknown> = { ...v.patch, updated_at: new Date().toISOString() };
  if (restore) { patch.is_active = true; patch.deleted_at = null; }
  const admin = supabaseAdmin();
  const { data, error } = await admin.from(PLANS.table).update(patch).eq("id", id).select("*").single();
  if (error) return layBad(knownDbError(error.message) ?? friendlyDbError(error.message));
  await writeAudit(admin, { action: restore ? "restore" : "update", entityType: PLANS.entity, entityId: id, ...customerActor(link), metadata: { code: before.code, customer_link: link.id, ...auditChangeMeta(before, v.patch, { opaque: PLANS.opaque }) } });
  return NextResponse.json({ data, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const { slug, id } = await ctx.params;
  const link = await requireLink(request, slug); if (!link) return needLogin();
  const before = await own(link, id); if (!before) return layBad("ไม่พบแผนนี้", 404);
  const now = new Date().toISOString();
  const admin = supabaseAdmin();
  const { error } = await admin.from(PLANS.table).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", id);
  if (error) return layBad("ลบไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, { action: "delete", entityType: PLANS.entity, entityId: id, ...customerActor(link), metadata: { code: before.code, name: before.name, customer_link: link.id } });
  return NextResponse.json({ data: { id }, error: null });
}
