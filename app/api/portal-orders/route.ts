/**
 * 🛒 คำสั่งซื้อจากลูกค้า (พอร์ทัลไลน์) — หลังบ้านหน้า /sales/portal-orders
 * GET  ?view=orders              → ใบทั้งหมด (ล่าสุด 500)                         สิทธิ์ so.view
 * GET  ?view=codes&partner_id=   → ร้านที่เลือกได้ + สินค้าแบรนด์ของร้าน + รหัสลูกค้า  สิทธิ์ so.view
 * POST { action: confirm|reject|reopen|codes_save, ... }                        สิทธิ์ so.create
 * กติกา/โค้ด lib/customer-portal/order-staff.ts · คู่มือ docs/customer-portal-order.md
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import {
  confirmPortalOrder, isUuid, listCodeShops, listShopCodes, listStaffOrders, rejectPortalOrder, reopenPortalOrder, saveShopCodes,
} from "@/lib/customer-portal/order-staff";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function actorOf(request: NextRequest) {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return { id: user?.id ?? null, name: user?.email ?? null }; }
  catch { return { id: null, name: null }; }
}
const fail = (e: unknown, status = 400) => NextResponse.json({ data: null, error: e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status });

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "so.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = request.nextUrl.searchParams;
  try {
    if (sp.get("view") === "codes") {
      const shops = await listCodeShops(admin);
      const pid = sp.get("partner_id") ?? "";
      const pick = shops.find((s) => s.id === pid) ?? shops[0] ?? null;
      const rows = pick ? await listShopCodes(admin, pick.id) : [];
      return NextResponse.json({ data: { shops, partner_id: pick?.id ?? null, rows }, error: null }, { headers: { "Cache-Control": "no-store" } });
    }
    const orders = await listStaffOrders(admin);
    return NextResponse.json({ data: { orders }, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return fail(e, 500); }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "so.create"); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const actor = await actorOf(request);
  try {
    const action = String(b.action ?? "");
    if (action === "codes_save") {
      if (!isUuid(b.partner_id)) throw new Error("เลือกร้านก่อน");
      const r = await saveShopCodes(admin, String(b.partner_id), b.pairs, actor);
      return NextResponse.json({ data: r, error: null });
    }
    if (!isUuid(b.id)) throw new Error("ไม่พบคำสั่งซื้อ");
    const id = String(b.id);
    if (action === "confirm") return NextResponse.json({ data: await confirmPortalOrder(admin, id, actor, { openMo: b.open_mo !== false }), error: null });
    if (action === "reject") { await rejectPortalOrder(admin, id, b.reason, actor); return NextResponse.json({ data: { ok: true }, error: null }); }
    if (action === "reopen") { await reopenPortalOrder(admin, id, actor); return NextResponse.json({ data: { ok: true }, error: null }); }
    throw new Error("ไม่รู้จักคำสั่งนี้");
  } catch (e) { return fail(e); }
}
