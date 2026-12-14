/**
 * ลงสินค้าใหม่บน Shopee (เฟส 5) — /api/shopee/create-product
 *
 *  GET  ?parent_sku_id=   (products.platforms.view) → { preview, blockers, live } ตัวช่วยลงสินค้า ขั้น "ดูก่อนส่ง" (ไม่ส่งอะไรขึ้นร้าน)
 *  POST { parent_sku_id, display?: "hide" | "onsale" }  (products.platforms.publish) → 5B (เจ้าของ "เริ่ม 5B" 2026-11-15) สร้างจริงแบบ **ปิดขาย (UNLIST) + สต๊อก 0**
 *        display "onsale" (เจ้าของเลือก 2026-11-21 "เปิดขายทันที") = สร้างแบบปิดขายเหมือนเดิม แล้วสั่งเปิดขาย (unlist_item unlist=false) ต่อทันที
 *          สต๊อกยัง 0 (BigSeller คุมสต๊อก) · เปิดไม่ผ่าน = สินค้ายังปิดขาย บอกเหตุผล (ไม่นับว่าลงไม่สำเร็จ) · ตัวเลือกพัง = ไม่เปิดขาย
 *        ลำดับ: ตรวจ (ข้อมูลครบ · กันซ้ำ) → ล็อก 3 นาที → ฝากรูป (media_space · รูปสินค้าไม่ผ่าน = หยุด) → add_item (ไม่ลองซ้ำ — กันสร้างซ้ำ)
 *               → มีตัวเลือก: รอ ≥5 วิ (Shopee กำหนด) → init_tier_variation (ลองได้ 3 ครั้ง ห่าง 5 วิ)
 *               → เก็บรหัสในร่าง + รายการบนร้าน (จับคู่สินค้านี้) → ประวัติ (audit shopee_create)
 *        สร้างสินค้าผ่านแต่ตัวเลือกไม่ผ่าน = สินค้ายังปิดขาย (ไม่มีลูกค้าเห็น) · ร่างติดสถานะ tier_failed + บอกให้แก้ใน Seller Centre
 *
 * ตัวประกอบข้อมูลตัวเดียว = lib/shopee-create-plan (GET กับ POST ใช้ ./load ตัวเดียวกัน — ห้ามประกอบแยก) · คู่มือ docs/shopee-connector.md
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { type ShopeeCreatePreview } from "@/lib/shopee-create-plan";
import type { ShopAccount } from "@/lib/shop-host-brand";
import { creatorOf } from "@/lib/platform-create-registry";
import { loadShopeeCreate, type ShopeeLastAttempt } from "./load";
import { runShopeeCreate } from "./run";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
type Resp = { preview: ShopeeCreatePreview | null; blockers?: string[]; live?: boolean; platform_id?: string; brand_id?: string | null; shop_account?: ShopAccount; last_attempt?: ShopeeLastAttempt | null; error: string | null };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const parentId = (request.nextUrl.searchParams.get("parent_sku_id") ?? "").trim();
  if (!parentId) return NextResponse.json({ preview: null, error: "ต้องระบุ parent_sku_id" } satisfies Resp, { status: 400, headers: NO_STORE });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await loadShopeeCreate(supabaseAdmin(), parentId, user?.id ?? null);
  if (!r.ok) return NextResponse.json({ preview: null, error: r.error } satisfies Resp, { status: r.status, headers: NO_STORE });
  return NextResponse.json({ preview: r.preview, blockers: r.blockers, live: !!creatorOf("shopee")?.live, platform_id: r.platformId, brand_id: r.brandId, shop_account: r.shopAccount, last_attempt: r.lastAttempt, error: null } satisfies Resp, { headers: NO_STORE });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  if (!creatorOf("shopee")?.live) return NextResponse.json({ ok: false, error: "ยังไม่เปิดลงสินค้าบน Shopee" }, { status: 403 });
  // stock "erp" + display "onsale" = ใส่ยอดพร้อมขายจากสต๊อกรวม (คิดใหม่ฝั่ง server · ยอด 0 ทั้งหมด = ลงแบบปิดขายแทน · lib/listing-open-stock · เจ้าของเลือก 2026-12-07)
  let body: { parent_sku_id?: string; display?: string; stock?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: "อ่านข้อมูลไม่ได้" }, { status: 400 }); }
  const parentId = String(body.parent_sku_id ?? "").trim();
  const wantOnSale = body.display === "onsale";
  if (!parentId) return NextResponse.json({ ok: false, error: "ต้องระบุ parent_sku_id" }, { status: 400 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actorId = user?.id ?? null; const actorName = user?.email ?? null;
  const admin = supabaseAdmin();
  const r = await runShopeeCreate(admin, { parentId, actorId, actorName, wantOnSale, stock: body.stock === "erp" ? "erp" : null });
  return NextResponse.json(r.body, { status: r.status });
}
