/**
 * 🔄 ตารางเทียบยอดของหน้า "ซิงค์สต๊อก" — ใช้ข้อมูลชุดเดียวกับหน้าสต๊อกรวม (ข้อเสนอ 5 · เจ้าของเลือก 2026-12-06)
 *   ฝั่งระบบ = สต๊อกกลางของ SKU (loadOnlineStock → centralStock) · สูตร/สถานะ = lib/stock-sync/compare (classifySync)
 *   ฝั่งร้าน:
 *     - Shopee / Lazada / TikTok / LINE = ยอดที่ร้านโชว์ (รายการสินค้าบนร้านที่ตัวตั้งเวลาดึงทุกชั่วโมง · ตัวเดียวกับหน้าสต๊อกรวม)
 *     - BigSeller (และปลายทางแบบนำเข้าไฟล์) = ยอดจากไฟล์ที่นำเข้า (มุมมอง v_channel_stock_compare)
 *   อ่านอย่างเดียว ไม่แก้อะไร
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { centralStock, displayName, isStockShop, type OnlineStockRow, type StockShop } from "@/lib/online-stock";
import { classifySync, compareSyncRows, isMismatchStatus, SYNC_STATUS, type SyncStatus } from "@/lib/stock-sync/compare";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;

export type SyncChannelLite = { id: string; brand_id: string; provider: string; buffer_qty: number };

export type SyncCompareRow = {
  id: string;
  /** รหัสที่โชว์หลัก (รหัสร้าน · ไม่มีใช้ SKU) — ใช้ค้น/เรียง */
  code: string;
  external_sku: string | null;
  external_name: string | null;
  sku_id: string | null;
  sku_code: string | null;
  sku_name: string | null;
  is_combo: boolean;
  match_label: string;
  /** สต๊อกกลาง = มีในคลังออนไลน์ − จอง (null = ยังไม่ตั้งยอด) */
  central: number | null;
  on_hand: number | null;
  pending: number;
  buffer: number;
  /** ยอดฝั่งร้าน (พร้อมขายที่ร้านโชว์ / ในไฟล์) */
  shop: number | null;
  /** ยอด "ในคลัง" ในไฟล์ BigSeller (ถ้ามี) */
  shop_on_hand: number | null;
  shop_warehouse: string | null;
  shop_at: string | null;
  gap: number | null;
  status: SyncStatus;
  status_label: string;
};

export type SyncCompareResult = {
  rows: Map<string, SyncCompareRow[]>;
  counts: Record<string, Partial<Record<SyncStatus, number>> & { mismatch: number; total: number }>;
  fresh: Partial<Record<StockShop, string | null>>;
};

const MATCH_LABEL: Record<string, string> = { code: "รหัสตรง", barcode: "บาร์โค้ด", manual: "จับคู่เอง", mapping: "ตามคู่ที่จับไว้" };

type ViewRow = {
  id: string; channel_id: string; external_sku: string | null; external_name: string | null; sku_id: string | null; sku_code: string | null; sku_name: string | null;
  is_combo: boolean | null; match_method: string | null; external_qty: unknown; external_on_hand: unknown; external_qty_at: string | null; external_warehouse: string | null; dup_count: unknown;
};

