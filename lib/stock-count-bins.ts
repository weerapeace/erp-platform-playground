/**
 * ปิดรอบนับ → อัปเดต "ของในช่อง" (erp_wh_bin_items) ตามผลนับ — ส่วน pure (ไม่แตะฐานข้อมูล · มีเทสต์)
 *   แผนต่อช่อง = ช่องที่นับในรอบนี้ (บรรทัดที่มีรหัสช่อง + มีจำนวนนับ) → สินค้า SKU × จำนวนที่ควรวางตรงในช่อง
 *   ของที่อยู่ในกล่องในช่องเดียวกันอยู่แล้ว = หักออก (นับได้รวม = ในกล่อง + วางตรง · กล่องไม่แตะ)
 *   สินค้าใหม่ที่ยังไม่มี SKU = ช่องนั้นยังนับว่า "นับแล้ว" แต่ไม่ใส่ของ (รอผูก SKU)
 * ฐานข้อมูลทำตามแผน: erp_stock_count_sync_bins (ใน erp_stock_count_apply_bins — ทรานแซกชันเดียวกับปรับยอด)
 *   ปรับกลับรอบ = erp_stock_count_unsync_bins คืนของเดิม · server: lib/stock-count-bins-server.ts
 */

/** ช่องจริงบนผัง: ที่เก็บ (ชั้นวาง rack_id หรือ ตู้/วัตถุมีช่อง item_id) + ระดับ + ช่อง */
export type BinSpot = { floor_id: string; rack_id: string | null; item_id: string | null; level: number; bin: number };
export type BinPlan = BinSpot & { code: string; items: { sku_id: string; qty: number }[] };
export type BinPlanLine = { product_id: string | null; new_item_id?: string | null; location_code?: string | null; counted_qty: number | null };

export const holderKey = (s: Pick<BinSpot, "rack_id" | "item_id" | "level" | "bin">) => `${s.rack_id ?? s.item_id ?? ""}|${s.level}|${s.bin}`;
export const normBinCode = (code: string | null | undefined) => (code ?? "").trim().toUpperCase();

/**
 * @param spotOf  แปลงรหัสช่อง (ตัวใหญ่) → ช่องบนผัง · ไม่เจอ = null (ช่องถูกลบ/รหัสไม่อยู่บนผัง → ข้าม ไม่แตะ)
 * @param boxQty  จำนวนของ SKU นั้นที่อยู่ในกล่องในช่องเดียวกัน (key = holderKey|sku_id)
 */
export function binSyncPlan(lines: BinPlanLine[], spotOf: (code: string) => BinSpot | null, boxQty: Map<string, number> = new Map()):
  { bins: BinPlan[]; unmapped: string[]; boxed: number } {
  const byCode = new Map<string, Map<string, number>>();
  for (const l of lines) {
    const code = normBinCode(l.location_code);
    if (!code || l.counted_qty == null) continue;
    const m = byCode.get(code) ?? new Map<string, number>();
    byCode.set(code, m);
    if (l.product_id) m.set(l.product_id, (m.get(l.product_id) ?? 0) + Math.max(0, Number(l.counted_qty) || 0));
  }
  const bins: BinPlan[] = [], unmapped: string[] = [];
  let boxed = 0;
  for (const [code, skus] of [...byCode].sort((a, b) => a[0].localeCompare(b[0]))) {
    const spot = spotOf(code);
    if (!spot) { unmapped.push(code); continue; }
    const items: { sku_id: string; qty: number }[] = [];
    for (const [sku_id, counted] of skus) {
      const inBox = boxQty.get(`${holderKey(spot)}|${sku_id}`) ?? 0;
      if (inBox > 0) boxed++;
      const qty = Math.round(Math.max(0, counted - inBox) * 1000) / 1000;
      if (qty > 0) items.push({ sku_id, qty });
    }
    bins.push({ ...spot, code, items });
  }
  return { bins, unmapped, boxed };
}

/** สรุปที่ฐานข้อมูลคืน (erp_stock_counts.bin_sync) */
export type BinSyncResult = { bins: number; inserted: number; updated: number; removed: number; at?: string; reverted_at?: string };
export function binSyncOf(v: unknown): BinSyncResult | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const n = (k: string) => Number(o[k] ?? 0) || 0;
  return { bins: n("bins"), inserted: n("inserted"), updated: n("updated"), removed: n("removed"), at: typeof o.at === "string" ? o.at : undefined, reverted_at: typeof o.reverted_at === "string" ? o.reverted_at : undefined };
}
