/**
 * /api/shopee/listing-convert — เปลี่ยนสินค้าเดี่ยวบน Shopee ให้เป็นสินค้ามีตัวเลือก (สี / สี × ไซซ์) · ลิ้นชักสินค้าบนร้าน แท็บ "ตัวเลือก & ราคา"
 * เจ้าของเลือก 2026-12-14 "รอบ 2 · ข้อเสนอ 1, 2, 3, 5, 6, 7" (6 = ร้านอื่นรอบถัดไป)
 *
 *  GET  ?listing_id=  (products.platforms.view) → ดูก่อนส่ง: สินค้าบนร้านตอนนี้ + ตัวเลือกจากระบบ (แผนลงสินค้าใหม่ตัวเดียวกับตัวช่วย)
 *        + SKU ที่ปิดขายในระบบ (ข้อ 2 ไม่ขึ้นร้าน) + โปรที่ติดอยู่ (ข้อ 7: ถาม Shopee สด get_item_promotion → สำรองจากตารางโปรที่ซิงก์ไว้)
 *  POST { listing_id, want: ShopeeConvertWant }  (products.platforms.publish)
 *        → ดึงสดอีกรอบ: ต้องยังไม่มีตัวเลือก + ไม่ติดโปร (ข้อ 1) → แผน planShopeeConvert → ฝากรูปตัวเลือก (ไม่ครบ = ไม่ใส่รูปทั้งชุด)
 *        → v2.product.init_tier_variation ครั้งเดียว → ดึงกลับเช็ก → สำเนาย่อในระบบ → ประวัติ (audit shopee_listing_convert · ทั้งสำเร็จ/ไม่สำเร็จ)
 * ⚠️ ย้อนกลับเป็นสินค้าเดี่ยวไม่ได้ (Shopee) → หน้าต่างถามยืนยันแบบพิมพ์ก่อนส่ง · สต๊อกตัวเลือกใหม่ = 0 (BigSeller ยังคุมสต๊อก) · ไม่แตะชื่อ/รูป/รายละเอียด
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { shopeeErrorText, shopeeGetItemPromotion, shopeeInitTierVariation } from "@/lib/shopee";
import { shopeeListingView, type ShopeeListingView } from "@/lib/shopee-listing-edit";
import { planShopeeConvert, shopeeConvertImageRefs, shopeeConvertResolve, SHOPEE_SELLER_PROMO_URL, type ShopeeConvertPromo, type ShopeeConvertWant } from "@/lib/shopee-convert-plan";
import type { ShopeeCreateDim, ShopeeCreateVariantRow } from "@/lib/shopee-create-plan";
import { isGoneStatus } from "@/lib/platform-listing-health";
import { loadShopeeCreate } from "../create-product/load";
import { loadShopeeListingLive, refetchShopeeLive, saveShopeeSlimCopy, shopeeUploadRef, shopeeWriteEcho } from "../shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Admin = ReturnType<typeof supabaseAdmin>;
export type ShopeeConvertItem = Pick<ShopeeListingView, "itemId" | "name" | "itemSku" | "status" | "hasModel" | "inPromotion" | "price" | "limits">;
export type ShopeeConvertLoadResponse = {
  ok: boolean;
  item: ShopeeConvertItem | null;
  dims: ShopeeCreateDim[];
  variants: ShopeeCreateVariantRow[];
  /** SKU ในระบบที่ไม่ขึ้นร้าน (ปิดใช้ / ปิดขาย) — ข้อ 2 */
  skipped: { code: string; reason: string }[];
  promos: ShopeeConvertPromo[];
  /** ตรวจโปรจากไหน: shopee = ถามร้านสด · synced = ตารางโปรที่ซิงก์ไว้ (ถามร้านไม่ได้) */
  promoCheck: "shopee" | "synced";
  promoBlocked: boolean;
  sellerPromoUrl: string;
  sellerProductUrl: string | null;
  error: string | null;
};
export type ShopeeConvertSendResponse = { ok: boolean; view: ShopeeListingView | null; summary?: string; warnings?: string[]; newSkus?: string[]; error: string | null };

