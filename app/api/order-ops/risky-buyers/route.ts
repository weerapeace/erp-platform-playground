/**
 * API ⚠️ ผู้ซื้อเสี่ยง (แบล็กลิสต์) — หน้า /order-ops/risky-buyers · กติกา lib/risky-buyers · ข้อมูล lib/risky-buyers-server
 *
 * GET  (ไม่มีพารามิเตอร์) รายชื่อ · ?trash=1 ถังขยะ · ?suggest=1 ระบบเสนอ · ?find=<เลขออเดอร์/พัสดุ> หาผู้ซื้อ ("เพิ่มเอง")   — สิทธิ์ platform_orders.view (ชื่อผู้ซื้อ = ข้อมูลส่วนบุคคล)
 * GET  ?orders=<id,id,…>  ออเดอร์ไหนเป็นของผู้ซื้อเสี่ยง → { risks: [{order_id, risky_id, level, reason}] } (ไม่ส่งชื่อ)
 *      สิทธิ์ platform_orders.view หรือ packing.pack หรือ order_ops.view (ป้ายศูนย์ออเดอร์ / สถานีแพ็ค / หน้าออเดอร์ / สแกนรับคืน)
 * POST {action:"add", order_id | platform_id+brand_id+buyer_name, level, reason, source?, stats?}  เพิ่ม / ปรับระดับถ้ามีอยู่แล้ว
 * POST {action:"update", id, level?, reason?}   แก้ · POST {action:"undo_add", id, before?} ย้อนการเพิ่ม/แก้
 * DELETE {id} เอาออก (ถังขยะ) · {id, restore:true} กู้คืน
 * สิทธิ์เขียน = order_ops.edit · ทุกการเขียนลง audit (changes) · ⚠️ เตือนอย่างเดียว ไม่ยกเลิกออเดอร์บนร้าน
 */
import { NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { whoAmI } from "@/lib/order-ops-server";
import { addRisky, findOrderBuyer, listRisky, listSuggestions, riskForOrders, trashRisky, updateRisky, type AddInput } from "@/lib/risky-buyers-server";
import type { BuyerStats } from "@/lib/risky-buyers";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const uuid = (v: unknown): string | null => (typeof v === "string" && UUID.test(v) ? v : null);

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  if (sp.has("orders")) {
    const ok = (await apiCan(request, "platform_orders.view")) || (await apiCan(request, "packing.pack")) || (await apiCan(request, "order_ops.view"));
    if (!ok) return bad("ไม่มีสิทธิ์", 403);
    try {
      const ids = String(sp.get("orders") ?? "").split(",").map((x) => x.trim()).filter((x) => UUID.test(x));
      return NextResponse.json({ risks: await riskForOrders(admin, ids), error: null });
    } catch (e) { console.error("[risky-buyers orders]", e); return NextResponse.json({ risks: [], error: "เช็กผู้ซื้อเสี่ยงไม่สำเร็จ" }, { status: 500 }); }
  }
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  try {
    if (sp.get("suggest")) return NextResponse.json({ suggestions: await listSuggestions(admin), error: null });
    if (sp.has("find")) return NextResponse.json({ found: await findOrderBuyer(admin, String(sp.get("find") ?? "")), error: null });
    return NextResponse.json({ rows: await listRisky(admin, sp.get("trash") === "1"), error: null });
  } catch (e) {
    console.error("[risky-buyers GET]", e);
    return NextResponse.json({ error: "โหลดรายชื่อผู้ซื้อเสี่ยงไม่สำเร็จ" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await guardApi(request, "order_ops.edit"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Row;
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const action = String(body.action ?? "");

  if (action === "add") {
    const input: AddInput = {
      order_id: uuid(body.order_id), platform_id: uuid(body.platform_id), brand_id: uuid(body.brand_id),
      buyer_name: typeof body.buyer_name === "string" ? body.buyer_name : null,
      level: (body.level === "blacklist" || body.level === "ignored" ? body.level : "watch"),
      reason: typeof body.reason === "string" ? body.reason : null,
      source: body.source === "suggested" ? "suggested" : "manual",
      stats: body.stats && typeof body.stats === "object" ? body.stats as BuyerStats : null,
    };
    const r = await addRisky(admin, input, me);
    return r.ok ? NextResponse.json({ ok: true, id: r.row.id, existed: r.existed, before: r.before ? { level: r.before.level, reason: r.before.reason ?? null } : null }) : bad(r.error, 409);
  }
  if (action === "update") {
    const id = uuid(body.id);
    if (!id) return bad("ไม่พบรายชื่อนี้");
    const r = await updateRisky(admin, id, { ...("level" in body ? { level: body.level } : {}), ...("reason" in body ? { reason: body.reason } : {}) }, me);
    return r.ok ? NextResponse.json({ ok: true, before: { level: r.before.level, reason: r.before.reason ?? null } }) : bad(r.error, 409);
  }
  // ย้อนจากแจ้งผล: เพิ่มใหม่ = ลงถังขยะ · ปรับของเดิม = คืนระดับ/เหตุผลเดิม
  if (action === "undo_add") {
    const id = uuid(body.id);
    if (!id) return bad("ไม่พบรายชื่อนี้");
    const before = body.before && typeof body.before === "object" ? body.before as Row : null;
    const r = before ? await updateRisky(admin, id, { level: before.level, reason: before.reason ?? null }, me) : await trashRisky(admin, id, false, me);
    return r.ok ? NextResponse.json({ ok: true }) : bad(r.error, 409);
  }
  return bad("ไม่รู้จักคำสั่งนี้");
}

export async function DELETE(request: Request) {
  const denied = await guardApi(request, "order_ops.edit"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Row;
  const id = uuid(body.id);
  if (!id) return bad("ไม่พบรายชื่อนี้");
  const admin = supabaseAdmin();
  const r = await trashRisky(admin, id, body.restore === true, await whoAmI(request, admin));
  return r.ok ? NextResponse.json({ ok: true }) : bad(r.error, 409);
}
