/**
 * สร้างสินค้าใหม่บน TikTok Shop เป็น "ฉบับร่าง" (เฟส D) — /api/tiktok-shop/create-product
 *
 *  GET  ?parent_sku_id=   (products.platforms.view) → { preview, blockers, live, mode: "draft" } ตัวช่วยลงสินค้า ขั้น "ดูก่อนส่ง" (ไม่ส่งอะไรขึ้นร้าน)
 *  POST { parent_sku_id }  (products.platforms.publish) → สร้างฉบับร่างบน TikTok (save_mode=AS_DRAFT · ไม่ขึ้นขาย · สต๊อกตั้งต้นในร่าง 1 ชิ้น — TikTok บังคับ)
 *        ลำดับ: กันซ้ำ (มีบนร้าน/ร่างมีรหัส) → ล็อก 3 นาที → ฝากรูปกับ TikTok (MAIN_IMAGE) → Create Product
 *               → เก็บรหัสในร่าง + รายการบนร้าน (สถานะร่าง · จับคู่สินค้านี้) → ประวัติ (audit tiktok_create)
 *        เจ้าของตรวจ + กรอกช่องบังคับของหมวด + แก้สต๊อกเป็นจำนวนจริง แล้วกดเผยแพร่เองใน Seller Center
 *
 * ตัวประกอบข้อมูลตัวเดียว = lib/tiktok-create-plan (GET กับ POST ใช้ ./load ตัวเดียวกัน — ห้ามประกอบแยก)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { type TtsCreatePreview } from "@/lib/tiktok-create-plan";
import { creatorOf } from "@/lib/platform-create-registry";
import { loadTiktokCreate, type TtsLastAttempt } from "./load";
import { runTiktokCreate } from "./run";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
type Resp = { preview: TtsCreatePreview | null; blockers?: string[]; live?: boolean; mode?: "draft"; platform_id?: string; brand_id?: string | null; shop_account?: import("@/lib/shop-host-brand").ShopAccount; last_attempt?: TtsLastAttempt | null; error: string | null };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const parentId = (request.nextUrl.searchParams.get("parent_sku_id") ?? "").trim();
  if (!parentId) return NextResponse.json({ preview: null, error: "ต้องระบุ parent_sku_id" } satisfies Resp, { status: 400, headers: NO_STORE });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await loadTiktokCreate(supabaseAdmin(), parentId, user?.id ?? null);
  if (!r.ok) return NextResponse.json({ preview: null, error: r.error } satisfies Resp, { status: r.status, headers: NO_STORE });
  return NextResponse.json({ preview: r.preview, blockers: r.blockers, live: !!creatorOf("tiktok")?.live, mode: "draft", platform_id: r.platformId, brand_id: r.brandId, shop_account: r.shopAccount, last_attempt: r.lastAttempt, error: null } satisfies Resp, { headers: NO_STORE });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  if (!creatorOf("tiktok")?.live) return NextResponse.json({ ok: false, error: "ยังไม่เปิดลงสินค้าบน TikTok" }, { status: 403 });
  // stock "erp" + display "onsale" = ใส่ยอดพร้อมขายจากสต๊อกรวม (คิดใหม่ฝั่ง server · ยอด 0 ทั้งหมด = ลงแบบร่างแทน · lib/listing-open-stock · เจ้าของเลือก 2026-12-07)
  let body: { parent_sku_id?: string; display?: string; stock?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: "อ่านข้อมูลไม่ได้" }, { status: 400 }); }
  const parentId = String(body.parent_sku_id ?? "").trim();
  if (!parentId) return NextResponse.json({ ok: false, error: "ต้องระบุ parent_sku_id" }, { status: 400 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actorId = user?.id ?? null; const actorName = user?.email ?? null;
  const admin = supabaseAdmin();
  const r = await runTiktokCreate(admin, { parentId, actorId, actorName, wantLive: body.display === "onsale", stock: body.stock === "erp" ? "erp" : null });
  return NextResponse.json(r.body, { status: r.status });
}
