/**
 * /api/customer-files/groups — กลุ่มแชตลูกค้าที่บอทอยู่ + ผูกกลุ่มกับลูกค้า/ใบสั่งขาย (ทำครั้งเดียว ต่อไปอัตโนมัติ)
 *   GET  (customer_files.view)   → รายการกลุ่ม + ชื่อลูกค้า/ใบสั่งขาย + จำนวนอัลบั้ม
 *   PATCH (customer_files.manage) { id, partner_id?, so_order_id?, reply_on?, active?, name?, kind? ("intake" = กลุ่มรับไฟล์) } → คืน prev (ย้อนกลับได้)
 *     ผูกลูกค้าครั้งแรก = อัลบั้มเดิมของกลุ่มที่ยัง "ไม่ระบุลูกค้า" ย้ายไปอยู่ใต้ลูกค้านั้นด้วย (คืน moved_albums ไว้ย้อนกลับ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
type Rec = Record<string, unknown>;
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const one = (v: unknown): Rec | null => (Array.isArray(v) ? ((v[0] as Rec) ?? null) : v && typeof v === "object" ? (v as Rec) : null);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "customer_files.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  // ?orders_for=<partner_id> = ใบสั่งขายของลูกค้านี้ (ไว้เลือกผูกกลุ่ม/อัลบั้ม) — ใบที่ยังไม่ส่งก่อน
  const ordersFor = request.nextUrl.searchParams.get("orders_for");
  if (ordersFor) {
    if (!isUuid(ordersFor)) return NextResponse.json({ orders: [] });
    const { data: os } = await admin.from("so_orders").select("id, order_no, order_date, status").eq("customer_id", ordersFor).neq("status", "cancelled").order("order_date", { ascending: false }).limit(50);
    return NextResponse.json({ orders: (os ?? []).sort((a, b) => Number(b.status === "confirmed") - Number(a.status === "confirmed")) });
  }
  const { data, error } = await admin.from("customer_file_groups")
    .select("id, channel, external_id, name, partner_id, so_order_id, reply_on, active, kind, linked_by, linked_at, last_file_at, created_at, partners_v2(display_name, code), so_orders(order_no)")
    .order("partner_id", { ascending: true, nullsFirst: true }).order("last_file_at", { ascending: false, nullsFirst: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const { data: counts } = await admin.from("customer_file_submissions").select("group_id").is("deleted_at", null).limit(5000);
  const n = new Map<string, number>();
  for (const c of counts ?? []) n.set(c.group_id as string, (n.get(c.group_id as string) ?? 0) + 1);
  const groups = (data ?? []).map((g) => {
    const p = one(g.partners_v2); const so = one(g.so_orders);
    return {
      id: g.id, channel: g.channel, external_id: String(g.external_id).slice(0, 6) + "…", name: g.name, partner_id: g.partner_id, so_order_id: g.so_order_id,
      partner_name: p ? String(p.display_name || p.code || "") : null, partner_code: p ? (p.code as string | null) : null, order_no: so ? (so.order_no as string | null) : null,
      reply_on: g.reply_on, active: g.active, kind: g.kind, linked_by: g.linked_by, linked_at: g.linked_at, last_file_at: g.last_file_at, created_at: g.created_at,
      albums: n.get(g.id as string) ?? 0,
    };
  });
  return NextResponse.json({ groups }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "customer_files.manage"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Rec;
  if (!isUuid(body.id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("customer_file_groups").select("id, name, partner_id, so_order_id, reply_on, active, kind").eq("id", body.id).maybeSingle();
  if (!cur) return NextResponse.json({ error: "ไม่พบกลุ่ม" }, { status: 404 });
  const patch: Rec = {};
  if ("partner_id" in body) { if (body.partner_id !== null && !isUuid(body.partner_id)) return NextResponse.json({ error: "ลูกค้าไม่ถูกต้อง" }, { status: 400 }); patch.partner_id = body.partner_id; }
  if ("so_order_id" in body) { if (body.so_order_id !== null && !isUuid(body.so_order_id)) return NextResponse.json({ error: "ใบสั่งขายไม่ถูกต้อง" }, { status: 400 }); patch.so_order_id = body.so_order_id; }
  if ("reply_on" in body) patch.reply_on = body.reply_on === true;
  if ("active" in body) patch.active = body.active === true;
  if ("kind" in body) { if (body.kind !== "intake" && body.kind !== "customer") return NextResponse.json({ error: "ชนิดกลุ่มไม่ถูกต้อง" }, { status: 400 }); patch.kind = body.kind; }
  if ("name" in body) patch.name = String(body.name ?? "").trim().slice(0, 120) || null;
  if (!Object.keys(patch).length) return NextResponse.json({ error: "ไม่มีอะไรให้แก้" }, { status: 400 });
  const now = new Date().toISOString();
  const email = await supabaseFromRequest(request).auth.getUser().then((r) => r.data.user?.email ?? null).catch(() => null);
  if ("partner_id" in patch) { patch.linked_at = patch.partner_id ? now : null; patch.linked_by = patch.partner_id ? email : null; }
  const { error } = await admin.from("customer_file_groups").update({ ...patch, updated_at: now }).eq("id", cur.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // ผูกลูกค้า → อัลบั้มที่ยังไม่ระบุลูกค้าของกลุ่มนี้ ย้ายตาม (ส่ง restore_album_ids มา = ย้อนกลับ)
  let moved: string[] = [];
  if (patch.partner_id && !cur.partner_id) {
    const { data: m } = await admin.from("customer_file_submissions").update({ partner_id: patch.partner_id, updated_at: now }).eq("group_id", cur.id).is("partner_id", null).select("id");
    moved = (m ?? []).map((x) => x.id as string);
  }
  if (Array.isArray(body.restore_album_ids) && body.restore_album_ids.every(isUuid) && "partner_id" in patch && patch.partner_id === null) {
    await admin.from("customer_file_submissions").update({ partner_id: null, updated_at: now }).in("id", body.restore_album_ids as string[]).eq("group_id", cur.id);
  }
  if ("so_order_id" in patch && patch.so_order_id) {
    await admin.from("customer_file_submissions").update({ so_order_id: patch.so_order_id, updated_at: now }).eq("group_id", cur.id).is("so_order_id", null).gte("last_at", new Date(Date.now() - 30 * 86400_000).toISOString());
  }
  const prev = Object.fromEntries(Object.keys(patch).filter((k) => k in cur).map((k) => [k, (cur as Rec)[k] ?? null]));
  await writeAuditFor(request, admin, { action: "update", entityType: "customer_file_group", entityId: cur.id as string, metadata: { changes: auditDiff(prev, Object.fromEntries(Object.keys(prev).map((k) => [k, patch[k]]))), moved_albums: moved.length } });
  return NextResponse.json({ ok: true, prev, moved_albums: moved });
}
