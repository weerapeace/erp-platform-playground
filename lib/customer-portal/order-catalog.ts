/**
 * พอร์ทัลลูกค้า — ส่วน "สั่งของ" · โหลดสินค้าแบรนด์ของร้าน + รหัสของลูกค้า (server only)
 * ใช้ทั้งฝั่งลูกค้า (order-server.ts) และหน้าพนักงาน แท็บรหัสลูกค้า (order-staff.ts)
 * ส่งออกเฉพาะช่องที่ลูกค้าเห็นได้ (ราคาขาย = list_price · ไม่มีต้นทุน)
 */
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { isNewItem } from "./order-rules";
import type { PortalAdmin } from "./types";

type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const chunks = <T,>(a: T[], size = 200) => Array.from({ length: Math.ceil(a.length / size) }, (_, i) => a.slice(i * size, i * size + size));

export type OrderCatalogItem = {
  id: string;
  /** รหัสที่โชว์ = รหัสของลูกค้า (ถ้ามี) ไม่งั้น SKU */
  code: string;
  sku: string;
  my_code: string | null;
  name: string;
  color: string | null;
  unit: string;
  price: number | null;
  image_url: string | null;
  is_new: boolean;
  brand_id: string | null;
};

const CATALOG_LIMIT = 3000;

/** สินค้าที่ยังขายอยู่ของแบรนด์เหล่านี้ (รุ่น → ตัวเลือก) */
export async function loadBrandCatalog(admin: PortalAdmin, brandIds: string[], partnerId: string, now: Date = new Date()): Promise<OrderCatalogItem[]> {
  if (!brandIds.length) return [];
  const pr = await admin.from("parent_skus_v2").select("id,brand_id,is_active").in("brand_id", brandIds).limit(CATALOG_LIMIT);
  if (pr.error) throw new Error("โหลดสินค้าไม่สำเร็จ กรุณาลองใหม่");
  const parents = ((pr.data ?? []) as Row[]).filter((p) => p.is_active !== false);
  const brandOf = new Map(parents.map((p) => [t(p.id), t(p.brand_id) || null]));
  const skus: Row[] = [];
  for (const part of chunks([...brandOf.keys()])) {
    const r = await admin.from("skus_v2").select(`id,code,name_th,color,list_price,is_active,created_at,parent_sku_id,${SKU_COVER_SELECT}`)
      .in("parent_sku_id", part).order("code").limit(CATALOG_LIMIT);
    if (r.error) throw new Error("โหลดสินค้าไม่สำเร็จ กรุณาลองใหม่");
    skus.push(...((r.data ?? []) as Row[]).filter((s) => s.is_active !== false));
  }
  const codes = await loadCustomerCodes(admin, partnerId);
  return skus.map((s) => {
    const sku = t(s.code);
    const my = codes.get(sku) ?? null;
    const img = coverUrl(resolveSkuCover(s).key);
    const lp = s.list_price == null || Number(s.list_price) <= 0 ? null : Number(s.list_price);
    return {
      id: t(s.id), code: my || sku, sku, my_code: my, name: t(s.name_th) || sku, color: t(s.color) || null,
      unit: "ชิ้น", price: lp, image_url: img ? `${img}&w=200` : null,
      is_new: isNewItem(t(s.created_at) || null, now), brand_id: brandOf.get(t(s.parent_sku_id)) ?? null,
    };
  });
}

/** รหัสของลูกค้าที่ใช้งานอยู่ → Map(SKU → รหัสลูกค้า) */
export async function loadCustomerCodes(admin: PortalAdmin, partnerId: string): Promise<Map<string, string>> {
  const r = await admin.from("customer_products").select("internal_sku,customer_sku").eq("customer_partner", partnerId).eq("is_active", true).limit(5000);
  if (r.error) throw new Error("โหลดรหัสสินค้าของร้านไม่สำเร็จ กรุณาลองใหม่");
  const m = new Map<string, string>();
  for (const x of (r.data ?? []) as Row[]) if (t(x.internal_sku) && t(x.customer_sku)) m.set(t(x.internal_sku), t(x.customer_sku));
  return m;
}

/**
 * ตั้ง/แก้/ลบรหัสของลูกค้า 1 SKU · code ว่าง = ลบ (is_active false เก็บไว้) → ค่าเดิม (ไว้ลงประวัติ/ย้อนกลับ)
 * ผู้เรียกต้องเช็กเองว่า SKU นี้อยู่ในแบรนด์ของร้าน
 */
export async function setCustomerCode(admin: PortalAdmin, partnerId: string, sku: { code: string; name: string }, code: string): Promise<{ before: string | null; after: string | null }> {
  const cur = await admin.from("customer_products").select("id,customer_sku").eq("customer_partner", partnerId).eq("internal_sku", sku.code).eq("is_active", true).maybeSingle();
  if (cur.error) throw new Error("บันทึกรหัสไม่สำเร็จ กรุณาลองใหม่");
  const row = cur.data as Row | null;
  const before = row ? t(row.customer_sku) || null : null;
  const after = code || null;
  if (before === after) return { before, after };
  const now = new Date().toISOString();
  if (!after) {
    if (row) {
      const u = await admin.from("customer_products").update({ is_active: false, updated_at: now }).eq("id", t(row.id));
      if (u.error) throw new Error("ลบรหัสไม่สำเร็จ กรุณาลองใหม่");
    }
  } else if (row) {
    const u = await admin.from("customer_products").update({ customer_sku: after, product_name: sku.name, updated_at: now }).eq("id", t(row.id));
    if (u.error) throw new Error("บันทึกรหัสไม่สำเร็จ กรุณาลองใหม่");
  } else {
    const i = await admin.from("customer_products").insert({ customer_partner: partnerId, internal_sku: sku.code, customer_sku: after, product_name: sku.name, is_active: true });
    if (i.error) throw new Error("บันทึกรหัสไม่สำเร็จ กรุณาลองใหม่");
  }
  return { before, after };
}