const noStore = { "Cache-Control": "no-store" };
const str = (v: unknown) => (v == null ? "" : String(v)).trim();
const PROMO_TYPE_TH: Record<string, string> = { discount: "โปรลดราคา", flash_sale: "Flash Sale", bundle: "ซื้อหลายชิ้นลด", add_on: "ซื้อเพิ่ม/ของแถม" };

/** โปรที่สินค้าติดอยู่: ถาม Shopee สด → ไม่ได้ = ตารางโปรที่ซิงก์ไว้ (เฉพาะที่ยังไม่จบ) · ชื่อโปรเติมจาก marketing_promotions */
async function loadPromos(admin: Admin, tok: { accessToken: string; shopId: string }, itemId: string): Promise<{ promos: ShopeeConvertPromo[]; source: "shopee" | "synced" }> {
  let live: { type: string; id: string | null; endAt: string | null }[] | null = null;
  try { live = await shopeeGetItemPromotion(tok.accessToken, tok.shopId, itemId); }
  catch (e) { console.warn(`[shopee] get_item_promotion #${itemId}: ${shopeeErrorText(e)}`); }
  const now = Date.now();
  if (live) {
    const ids = live.map((p) => p.id).filter((x): x is string => !!x);
    const { data } = ids.length ? await admin.from("marketing_promotions").select("promo_id, name, kind").eq("platform", "shopee").in("promo_id", ids) : { data: [] };
    const nameOf = new Map(((data ?? []) as { promo_id: string; name: string | null }[]).map((r) => [String(r.promo_id), r.name]));
    return { source: "shopee", promos: live.filter((p) => !p.endAt || Date.parse(p.endAt) > now).map((p) => ({ kind: p.type, id: p.id, name: (p.id && nameOf.get(p.id)) || null, endAt: p.endAt, source: "shopee" as const })) };
  }
  const { data: items } = await admin.from("marketing_promotion_items").select("kind, promo_id").eq("platform", "shopee").eq("item_id", itemId);
  const keys = [...new Set(((items ?? []) as { kind: string; promo_id: string }[]).map((i) => `${i.kind}|${i.promo_id}`))];
  if (!keys.length) return { source: "synced", promos: [] };
  const { data: ps } = await admin.from("marketing_promotions").select("kind, promo_id, name, end_at").eq("platform", "shopee").in("promo_id", keys.map((k) => k.split("|")[1]));
  return {
    source: "synced",
    promos: ((ps ?? []) as { kind: string; promo_id: string; name: string | null; end_at: string | null }[])
      .filter((p) => keys.includes(`${p.kind}|${p.promo_id}`) && (!p.end_at || Date.parse(p.end_at) > now))
      .map((p) => ({ kind: PROMO_TYPE_TH[p.kind] ?? p.kind, id: String(p.promo_id), name: p.name, endAt: p.end_at, source: "synced" as const })),
  };
}

/** ตัวเลือกจากระบบ (แผนลงสินค้าใหม่) + SKU ที่ไม่ขึ้นร้าน */
async function loadSystem(admin: Admin, listingId: string, userId: string | null): Promise<{ ok: true; parentId: string; dims: ShopeeCreateDim[]; variants: ShopeeCreateVariantRow[]; skipped: { code: string; reason: string }[] } | { ok: false; error: string; status: number }> {
  const { data: l } = await admin.from("platform_catalog_listings").select("matched_parent_sku_id").eq("id", listingId).maybeSingle();
  const parentId = str((l as { matched_parent_sku_id?: string } | null)?.matched_parent_sku_id);
  if (!parentId) return { ok: false, error: "ยังไม่ได้จับคู่กับสินค้าในระบบ — จับคู่ก่อน (แท็บจับคู่)", status: 400 };
  const [r, { data: skus }] = await Promise.all([
    loadShopeeCreate(admin, parentId, userId),
    admin.from("skus_v2").select("id, code, is_active, sale_ok").eq("parent_sku_id", parentId).order("code"),
  ]);
  if (!r.ok) return { ok: false, error: r.error, status: r.status };
  const inPlan = new Set(r.preview.variants.map((v) => v.sku_id));
  const skipped = ((skus ?? []) as { id: string; code: string; is_active: boolean | null; sale_ok: boolean | null }[])
    .filter((s) => !inPlan.has(s.id))
    .map((s) => ({ code: s.code, reason: s.is_active === false ? "ปิดใช้ในระบบ" : s.sale_ok === false ? "ปิดขายในระบบ" : "เป็นรหัสหลักของชุด" }));
  return { ok: true, parentId, dims: r.preview.dims, variants: r.preview.variants, skipped };
}