const num = (v: unknown): number | null => (v == null || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export async function loadSyncCompare(admin: Admin, channels: SyncChannelLite[]): Promise<SyncCompareResult> {
  const fileChannels = channels.filter((c) => !isStockShop(c.provider));
  const [stock, viewRows] = await Promise.all([
    loadOnlineStock(admin),
    fileChannels.length
      ? fetchAllPages<ViewRow>((from, to) => admin.from("v_channel_stock_compare")
          .select("id, channel_id, external_sku, external_name, sku_id, sku_code, sku_name, is_combo, match_method, external_qty, external_on_hand, external_qty_at, external_warehouse, dup_count")
          .in("channel_id", fileChannels.map((c) => c.id)).order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{ data: ViewRow[] | null; error: unknown }>)
      : Promise.resolve([] as ViewRow[]),
  ]);
  const bySku = new Map<string, OnlineStockRow>(stock.rows.map((r) => [r.sku_id, r]));
  const providerCount = new Map<string, number>();
  for (const c of channels) providerCount.set(c.provider, (providerCount.get(c.provider) ?? 0) + 1);

  const sideOf = (skuId: string | null) => {
    const r = skuId ? bySku.get(skuId) : undefined;
    return { r, central: r ? centralStock(r) : null };
  };

  const out = new Map<string, SyncCompareRow[]>();
  for (const ch of channels) {
    const buffer = Math.max(0, Number(ch.buffer_qty) || 0);
    const list: SyncCompareRow[] = [];
    if (isStockShop(ch.provider)) {
      const shop = ch.provider;
      const codes = (stock.codes ?? []).filter((c) => c.shop === shop && c.via !== "ignored"
        && (c.brand_id === ch.brand_id || (c.brand_id == null && providerCount.get(shop) === 1)));
      const dup = new Map<string, number>();
      for (const c of codes) if (c.sku_id) dup.set(c.sku_id, (dup.get(c.sku_id) ?? 0) + 1);
      for (const c of codes) {
        const { r, central } = sideOf(c.sku_id);
        const { status, gap } = classifySync({ is_combo: false, sku_id: c.sku_id, has_external: true, dup_count: c.sku_id ? dup.get(c.sku_id) ?? 1 : 0, central, shop: c.stock, buffer });
        list.push({
          id: `${ch.id}:${c.code}`, code: c.code, external_sku: c.code, external_name: null,
          sku_id: c.sku_id, sku_code: r?.code ?? null, sku_name: r ? displayName(r) || null : null, is_combo: false,
          match_label: c.via === "mapping" ? MATCH_LABEL.mapping : c.via === "code" ? MATCH_LABEL.code : "",
          central, on_hand: r?.erp ?? null, pending: r?.pending ?? 0, buffer,
          shop: c.stock, shop_on_hand: null, shop_warehouse: null, shop_at: stock.fresh[shop] ?? null,
          gap, status, status_label: SYNC_STATUS[status].label,
        });
      }
    } else {
      for (const v of viewRows) {
        if (v.channel_id !== ch.id) continue;
        const { r, central } = sideOf(v.sku_id);
        const shopQty = num(v.external_qty);
        const { status, gap } = classifySync({ is_combo: !!v.is_combo, sku_id: v.sku_id, has_external: !!v.external_sku, dup_count: num(v.dup_count) ?? 0, central, shop: shopQty, buffer });
        list.push({
          id: v.id, code: v.external_sku ?? v.sku_code ?? "", external_sku: v.external_sku, external_name: v.external_name,
          sku_id: v.sku_id, sku_code: v.sku_code, sku_name: r ? displayName(r) || v.sku_name : v.sku_name, is_combo: !!v.is_combo,
          match_label: MATCH_LABEL[v.match_method ?? ""] ?? "",
          central, on_hand: r?.erp ?? null, pending: r?.pending ?? 0, buffer,
          shop: shopQty, shop_on_hand: num(v.external_on_hand), shop_warehouse: v.external_warehouse, shop_at: v.external_qty_at,
          gap, status, status_label: SYNC_STATUS[status].label,
        });
      }
    }
    list.sort(compareSyncRows);
    out.set(ch.id, list);
  }

  const counts: SyncCompareResult["counts"] = {};
  for (const [id, list] of out) {
    const c: SyncCompareResult["counts"][string] = { mismatch: 0, total: list.length };
    for (const r of list) { c[r.status] = (c[r.status] ?? 0) + 1; if (isMismatchStatus(r.status)) c.mismatch++; }
    counts[id] = c;
  }
  return { rows: out, counts, fresh: stock.fresh };
}
