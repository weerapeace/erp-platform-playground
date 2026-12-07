/**
 * ตัวส่งสินค้าขึ้นร้าน (ย้ายจาก POST ./route.ts · 2026-12-03) — LINE: สร้างแล้วเปิด/ปิดขายตาม afterDisplay
 *   ใช้ที่: POST ./route.ts (ปุ่มตัวช่วยลงสินค้า) · ประตู Claude publish_listing (lib/listing-publish-server)
 *   ห้ามทำตัวส่งตัวที่ 2 — แก้ขั้นตอนลงร้านที่นี่ที่เดียว · ตัวตรวจสิทธิ์อยู่ที่ผู้เรียก
 */
import { writeAudit } from "@/lib/audit";
import { lineCreateProduct, lineGetProduct, lineSetDisplay, lineUpdateProduct } from "@/lib/line-shopping";
import { decryptSecret } from "@/lib/secret-box";
import { buildLineCreate } from "@/lib/line-create-payload";
import { publicImageUrl } from "@/lib/line-shopping-server";
import { appendDescImages, countPresent, lineHostImagesViaGallery } from "@/lib/line-desc-images";
import { guardNotOnShop } from "../../platform-catalog/refresh-changed";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import type { CreateRunResult } from "@/lib/platform-create-registry";
import { openStockResult, type OpenStockPlan } from "@/lib/listing-open-stock";
import { loadOpenStockPlan, markErpStock } from "@/lib/listing-open-stock-server";

const J = (body: Record<string, unknown>, init?: { status?: number; headers?: Record<string, string> }): CreateRunResult => ({ status: init?.status ?? 200, body });

