/**
 * PATCH /api/customer-files/[id] — แก้อัลบั้มไฟล์จากลูกค้า (customer_files.manage)
 *   { title?, partner_id?, so_order_id? }   แก้ชื่อ / ย้ายไปลูกค้าอื่น / ผูก-เลิกผูกใบสั่งขาย  → คืน prev ให้ปุ่มย้อนกลับ
 *   { action: "delete" }                    ลบแบบเก็บไว้ก่อน: อัลบั้มเข้าถังขยะ + ไฟล์ในคลังเข้าถังขยะ (กู้คืนได้)
 *   { action: "restore" }                   กู้คืนอัลบั้ม + ไฟล์ที่ถูกลบไปพร้อมอัลบั้ม
 *   { action: "move_item", item_id }        ย้ายไฟล์ 1 ชิ้นเข้าอัลบั้มนี้ (คืน prev_submission_id)
 *   ทุกการแก้ลง audit log (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";

export const dynamic = "force-dynamic";
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "customer_files.manage"); if (denied) return denied;
  const { id } = await ctx.params;
  if (!isUuid(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("customer_file_submissions").select("id, title, partner_id, so_order_id, deleted_at, group_id").eq("id", id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบอัลบั้ม" }, { status: 404 });
  const now = new Date().toISOString();

  if (body.action === "delete" || body.action === "restore") {
    const del = body.action === "delete";
    const { data: items } = await admin.from("customer_file_items").select("asset_id").eq("submission_id", id).not("asset_id", "is", null);
    const assetIds = (items ?? []).map((x) => x.asset_id as string);
    if (del) {
      await admin.from("customer_file_submissions").update({ deleted_at: now, updated_at: now }).eq("id", id);
      if (assetIds.length) await admin.from("assets").update({ status: "trashed", trashed_at: now }).in("id", assetIds).eq("status", "active");
    } else {
      // กู้เฉพาะไฟล์ที่ถูกลบพร้อมอัลบั้ม (เวลาลบใกล้กัน) — ไฟล์ที่ลบทีละไฟล์ก่อนหน้ายังอยู่ในถังขยะ
      if (assetIds.length && cur.deleted_at) {
        const from = new Date(Date.parse(String(cur.deleted_at)) - 60_000).toISOString();
        await admin.from("assets").update({ status: "active", trashed_at: null }).in("id", assetIds).eq("status", "trashed").gte("trashed_at", from);
      }
      await admin.from("customer_file_submissions").update({ deleted_at: null, updated_at: now }).eq("id", id);
    }
    await writeAuditFor(request, admin, { action: del ? "delete" : "restore", entityType: "customer_file_submission", entityId: id, metadata: { files: assetIds.length } });
    return NextResponse.json({ ok: true, files: assetIds.length });
  }

  if (body.action === "move_item") {
    if (!isUuid(body.item_id)) return NextResponse.json({ error: "item_id ไม่ถูกต้อง" }, { status: 400 });
    const { data: it } = await admin.from("customer_file_items").select("id, submission_id").eq("id", body.item_id).maybeSingle();
    if (!it) return NextResponse.json({ error: "ไม่พบไฟล์" }, { status: 404 });
    await admin.from("customer_file_items").update({ submission_id: id, updated_at: now }).eq("id", it.id);
    await writeAuditFor(request, admin, { action: "update", entityType: "customer_file_item", entityId: it.id as string, metadata: { changes: auditDiff({ submission_id: it.submission_id }, { submission_id: id }) } });
    return NextResponse.json({ ok: true, prev_submission_id: it.submission_id });
  }

  const patch: Record<string, unknown> = {};
  if ("title" in body) patch.title = String(body.title ?? "").trim().slice(0, 200) || null;
  if ("partner_id" in body) { if (body.partner_id !== null && !isUuid(body.partner_id)) return NextResponse.json({ error: "ลูกค้าไม่ถูกต้อง" }, { status: 400 }); patch.partner_id = body.partner_id; }
  if ("so_order_id" in body) { if (body.so_order_id !== null && !isUuid(body.so_order_id)) return NextResponse.json({ error: "ใบสั่งขายไม่ถูกต้อง" }, { status: 400 }); patch.so_order_id = body.so_order_id; }
  if (!Object.keys(patch).length) return NextResponse.json({ error: "ไม่มีอะไรให้แก้" }, { status: 400 });
  const { error } = await admin.from("customer_file_submissions").update({ ...patch, updated_at: now }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const prev = { title: cur.title, partner_id: cur.partner_id, so_order_id: cur.so_order_id };
  await writeAuditFor(request, admin, { action: "update", entityType: "customer_file_submission", entityId: id, metadata: { changes: auditDiff(prev, patch) } });
  return NextResponse.json({ ok: true, prev: Object.fromEntries(Object.keys(patch).map((k) => [k, prev[k as keyof typeof prev] ?? null])) });
}
