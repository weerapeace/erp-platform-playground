/**
 * ตั้ง/แก้ชั้นวาง (ตำแหน่งหลัก) ของ สินค้า×คลัง — ป๊อป "ตั้งชั้นวาง" หน้าสต๊อก (app/inventory/_shared/modals.tsx)
 * สิทธิ์ stock.adjust (ด่านที่นี่ + ฟังก์ชันในฐานข้อมูลเช็กซ้ำ) · ชื่อผู้ทำเอาจาก session เท่านั้น (ไม่รับจาก body · 2026-12-16)
 * ประวัติ: ฟังก์ชันในฐานข้อมูลลง audit_logs เอง (actor_user_id = auth.uid() · changes ช่อง location_code)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "stock.adjust"); if (denied) return denied;
  let body: { product_id?: unknown; warehouse_id?: unknown; location_code?: unknown };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  if (typeof body.product_id !== "string" || !UUID.test(body.product_id) || typeof body.warehouse_id !== "string" || !UUID.test(body.warehouse_id)) {
    return NextResponse.json({ error: "ต้องระบุสินค้าและคลัง" }, { status: 400 });
  }
  const code = typeof body.location_code === "string" ? body.location_code.trim().slice(0, 80) : "";

  const client = supabaseFromRequest(request);
  const actor = await requestActor(client);
  const { error } = await client.rpc("erp_playground_stock_set_location", {
    p_product_id:    body.product_id,
    p_warehouse_id:  body.warehouse_id,
    p_location_code: code,
    p_actor:         actor.name,
  });
  if (error) {
    const noPerm = /สิทธิ์/.test(error.message);
    return NextResponse.json({ error: noPerm ? error.message : "บันทึกชั้นวางไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: noPerm ? 403 : 500 });
  }
  return NextResponse.json({ error: null });
}