export async function runLineCreate(admin: ReturnType<typeof supabaseAdmin>, a: { parent_sku_id: string; user: { id: string; email: string | null } | null; afterDisplay: "onsale" | "hide"; stock?: "erp" | null }): Promise<CreateRunResult> {
  const { parent_sku_id, user } = a;
  let afterDisplay = a.afterDisplay;
  // 🛡️ กันลงซ้ำ (เจ้าของอนุมัติ 2026-11-22 "เพิ่ม LINE ด้วย"): ข้อมูลร้านเก่ากว่า 2 ชม. → ดึงทั้งร้านก่อน แล้วดูว่าสินค้านี้อยู่บน LINE แล้วไหม · app/api/platform-catalog/refresh-changed
  const shopGuard = await guardNotOnShop(admin, "line_shopping", "LINE SHOPPING", parent_sku_id, 25_000);
  if (shopGuard) return J({ error: shopGuard.error }, { status: shopGuard.status });
  const b = await buildLineCreate(admin, parent_sku_id);
  if (!b.ok) return J({ error: b.error }, { status: b.status });
  const { preview: pv, payload, credential, draftProductId, descImageKeys } = b;
  const platform_id = pv.platform_id;
  const brand_id = pv.brand_id;
  if (draftProductId) return J({ error: "สินค้านี้มีบน LINE แล้ว — ใช้ปุ่มส่ง update แทน" }, { status: 400 });
  // 🛡️ กันซ้ำชั้น 2: มีรายการบน LINE ที่จับคู่สินค้านี้อยู่แล้ว (ดึงสินค้าจากร้านแล้วจับคู่ แต่ร่างยังไม่มีรหัส) → ไม่สร้างซ้ำ
  if (pv.on_shop) return J({ error: `สินค้านี้มีบน LINE แล้ว (#${pv.on_shop}) — ไม่สร้างซ้ำ` }, { status: 409 });
  if (!brand_id) return J({ error: "สินค้านี้ยังไม่มีแบรนด์ — ตั้งแบรนด์ก่อน (คีย์ LINE ผูกกับแบรนด์)" }, { status: 400 });
  if (!credential) return J({ error: "แบรนด์นี้ยังไม่ได้ใส่ API Key ของ LINE" }, { status: 400 });
  let apiKey: string; try { apiKey = await decryptSecret(credential); } catch { return J({ error: "ถอดรหัสคีย์ไม่ได้" }, { status: 400 }); }
  if (pv.missing.length) return J({ error: `ยังกรอกไม่ครบ: ${pv.missing.join(", ")}` }, { status: 400 });

  // 🛡️ กันซ้ำชั้น 3: ล็อกระหว่างกำลังสร้าง (กดซ้ำ / 2 คนกดพร้อมกัน / ตัวช่วยลงสินค้ากับปุ่มในตัวจัดการ)
  //    ใช้ช่องเดิมของร่าง (last_sync_status = creating) ไม่ต้องแก้โครงตาราง · ล็อกค้างเกิน 3 นาที = ถือว่าหลุด ลองใหม่ได้
  await admin.from("platform_listing_drafts").upsert({ parent_sku_id, platform_id }, { onConflict: "parent_sku_id,platform_id", ignoreDuplicates: true });
  const lockAt = new Date();
  const staleIso = new Date(lockAt.getTime() - 3 * 60 * 1000).toISOString();
  const { data: claimed } = await admin.from("platform_listing_drafts")
    .update({ last_sync_status: "creating", last_synced_at: lockAt.toISOString(), last_error: null })
    .eq("parent_sku_id", parent_sku_id).eq("platform_id", platform_id).is("platform_product_id", null)
    .or(`last_sync_status.is.null,last_sync_status.neq.creating,last_synced_at.lt.${staleIso}`)
    .select("id");
  if (!claimed?.length) return J({ error: "กำลังสร้างสินค้านี้บน LINE อยู่ (มีการกดไปแล้ว) — รอ 1-2 นาที แล้วกดดึงสินค้าจาก LINE เพื่อตรวจก่อนลองใหม่" }, { status: 409 });

  const variants = (payload.variants ?? []) as Record<string, unknown>[];
  // เปิดขายเลย + ยอดจากสต๊อกรวม (เจ้าของเลือก 2026-12-07 ข้อ 2) · ยอด 0 ทุกตัว = ลงแบบปิดไว้ · ตัวที่ 0 = ขึ้นหมด
  let openStock: OpenStockPlan | null = null;
  if (afterDisplay === "onsale" && a.stock === "erp") {
    openStock = (await loadOpenStockPlan(admin, { shop: "line_shopping", brandId: brand_id, codes: variants.map((v) => String(v.sku ?? "")) })).plan;
    if (openStock.canOpen) for (const v of variants) v.onHandNumber = openStock.bySku[String(v.sku ?? "")] ?? 0;
    else afterDisplay = "hide";
  }
  const imageUrls = (payload.imageUrls ?? []) as string[];
  const res = await lineCreateProduct(apiKey, payload);
  if (!res.ok) {
    // ปลดล็อก + จดเหตุผล (ถ้า LINE สร้างไปแล้วแต่ตอบพลาด ให้ดึงสินค้าจาก LINE ก่อนลองใหม่ — ชั้น 2 จะกันซ้ำให้หลังจับคู่)
    await admin.from("platform_listing_drafts").update({ last_sync_status: "failed", last_error: String(res.error ?? "").slice(0, 500), last_synced_at: new Date().toISOString() })
      .eq("parent_sku_id", parent_sku_id).eq("platform_id", platform_id);
    return J({ ok: false, error: res.error, sent: { fields: Object.keys(payload), variants: variants.length, images: imageUrls.length } }, { status: 400 });
  }

  const productId = res.productId || "";
  const now = new Date().toISOString();
  // เก็บรหัสสินค้าในร่าง + สร้าง catalog listing (จับคู่ parent)
  await admin.from("platform_listing_drafts").upsert({ parent_sku_id, platform_id, platform_product_id: productId, last_sync_status: "created", last_synced_at: now, updated_by: user?.id ?? null, updated_at: now }, { onConflict: "parent_sku_id,platform_id" });
  let listingRowId: string | null = null;
  if (productId) {
    const priceMin = Math.min(...variants.map((v) => Number(v.price) || 0).filter((n) => n > 0), Infinity);
    const { data: ins } = await admin.from("platform_catalog_listings").insert({
      platform_id, brand_id, source: "api", external_product_id: productId, title: String(payload.name ?? ""), sku_code: pv.parent_code,
      matched_parent_sku_id: parent_sku_id, price: Number.isFinite(priceMin) ? priceMin : null, last_imported_at: now, raw: { created_by_erp: true },
    }).select("id").maybeSingle();
    listingRowId = (ins as { id?: string } | null)?.id ?? null;
  }
  // รูปในรายละเอียดต้องสลับรูปสินค้าชั่วคราว → ปิดขายก่อน (ลูกค้าไม่เห็น) แล้วค่อยเปิดตามที่เลือกตอนท้าย
  if (productId && descImageKeys.length) await lineSetDisplay(apiKey, productId, "hide");
  // รูปในรายละเอียด (ทดสอบผ่าน 2026-11-10 LMTS05/WL53 · รูปไม่หายหลัง 2 วัน): ฝากรูปผ่านแกลเลอรี → ต่อท้ายรายละเอียด
  //   พลาด = สินค้าลงแล้ว แค่ไม่มีรูปในรายละเอียด (ไม่ถือว่าลงไม่สำเร็จ)
  let descImages: { ok: boolean; present: number; total: number; hosted: string[]; error: string | null } | null = null;
  if (productId && descImageKeys.length) {
    const host = await lineHostImagesViaGallery(apiKey, productId, descImageKeys.map(publicImageUrl));
    let present = 0;
    const errs: string[] = host.error ? [host.error] : [];
    if (host.hosted.length) {
      const cur = await lineGetProduct(apiKey, productId);
      const curDesc = String((cur.row?.description as string | undefined) ?? payload.description ?? "");
      const r = await lineUpdateProduct(apiKey, productId, { description: appendDescImages(curDesc, host.hosted) });
      if (!r.ok) errs.push(`ใส่รายละเอียดไม่สำเร็จ: ${r.error ?? `HTTP ${r.status}`}`);
      else { const f = await lineGetProduct(apiKey, productId); present = countPresent(String(f.row?.description ?? ""), host.hosted); }
    }
    if (!errs.length && present < descImageKeys.length) errs.push(`รูปอยู่ในรายละเอียดจริง ${present}/${descImageKeys.length}`);
    descImages = { ok: errs.length === 0 && host.restored, present, total: descImageKeys.length, hosted: host.hosted, error: errs.length ? errs.join(" · ") : null };
  }
  // ของขวัญ: ทดสอบแล้ว 2026-11-10 (LMTS05) LINE ไม่รับผ่าน API (ตอบ 200 แต่ค่าไม่เปลี่ยน ทั้ง 3 รูปแบบ) → ไม่ส่ง
  //   แค่ส่งค่าที่ตั้งใจไว้กลับไปเตือนในผลลัพธ์ ให้ไปติ๊กเองใน LINE Seller Center (สินค้าใหม่บน LINE = ปิดของขวัญ)
  const gift = productId && pv.gift.status !== "off" ? { ok: false, manual: true, want: { status: pv.gift.status, categories: pv.gift.categories }, error: null } : null;
  // เปิด/ปิดขายตามที่เลือก
  let display: { ok: boolean; status: "onsale" | "hide"; error: string | null } | null = null;
  if (productId) {
    const d = await lineSetDisplay(apiKey, productId, afterDisplay);
    display = { ok: d.ok, status: afterDisplay, error: d.ok ? null : (d.error ?? `HTTP ${d.status}`) };
  }
  // ดึงสินค้าที่เพิ่งลงกลับมาเก็บ → ลิ้นชักเห็นรูป/ราคา/สวิตช์เปิดปิดขายทันที (เดิมต้องกดดึงทั้งร้าน)
  if (productId && listingRowId) {
    const fresh = await lineGetProduct(apiKey, productId);
    if (fresh.ok && fresh.row) {
      await admin.from("platform_catalog_listings").update({ raw: { created_by_erp: true, line: fresh.row }, ...(typeof fresh.row.name === "string" && fresh.row.name.trim() ? { title: fresh.row.name.trim() } : {}), updated_at: new Date().toISOString() }).eq("id", listingRowId);
    }
  }
  if (productId && openStock?.canOpen) await markErpStock(admin, { platformId: platform_id, brandId: brand_id, externalId: productId, bySku: openStock.bySku, by: user?.email ?? null });
  await writeAudit(admin, { action: "create", entityType: "platform_catalog", entityId: productId || null, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { source: "line_create", parent_sku_id, brand_id, product_id: productId, ...(descImages ? { desc_images: descImages } : {}), ...(gift ? { gift } : {}), ...(display ? { display } : {}), ...(openStock ? { open_stock: { by_sku: openStock.bySku, can_open: openStock.canOpen, reason: openStock.reason } } : {}) } });
  return J({ ok: true, product_id: productId, desc_images: descImages, gift, display, open_stock: openStockResult(openStock), error: null });
}
