/**
 * ตัวส่งสินค้าขึ้นร้าน (ย้ายจาก POST ./route.ts · 2026-12-03) — Shopee: ลงแบบปิดขาย + สต๊อก 0 · wantOnSale = เปิดขายต่อทันที
 *   ใช้ที่: POST ./route.ts (ปุ่มตัวช่วยลงสินค้า) · ประตู Claude publish_listing (lib/listing-publish-server)
 *   ห้ามทำตัวส่งตัวที่ 2 — แก้ขั้นตอนลงร้านที่นี่ที่เดียว · ตัวตรวจสิทธิ์อยู่ที่ผู้เรียก
 */
import { writeAudit } from "@/lib/audit";
import { ShopeeApiError, shopeeAddItem, shopeeErrorText, shopeeInitTierVariation, shopeeItemToCatalogItem, shopeeUnlistItems } from "@/lib/shopee";
import { shopeeUnlistErrors } from "@/lib/shopee-listing-edit";
import { SHOPEE_BRAND_REJECTS_KEY, isShopeeBrandInvalid, shopeeCreateDescImageRefs, shopeeCreateMainImageRefs, shopeeCreateOptionImageRefs, shopeeCreateResolve, withShopeeBrandReject } from "@/lib/shopee-create-plan";
import { upsertCatalogListings, type CatalogSyncItem } from "@/lib/platform-catalog-sync";
import { type CreateStep } from "@/lib/platform-create-registry";
import { loadShopeeCreate } from "./load";
import { refetchShopeeLive, shopeeUploadRef, shopeeWriteEcho } from "../shared";
import { guardNotOnShop } from "../../platform-catalog/refresh-changed";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import type { CreateRunResult } from "@/lib/platform-create-registry";
import { applyShopeeOpenStock, openStockResult, openStockSummary, type OpenStockPlan } from "@/lib/listing-open-stock";
import { loadOpenStockPlan, markErpStock } from "@/lib/listing-open-stock-server";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Shopee: รออย่างน้อย 5 วิ หลังสร้างสินค้า ก่อนสร้างตัวเลือก */
const TIER_WAIT_MS = 6000;
/** Shopee ตอบปฏิเสธชัดเจน (เช่น error_param) = แน่ใจว่ายังไม่ได้สร้าง · เน็ต/ระบบ Shopee ขัดข้อง = ไม่แน่ใจ */
const surelyNotCreated = (e: unknown) => e instanceof ShopeeApiError && !!e.code && !/^(error_server|error_inner|error_network|error_unknown|http_5|http_0)/i.test(e.code) && e.httpStatus < 500;
const J = (body: Record<string, unknown>, init?: { status?: number; headers?: Record<string, string> }): CreateRunResult => ({ status: init?.status ?? 200, body });

