/**
 * ชื่อแบรนด์ที่ส่งขึ้นแต่ละร้าน (ของกลาง lib/shop-brand-names) — ป๊อป "ชื่อบนร้าน" ในหน้า /master/brands
 * GET /api/brands/shop-names?brand_id=   → ค่าที่ตั้งไว้ + ค่าที่ระบบจะส่งถ้าไม่ตั้ง (อัตโนมัติ · มาจากไหน) ต่อร้าน
 * PUT /api/brands/shop-names { brand_id, names: { lazada?, shopee?, tiktok? } }  → บันทึก (ว่าง = กลับไปอัตโนมัติ)
 *     คืน before (ค่าเดิม) ให้หน้าเว็บกด "ย้อนกลับ" = PUT ค่าเดิมกลับ · จด audit (changes: auditDiff)
 * เก็บ ui_config key "shop_brand_names" (ก้อนเดียวทุกแบรนด์) · แบรนด์ใน ERP (ตาราง brands) ไม่แตะ
 * + "ขายผ่านร้านของแบรนด์" (เจ้าของสั่ง 2026-12-14 · lib/shop-host-brand · ui_config "shop_host_brands"):
 *   GET คืน rows[].host (แบรนด์เจ้าของร้านที่ตั้งไว้ · null = ร้านของตัวเอง) + rows[].connected (แบรนด์นี้เชื่อมร้านเองไหม) + host_options (แบรนด์ที่เชื่อมร้านนั้นอยู่)
 *   PUT { hosts: { shopee?, lazada?, tiktok? } } (ว่าง = ร้านของตัวเอง) · คืน before_hosts ให้ย้อนกลับ · จด audit แยก source "shop_host_brands"
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import {
  BRAND_SHOPS, SHOP_BRAND_LEARN_PATH, SHOP_BRAND_NAMES_KEY, loadShopBrandSetting, resolveShopBrand, shopBrandNamesOf, withShopBrandNames, type BrandShop,
} from "@/lib/shop-brand-names";
import { HOST_SHOPS, SHOP_HOST_BRANDS_KEY, shopHostBrandsOf, withShopHostBrands, type HostShop } from "@/lib/shop-host-brand";

export const dynamic = "force-dynamic";

const SHOP_CODE: Record<BrandShop, string> = { lazada: "lazada", shopee: "shopee", tiktok: "tiktok" };

export type ShopBrandNameRow = {
  shop: BrandShop; setting: string | null; auto: { name: string | null; noBrand: boolean; src: string };
  /** ขายผ่านร้านของแบรนด์ไหน (null = ร้านของตัวเอง) · connected = แบรนด์นี้เชื่อมร้านนี้เองแล้ว */
  host: string | null; connected: boolean;
};
export type ShopHostOption = { id: string; name: string; shops: Partial<Record<HostShop, string | null>> };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const brandId = (request.nextUrl.searchParams.get("brand_id") ?? "").trim();
  if (!brandId) return NextResponse.json({ error: "ไม่พบแบรนด์" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: pfs } = await admin.from("erp_platforms").select("id, code").in("code", Object.values(SHOP_CODE));
  const pfId = new Map(((pfs ?? []) as { id: string; code: string }[]).map((p) => [p.code, p.id]));
  const codeOfPf = new Map([...pfId.entries()].map(([c, id]) => [id, c]));
  // ร้านที่เชื่อมอยู่ (ทุกแบรนด์) → ตัวเลือก "ขายผ่านร้านของแบรนด์" + แบรนด์นี้เชื่อมเองไหม
  const [{ data: creds }, { data: hostCfg }] = await Promise.all([
    admin.from("platform_credentials").select("brand_id, platform_id, meta").in("platform_id", [...pfId.values()]),
    admin.from("ui_config").select("value").eq("key", SHOP_HOST_BRANDS_KEY).maybeSingle(),
  ]);
  const hosts = shopHostBrandsOf((hostCfg as { value?: unknown } | null)?.value)[brandId] ?? {};
  const conn = ((creds ?? []) as { brand_id: string; platform_id: string; meta: Record<string, unknown> | null }[]).filter((c) => c.meta?.stage === "connected" || (c.meta && !("stage" in c.meta)));
  const optIds = [...new Set(conn.map((c) => c.brand_id))];
  const { data: bs } = optIds.length ? await admin.from("brands").select("id, name").in("id", optIds) : { data: [] };
  const host_options: ShopHostOption[] = ((bs ?? []) as { id: string; name: string | null }[]).map((b) => ({
    id: b.id, name: b.name ?? "—",
    shops: Object.fromEntries(conn.filter((c) => c.brand_id === b.id).map((c) => [codeOfPf.get(c.platform_id) ?? "", String(c.meta?.shop_name ?? c.meta?.seller_name ?? "") || null]).filter(([k]) => k)),
  })).sort((a, b) => a.name.localeCompare(b.name));
  const rows: ShopBrandNameRow[] = await Promise.all(BRAND_SHOPS.map(async (shop) => {
    const info = await loadShopBrandSetting(admin, { shop, brandId, platformId: pfId.get(SHOP_CODE[shop]) ?? null, learnPath: SHOP_BRAND_LEARN_PATH[shop] });
    // ค่าอัตโนมัติ = ไม่นับค่าที่ตั้งไว้ (โชว์เป็นตัวจาง ๆ ในช่องว่าง)
    const auto = resolveShopBrand({ shop, erpName: info.erpName, learned: info.learned, learnedCount: info.learnedCount });
    const host = (hosts as Partial<Record<string, string>>)[shop] ?? null;
    const connected = conn.some((c) => c.brand_id === brandId && codeOfPf.get(c.platform_id) === SHOP_CODE[shop]);
    return { shop, setting: info.setting, auto: { name: auto.name, noBrand: auto.noBrand, src: auto.src }, host, connected };
  }));
  return NextResponse.json({ brand_id: brandId, rows, host_options, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: { brand_id?: string; names?: Record<string, unknown>; hosts?: Record<string, unknown> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const brandId = String(body.brand_id ?? "").trim();
  const names = body.names && typeof body.names === "object" ? body.names : null;
  const hostsIn = body.hosts && typeof body.hosts === "object" ? body.hosts : null;
  if (!brandId || (!names && !hostsIn)) return NextResponse.json({ error: "ข้อมูลไม่ครบ" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: b } = await admin.from("brands").select("id, name").eq("id", brandId).maybeSingle();
  if (!b) return NextResponse.json({ error: "ไม่พบแบรนด์" }, { status: 400 });
  // ขายผ่านร้านของแบรนด์ (แยกก้อนค่าตั้ง · จด audit แยก)
  const fullH = (o: Partial<Record<HostShop, string>>) => Object.fromEntries(HOST_SHOPS.map((s) => [s, o[s] ?? null]));
  let hostRes: { before_hosts: Record<string, string | null>; hosts: Record<string, string | null>; hosts_changed: boolean } | null = null;
  if (hostsIn) {
    const { data: hc } = await admin.from("ui_config").select("value").eq("key", SHOP_HOST_BRANDS_KEY).maybeSingle();
    const curH = (hc as { value?: unknown } | null)?.value ?? null;
    const beforeH = shopHostBrandsOf(curH)[brandId] ?? {};
    const nextH = withShopHostBrands(curH, brandId, Object.fromEntries(HOST_SHOPS.filter((s) => s in hostsIn).map((s) => [s, hostsIn[s]])));
    const afterH = nextH.brands[brandId] ?? {};
    const ids = [...new Set(Object.values(afterH))];
    if (ids.length) {
      const { data: ok } = await admin.from("brands").select("id").in("id", ids);
      if ((ok ?? []).length !== ids.length) return NextResponse.json({ error: "ไม่พบแบรนด์ร้านที่เลือก" }, { status: 400 });
    }
    const hChanges = auditDiff(fullH(beforeH), fullH(afterH));
    if (hChanges.length) {
      const { error: he } = await admin.from("ui_config").upsert({ key: SHOP_HOST_BRANDS_KEY, value: nextH, updated_at: new Date().toISOString() }, { onConflict: "key" });
      if (he) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
      await writeAudit(admin, { action: "update", entityType: "brand", entityId: brandId, actorId: user?.id ?? null, actorName: user?.email ?? null,
        metadata: { source: "shop_host_brands", name: (b as { name?: string }).name ?? null, changes: hChanges } });
    }
    hostRes = { before_hosts: fullH(beforeH), hosts: fullH(afterH), hosts_changed: hChanges.length > 0 };
  }
  if (!names) return NextResponse.json({ brand_id: brandId, names: null, before: null, changed: !!hostRes?.hosts_changed, ...hostRes, error: null });
  const { data: cfg } = await admin.from("ui_config").select("value").eq("key", SHOP_BRAND_NAMES_KEY).maybeSingle();
  const curValue = (cfg as { value?: unknown } | null)?.value ?? null;
  const before = shopBrandNamesOf(curValue)[brandId] ?? {};
  const next = withShopBrandNames(curValue, brandId, Object.fromEntries(BRAND_SHOPS.filter((s) => s in names).map((s) => [s, names[s]])));
  const after = next.brands[brandId] ?? {};
  const full = (o: Partial<Record<BrandShop, string>>) => Object.fromEntries(BRAND_SHOPS.map((s) => [s, o[s] ?? null]));
  const changes = auditDiff(full(before), full(after));
  if (!changes.length) return NextResponse.json({ brand_id: brandId, names: full(after), before: full(before), changed: !!hostRes?.hosts_changed, ...hostRes, error: null });
  const { error } = await admin.from("ui_config").upsert({ key: SHOP_BRAND_NAMES_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAudit(admin, {
    action: "update", entityType: "brand", entityId: brandId, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { source: "shop_brand_names", name: (b as { name?: string }).name ?? null, changes },
  });
  return NextResponse.json({ brand_id: brandId, names: full(after), before: full(before), changed: true, ...hostRes, error: null });
}
