/**
 * ปุ่ม "ดึงยอดจากร้านตอนนี้" ในหน้าสต็อกขายออนไลน์ (ข้อเสนอ 4) — ⚠️ อ่านจากร้านอย่างเดียว ไม่ส่ง/แก้อะไรบนร้าน
 *   GET  → ร้านที่เชื่อมอยู่ [{ platform, brand_id, brand_name }]
 *   POST { platform, brand_id } → Lazada/Shopee = ดึงเฉพาะตัวที่เปลี่ยน · LINE = ทั้งร้าน (ตัวเดียวกับตัวตั้งเวลา /api/cron/catalog-refresh)
 *        TikTok ไม่ผ่านที่นี่ — หน้าเว็บเรียก /api/tiktok-shop/sync-products ต่อกันเองจนครบ (ตัวเดียวกับปุ่มดึงสินค้าในหน้าสินค้าบนแพลตฟอร์ม)
 * สิทธิ์ products.platforms.edit (เท่ากับปุ่มดึงสินค้าเดิม) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor } from "@/lib/audit";
import { getPlatformId } from "../../lazada/shared";
import { lazadaConnectedBrandIds } from "../../lazada/orders-sync";
import { shopeeConnectedBrandIds } from "../../shopee/orders-sync";
import { lineConnectedBrandIds } from "../../line-shopping/orders-sync";
import { ttsConnectedBrandIds } from "../../tiktok-shop/shared";
import { shopeeConfigured } from "@/lib/shopee";
import { refreshShopChanged, type RefreshPlatform } from "../../platform-catalog/refresh-changed";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const BUDGET_MS = 45_000;

type ShopRef = { platform: "lazada" | "shopee" | "line_shopping" | "tiktok"; brand_id: string; brand_name: string | null };

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [lz, sp, ln, tt] = await Promise.all(["lazada", "shopee", "line_shopping", "tiktok"].map((c) => getPlatformId(admin, c)));
  const lists = await Promise.all([
    lz ? lazadaConnectedBrandIds(admin, lz).catch(() => []) : [],
    sp && shopeeConfigured() ? shopeeConnectedBrandIds(admin, sp).catch(() => []) : [],
    ln ? lineConnectedBrandIds(admin, ln).catch(() => []) : [],
    tt ? ttsConnectedBrandIds(admin, tt).catch(() => []) : [],
  ]);
  const codes = ["lazada", "shopee", "line_shopping", "tiktok"] as const;
  const brandIds = [...new Set(lists.flat())];
  const { data: brands } = brandIds.length ? await admin.from("brands").select("id, name").in("id", brandIds) : { data: [] };
  const nameOf = new Map(((brands ?? []) as { id: string; name: string }[]).map((b) => [b.id, b.name]));
  const shops: ShopRef[] = codes.flatMap((c, i) => (lists[i] as string[]).map((b) => ({ platform: c, brand_id: b, brand_name: nameOf.get(b) ?? null })));
  return NextResponse.json({ shops });
}

const REFRESHABLE: RefreshPlatform[] = ["lazada", "shopee", "line_shopping"];

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { platform?: string; brand_id?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const platform = body.platform as RefreshPlatform;
  if (!REFRESHABLE.includes(platform) || !body.brand_id) return NextResponse.json({ error: "เลือกร้านไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const result = await refreshShopChanged(admin, { platform, brandId: body.brand_id, budgetMs: BUDGET_MS });
  await writeAuditFor(request, admin, {
    action: "refresh", entityType: "platform_catalog_listings", entityId: null,
    metadata: { what: "online_stock.refresh_from_shop", platform, brand_id: body.brand_id, saved: result.saved, done: result.done, error: result.error },
  });
  return NextResponse.json(result, { status: result.error && !result.saved ? 502 : 200 });
}
