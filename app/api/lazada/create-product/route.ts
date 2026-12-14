/**
 * สร้างสินค้าใหม่บน Lazada — /api/lazada/create-product
 *
 *  GET  ?parent_sku_id=   (products.platforms.view) → { preview, blockers, live } ตัวช่วยลงสินค้า ขั้น "ดูก่อนส่ง" (ไม่ส่งอะไรขึ้นร้าน)
 *  POST { parent_sku_id, display?: "hide" | "onsale" }   (products.platforms.publish) → สร้างบนร้านจริง
 *        ปิดไว้จนกว่า LAZADA_CREATE_LIVE (lib/platform-create-registry) — Lazada ปิดการสร้างสินค้าผ่าน API ช่วงแคมเปญ
 *        ลำดับ: กันซ้ำ (มีบนร้าน/ร่างมีรหัส) → ล็อก 3 นาที → ฝากรูปเข้า Lazada (/image/migrate) → /product/create
 *               → เก็บรหัสในร่าง + รายการบนร้าน (จับคู่) → ปิดขายไว้ก่อน (ค่าเริ่ม) → ประวัติ
 *
 * ตัวประกอบข้อมูลตัวเดียว = lib/lazada-create-plan (GET กับ POST ใช้ ./load ตัวเดียวกัน — ห้ามประกอบแยก)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { type LazCreatePreview } from "@/lib/lazada-create-plan";
import { LAZADA_CREATE_LIVE } from "@/lib/platform-create-registry";
import { loadLazadaCreate } from "./load";
import { runLazadaCreate } from "./run";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;   // ฝากรูปตัวเลือก ≤ 8 รูป/ตัว × หลายสี อาจเป็นร้อยรูป

const NO_STORE = { "Cache-Control": "no-store" };
type Resp = { preview: LazCreatePreview | null; blockers?: string[]; live?: boolean; platform_id?: string; brand_id?: string | null; shop_account?: import("@/lib/shop-host-brand").ShopAccount; error: string | null };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const parentId = (request.nextUrl.searchParams.get("parent_sku_id") ?? "").trim();
  if (!parentId) return NextResponse.json({ preview: null, error: "ต้องระบุ parent_sku_id" } satisfies Resp, { status: 400, headers: NO_STORE });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await loadLazadaCreate(supabaseAdmin(), parentId, user?.id ?? null);
  if (!r.ok) return NextResponse.json({ preview: null, error: r.error } satisfies Resp, { status: r.status, headers: NO_STORE });
  return NextResponse.json({ preview: r.preview, blockers: r.blockers, live: LAZADA_CREATE_LIVE, platform_id: r.platformId, brand_id: r.brandId, shop_account: r.shopAccount, error: null } satisfies Resp, { headers: NO_STORE });
}


export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  if (!LAZADA_CREATE_LIVE) return NextResponse.json({ ok: false, error: "ยังไม่เปิดลงสินค้าจริงบน Lazada — Lazada ปิดการสร้างสินค้าผ่าน API ช่วงแคมเปญ (ตอนนี้ดูก่อนส่ง + บันทึกร่างได้)" }, { status: 403 });
  // stock "erp" + display "onsale" = ใส่ยอดพร้อมขายจากสต๊อกรวม (คิดใหม่ฝั่ง server · ยอด 0 ทั้งหมด = ลงแบบปิดขายแทน · lib/listing-open-stock · เจ้าของเลือก 2026-12-07)
  let body: { parent_sku_id?: string; display?: string; stock?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: "อ่านข้อมูลไม่ได้" }, { status: 400 }); }
  const parentId = String(body.parent_sku_id ?? "").trim();
  if (!parentId) return NextResponse.json({ ok: false, error: "ต้องระบุ parent_sku_id" }, { status: 400 });
  const display = body.display === "onsale" ? "onsale" : "hide";
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actorId = user?.id ?? null; const actorName = user?.email ?? null;
  const admin = supabaseAdmin();
  const r = await runLazadaCreate(admin, { parentId, actorId, actorName, display, stock: body.stock === "erp" ? "erp" : null });
  return NextResponse.json(r.body, { status: r.status });
}
