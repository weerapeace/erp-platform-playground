/**
 * จับคู่อัตโนมัติ (หน้าจับคู่รหัส SKU › แท็บรหัสบนร้าน · ปุ่ม "จับคู่อัตโนมัติ")
 *   GET  → { preview: นับว่าจะทำอะไร (ไม่เขียน), batches: ชุดที่เคยทำ } · สิทธิ์ products.platforms.view
 *   POST { action: "step", batch, map, create } → ทำ 1 ชุด (หน้าเว็บเรียกซ้ำจน remaining = 0) · สิทธิ์ products.platforms.edit + products.create
 *   POST { action: "undo", batch } → ย้อนทีละส่วน (หน้าเว็บเรียกซ้ำจน remaining = 0): ยกเลิกคู่ · คืนรายการออเดอร์ · ปิด SKU ที่ชุดนั้นสร้าง (ไม่ลบ)
 *   กติกา lib/sku-auto-match · ทำงาน lib/sku-auto-match-server · ไม่แตะอะไรบนร้าน
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { previewAuto, applyStep, undoStep, listBatches } from "@/lib/sku-auto-match-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  try {
    const admin = supabaseAdmin();
    const [preview, batches] = await Promise.all([previewAuto(admin), listBatches(admin)]);
    return NextResponse.json({ preview, batches });
  } catch (e) {
    console.error("[sku-match/auto GET]", e);
    return NextResponse.json({ error: "คิดแผนไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { action?: string; batch?: string; map?: boolean; create?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const batch = String(body.batch ?? "").trim();
  if (!/^[a-z0-9-]{6,40}$/i.test(batch)) return NextResponse.json({ error: "ไม่พบชุด" }, { status: 400 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();
  try {
    if (body.action === "undo") return NextResponse.json(await undoStep(admin, batch, actor));
    if (body.action === "step") {
      if (body.create && !(await apiCan(request, "products.create"))) return NextResponse.json({ error: "สร้าง SKU ต้องมีสิทธิ์เพิ่มสินค้า" }, { status: 403 });
      return NextResponse.json(await applyStep(admin, { batch, doMap: !!body.map, doCreate: !!body.create, actor }));
    }
    return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  } catch (e) {
    console.error("[sku-match/auto POST]", e);
    return NextResponse.json({ error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
