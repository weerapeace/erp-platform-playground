/**
 * ชื่อแบรนด์ที่ส่งขึ้นแต่ละร้าน (ของกลาง lib/shop-brand-names) — ป๊อป "ชื่อบนร้าน" ในหน้า /master/brands
 * GET /api/brands/shop-names?brand_id=   → ค่าที่ตั้งไว้ + ค่าที่ระบบจะส่งถ้าไม่ตั้ง (อัตโนมัติ · มาจากไหน) ต่อร้าน
 * PUT /api/brands/shop-names { brand_id, names: { lazada?, shopee?, tiktok? } }  → บันทึก (ว่าง = กลับไปอัตโนมัติ)
 *     คืน before (ค่าเดิม) ให้หน้าเว็บกด "ย้อนกลับ" = PUT ค่าเดิมกลับ · จด audit (changes: auditDiff)
 * เก็บ ui_config key "shop_brand_names" (ก้อนเดียวทุกแบรนด์) · แบรนด์ใน ERP (ตาราง brands) ไม่แตะ
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import {
  BRAND_SHOPS, SHOP_BRAND_LEARN_PATH, SHOP_BRAND_NAMES_KEY, loadShopBrandSetting, resolveShopBrand, shopBrandNamesOf, withShopBrandNames, type BrandShop,
} from "@/lib/shop-brand-names";

export const dynamic = "force-dynamic";

const SHOP_CODE: Record<BrandShop, string> = { lazada: "lazada", shopee: "shopee", tiktok: "tiktok" };

export type ShopBrandNameRow = { shop: BrandShop; setting: string | null; auto: { name: string | null; noBrand: boolean; src: string } };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const brandId = (request.nextUrl.searchParams.get("brand_id") ?? "").trim();
  if (!brandId) return NextResponse.json({ error: "ไม่พบแบรนด์" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: pfs } = await admin.from("erp_platforms").select("id, code").in("code", Object.values(SHOP_CODE));
  const pfId = new Map(((pfs ?? []) as { id: string; code: string }[]).map((p) => [p.code, p.id]));
  const rows: ShopBrandNameRow[] = await Promise.all(BRAND_SHOPS.map(async (shop) => {
    const info = await loadShopBrandSetting(admin, { shop, brandId, platformId: pfId.get(SHOP_CODE[shop]) ?? null, learnPath: SHOP_BRAND_LEARN_PATH[shop] });
    // ค่าอัตโนมัติ = ไม่นับค่าที่ตั้งไว้ (โชว์เป็นตัวจาง ๆ ในช่องว่าง)
    const auto = resolveShopBrand({ shop, erpName: info.erpName, learned: info.learned, learnedCount: info.learnedCount });
    return { shop, setting: info.setting, auto: { name: auto.name, noBrand: auto.noBrand, src: auto.src } };
  }));
  return NextResponse.json({ brand_id: brandId, rows, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: { brand_id?: string; names?: Record<string, unknown> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const brandId = String(body.brand_id ?? "").trim();
  const names = body.names && typeof body.names === "object" ? body.names : null;
  if (!brandId || !names) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: b } = await admin.from("brands").select("id, name").eq("id", brandId).maybeSingle();
  if (!b) return NextResponse.json({ error: "ไม่พบแบรนด์" }, { status: 400 });
  const { data: cfg } = await admin.from("ui_config").select("value").eq("key", SHOP_BRAND_NAMES_KEY).maybeSingle();
  const curValue = (cfg as { value?: unknown } | null)?.value ?? null;
  const before = shopBrandNamesOf(curValue)[brandId] ?? {};
  const next = withShopBrandNames(curValue, brandId, Object.fromEntries(BRAND_SHOPS.filter((s) => s in names).map((s) => [s, names[s]])));
  const after = next.brands[brandId] ?? {};
  const full = (o: Partial<Record<BrandShop, string>>) => Object.fromEntries(BRAND_SHOPS.map((s) => [s, o[s] ?? null]));
  const changes = auditDiff(full(before), full(after));
  if (!changes.length) return NextResponse.json({ brand_id: brandId, names: full(after), before: full(before), changed: false, error: null });
  const { error } = await admin.from("ui_config").upsert({ key: SHOP_BRAND_NAMES_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAudit(admin, {
    action: "update", entityType: "brand", entityId: brandId, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { source: "shop_brand_names", name: (b as { name?: string }).name ?? null, changes },
  });
  return NextResponse.json({ brand_id: brandId, names: full(after), before: full(before), changed: true, error: null });
}
