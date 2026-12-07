/**
 * ตัวส่งสินค้าขึ้นร้าน (ย้ายจาก POST ./route.ts · 2026-12-03) — Lazada: สร้างแล้วปิดขายไว้ก่อน (display onsale = เปิดขาย) · ปิดอยู่จนกว่า LAZADA_CREATE_LIVE
 *   ใช้ที่: POST ./route.ts (ปุ่มตัวช่วยลงสินค้า) · ประตู Claude publish_listing (lib/listing-publish-server)
 *   ห้ามทำตัวส่งตัวที่ 2 — แก้ขั้นตอนลงร้านที่นี่ที่เดียว · ตัวตรวจสิทธิ์อยู่ที่ผู้เรียก
 */
import { writeAudit } from "@/lib/audit";
import { lazCreateProduct, lazDeactivateProduct, lazErrorText, lazGetItem, lazMigrateImage, lazProductToCatalogItem } from "@/lib/lazada";
import { lazDeactivateXml, lazMigrateImageXml } from "@/lib/lazada-listing-edit";
import { lazCreateImageRefs, lazCreateResolveImages } from "@/lib/lazada-create-plan";
import { publicImageUrl } from "@/lib/line-shopping-server";
import { upsertCatalogListings } from "@/lib/platform-catalog-sync";
import { loadLazadaCreate } from "./load";
import { lazWithRetry } from "../shared";
import { guardNotOnShop } from "../../platform-catalog/refresh-changed";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import type { CreateRunResult } from "@/lib/platform-create-registry";
import { applyLazadaOpenStock, openStockResult, type OpenStockPlan } from "@/lib/listing-open-stock";
import { loadOpenStockPlan, markErpStock } from "@/lib/listing-open-stock-server";

const migrateUrlOf = (ref: string) => (ref.startsWith("r2:") ? `${publicImageUrl(ref.slice(3))}&w=1500&sq=1` : ref);
const J = (body: Record<string, unknown>, init?: { status?: number; headers?: Record<string, string> }): CreateRunResult => ({ status: init?.status ?? 200, body });

