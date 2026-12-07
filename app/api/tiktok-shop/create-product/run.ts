/**
 * ตัวส่งสินค้าขึ้นร้าน (ย้ายจาก POST ./route.ts · 2026-12-03) — TikTok: ลงเป็นฉบับร่างในหลังร้าน (ไม่ขึ้นขาย)
 *   ใช้ที่: POST ./route.ts (ปุ่มตัวช่วยลงสินค้า) · ประตู Claude publish_listing (lib/listing-publish-server)
 *   ห้ามทำตัวส่งตัวที่ 2 — แก้ขั้นตอนลงร้านที่นี่ที่เดียว · ตัวตรวจสิทธิ์อยู่ที่ผู้เรียก
 */
import { writeAudit } from "@/lib/audit";
import { ttsCreateProduct, ttsDetailExtras, ttsErrorText, ttsProductToCatalogItem } from "@/lib/tiktok-shop";
import { ttsCreateAppendDescImages, ttsCreateDescImageRefs, ttsCreateImageRefs, ttsCreateResolveImages, ttsCreateResolveSkuImages, ttsCreateSizeChartRef, ttsCreateSkuImageRefs } from "@/lib/tiktok-create-plan";
import { tiktokTemplateIdOfRef } from "@/lib/tiktok-size-chart";
import { upsertCatalogListings } from "@/lib/platform-catalog-sync";
import { type CreateStep } from "@/lib/platform-create-registry";
import { loadTiktokCreate } from "./load";
import { ttsGetProductRetry, ttsUploadRef, ttsUploadRefFull } from "../shared";
import { guardNotOnShop } from "../../platform-catalog/refresh-changed";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import type { CreateRunResult } from "@/lib/platform-create-registry";
import { openStockResult, type OpenStockPlan } from "@/lib/listing-open-stock";
import { loadOpenStockPlan, markErpStock } from "@/lib/listing-open-stock-server";

const J = (body: Record<string, unknown>, init?: { status?: number; headers?: Record<string, string> }): CreateRunResult => ({ status: init?.status ?? 200, body });

