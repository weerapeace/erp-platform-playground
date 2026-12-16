/**
 * สร้างสินค้าใหม่บน LINE SHOPPING — /api/line-shopping/create-product
 *  GET  ?parent_sku_id=  (products.platforms.view) → ดูก่อนส่ง: ทุกช่องที่จะส่ง + มาจากไหน + ช่องที่ขาด (ตัวช่วยลงสินค้า ขั้น "ดูและแก้")
 *  POST { parent_sku_id, display?: "onsale"|"hide" (ค่าเริ่ม hide) }  (products.platforms.publish) → สร้างจริงบน LINE (POST /products)
 *   → เก็บ platform_product_id ในร่าง + สร้าง catalog listing (จับคู่ parent)
 *   → หลังสร้าง (พลาดไม่ทำให้ลงไม่สำเร็จ): รูปในรายละเอียด · เปิด/ปิดขายตามที่เลือก · ของขวัญ = เตือนให้ตั้งเอง (LINE ไม่รับผ่าน API)
 *   → ดึงสินค้าที่เพิ่งลงกลับมาเก็บ raw.line (ลิ้นชักเห็นข้อมูลทันที)
 * ประกอบข้อมูลด้วยของกลางตัวเดียว lib/line-create-payload (ดูก่อนส่ง = ส่งจริง ตรงกันเสมอ)
 * หมายเหตุ: เขียนสร้างสินค้าจริงบนร้าน LINE — payload อาจต้องปรับตาม error จาก API (ทดสอบทีละตัว)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { buildLineCreate } from "@/lib/line-create-payload";
import { runLineCreate } from "./run";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;   // + รูปในรายละเอียด (ฝากรูปผ่านแกลเลอรี รอ LINE ก๊อปรูป)

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const parent_sku_id = (new URL(request.url).searchParams.get("parent_sku_id") ?? "").trim();
  if (!parent_sku_id) return NextResponse.json({ preview: null, error: "ต้องระบุ parent_sku_id" }, { status: 400 });
  const b = await buildLineCreate(supabaseAdmin(), parent_sku_id);
  if (!b.ok) return NextResponse.json({ preview: null, error: b.error }, { status: b.status });
  return NextResponse.json({ preview: b.preview, error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;   // แตะร้านจริง = สิทธิ์ลงขาย (เท่าร้านอื่น · เดิมแค่ edit)
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  // stock "erp" + display "onsale" = ใส่ยอดพร้อมขายจากสต๊อกรวม (คิดใหม่ฝั่ง server · ยอด 0 ทั้งหมด = ลงแบบปิดขายแทน · lib/listing-open-stock · เจ้าของเลือก 2026-12-07)
  let body: { parent_sku_id?: string; display?: string; stock?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const parent_sku_id = (body.parent_sku_id ?? "").trim();
  if (!parent_sku_id) return NextResponse.json({ error: "ต้องระบุ parent_sku_id" }, { status: 400 });
  // หลังลงเสร็จ: เปิดขายทันที / ปิดไว้ก่อน (ค่าเริ่ม — ตรวจบนร้านก่อนเปิด · เจ้าของขอให้เลือกได้ 2026-11-10)
  const afterDisplay: "onsale" | "hide" = body.display === "onsale" ? "onsale" : "hide";

  const admin = supabaseAdmin();
  const r = await runLineCreate(admin, { parent_sku_id, user: user ? { id: user.id, email: user.email ?? null } : null, afterDisplay, stock: body.stock === "erp" ? "erp" : null });
  return NextResponse.json(r.body, { status: r.status });
}