export async function runLazadaCreate(admin: ReturnType<typeof supabaseAdmin>, a: { parentId: string; actorId: string | null; actorName: string | null; display: "hide" | "onsale"; stock?: "erp" | null }): Promise<CreateRunResult> {
  const { parentId, actorId, actorName } = a;
  let display = a.display;

  // 🛡️ กันลงซ้ำ (เจ้าของเลือก 2026-11-21 · บั๊ก LY22): เช็กกับร้านก่อน — ดึงเฉพาะตัวที่เปลี่ยนแล้วจับคู่ (ลงทางอื่น เช่น BigSeller แล้วระบบยังไม่รู้) · app/api/platform-catalog/refresh-changed
  const shopGuard = await guardNotOnShop(admin, "lazada", "Lazada", parentId);
  if (shopGuard) return J({ ok: false, error: shopGuard.error }, { status: shopGuard.status });

  const r = await loadLazadaCreate(admin, parentId, actorId);
  if (!r.ok) return J({ ok: false, error: r.error }, { status: r.status });
  if (r.preview.on_shop) return J({ ok: false, error: `มีบน Lazada แล้ว (#${r.preview.on_shop}) — ไม่สร้างซ้ำ` }, { status: 409 });
  if (r.blockers.length) return J({ ok: false, error: r.blockers.join(" · ") }, { status: 400 });
  if (r.preview.missing.length) return J({ ok: false, error: `ข้อมูลยังไม่ครบ: ${r.preview.missing.join(" · ")}` }, { status: 400 });
  if (!r.token || !r.brandId) return J({ ok: false, error: "แบรนด์นี้ยังเชื่อม Lazada ไม่ได้" }, { status: 400 });
  const { platformId, brandId, token } = r;
  // เปิดขายเลย + ยอดจากสต๊อกรวม (เจ้าของเลือก 2026-12-07 ข้อ 2) · ยอด 0 ทุกตัว = ลงแบบปิดไว้ (ไม่ล้มงาน) · ตัวที่ 0 = ขึ้นหมด
  let openStock: OpenStockPlan | null = null;
  if (display === "onsale" && a.stock === "erp") {
    openStock = (await loadOpenStockPlan(admin, { shop: "lazada", brandId, codes: r.preview.variants.map((v) => v.code) })).plan;
    if (!openStock.canOpen) display = "hide";
  }

  // 🔒 ล็อก (กันกดซ้ำ/ลงพร้อมกัน) — ช่องเดิมของร่าง · ค้างเกิน 3 นาที = หลุด ลองใหม่ได้ (แบบเดียวกับ LINE)
  await admin.from("platform_listing_drafts").upsert({ parent_sku_id: parentId, platform_id: platformId }, { onConflict: "parent_sku_id,platform_id", ignoreDuplicates: true });
  const lockAt = new Date();
  const staleIso = new Date(lockAt.getTime() - 3 * 60 * 1000).toISOString();
  const { data: claimed } = await admin.from("platform_listing_drafts")
    .update({ last_sync_status: "creating", last_synced_at: lockAt.toISOString(), last_error: null })
    .eq("parent_sku_id", parentId).eq("platform_id", platformId).is("platform_product_id", null)
    .or(`last_sync_status.is.null,last_sync_status.neq.creating,last_synced_at.lt.${staleIso}`)
    .select("id");
  if (!claimed?.length) return J({ ok: false, error: "กำลังสร้างสินค้านี้บน Lazada อยู่ (มีการกดไปแล้ว) — รอ 1-2 นาที แล้วดึงสินค้าจาก Lazada เพื่อตรวจก่อนลองใหม่" }, { status: 409 });
  const fail = async (msg: string, status = 400) => {
    await admin.from("platform_listing_drafts").update({ last_sync_status: "failed", last_error: msg.slice(0, 500), last_synced_at: new Date().toISOString() }).eq("parent_sku_id", parentId).eq("platform_id", platformId);
    await writeAudit(admin, { action: "create", entityType: "platform_catalog", entityId: null, actorId, actorName, metadata: { source: "lazada_create", ok: false, error: msg, parent_sku_id: parentId, brand_id: brandId } });
    return J({ ok: false, error: msg }, { status });
  };

  // 1) ฝากรูปเข้า Lazada (Lazada ไม่รับลิงก์นอก — 4138) · พร้อมกันทีละ 3 (โดนจำกัดความถี่ = lazWithRetry รอแล้วลองใหม่) · ฝากไม่ผ่าน = หยุด ไม่สร้างสินค้า
  const migrated = new Map<string, string>();
  const queue = lazCreateImageRefs(r.payload);
  let migrateErr: unknown = null;
  const worker = async () => {
    while (!migrateErr && queue.length) {
      const ref = queue.shift()!;
      try { migrated.set(ref, await lazWithRetry(() => lazMigrateImage(token.gateway, token.accessToken, lazMigrateImageXml(migrateUrlOf(ref))), "create-product migrate")); }
      catch (e) { migrateErr = e; }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  if (migrateErr) return fail(`ฝากรูปกับ Lazada ไม่สำเร็จ: ${lazErrorText(migrateErr)}`);
  const payload = lazCreateResolveImages(openStock?.canOpen ? applyLazadaOpenStock(r.payload, openStock.bySku) : r.payload, migrated);

  // 2) สร้างสินค้า — ไม่ลองซ้ำอัตโนมัติ (กันสร้างซ้ำ) · ⚠️ เฟส C ตรวจ: คู่มือบอก brand จะเลิกใช้ → ถ้า Lazada ไม่รับ "No Brand" ต้องหา brand_id (GetBrandByPages)
  let created: Awaited<ReturnType<typeof lazCreateProduct>>;
  try { created = await lazCreateProduct(token.gateway, token.accessToken, JSON.stringify(payload)); }
  catch (e) { return fail(`Lazada ไม่รับ: ${lazErrorText(e)} — ถ้าไม่แน่ใจว่าสร้างไปแล้วหรือยัง ให้ดึงสินค้าจาก Lazada ก่อนลองใหม่`); }
  const itemId = created.itemId;
  const now = new Date().toISOString();
  await admin.from("platform_listing_drafts").update({ platform_product_id: itemId, status: "published", last_sync_status: "created", last_synced_at: now, last_error: null })
    .eq("parent_sku_id", parentId).eq("platform_id", platformId);

  // 3) ปิดขายไว้ก่อน (ค่าเริ่ม) — ตรวจบนร้านแล้วค่อยเปิด
  let displayRes: { ok: boolean; status: "hide" | "onsale"; error: string | null } = { ok: true, status: "onsale", error: null };
  if (display === "hide") {
    try { await lazDeactivateProduct(token.gateway, token.accessToken, lazDeactivateXml(itemId)); displayRes = { ok: true, status: "hide", error: null }; }
    catch (e) { displayRes = { ok: false, status: "onsale", error: lazErrorText(e) }; }
  }

  // 4) เก็บรายการบนร้าน + จับคู่สินค้านี้ (ดึงกลับจาก Lazada — ไม่ได้ = เก็บเท่าที่รู้)
  try {
    const item = await lazWithRetry(() => lazGetItem(token.gateway, token.accessToken, itemId), "create-product refetch").catch(() => null);
    const slim = item ? lazProductToCatalogItem(item) : null;
    const prev = r.preview;
    await upsertCatalogListings(admin, {
      platformId, brandId, source: "api",
      items: [slim ?? { external_product_id: itemId, title: prev.name.value, skus: prev.variants.map((v) => v.code), price: prev.variants[0]?.price ?? null, status: displayRes.status === "hide" ? "inactive" : "active", raw: { lazada: { item_id: itemId, created_by_erp: true } } }],
    });
    await admin.from("platform_catalog_listings").update({ matched_parent_sku_id: parentId }).eq("platform_id", platformId).eq("external_product_id", itemId);
    if (openStock?.canOpen) await markErpStock(admin, { platformId, brandId, externalId: itemId, bySku: openStock.bySku, by: actorName });
  } catch { /* สินค้าสร้างแล้ว — รายการบนร้านจะมาตอนดึงสินค้าจาก Lazada รอบถัดไป */ }

  await writeAudit(admin, {
    action: "create", entityType: "platform_catalog", entityId: null, actorId, actorName,
    metadata: { source: "lazada_create", ok: true, item_id: itemId, parent_sku_id: parentId, brand_id: brandId, skus: created.skus.length, migrated: migrated.size, display: displayRes, ...(openStock ? { open_stock: { by_sku: openStock.bySku, can_open: openStock.canOpen, reason: openStock.reason } } : {}) },
  });
  return J({ ok: true, product_id: itemId, skus: created.skus, display: displayRes, migrated: migrated.size, open_stock: openStockResult(openStock), error: null });
}