export async function runTiktokCreate(admin: ReturnType<typeof supabaseAdmin>, a: { parentId: string; actorId: string | null; actorName: string | null; live?: { stockBySku: Record<string, number> }; wantLive?: boolean; stock?: "erp" | null }): Promise<CreateRunResult> {
  const { parentId, actorId, actorName } = a;
  // ขายจริง: save_mode LISTING + สต๊อกจริงต่อตัวเลือก — live = ยอดที่ส่งมา (MCP) · wantLive + stock "erp" = ปุ่มในเว็บ (เจ้าของเลือก 2026-12-07 ข้อ 4) คิดยอดจากสต๊อกรวม
  let live = !!a.live;
  let liveStock: Record<string, number> | null = a.live?.stockBySku ?? null;
  let openStock: OpenStockPlan | null = null;

  // สถานะทีละขั้น (ตัวช่วยลงสินค้าโชว์ให้เห็นว่าเกิดอะไรขึ้น — ผ่าน/ไม่ผ่านขั้นไหน)
  const steps: CreateStep[] = [];
  const done = (key: string, label: string, detail?: string) => steps.push({ key, label, state: "ok", ...(detail ? { detail } : {}) });
  const bad = (key: string, label: string, detail: string) => steps.push({ key, label, state: "fail", detail });
  const stop = (error: string, status: number) => J({ ok: false, error, steps }, { status });

  // 🛡️ กันลงซ้ำ (เจ้าของเลือก 2026-11-21 · บั๊ก LY22): เช็กกับร้านก่อน — ดึงเฉพาะตัวที่เปลี่ยนแล้วจับคู่ (ลงทางอื่น เช่น BigSeller แล้วระบบยังไม่รู้) · app/api/platform-catalog/refresh-changed
  const shopGuard = await guardNotOnShop(admin, "tiktok", "TikTok", parentId, 10_000);
  if (shopGuard) { bad("shop_check", "เช็กกับร้าน", shopGuard.error); return stop(shopGuard.error, shopGuard.status); }
  done("shop_check", "เช็กกับร้าน", "ยังไม่มีสินค้านี้บนร้าน");

  const r = await loadTiktokCreate(admin, parentId, actorId);
  if (!r.ok) { bad("check", "ตรวจข้อมูล", r.error); return stop(r.error, r.status); }
  if (r.preview.on_shop) { const e = `มีบน TikTok แล้ว (#${r.preview.on_shop}) — ไม่สร้างซ้ำ`; bad("check", "ตรวจข้อมูล", e); return stop(e, 409); }
  if (r.blockers.length) { const e = r.blockers.join(" · "); bad("check", "ตรวจข้อมูล", e); return stop(e, 400); }
  if (r.preview.missing.length) { const e = `ข้อมูลยังไม่ครบ: ${r.preview.missing.join(" · ")}`; bad("check", "ตรวจข้อมูล", e); return stop(e, 400); }
  if (!r.token || !r.brandId) { const e = "แบรนด์นี้ยังเชื่อม TikTok ไม่ได้"; bad("check", "ตรวจข้อมูล", e); return stop(e, 400); }
  const { platformId, brandId, token } = r;
  if (!live && a.wantLive && a.stock === "erp") {
    // TikTok บังคับสต๊อก ≥ 1 ทุกตัวเลือก → ขาดตัวไหน = ลงเป็นร่างใน Seller Center แทน (ไม่ล้มงาน)
    openStock = (await loadOpenStockPlan(admin, { shop: "tiktok", brandId, codes: r.preview.variants.map((v) => v.code), requireAll: true })).plan;
    if (openStock.canOpen) { live = true; liveStock = openStock.bySku; }
    else steps.push({ key: "stock", label: "สต๊อกจากระบบ", state: "skip", detail: `${openStock.reason} — ลงเป็นร่างใน Seller Center แทน` });
  }
  done("check", "ตรวจข้อมูล", `${r.preview.variants.length} ตัวเลือก · หมวด ${r.preview.category.id}`);

  // 🔒 ล็อก (กันกดซ้ำ/ลงพร้อมกัน) — ช่องเดิมของร่าง · ค้างเกิน 3 นาที = หลุด ลองใหม่ได้ (แบบเดียวกับ LINE/Lazada)
  await admin.from("platform_listing_drafts").upsert({ parent_sku_id: parentId, platform_id: platformId }, { onConflict: "parent_sku_id,platform_id", ignoreDuplicates: true });
  const lockAt = new Date();
  const staleIso = new Date(lockAt.getTime() - 3 * 60 * 1000).toISOString();
  const { data: claimed } = await admin.from("platform_listing_drafts")
    .update({ last_sync_status: "creating", last_synced_at: lockAt.toISOString(), last_error: null })
    .eq("parent_sku_id", parentId).eq("platform_id", platformId).is("platform_product_id", null)
    .or(`last_sync_status.is.null,last_sync_status.neq.creating,last_synced_at.lt.${staleIso}`)
    .select("id");
  if (!claimed?.length) { const e = "กำลังสร้างสินค้านี้บน TikTok อยู่ (มีการกดไปแล้ว) — รอ 1-2 นาที แล้วดึงสินค้าจาก TikTok เพื่อตรวจก่อนลองใหม่"; bad("lock", "กันกดซ้ำ", e); return stop(e, 409); }
  const fail = async (msg: string, status = 400) => {
    await admin.from("platform_listing_drafts").update({ last_sync_status: "failed", last_error: msg.slice(0, 500), last_synced_at: new Date().toISOString() }).eq("parent_sku_id", parentId).eq("platform_id", platformId);
    await writeAudit(admin, { action: "create", entityType: "platform_catalog", entityId: null, actorId, actorName, metadata: { source: "tiktok_create", ok: false, draft: true, error: msg, parent_sku_id: parentId, brand_id: brandId, steps } });
    return stop(msg, status);
  };

  // 1) ฝากรูปกับ TikTok ทีละรูป · ไม่ผ่าน = หยุด ไม่สร้างสินค้า
  const uriOf = new Map<string, string>();
  const refs = ttsCreateImageRefs(r.payload);
  for (const ref of refs) {
    try { uriOf.set(ref, await ttsUploadRef(token.accessToken, ref)); }
    catch (e) {
      const msg = `ฝากรูปกับ TikTok ไม่สำเร็จ (${uriOf.size + 1}/${refs.length}): ${(e as Error).message}`;
      bad("images", `ฝากรูป ${uriOf.size}/${refs.length}`, (e as Error).message);
      return fail(msg);
    }
  }
  done("images", `ฝากรูป ${uriOf.size}/${refs.length}`);
  // รูปตัวเลือก (สี) → ฝากแบบ ATTRIBUTE_IMAGE · ไม่ผ่าน = ไม่ใส่รูปตัวเลือก (ยังสร้างร่างต่อ — เติมทีหลังในลิ้นชักได้)
  const skuRefs = ttsCreateSkuImageRefs(r.payload);
  const skuUri = new Map<string, string>();
  if (skuRefs.length) {
    let skuErr: string | null = null;
    for (const ref of skuRefs) {
      try { skuUri.set(ref, await ttsUploadRef(token.accessToken, ref, "ATTRIBUTE_IMAGE")); }
      catch (e) { skuErr = (e as Error).message; break; }
    }
    if (skuErr) steps.push({ key: "sku_images", label: "ฝากรูปตัวเลือก", state: "skip", detail: `ไม่ใส่รูปตัวเลือก (${skuErr}) — เติมทีหลังในลิ้นชักได้` });
    else done("sku_images", `ฝากรูปตัวเลือก ${skuUri.size}/${skuRefs.length}`);
  }
  // รูปในรายละเอียด (รูป Description ของ Parent SKU / ที่เลือกในร่าง) → ฝากแบบ DESCRIPTION_IMAGE แล้วต่อท้ายรายละเอียด
  // ฝากไม่ผ่าน = ข้ามรูปนั้น (ยังสร้างร่างต่อ — แทรกรูปเพิ่มทีหลังในลิ้นชักได้)
  const descRefs = ttsCreateDescImageRefs(r.payload);
  const descUp: { url: string; width: number; height: number }[] = [];
  let descErr: string | null = null;
  for (const ref of descRefs) {
    try { const u = await ttsUploadRefFull(token.accessToken, ref, "DESCRIPTION_IMAGE"); if (u.url && u.width && u.height) descUp.push({ url: u.url, width: u.width, height: u.height }); else descErr = "TikTok ไม่ส่งลิงก์/ขนาดรูปกลับมา"; }
    catch (e) { descErr = (e as Error).message; }
  }
  const withDesc = ttsCreateAppendDescImages(ttsCreateResolveSkuImages(ttsCreateResolveImages(r.payload, uriOf), skuUri), descUp);
  if (descRefs.length) {
    const miss = descRefs.length - withDesc.added;
    if (withDesc.added) done("desc_images", `ฝากรูปในรายละเอียด ${withDesc.added}/${descRefs.length}`, miss ? `ข้าม ${miss} รูป${descErr ? ` (${descErr})` : ""} — แทรกเพิ่มในลิ้นชักได้` : undefined);
    else steps.push({ key: "desc_images", label: "ฝากรูปในรายละเอียด", state: "skip", detail: `ไม่ใส่รูปในรายละเอียด${descErr ? ` (${descErr})` : ""} — แทรกทีหลังในลิ้นชักได้` });
  }
  const payload = withDesc.payload;
  if (live && liveStock) {
    payload.save_mode = "LISTING";
    payload.skus = ((payload.skus ?? []) as Record<string, unknown>[]).map((s) => ({
      ...s, inventory: ((s.inventory ?? []) as Record<string, unknown>[]).map((inv) => ({ ...inv, quantity: liveStock![String(s.seller_sku ?? "")] ?? inv.quantity })),
    }));
  }
  // รูปตารางขนาด (ถ้าเลือกไว้) → ฝากแบบ SIZE_CHART_IMAGE
  const sizeRef = ttsCreateSizeChartRef(payload);
  delete payload.size_chart_ref;
  const sizeTpl = tiktokTemplateIdOfRef(sizeRef);
  if (sizeTpl) { payload.size_chart = { template: { id: sizeTpl } }; done("size_chart", "ใช้แม่แบบตารางขนาด"); }
  else if (sizeRef) {
    try { payload.size_chart = { image: { uri: await ttsUploadRef(token.accessToken, sizeRef, "SIZE_CHART_IMAGE") } }; done("size_chart", "ฝากรูปตารางขนาด"); }
    catch (e) { bad("size_chart", "ฝากรูปตารางขนาด", (e as Error).message); return fail(`ฝากรูปตารางขนาดกับ TikTok ไม่สำเร็จ: ${(e as Error).message}`); }
  }

  // 2) สร้างฉบับร่าง — ไม่ลองซ้ำอัตโนมัติ (กันสร้างซ้ำ)
  let created: Awaited<ReturnType<typeof ttsCreateProduct>>;
  try { created = await ttsCreateProduct(token.accessToken, token.cipher, payload); }
  catch (e) {
    bad("create", "สร้างฉบับร่างบน TikTok", ttsErrorText(e));
    return fail(`TikTok ไม่รับ: ${ttsErrorText(e)} — ถ้าไม่แน่ใจว่าสร้างไปแล้วหรือยัง ให้ดูฉบับร่างใน Seller Center ก่อนลองใหม่`);
  }
  const productId = created.productId;
  done("create", "สร้างฉบับร่างบน TikTok", `#${productId}${created.warnings.length ? ` · TikTok เตือน: ${created.warnings.slice(0, 2).join(" · ")}` : ""}`);
  const now = new Date().toISOString();
  await admin.from("platform_listing_drafts").update({ platform_product_id: productId, status: "published", last_sync_status: live ? "created_listing" : "created_draft", last_synced_at: now, last_error: null })
    .eq("parent_sku_id", parentId).eq("platform_id", platformId);

  // 3) เก็บรายการบนร้าน (สถานะร่าง) + จับคู่สินค้านี้ — ดึงกลับไม่ได้ = เก็บเท่าที่รู้
  try {
    const detail = await ttsGetProductRetry(token.accessToken, token.cipher, productId).catch(() => null);
    const slim = detail ? ttsProductToCatalogItem(detail, ttsDetailExtras(detail)) : null;
    const prev = r.preview;
    await upsertCatalogListings(admin, {
      platformId, brandId, source: "api",
      items: [slim ?? { external_product_id: productId, title: prev.name.value, skus: prev.variants.map((v) => v.code), price: prev.variants[0]?.price ?? null, status: live ? "pending" : "draft", raw: { tiktok: { id: productId, title: prev.name.value, status: live ? "PENDING" : "DRAFT", created_by_erp: true } } }],
    });
    await admin.from("platform_catalog_listings").update({ matched_parent_sku_id: parentId }).eq("platform_id", platformId).eq("external_product_id", productId);
    if (live && liveStock) await markErpStock(admin, { platformId, brandId, externalId: productId, bySku: liveStock, by: actorName });
    done("save", "บันทึกในระบบ + จับคู่สินค้า", slim ? undefined : "ดึงกลับจาก TikTok ไม่ได้ — เก็บเท่าที่รู้");
  } catch (e) {
    steps.push({ key: "save", label: "บันทึกในระบบ + จับคู่สินค้า", state: "skip", detail: `ยังไม่ได้ (${(e as Error).message}) — จะมาตอนดึงสินค้าจาก TikTok รอบถัดไป` });
  }

  await writeAudit(admin, {
    action: "create", entityType: "platform_catalog", entityId: null, actorId, actorName,
    metadata: { source: "tiktok_create", ok: true, draft: !live, live_stock: live ? liveStock : undefined, ...(openStock ? { open_stock: { by_sku: openStock.bySku, can_open: openStock.canOpen, reason: openStock.reason } } : {}), product_id: productId, parent_sku_id: parentId, brand_id: brandId, skus: created.skus.length, uploaded: uriOf.size, tiktok_warnings: created.warnings, steps },
  });
  return J({ ok: true, product_id: productId, draft: !live, display: live ? { status: "onsale", ok: true } : null, skus: created.skus, warnings: created.warnings, uploaded: uriOf.size, steps, open_stock: openStockResult(openStock), error: null });
}
