/**
 * Product Platform Listing Manager — /api/product-platforms (เฟส 1a, MVP ในบ้าน)
 * GET   ?parent_sku_id=  (products.platforms.view) → แพลตฟอร์มที่เปิด + ร่างต่อแพลตฟอร์ม + SKU variants จริง + ข้อมูล parent
 * PATCH { parent_sku_id, platform_id, title?, description?, category_path?, status? } (products.platforms.edit) → upsert ร่าง
 *       { set_platform_hidden, brand_id, platform_code, hidden } → ซ่อน/เลิกซ่อนแถวร้านนี้ทั้งแบรนด์ (ui_config · lib/listing-hidden-platforms)
 * ตาราง: erp_platforms (registry) + platform_listing_drafts (ร่างต่อสินค้า×แพลตฟอร์ม) + skus_v2 (variant ดึงสด)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditChangeMeta, writeAudit, writeAuditMany } from "@/lib/audit";
import { loadListingContext } from "@/lib/product-listing-context";
import { loadSkuImagesByCode } from "@/lib/sku-gallery-images";
import { LISTING_HIDDEN_KEY, hiddenCodesOf, normalizeHiddenMap, setPlatformHidden } from "@/lib/listing-hidden-platforms";
import { catalogFreshness } from "../platform-catalog/refresh-changed";
import { HOST_SHOPS, loadShopHostBrands } from "@/lib/shop-host-brand";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ตรรกะประกอบข้อมูล (ตัวสี/ตัวขาย · รวมรูป · น้ำหนัก/กล่อง · หมวดกลาง→ร้าน) อยู่ที่ของกลาง lib/product-listing-context
// ?with=sku_images → เพิ่ม sku_images { รหัส SKU: [r2 key] } = รูปทั้งหมดของแต่ละ SKU (ลิ้นชัก Lazada ใช้ · lib/sku-gallery-images)
// ?with=freshness  → เพิ่ม catalog_freshness { platform code: ISO } = ข้อมูลร้านสดถึงเมื่อไร (แท็บแพลตฟอร์ม · app/api/platform-catalog/refresh-changed)
//   ส่งหลายอย่างคั่นด้วย , ได้
export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const parentId = (sp.get("parent_sku_id") ?? "").trim();
  if (!parentId) return NextResponse.json({ error: "ต้องระบุ parent_sku_id" }, { status: 400 });
  const withs = new Set((sp.get("with") ?? "").split(",").map((s) => s.trim()));
  const admin = supabaseAdmin();
  const [ctx, skuImages] = await Promise.all([
    loadListingContext(admin, parentId),
    withs.has("sku_images") ? loadSkuImagesByCode(admin, parentId).catch(() => ({})) : Promise.resolve(undefined),
  ]);
  const brandId = ctx.parent?.brand_id ?? null;
  const freshness = withs.has("freshness") && brandId ? await catalogFreshness(admin, brandId).catch(() => ({} as Record<string, string | null>)) : undefined;
  // ขายผ่านร้านของแบรนด์อื่น → ความสดของข้อมูลร้านดูจากแบรนด์เจ้าของร้าน (เดิมขึ้น "ยังไม่เคยดึง")
  if (freshness && brandId) {
    const hosts = (await loadShopHostBrands(admin))[brandId] ?? {};
    for (const host of [...new Set(Object.values(hosts))]) {
      const f = await catalogFreshness(admin, host).catch(() => ({} as Record<string, string | null>));
      for (const code of HOST_SHOPS) if (hosts[code] === host) freshness[code] = f[code] ?? null;
    }
  }
  return NextResponse.json({ ...ctx, ...(skuImages ? { sku_images: skuImages } : {}), ...(freshness ? { catalog_freshness: freshness } : {}), error: null });
}

const FIELDS = ["title", "description", "category_path", "status", "image_keys", "description_image_keys"] as const;

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const platform_id = String(body.platform_id ?? "").trim();

  // "รับทราบ" ป้ายแบรนด์เปลี่ยนของร่างร้านนี้ (ป้ายติดโดย DB trigger parent_brand_changed) — ล้างป้าย + ลงประวัติ · ไม่แตะร่าง/ไม่ส่งร้าน
  //   restore_brand_changed = ปุ่ม "ย้อนกลับ" ในแจ้งผล (ใส่ป้ายเดิมคืน)
  if (body.clear_brand_changed || body.restore_brand_changed) {
    const parentId = String(body.parent_sku_id ?? "").trim();
    if (!parentId || !platform_id) return NextResponse.json({ error: "ต้องมี parent_sku_id + platform_id" }, { status: 400 });
    const restore = body.restore_brand_changed && typeof body.restore_brand_changed === "object" ? body.restore_brand_changed as Record<string, unknown> : null;
    const adminB = supabaseAdmin();
    const { data: cur } = await adminB.from("platform_listing_drafts").select("id, brand_changed").eq("parent_sku_id", parentId).eq("platform_id", platform_id).maybeSingle();
    const row = cur as { id: string; brand_changed: unknown } | null;
    if (!row) return NextResponse.json({ error: "ไม่พบร่างของร้านนี้" }, { status: 404 });
    if (!restore && !row.brand_changed) return NextResponse.json({ ok: true, already: true, error: null });
    const next = restore ? { from: restore.from ?? null, from_id: restore.from_id ?? null, to: restore.to ?? null, to_id: restore.to_id ?? null, at: restore.at ?? null, on_shop: restore.on_shop === true } : null;
    const { error } = await adminB.from("platform_listing_drafts").update({ brand_changed: next }).eq("id", row.id);
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 400 });
    await writeAudit(adminB, { action: "update", entityType: "platform_listing_draft", entityId: row.id, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { parent_sku_id: parentId, platform_id, [restore ? "restored" : "acknowledged"]: "brand_changed", ...auditChangeMeta({ brand_changed: row.brand_changed }, { brand_changed: next }) } });
    return NextResponse.json({ ok: true, previous: row.brand_changed, error: null });
  }

  // บันทึกหมวดหมู่กลาง→แพลตฟอร์ม เป็น "ค่ามาตรฐาน" (ใช้ซ้ำทุกสินค้าในหมวดเดียวกัน)
  if (body.save_mapping) {
    const central = String(body.central_category_id ?? "").trim();
    if (!central || !platform_id) return NextResponse.json({ error: "ต้องมี central_category_id + platform_id" }, { status: 400 });
    const admin0 = supabaseAdmin();
    const nextPath = String(body.platform_category_path ?? "").trim() || null;
    // ค่าเดิม → ประวัติเก่า→ใหม่ + ส่งกลับให้ปุ่ม "ย้อนกลับ" (ตัวช่วยลงสินค้า)
    const { data: prevRow } = await admin0.from("platform_category_mappings").select("platform_category_path").eq("central_category_id", central).eq("platform_id", platform_id).maybeSingle();
    const prevPath = ((prevRow as { platform_category_path?: string | null } | null)?.platform_category_path ?? null) || null;
    const { error } = await admin0.from("platform_category_mappings")
      .upsert({ central_category_id: central, platform_id, platform_category_path: nextPath, updated_by: user?.id ?? null, updated_at: new Date().toISOString(), created_by: user?.id ?? null }, { onConflict: "central_category_id,platform_id" });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAudit(admin0, { action: "update", entityType: "platform_category_mapping", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { central_category_id: central, platform_id, ...auditChangeMeta({ platform_category_path: prevPath }, { platform_category_path: nextPath }) } });
    return NextResponse.json({ ok: true, previous: prevPath, error: null });
  }

  // ตั้ง "หมวดกลางสำหรับลงขาย" ของสินค้า (parent_skus_v2.platform_category_id)
  // สินค้าเดียว: parent_sku_id · หลายสินค้าพร้อมกัน (หน้า 📤 ลงสินค้าบนแพลตฟอร์ม): parent_sku_ids[] ≤ 500
  if (body.set_platform_category) {
    const ids = Array.isArray(body.parent_sku_ids)
      ? [...new Set((body.parent_sku_ids as unknown[]).map((x) => String(x ?? "").trim()).filter(Boolean))]
      : [String(body.parent_sku_id ?? "").trim()].filter(Boolean);
    if (!ids.length) return NextResponse.json({ error: "ต้องมี parent_sku_id" }, { status: 400 });
    if (ids.length > 500) return NextResponse.json({ error: "ตั้งได้สูงสุด 500 สินค้าต่อครั้ง" }, { status: 400 });
    const central = String(body.platform_category_id ?? "").trim() || null;
    const admin1 = supabaseAdmin();
    // ค่าเดิมต่อสินค้า → ประวัติเก่า→ใหม่ + ส่งกลับ (previous) ให้ปุ่ม "ย้อนกลับ" คืนค่าเดิมทีละตัวได้
    const previous: Record<string, string | null> = {};
    for (let i = 0; i < ids.length; i += 200) {
      const { data: cur } = await admin1.from("parent_skus_v2").select("id, platform_category_id").in("id", ids.slice(i, i + 200));
      for (const r of (cur ?? []) as { id: string; platform_category_id: string | null }[]) previous[r.id] = r.platform_category_id ?? null;
    }
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await admin1.from("parent_skus_v2").update({ platform_category_id: central }).in("id", ids.slice(i, i + 200));
      if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    }
    await writeAuditMany(admin1, ids.map((pid) => ({ action: "update", entityType: "parent_sku", entityId: pid, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: { platform_category_id: central, parent_sku_id: pid, bulk: ids.length > 1, ...auditChangeMeta({ platform_category_id: previous[pid] ?? null }, { platform_category_id: central }) } })));
    return NextResponse.json({ ok: true, updated: ids.length, previous, error: null });
  }

  // ซ่อน/เลิกซ่อนร้านนี้ "ทั้งแบรนด์" ในแท็บแพลตฟอร์ม (เช่น Instagram ที่เชื่อมไว้แค่โพสต์) — ui_config ไม่แก้โครงตาราง (lib/listing-hidden-platforms)
  if (body.set_platform_hidden) {
    const brandId = String(body.brand_id ?? "").trim();
    const code = String(body.platform_code ?? "").trim();
    if (!brandId || !code) return NextResponse.json({ error: "ต้องมี brand_id + platform_code" }, { status: 400 });
    const hidden = body.hidden === true;
    const admin2 = supabaseAdmin();
    const { data: cur, error: readErr } = await admin2.from("ui_config").select("value").eq("key", LISTING_HIDDEN_KEY).maybeSingle();
    if (readErr) return NextResponse.json({ error: readErr.message }, { status: 400 });
    const map0 = normalizeHiddenMap((cur as { value?: unknown } | null)?.value);
    const next = setPlatformHidden(map0, brandId, code, hidden);
    const { error } = await admin2.from("ui_config").upsert({ key: LISTING_HIDDEN_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAudit(admin2, {
      action: "update", entityType: "brand_listing_platforms", entityId: brandId, actorId: user?.id ?? null, actorName: user?.email ?? null,
      metadata: {
        platform_code: code, hidden, brand_id: brandId,
        label: hidden ? `ซ่อนร้าน ${code} ในแท็บแพลตฟอร์ม (ทั้งแบรนด์)` : `เลิกซ่อนร้าน ${code} ในแท็บแพลตฟอร์ม (ทั้งแบรนด์)`,
        ...auditChangeMeta({ hidden_platforms: hiddenCodesOf(map0, brandId) }, { hidden_platforms: hiddenCodesOf(next, brandId) }),
      },
    });
    return NextResponse.json({ ok: true, hidden_codes: hiddenCodesOf(next, brandId), error: null });
  }

  const parent_sku_id = String(body.parent_sku_id ?? "").trim();
  if (!parent_sku_id || !platform_id) return NextResponse.json({ error: "ต้องมี parent_sku_id + platform_id" }, { status: 400 });

  const row: Record<string, unknown> = { parent_sku_id, platform_id, updated_by: user?.id ?? null, updated_at: new Date().toISOString() };
  for (const f of FIELDS) if (f in body) row[f] = body[f] === "" ? null : body[f];
  // ฟิลด์เสริม (แบรนด์/บาร์โค้ด/น้ำหนัก-ขนาด/ของขวัญ/ส่วนลด) — client ส่งทั้งก้อนมา set
  if ("extra" in body && body.extra && typeof body.extra === "object") row.extra = body.extra;

  const admin = supabaseAdmin();
  const sent = FIELDS.filter((f) => f in body);
  // ค่าเดิมของช่องที่แก้ → ประวัติเก่า→ใหม่ (รายละเอียด/รูปยาว เก็บแค่ว่า "เปลี่ยน")
  const before = sent.length
    ? ((await admin.from("platform_listing_drafts").select(sent.join(", ")).eq("parent_sku_id", parent_sku_id).eq("platform_id", platform_id).maybeSingle()).data as Record<string, unknown> | null)
    : null;
  const { error } = await admin.from("platform_listing_drafts")
    .upsert({ ...row, created_by: user?.id ?? null }, { onConflict: "parent_sku_id,platform_id" });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAudit(admin, { action: "update", entityType: "platform_listing_draft", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { parent_sku_id, platform_id, fields: sent, ...auditChangeMeta(before, Object.fromEntries(sent.map((f) => [f, row[f] ?? null])), { opaque: ["description", "image_keys", "description_image_keys"] }) } });
  return NextResponse.json({ ok: true, error: null });
}