const itemOf = (v: ShopeeListingView): ShopeeConvertItem => ({ itemId: v.itemId, name: v.name, itemSku: v.itemSku, status: v.status, hasModel: v.hasModel, inPromotion: v.inPromotion, price: v.price, limits: v.limits });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const listingId = str(request.nextUrl.searchParams.get("listing_id"));
  const fail = (error: string, status: number) => NextResponse.json({ ok: false, item: null, dims: [], variants: [], skipped: [], promos: [], promoCheck: "synced", promoBlocked: false, sellerPromoUrl: SHOPEE_SELLER_PROMO_URL, sellerProductUrl: null, error } satisfies ShopeeConvertLoadResponse, { status, headers: noStore });
  if (!listingId) return fail("ไม่มี listing_id", 400);
  const admin = supabaseAdmin();
  const r = await loadShopeeListingLive(admin, listingId, user?.id ?? null);
  if (!r.ok) return fail(r.error, r.status);
  const [sys, promo] = await Promise.all([loadSystem(admin, listingId, user?.id ?? null), loadPromos(admin, r, r.itemId)]);
  if (!sys.ok) return fail(sys.error, sys.status);
  const body: ShopeeConvertLoadResponse = {
    ok: true, item: itemOf(r.view), dims: sys.dims, variants: sys.variants, skipped: sys.skipped,
    promos: promo.promos, promoCheck: promo.source, promoBlocked: r.view.inPromotion || promo.promos.length > 0,
    sellerPromoUrl: SHOPEE_SELLER_PROMO_URL, sellerProductUrl: `https://seller.shopee.co.th/portal/product/${encodeURIComponent(r.itemId)}`, error: null,
  };
  return NextResponse.json(body, { headers: noStore });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const reply = (b: ShopeeConvertSendResponse, status = 200) => NextResponse.json(b, { status, headers: noStore });
  let body: { listing_id?: unknown; want?: Partial<ShopeeConvertWant> };
  try { body = await request.json(); } catch { return reply({ ok: false, view: null, error: "invalid JSON" }, 400); }
  const listingId = str(body.listing_id);
  const w = body.want ?? {};
  const want: ShopeeConvertWant = {
    picked: Array.isArray(w.picked) ? w.picked.map(String) : [],
    tierNames: w.tierNames && typeof w.tierNames === "object" ? w.tierNames : undefined,
    valueNames: w.valueNames && typeof w.valueNames === "object" ? w.valueNames : undefined,
    prices: w.prices && typeof w.prices === "object" ? w.prices : undefined,
  };
  if (!listingId || !want.picked.length) return reply({ ok: false, view: null, error: "ข้อมูลไม่ครบ (listing_id + ตัวเลือกที่ติ๊ก)" }, 400);

  const admin = supabaseAdmin();
  const r = await loadShopeeListingLive(admin, listingId, user?.id ?? null);
  if (!r.ok) return reply({ ok: false, view: null, error: r.error }, r.status);
  if (isGoneStatus(r.row.status)) return reply({ ok: false, view: null, error: "สินค้านี้ติดป้าย “ไม่อยู่บนร้านแล้ว” — กดดึงตัวนี้จาก Shopee ก่อน" }, 400);
  const view = r.view;
  if (view.hasModel) return reply({ ok: false, view, error: "บน Shopee สินค้านี้มีตัวเลือกแล้ว (อาจมีคนแก้ใน Seller Centre) — ปิดหน้าต่างแล้วใช้ “เพิ่มสีจากระบบ” แทน" }, 409);
  const [sys, promo] = await Promise.all([loadSystem(admin, listingId, user?.id ?? null), loadPromos(admin, r, r.itemId)]);
  if (!sys.ok) return reply({ ok: false, view, error: sys.error }, sys.status);
  const plan = planShopeeConvert({ view, dims: sys.dims, variants: sys.variants, want, promoBlocked: view.inPromotion || promo.promos.length > 0 });
  if (plan.errors.length || !plan.body) return reply({ ok: false, view, error: plan.errors.join(" · ") }, 400);

  const before = { structure: `สินค้าเดี่ยว (${view.itemSku ?? "ไม่มีรหัส"})` };
  const after = { structure: `${plan.tiers.map((t) => `${t.name} ${t.values.length}`).join(" × ")} · ${plan.rows.length} ตัวเลือก` };
  const audit = (meta: Record<string, unknown>) => writeAudit(admin, {
    action: "update", entityType: "platform_catalog", entityId: r.row.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { changes: auditDiff(before, after).map((c) => ({ ...c, label: "โครงตัวเลือก" })), source: "shopee_listing_convert", item_id: r.itemId, shop_id: r.shopId, parent_sku_id: sys.parentId, old_item_sku: view.itemSku, new_skus: plan.newSkus, want, ...meta },
  });

  // ฝากรูปตัวเลือก (ไม่บังคับ — ฝากไม่ครบ = ไม่ใส่รูปทั้งชุด เติมทีหลังได้)
  const ratio = view.imageRatio === "3:4" ? "3:4" as const : "1:1" as const;
  const idOf = new Map<string, string>();
  let imgErr: string | null = null;
  for (const ref of shopeeConvertImageRefs(plan.body)) {
    try { idOf.set(ref, (await shopeeUploadRef(ref, ratio)).imageId); }
    catch (e) { imgErr = (e as Error).message; break; }
  }
  const resolved = shopeeConvertResolve(plan.body, idOf);
  const warnings = [...plan.warnings];
  if (plan.optionImages && !resolved.optionImages) warnings.push(`ฝากรูปตัวเลือกไม่สำเร็จ${imgErr ? ` (${imgErr})` : ""} — ขึ้นร้านแบบไม่มีรูปตัวเลือก เติมทีหลังด้วย “อัปเดตให้ตรง”`);

  const sent = { item_id: Number(r.itemId), ...resolved.body };
  let echo: ReturnType<typeof shopeeWriteEcho>;
  try { echo = shopeeWriteEcho(await shopeeInitTierVariation(r.accessToken, r.shopId, sent)); }
  catch (e) {
    const error = shopeeErrorText(e);
    await audit({ ok: false, error, raw_error: (e as Error).message, sent });
    return reply({ ok: false, view, error: `เปลี่ยนเป็นสินค้ามีตัวเลือกไม่สำเร็จ: ${error} — สินค้าบนร้านยังเหมือนเดิม` }, 502);
  }
  if (echo.show) warnings.push(`Shopee แจ้ง: ${echo.show}`);

  // ดึงกลับเช็ก: มีตัวเลือกครบตามที่ส่ง
  const want_n = plan.rows.length;
  const fresh = await refetchShopeeLive(r.accessToken, r.shopId, r.itemId, (l) => (l.models?.models.length ?? 0) >= want_n);
  const fv = fresh ? shopeeListingView(fresh.base, fresh.models, view.limits) : null;
  if (!fv) warnings.push("Shopee ตอบรับแล้ว แต่ดึงข้อมูลกลับมาเช็กไม่ได้ — กด “ดึงตัวนี้จาก Shopee” แล้วเช็กใน Seller Centre");
  else if (fv.models.length < want_n) warnings.push(`Shopee รับคำสั่งแล้ว แต่ตอนนี้เห็น ${fv.models.length}/${want_n} ตัวเลือก — กด “ดึงตัวนี้จาก Shopee” ภายหลังเพื่อยืนยัน`);
  if (fresh) { const err = await saveShopeeSlimCopy(admin, r.row, fresh); if (err) warnings.push(`บันทึกสำเนาในระบบไม่สำเร็จ: ${err}`); }
  const summary = `เปลี่ยนเป็นสินค้ามีตัวเลือกแล้ว (${after.structure})`;
  await audit({ ok: true, summary, warnings, option_images: resolved.optionImages, refreshed: !!fresh, shopee_response: echo.response, sent });
  return reply({ ok: true, view: fv ?? view, summary, warnings, newSkus: plan.newSkus, error: null });
}
