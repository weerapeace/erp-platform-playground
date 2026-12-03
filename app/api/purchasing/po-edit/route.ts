/**
 * PATCH /api/purchasing/po-edit — แก้ไขใบสั่งซื้อ (หัวใบ + รายการสินค้า + ภาษี) ในครั้งเดียว
 *
 * body: {
 *   po_id: string,
 *   header?: { seller_name?, seller_partner_id?, order_date?, expected_date?, note?, currency?, vat_rate?, vat_included? },
 *   lines?:  [{ id?, item_sku_id?, item_name, qty, uom?, price? }]   // ส่งมา = แทนที่ทั้งชุด (ไม่ส่ง = ไม่แตะ)
 *   line_qty?: [{ id, qty }]   // แก้เฉพาะ "จำนวนที่สั่ง" ของบางบรรทัด (หน้ารับของใช้) — ไม่แตะบรรทัดอื่น
 * }
 *
 * กันพลาดกับของที่รับเข้ามาแล้ว (สำคัญ — ไม่งั้นสต๊อกกับใบจะไม่ตรงกัน):
 *   - บรรทัดที่รับของมาแล้ว ลบไม่ได้
 *   - ลดจำนวนต่ำกว่าที่รับมาแล้วไม่ได้
 * ยอดใบคิดด้วยของกลาง lib/po-total (สูตรเดียวกับทุกที่ที่แตะราคา)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { runPoEdit, type PoEditBody } from "./run";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ตัวแก้จริงอยู่ที่ ./run (ใช้ร่วมกับประตู Claude)
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });

  let body: PoEditBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }

  const r = await runPoEdit(supabaseAdmin(), body, { id: user.id, email: user.email ?? null });
  return NextResponse.json(r.body, { status: r.status });
}
