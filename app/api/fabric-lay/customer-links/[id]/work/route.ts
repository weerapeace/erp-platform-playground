/**
 * ✂️ งานของลูกค้า 1 ลิงก์ — พนักงาน (ลิงก์หมดอายุ/ปิดแล้วก็ดูได้)
 * GET  → { data: { link, plans[], fabrics[] (ของลูกค้า), shared[] (ผ้าร้านที่แชร์), ai[] (รูป AI ทุกแผน) } }  สิทธิ์ fabric_lay.view
 * POST { action: "give" | "take", fabric_id }  สิทธิ์ fabric_lay.edit · audit
 *   give = ยกผ้าของร้านให้ลูกค้า (ลูกค้าแก้/ลบได้เหมือนผ้าของตัวเอง) · take = เอาคืนเป็นผ้าของร้าน (ย้อนกลับของ give)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { actorOf, staffView, type LinkRow } from "@/lib/fabric-lay-customer-server";
import type { LayBag } from "@/lib/fabric-lay";
import { EDIT_PERM, FABRICS, PLANS, UUID, VIEW_PERM, bad } from "../../../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, VIEW_PERM); if (denied) return denied;
  const { id } = await ctx.params; if (!UUID.test(id)) return bad("ไม่พบลิงก์", 404);
  const admin = supabaseAdmin();
  const { data: link } = await admin.from("fabric_lay_customer_links").select("*").eq("id", id).maybeSingle();
  if (!link) return bad("ไม่พบลิงก์", 404);
  const l = link as LinkRow;
  const [plans, fabrics, shared] = await Promise.all([
    admin.from(PLANS.table).select("id, code, name, fabric_id, bags, is_active, cut_done_at, updated_at").eq("customer_link_id", id).order("updated_at", { ascending: false }).limit(300),
    admin.from(FABRICS.table).select(FABRICS.listCols).eq("customer_link_id", id).order("updated_at", { ascending: false }).limit(300),
    l.fabric_ids?.length ? admin.from(FABRICS.table).select(FABRICS.listCols).in("id", l.fabric_ids) : Promise.resolve({ data: [] }),
  ]);
  const pRows = (plans.data ?? []) as { id: string; code: string; name: string; fabric_id: string; bags: LayBag[] | null; is_active: boolean; cut_done_at: string | null; updated_at: string }[];
  const fids = [...new Set(pRows.map((p) => p.fabric_id))];
  const fabs = fids.length ? ((await admin.from(FABRICS.table).select("id, name, image_key").in("id", fids)).data ?? []) as { id: string; name: string; image_key: string | null }[] : [];
  const fm = new Map(fabs.map((f) => [f.id, f]));
  const ai = pRows.flatMap((p) => (p.bags ?? []).flatMap((b) => (b.results ?? []).map((r) => ({ plan_id: p.id, plan_name: p.name, bag: b.label, image: r.image, star: !!r.star, at: r.at ?? null }))))
    .sort((a, b) => String(b.at ?? "").localeCompare(String(a.at ?? "")));
  return NextResponse.json({ data: {
    link: staffView(l),
    plans: pRows.map((p) => ({ id: p.id, code: p.code, name: p.name, is_active: p.is_active, cut_done_at: p.cut_done_at, updated_at: p.updated_at, bags: (p.bags ?? []).length, fabric: fm.get(p.fabric_id) ?? null, star: (p.bags ?? []).flatMap((b) => b.results ?? []).find((r) => r.star)?.image ?? null })),
    fabrics: fabrics.data ?? [], shared: shared.data ?? [], ai,
  }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT_PERM); if (denied) return denied;
  const { id } = await ctx.params; if (!UUID.test(id)) return bad("ไม่พบลิงก์", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const fid = String(body.fabric_id ?? "");
  if (!UUID.test(fid) || (body.action !== "give" && body.action !== "take")) return bad("ข้อมูลไม่ครบ");
  const admin = supabaseAdmin();
  const { data: before } = await admin.from(FABRICS.table).select("*").eq("id", fid).maybeSingle();
  if (!before) return bad("ไม่พบผ้านี้", 404);
  const give = body.action === "give";
  if (give && before.customer_link_id) return bad(before.customer_link_id === id ? "ผ้านี้เป็นของลูกค้านี้อยู่แล้ว" : "ผ้านี้เป็นของลูกค้ารายอื่น");
  if (!give && before.customer_link_id !== id) return bad("ผ้านี้ไม่ได้เป็นของลูกค้านี้");
  const { data, error } = await admin.from(FABRICS.table).update({ customer_link_id: give ? id : null, updated_at: new Date().toISOString() }).eq("id", fid).select("*").single();
  if (error || !data) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
  // ยกให้แล้ว ไม่ต้องอยู่ในรายการแชร์ซ้ำ
  if (give) {
    const { data: l } = await admin.from("fabric_lay_customer_links").select("fabric_ids").eq("id", id).maybeSingle();
    const ids = ((l?.fabric_ids ?? []) as string[]).filter((x) => x !== fid);
    if (ids.length !== (l?.fabric_ids ?? []).length) await admin.from("fabric_lay_customer_links").update({ fabric_ids: ids }).eq("id", id);
  }
  const actor = await actorOf(request);
  await writeAudit(admin, { action: give ? "fabric_lay.give_to_customer" : "fabric_lay.take_from_customer", entityType: FABRICS.entity, entityId: fid, actorId: actor.id, actorName: actor.name, metadata: { name: before.name, link_id: id, changes: auditDiff(before as Record<string, unknown>, data as Record<string, unknown>) } });
  return NextResponse.json({ data, error: null });
}