/** ข้อ F (เจ้าของเลือก 2026-12-14): จด/ลบ "หมวดนี้ Shopee ปัดแบรนด์นี้" — ครั้งหน้าอัตโนมัติใส่ไม่มีแบรนด์ (ui_config SHOPEE_BRAND_REJECTS_KEY) · พลาด = ข้าม (ไม่ล้มงาน) */
async function noteBrandReject(admin: ReturnType<typeof supabaseAdmin>, categoryId: string | null, brandId: number, on: boolean, actorId: string | null, actorName: string | null) {
  if (!categoryId || !(brandId > 0)) return;
  try {
    const { data } = await admin.from("ui_config").select("value").eq("key", SHOPEE_BRAND_REJECTS_KEY).maybeSingle();
    const cur = (data as { value?: unknown } | null)?.value ?? null;
    const had = !!(cur && typeof cur === "object" && (cur as Record<string, Record<string, unknown> | undefined>)[categoryId]?.[String(brandId)]);
    if (had === on) return;
    const next = withShopeeBrandReject(cur, categoryId, brandId, on);
    await admin.from("ui_config").upsert({ key: SHOPEE_BRAND_REJECTS_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
    await writeAudit(admin, { action: "update", entityType: "platform_settings", entityId: null, actorId, actorName,
      metadata: { source: "shopee_brand_rejects", category_id: categoryId, brand_id: brandId, changes: [{ field: `rejected:${categoryId}:${brandId}`, old: had, new: on }] } });
  } catch (e) { console.warn(`[shopee create] จดหมวดที่ปัดแบรนด์ไม่ได้: ${(e as Error).message}`); }
}

export async function runShopeeCreate(admin: ReturnType<typeof supabaseAdmin>, a: { parentId: string; actorId: string | null; actorName: string | null; wantOnSale: boolean; stock?: "erp" | null }): Promise<CreateRunResult> {
  const { parentId, actorId, actorName } = a;
  let wantOnSale = a.wantOnSale;

  // สถานะทีละขั้น (ตัวช่วยลงสินค้าโชว์ให้เห็นว่าผ่าน/ไม่ผ่านขั้นไหน)
  const steps: CreateStep[] = [];
  const done = (key: string, label: string, detail?: string) => steps.push({ key, label, state: "ok", ...(detail ? { detail } : {}) });
  const bad = (key: string, label: string, detail: string) => steps.push({ key, label, state: "fail", detail });
  const stop = (error: string, status: number) => J({ ok: false, error, steps }, { status });

  // 🛡️ กันลงซ้ำ (เจ้าของเลือก 2026-11-21 · บั๊ก LY22): เช็กกับร้านก่อน — ดึงเฉพาะตัวที่เปลี่ยนแล้วจับคู่ (ลงทางอื่น เช่น BigSeller แล้วระบบยังไม่รู้) · app/api/platform-catalog/refresh-changed
  const shopGuard = await guardNotOnShop(admin, "shopee", "Shopee", parentId, 10_000);
  if (shopGuard) { bad("shop_check", "เช็กกับร้าน", shopGuard.error); return stop(shopGuard.error, shopGuard.status); }
  done("shop_check", "เช็กกับร้าน", "ยังไม่มีสินค้านี้บนร้าน");

  const r = await loadShopeeCreate(admin, parentId, actorId);
  if (!r.ok) { bad("check", "ตรวจข้อมูล", r.error); return stop(r.error, r.status); }
  if (r.preview.on_shop) { const e = `มีบน Shopee แล้ว (#${r.preview.on_shop}) — ไม่สร้างซ้ำ`; bad("check", "ตรวจข้อมูล", e); return stop(e, 409); }
  if (r.blockers.length) { const e = r.blockers.join(" · "); bad("check", "ตรวจข้อมูล", e); return stop(e, 400); }
  if (r.preview.missing.length) { const e = `ข้อมูลยังไม่ครบ: ${r.preview.missing.join(" · ")}`; bad("check", "ตรวจข้อมูล", e); return stop(e, 400); }
  if (!r.token || !r.brandId) { const e = "แบรนด์นี้ยังเชื่อม Shopee ไม่ได้"; bad("check", "ตรวจข้อมูล", e); return stop(e, 400); }
  const { platformId, brandId, token } = r;
  const pv = r.preview;
  // เปิดขายเลย + ยอดจากสต๊อกรวม (เจ้าของเลือก 2026-12-07 ข้อ 2): ยอด 0 ทุกตัว = ลงแบบปิดไว้ (ไม่ล้มงาน) · ตัวที่ 0 = ขึ้นหมด
  let openStock: OpenStockPlan | null = null;
  let payload = r.payload;
  if (wantOnSale && a.stock === "erp") {
    openStock = (await loadOpenStockPlan(admin, { shop: "shopee", brandId, codes: pv.variants.map((v) => v.code) })).plan;
    if (openStock.canOpen) payload = applyShopeeOpenStock(r.payload, openStock.bySku);
    else { steps.push({ key: "stock", label: "สต๊อกจากระบบ", state: "skip", detail: `${openStock.reason} — ลงแบบปิดขายไว้ก่อน` }); wantOnSale = false; }
  }
  done("check", "ตรวจข้อมูล", `${pv.variants.length} ตัวเลือก · หมวด ${pv.category.id} · ${openStock?.canOpen ? `สต๊อกจากระบบ (${openStockSummary(openStock)})` : "ปิดขาย + สต๊อก 0"}`);

  // 🔒 ล็อก (กันกดซ้ำ/ลงพร้อมกัน) — ช่องเดิมของร่าง · ค้างเกิน 3 นาที = หลุด ลองใหม่ได้ (แบบเดียวกับ TikTok/LINE)
  await admin.from("platform_listing_drafts").upsert({ parent_sku_id: parentId, platform_id: platformId }, { onConflict: "parent_sku_id,platform_id", ignoreDuplicates: true });
  const lockAt = new Date();
  const staleIso = new Date(lockAt.getTime() - 3 * 60 * 1000).toISOString();
  const { data: claimed } = await admin.from("platform_listing_drafts")
    .update({ last_sync_status: "creating", last_synced_at: lockAt.toISOString(), last_error: null })
    .eq("parent_sku_id", parentId).eq("platform_id", platformId).is("platform_product_id", null)
    .or(`last_sync_status.is.null,last_sync_status.neq.creating,last_synced_at.lt.${staleIso}`)
    .select("id");
  if (!claimed?.length) { const e = "กำลังสร้างสินค้านี้บน Shopee อยู่ (มีการกดไปแล้ว) — รอ 1-2 นาที แล้วดูใน Seller Centre ก่อนลองใหม่"; bad("lock", "กันกดซ้ำ", e); return stop(e, 409); }
  const audit = (meta: Record<string, unknown>) => writeAudit(admin, {
    action: "create", entityType: "platform_catalog", entityId: null, actorId, actorName,
    metadata: { source: "shopee_create", parent_sku_id: parentId, brand_id: brandId, shop_id: token.shopId, steps, ...meta },
  });
  const fail = async (msg: string, status = 400, meta: Record<string, unknown> = {}) => {
    await admin.from("platform_listing_drafts").update({ last_sync_status: "failed", last_error: msg.slice(0, 500), last_synced_at: new Date().toISOString() }).eq("parent_sku_id", parentId).eq("platform_id", platformId);
    await audit({ ok: false, error: msg, ...meta });
    return stop(msg, status);
  };

  // 1) ฝากรูปสินค้า (บังคับ) → รูปตัวเลือก (ไม่บังคับ — ไม่ครบ = ไม่ใส่รูปตัวเลือก)
  const idOf = new Map<string, string>();
  const mainRefs = shopeeCreateMainImageRefs(payload);
  for (const ref of mainRefs) {
    try { idOf.set(ref, (await shopeeUploadRef(ref)).imageId); }
    catch (e) {
      bad("images", `ฝากรูป ${idOf.size}/${mainRefs.length}`, (e as Error).message);
      return fail(`ฝากรูปกับ Shopee ไม่สำเร็จ (${idOf.size + 1}/${mainRefs.length}): ${(e as Error).message} — ยังไม่ได้สร้างสินค้า`, 502);
    }
  }
  done("images", `ฝากรูป ${idOf.size}/${mainRefs.length}`);
  const optRefs = shopeeCreateOptionImageRefs(payload).filter((ref) => !idOf.has(ref));
  let optErr: string | null = null;
  for (const ref of optRefs) {
    try { idOf.set(ref, (await shopeeUploadRef(ref)).imageId); }
    catch (e) { optErr = (e as Error).message; break; }
  }
  // รูปในรายละเอียด (ไม่บังคับ) — ฝากไม่ได้ = ตัดรูปนั้น · ไม่เหลือ = ส่งข้อความอย่างเดียว
  const descRefs = shopeeCreateDescImageRefs(payload);
  let descErr: string | null = null;
  for (const ref of descRefs.filter((x) => !idOf.has(x))) {
    try { idOf.set(ref, (await shopeeUploadRef(ref, "raw")).imageId); }   // คงสัดส่วนเดิม (ไม่บีบจัตุรัส)
    catch (e) { descErr = (e as Error).message; }
  }
  const descOk = descRefs.filter((x) => idOf.has(x)).length;
  if (descRefs.length) {
    if (descOk === descRefs.length) done("desc_images", `ฝากรูปในรายละเอียด ${descOk}/${descRefs.length}`);
    else steps.push({ key: "desc_images", label: `ฝากรูปในรายละเอียด ${descOk}/${descRefs.length}`, state: "skip", detail: descOk ? `ฝากไม่ได้บางรูป (${descErr ?? "ไม่ทราบสาเหตุ"}) — ส่งเท่าที่ฝากได้` : `ฝากไม่ได้ (${descErr ?? "ไม่ทราบสาเหตุ"}) — ส่งเป็นข้อความอย่างเดียว` });
  }
  const resolved = shopeeCreateResolve(payload, idOf);
  if (payload.tier && shopeeCreateOptionImageRefs(payload).length) {
    if (resolved.optionImages) done("option_images", "รูปตัวเลือก (สี)");
    else steps.push({ key: "option_images", label: "รูปตัวเลือก (สี)", state: "skip", detail: `ไม่ใส่รูปตัวเลือก${optErr ? ` (${optErr})` : ""} — เติมทีหลังใน Seller Centre ได้` });
  }

  // 2) สร้างสินค้า (ปิดขาย · สต๊อก 0) — ไม่ลองซ้ำอัตโนมัติ (กันสร้างซ้ำ)
  let itemId: string;
  let addEcho: ReturnType<typeof shopeeWriteEcho>;
  try {
    const created = await shopeeAddItem(token.accessToken, token.shopId, resolved.add_item);
    itemId = created.itemId; addEcho = shopeeWriteEcho(created.raw);
  } catch (e) {
    bad("create", "สร้างสินค้าบน Shopee", shopeeErrorText(e));
    if (isShopeeBrandInvalid(shopeeErrorText(e)) || isShopeeBrandInvalid((e as Error).message)) await noteBrandReject(admin, pv.category.id, pv.brand.id, true, actorId, actorName);
    const tail = surelyNotCreated(e) ? "ยังไม่ได้สร้างสินค้าบน Shopee — แก้ตามนี้แล้วกดลงใหม่ได้" : "ถ้าไม่แน่ใจว่าสร้างไปแล้วหรือยัง ให้ดูใน Seller Centre (สินค้าที่ปิดขาย) ก่อนลองใหม่";
    return fail(`Shopee ไม่รับ: ${shopeeErrorText(e)} — ${tail}`, 502, { raw_error: (e as Error).message, raw_code: (e as { code?: string }).code ?? null, uploaded: idOf.size });
  }
  if (pv.brand.id > 0) await noteBrandReject(admin, pv.category.id, pv.brand.id, false, actorId, actorName);   // ผ่านแล้ว = หมวดนี้รับแบรนด์นี้ (ลบที่เคยจดว่าปัด)
  done("create", "สร้างสินค้าบน Shopee (ปิดขาย)", `#${itemId}${addEcho.show ? ` · Shopee แจ้ง: ${addEcho.show}` : ""}`);
  // เก็บรหัสทันที (กันกดซ้ำแล้วสร้างซ้ำ แม้ขั้นถัดไปพัง)
  await admin.from("platform_listing_drafts").update({ platform_product_id: itemId, status: "published", last_sync_status: resolved.tier ? "creating" : "created_unlisted", last_synced_at: new Date().toISOString(), last_error: null })
    .eq("parent_sku_id", parentId).eq("platform_id", platformId);

  // 3) ตัวเลือก (สี/แบบ) — รอตามที่ Shopee กำหนด แล้วลองได้ 3 ครั้ง
  let tierError: string | null = null;
  let tierResp: unknown = null;
  if (resolved.tier) {
    await sleep(TIER_WAIT_MS);
    for (let i = 0; i < 3; i++) {
      try { tierResp = shopeeWriteEcho(await shopeeInitTierVariation(token.accessToken, token.shopId, { item_id: Number(itemId), ...resolved.tier })).response; tierError = null; break; }
      catch (e) { tierError = shopeeErrorText(e); if (i < 2) await sleep(5000); }
    }
    if (tierError) bad("variants", `สร้างตัวเลือก ${pv.variants.length} ตัว`, tierError);
    else done("variants", `สร้างตัวเลือก ${pv.variants.length} ตัว`, pv.dims.map((d) => `${d.name} ${d.values.length}`).join(" · "));
  }
  const now = new Date().toISOString();
  await admin.from("platform_listing_drafts").update({
    last_sync_status: tierError ? "tier_failed" : "created_unlisted", last_synced_at: now,
    last_error: tierError ? `สร้างสินค้า #${itemId} แล้ว แต่สร้างตัวเลือกไม่สำเร็จ: ${tierError}`.slice(0, 500) : null,
  }).eq("parent_sku_id", parentId).eq("platform_id", platformId);

  // 3.5) เปิดขายทันที (ถ้าเลือก) — สร้างครบแล้วเท่านั้น · ไม่ผ่าน = ยังปิดขาย (ไม่ล้มทั้งงาน)
  let displayRes: { ok: boolean; status: "hide" | "onsale"; error: string | null } = { ok: true, status: "hide", error: null };
  if (wantOnSale && !tierError) {
    try {
      const errs = shopeeUnlistErrors(await shopeeUnlistItems(token.accessToken, token.shopId, [{ itemId, unlist: false }]), itemId);
      displayRes = errs.length ? { ok: false, status: "hide", error: errs.join(" · ") } : { ok: true, status: "onsale", error: null };
    } catch (e) { displayRes = { ok: false, status: "hide", error: shopeeErrorText(e) }; }
    if (displayRes.ok) done("display", "เปิดขาย", openStock?.canOpen ? `สต๊อกจากระบบ · ${openStockSummary(openStock)}` : "สต๊อกยัง 0 จนกว่า BigSeller ส่งสต๊อก");
    else steps.push({ key: "display", label: "เปิดขาย", state: "skip", detail: `ไม่สำเร็จ — สินค้ายังปิดขาย (${displayRes.error ?? "ไม่ทราบสาเหตุ"}) · เปิดเองได้ในลิ้นชักสินค้าบนร้าน` });
  }

  // 4) เก็บรายการบนร้าน (ปิดขาย / เปิดขาย) + จับคู่สินค้านี้ — ดึงกลับจาก Shopee (รอจนเห็นตัวเลือกครบ ~9 วิ) · ไม่ได้ = เก็บเท่าที่รู้
  try {
    const want = resolved.tier && !tierError ? pv.variants.length : 0;
    const live = await refetchShopeeLive(token.accessToken, token.shopId, itemId, (l) => !want || (l.models?.models.length ?? 0) >= want);
    const slim: CatalogSyncItem | null = live ? shopeeItemToCatalogItem(live.base, live.models) : null;
    await upsertCatalogListings(admin, {
      platformId, brandId, source: "api",
      items: [slim ?? { external_product_id: itemId, title: pv.name.value, skus: pv.variants.map((v) => v.code), price: pv.variants[0]?.price ?? null, status: displayRes.status === "onsale" ? "normal" : "unlist", raw: { shopee: { item_id: itemId, status: displayRes.status === "onsale" ? "NORMAL" : "UNLIST", created_by_erp: true } } }],
    });
    await admin.from("platform_catalog_listings").update({ matched_parent_sku_id: parentId }).eq("platform_id", platformId).eq("external_product_id", itemId);
    if (openStock?.canOpen) await markErpStock(admin, { platformId, brandId, externalId: itemId, bySku: openStock.bySku, by: actorName });
    done("save", "บันทึกในระบบ + จับคู่สินค้า", live ? undefined : "ดึงกลับจาก Shopee ไม่ได้ — เก็บเท่าที่รู้");
  } catch (e) {
    steps.push({ key: "save", label: "บันทึกในระบบ + จับคู่สินค้า", state: "skip", detail: `ยังไม่ได้ (${(e as Error).message}) — จะมาตอนดึงสินค้าจาก Shopee รอบถัดไป` });
  }

  const warnings = [addEcho.show].filter((x): x is string => !!x);
  await audit({
    ok: !tierError, item_id: itemId, variants: pv.variants.length, option_images: resolved.optionImages, uploaded: idOf.size,
    category_id: pv.category.id, error: tierError, shopee_warning: addEcho.warning, shopee_response: addEcho.response, tier_response: tierResp,
    display: { wanted: a.wantOnSale ? "onsale" : "hide", ...displayRes },
    ...(openStock ? { open_stock: { by_sku: openStock.bySku, can_open: openStock.canOpen, reason: openStock.reason } } : {}),
  });
  if (tierError) {
    return J({
      ok: false, product_id: itemId, steps,
      error: `สร้างสินค้า #${itemId} บน Shopee แล้ว (ปิดขาย · ลูกค้ายังไม่เห็น) แต่สร้างตัวเลือกไม่สำเร็จ: ${tierError} — เพิ่มตัวเลือกใน Seller Centre หรือลบสินค้านี้แล้วลงใหม่ (ระบบไม่สร้างซ้ำให้อัตโนมัติ)`,
    }, { status: 502 });
  }
  return J({ ok: true, product_id: itemId, display: displayRes, warnings, uploaded: idOf.size, steps, error: null, open_stock: openStockResult(openStock),
    desc_images: descRefs.length ? { ok: descOk > 0, present: descOk, total: descRefs.length, error: descOk ? null : descErr } : null });
}
