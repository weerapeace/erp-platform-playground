/**
 * 📊 ยอดขาย + สต็อก ต่อรุ่น (Parent SKU) — ข้อมูลช่วยวางแผนโปรโมท (ของกลาง · server เท่านั้น)
 * --------------------------------------------------------------------------
 * ใช้ที่: เครื่องมือ AI model_sales_stock / models_without_plan · กล่อง "รุ่นที่ยังไม่มีแผน" ในหน้าวางแผน (/api/content-plan-items/models)
 * ไม่คิดเลขเอง — รวมจากตัวอ่านเดิม:
 *   ขาย 30 / 14 วัน + รอส่ง + ยอดบนร้าน = loadOnlineStock (ตัวเดียวกับหน้าสต็อกขายออนไลน์ · ออเดอร์ platform_orders)
 *   ยอดบนร้านต่อ SKU = shopStockQty (Shopee → TikTok → LINE → Lazada · ห้ามใช้ค่ามากสุดของร้าน — memory reorder)
 *   สต็อกในระบบ = lib/sku-stock loadSkuStock (ทุกคลัง)
 * ไม่มีต้นทุน/ราคาทุนในผลลัพธ์ (เปิดให้ทุกคนที่มี tasks.view ดูได้)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { SALES_WINDOW_DAYS } from "@/lib/online-stock";
import { shopStockQty } from "@/lib/dead-stock";
import { loadSkuStock } from "@/lib/sku-stock";
import { plannedParentIds } from "@/lib/content-plan-items-server";

type Admin = ReturnType<typeof supabaseAdmin>;

export type ModelSalesStock = {
  parent_id: string; code: string; name: string | null; brand_id: string | null;
  sold_30d: number; sold_14d: number; pending: number;
  stock_shop: number | null;      // รวมยอดบนร้านของ SKU ลูก (null = ไม่มีร้านไหนส่งตัวเลข)
  stock_system: number | null;    // รวมคลังในระบบ (null = ไม่มีแถวในคลัง)
  days_cover: number | null;      // ยอดบนร้าน ÷ ขายต่อวัน (30 วัน) · null = ไม่ขาย/ไม่มีสต็อก
  sku_count: number; plans: string[];
  hint: "best_seller" | "slow_high_stock" | "low_stock" | null;
};
export type ModelSort = "best" | "slow" | "stock";

/** กติกาบริสุทธิ์: ป้ายช่วยตัดสินใจ (เทสต์ได้) */
export function modelHint(r: Pick<ModelSalesStock, "sold_30d" | "stock_shop" | "days_cover">): ModelSalesStock["hint"] {
  if (r.stock_shop != null && r.stock_shop > 0 && r.sold_30d > 0 && r.days_cover != null && r.days_cover <= 14) return "low_stock";
  if (r.sold_30d >= 30) return "best_seller";
  if (r.stock_shop != null && r.stock_shop >= 50 && (r.days_cover == null || r.days_cover >= 120)) return "slow_high_stock";
  return null;
}
export function sortModels(rows: ModelSalesStock[], sort: ModelSort): ModelSalesStock[] {
  const s = [...rows];
  if (sort === "best") return s.sort((a, b) => b.sold_30d - a.sold_30d || (b.stock_shop ?? 0) - (a.stock_shop ?? 0));
  if (sort === "stock") return s.sort((a, b) => (b.stock_shop ?? -1) - (a.stock_shop ?? -1));
  // slow = สต็อกเยอะแต่ขายช้า (ตัวเลือกเคลียร์สต็อก): วันขายหมดมากสุดก่อน · ไม่ขายเลยแต่มีของ = บนสุด
  const cover = (r: ModelSalesStock) => (r.stock_shop ?? 0) <= 0 ? -1 : r.days_cover ?? Number.MAX_SAFE_INTEGER;
  return s.filter((r) => (r.stock_shop ?? 0) > 0).sort((a, b) => cover(b) - cover(a) || (b.stock_shop ?? 0) - (a.stock_shop ?? 0));
}

export async function loadModelSalesStock(admin: Admin, opts: {
  parentIds?: string[]; brandId?: string | null; sort?: ModelSort; limit?: number;
  planFrom: string; planTo: string; withoutPlanOnly?: boolean;
}): Promise<{ rows: ModelSalesStock[]; window_days: number; total_models: number; not_on_shops: { id: string; code: string }[] }> {
  const [stock, plans] = await Promise.all([loadOnlineStock(admin), plannedParentIds(admin, opts.planFrom, opts.planTo)]);
  const want = opts.parentIds?.length ? new Set(opts.parentIds) : null;
  type Acc = { code: string; name: string | null; brand_id: string | null; sold: number; sold14: number; pending: number; shop: number | null; skus: string[] };
  const by = new Map<string, Acc>();
  for (const r of stock.rows) {
    if (!r.parent_id) continue;
    if (want && !want.has(r.parent_id)) continue;
    if (!want && opts.brandId && r.brand_id !== opts.brandId) continue;
    const a = by.get(r.parent_id) ?? { code: r.parent_code ?? r.code, name: r.parent_name ?? null, brand_id: r.brand_id, sold: 0, sold14: 0, pending: 0, shop: null, skus: [] };
    a.sold += r.sold || 0; a.sold14 += r.sold14 ?? 0; a.pending += r.pending || 0;
    const q = shopStockQty(r.shops);
    if (q) a.shop = (a.shop ?? 0) + q.qty;
    a.skus.push(r.sku_id);
    by.set(r.parent_id, a);
  }
  let rows: ModelSalesStock[] = [...by.entries()].map(([id, a]) => {
    const perDay = a.sold / SALES_WINDOW_DAYS;
    const days_cover = a.shop != null && perDay > 0 ? Math.round(a.shop / perDay) : null;
    const base = { parent_id: id, code: a.code, name: a.name, brand_id: a.brand_id, sold_30d: a.sold, sold_14d: a.sold14, pending: a.pending, stock_shop: a.shop, stock_system: null, days_cover, sku_count: a.skus.length, plans: plans.get(id) ?? [], hint: null };
    return { ...base, hint: modelHint(base) };
  });
  const total = rows.length;
  if (opts.withoutPlanOnly) rows = rows.filter((r) => !r.plans.length && (r.sold_30d > 0 || (r.stock_shop ?? 0) > 0));
  rows = sortModels(rows, opts.sort ?? "best").slice(0, Math.min(50, Math.max(1, opts.limit ?? 15)));

  // สต็อกในระบบ (ทุกคลัง) เฉพาะรุ่นที่จะตอบ
  const skuIds = rows.flatMap((r) => by.get(r.parent_id)?.skus ?? []);
  if (skuIds.length) {
    const sys = await loadSkuStock(admin, skuIds);
    for (const r of rows) {
      let sum: number | null = null;
      for (const s of by.get(r.parent_id)?.skus ?? []) { const v = sys.get(s); if (v) sum = (sum ?? 0) + v.onHand; }
      r.stock_system = sum;
    }
  }
  // รุ่นที่ขอมาแต่ไม่อยู่บนร้านไหนเลย
  const missing = want ? [...want].filter((id) => !by.has(id)) : [];
  let notOnShops: { id: string; code: string }[] = [];
  if (missing.length) {
    const { data } = await admin.from("parent_skus_v2").select("id, code").in("id", missing);
    notOnShops = ((data ?? []) as { id: string; code: string }[]);
  }
  return { rows, window_days: SALES_WINDOW_DAYS, total_models: total, not_on_shops: notOnShops };
}
