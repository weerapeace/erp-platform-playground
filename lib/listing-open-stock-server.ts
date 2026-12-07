/**
 * ยอดสต๊อกตอนลงสินค้าแบบเปิดขาย — ฝั่งเซิร์ฟเวอร์ (อ่านอย่างเดียว) · กติกา lib/listing-open-stock
 *   ยอด = getOnlineAvailable (lib/online-stock-available-server · ตัวเดียวกับหน้าสต๊อกรวม) ต่อร้าน × แบรนด์ (ยอดกันไว้ต่างกันได้)
 *   markErpStock = ติดเครื่องหมาย "สต๊อกดูแลโดยระบบ" ให้รายการบนร้านที่เพิ่งลง (ข้อ 5) — ไม่ส่งยอดอะไรขึ้นร้านเพิ่ม
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { getOnlineAvailable } from "@/lib/online-stock-available-server";
import { erpStockMark, planOpenStock, type OpenStockPlan, type OpenStockRow } from "@/lib/listing-open-stock";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;

/** ยอดของรหัส SKU ที่ร้านจะส่ง → แผน (เปิดได้ไหม + ยอดต่อตัว) */
export async function loadOpenStockPlan(admin: Admin, a: { shop: string; brandId: string | null; codes: string[]; requireAll?: boolean }): Promise<{ plan: OpenStockPlan; rows: OpenStockRow[] }> {
  const codes = [...new Set(a.codes.filter(Boolean))];
  const rows = await loadOpenStockRows(admin, { shop: a.shop, brandId: a.brandId, codes });
  return { plan: planOpenStock(rows, codes, { requireAll: a.requireAll }), rows };
}

/** แถวยอดของรหัส SKU (ไม่พบ SKU = avail null) */
export async function loadOpenStockRows(admin: Admin, a: { shop: string; brandId: string | null; codes: string[] }): Promise<OpenStockRow[]> {
  const codes = [...new Set(a.codes.filter(Boolean))];
  if (!codes.length) return [];
  const skus: { id: string; code: string; color_th: string | null }[] = [];
  for (let i = 0; i < codes.length; i += 200) {
    const { data, error } = await admin.from("skus_v2").select("id, code, color_th").in("code", codes.slice(i, i + 200));
    if (error) throw new Error(error.message);
    skus.push(...((data ?? []) as typeof skus));
  }
  const byCode = new Map(skus.map((s) => [s.code, s]));
  const avail = await getOnlineAvailable(admin, skus.map((s) => s.id), { shop: a.shop, brand_id: a.brandId });
  return codes.map((code) => {
    const s = byCode.get(code);
    const v = s ? avail.get(s.id) : undefined;
    return { code, sku_id: s?.id ?? null, label: s?.color_th ?? null, avail: v ? { on_hand: v.on_hand, pending: v.pending, buffer: v.buffer, send: v.send, is_set: v.is_set } : null };
  });
}

/** ติดเครื่องหมาย "สต๊อกดูแลโดยระบบ" ที่รายการบนร้าน (platform_catalog_listings.raw.erp_stock) — พลาดไม่ล้มงานลง */
export async function markErpStock(admin: Admin, a: { platformId: string; brandId: string | null; externalId: string; bySku: Record<string, number>; by: string | null }): Promise<void> {
  try {
    let q = admin.from("platform_catalog_listings").select("id, raw").eq("platform_id", a.platformId).eq("external_product_id", a.externalId);
    if (a.brandId) q = q.eq("brand_id", a.brandId);
    const { data } = await q.limit(1).maybeSingle();
    const row = data as { id: string; raw: Record<string, unknown> | null } | null;
    if (!row) return;
    await admin.from("platform_catalog_listings").update({ raw: { ...(row.raw ?? {}), erp_stock: erpStockMark(a.bySku, a.by) } }).eq("id", row.id);
  } catch (e) { console.error("[markErpStock]", e); }
}
