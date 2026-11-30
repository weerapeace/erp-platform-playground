/**
 * รายงานสินค้าจมทุน + ขายดีประจำเดือน ฝั่ง server — อ่านอย่างเดียว (กติกา lib/dead-stock · คู่มือ docs/dead-stock.md)
 * ใช้: GET /api/dead-stock (หน้าเว็บ) · รายงานอัตโนมัติ dead_stock_monthly (lib/email-report/source-dead-stock)
 *
 * ของกลางที่ใช้ (ไม่มีตัวอ่านตัวที่ 2):
 *   ยอดบนร้านต่อ SKU = loadOnlineStock (lib/online-stock-server · ตัวเดียวกับหน้าสต็อกขายออนไลน์)
 *   ออเดอร์/รายการสินค้า = loadPlatformOrders / loadOrderItems (lib/platform-sales-load) · นับเป็นยอดขาย = countsAsSale
 *   ขายดี = topProducts + มูลค่าสินค้า (lib/platform-dashboard-calc · สูตรเดียวกับการ์ด "ขายดี" ในแดชบอร์ดช่องทางขาย)
 * ต้นทุน = ข้อมูลอ่อนไหว → ผู้เรียกบอก withCost เอง (เช็กสิทธิ์ products.cost.view ก่อน) · ไม่มีสิทธิ์ = ไม่ส่งตัวเลขต้นทุนเลย
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { loadOrderItems, loadPlatformOrders, type SalesOrderLite } from "@/lib/platform-sales-load";
import { countsAsSale } from "@/lib/platform-order-status";
import { bkkYmd, itemValueByOrder, orderValue, topProducts, type ItemLite } from "@/lib/platform-dashboard-calc";
import {
  idleDays, isDeadIn, looksLikeMaterial, monthRange, prevMonth, shopStockQty, unitCostOf,
  type BestSeller, type DeadStockRow,
} from "@/lib/dead-stock";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const num = (v: unknown) => Number(v) || 0;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };

type SkuExtra = { id: string; list_price: number | null; standard_price: number | null; material_group_id: string | null; material_family_id: string | null; parent_skus_v2: { product_cost: number | null; category_id: string | null } | { product_cost: number | null; category_id: string | null }[] | null };

/** ข้อมูลเพิ่มของ SKU: ราคากลาง · ต้นทุน · เป็นวัตถุดิบไหม (ถามทีละ 300 พร้อมกันทีละ 4) */
async function loadSkuExtras(admin: Admin, ids: string[]): Promise<Map<string, { list_price: number | null; unit_cost: number | null; cost_from: "sku" | "parent" | null; material: boolean }>> {
  const [{ data: cats }, parts] = await Promise.all([
    admin.from("product_categories").select("id, display_name, name"),
    (async () => {
      const out: SkuExtra[] = [];
      const cs = chunks(ids, 300);
      for (let i = 0; i < cs.length; i += 4) {
        const got = await Promise.all(cs.slice(i, i + 4).map(async (part) => {
          const { data, error } = await admin.from("skus_v2").select("id, list_price, standard_price, material_group_id, material_family_id, parent_skus_v2 ( product_cost, category_id )").in("id", part);
          if (error) throw new Error(error.message);
          return (data ?? []) as unknown as SkuExtra[];
        }));
        for (const g of got) out.push(...g);
      }
      return out;
    })(),
  ]);
  const catPath = new Map(((cats ?? []) as { id: string; display_name: string | null; name: string | null }[]).map((c) => [c.id, c.display_name ?? c.name ?? ""]));
  const out = new Map<string, { list_price: number | null; unit_cost: number | null; cost_from: "sku" | "parent" | null; material: boolean }>();
  for (const s of parts) {
    const p = Array.isArray(s.parent_skus_v2) ? s.parent_skus_v2[0] : s.parent_skus_v2;
    const cost = unitCostOf(s.standard_price, p?.product_cost);
    out.set(s.id, {
      list_price: num(s.list_price) > 0 ? num(s.list_price) : null,
      unit_cost: cost,
      cost_from: cost == null ? null : num(s.standard_price) > 0 ? "sku" : "parent",
      material: looksLikeMaterial({ category_path: p?.category_id ? catPath.get(p.category_id) ?? null : null, material_group: !!s.material_group_id, material_family: !!s.material_family_id }),
    });
  }
  return out;
}

/** วันแรกที่มีข้อมูลยอดขายจริง (ตัดออเดอร์หลงเก่า ๆ ไม่กี่ใบทิ้ง = เปอร์เซ็นไทล์ที่ 1) */
function dataSinceOf(sales: SalesOrderLite[]): string | null {
  const ds = sales.map((o) => bkkYmd(o.ordered_at ?? null)).filter((d): d is string => !!d).sort();
  return ds.length ? ds[Math.floor(ds.length * 0.01)] : null;
}

export type DeadStockMonth = { ym: string; sales: number; qty: number; orders: number; prev: { ym: string; sales: number; qty: number; orders: number } };
export type DeadStockResult = {
  rows: DeadStockRow[];
  best: BestSeller[];
  month: DeadStockMonth;
  /** เดือนที่มียอดขาย (ใหม่ → เก่า) ไว้ให้เลือก */
  months: string[];
  /** มีข้อมูลยอดขายตั้งแต่วันไหน (วันไทย) */
  data_since: string | null;
  /** SKU ที่ขายแต่ระบบจับคู่ไม่ได้ (นับรายการ) — ของพวกนี้อาจถูกนับว่า "ไม่ขาย" ผิด */
  unmatched_items: number;
  with_cost: boolean;
  fresh: Record<string, string | null | undefined>;
  generated_at: string;
};

export async function loadDeadStock(admin: Admin, opts: { withCost: boolean; month?: string | null; now?: number }): Promise<DeadStockResult> {
  const now = opts.now ?? Date.now();
  const [stock, orders] = await Promise.all([loadOnlineStock(admin), loadPlatformOrders(admin, {})]);
  const sales = orders.filter(countsAsSale);
  const items = await loadOrderItems(admin, sales.map((o) => o.id));
  const orderAt = new Map(sales.map((o) => [o.id, o.ordered_at ?? null]));

  // ── ขายล่าสุด/รวมต่อ SKU (รายการที่ยังไม่จับคู่ → หาด้วยรหัสตรงตัว) ──
  const codeToId = new Map(stock.rows.map((r) => [r.code.trim().toUpperCase(), r.sku_id]));
  const skuOf = (it: ItemLite): string | null => it.matched_sku_id ?? (it.sku_code ? codeToId.get(it.sku_code.trim().toUpperCase()) ?? null : null);
  const last = new Map<string, string>(); const total = new Map<string, number>();
  let unmatched = 0;
  for (const it of items) {
    const id = skuOf(it);
    if (!id) { unmatched++; continue; }
    const at = orderAt.get(it.order_id);
    if (at && (!last.has(id) || at > last.get(id)!)) last.set(id, at);
    total.set(id, (total.get(id) ?? 0) + num(it.qty));
  }

  // ── แถวรายงาน: เฉพาะ SKU ที่ร้านมีตัวเลขคงเหลือ ──
  const base = stock.rows.map((r) => ({ r, q: shopStockQty(r.shops) })).filter((x): x is { r: typeof x.r; q: NonNullable<typeof x.q> } => !!x.q);
  const extras = await loadSkuExtras(admin, base.map((x) => x.r.sku_id));
  const rows: DeadStockRow[] = base.map(({ r, q }) => {
    const e = extras.get(r.sku_id);
    const at = last.get(r.sku_id) ?? null;
    const row: DeadStockRow = {
      sku_id: r.sku_id, code: r.code, name: r.name, color: r.color, parent_id: r.parent_id, parent_code: r.parent_code, brand_id: r.brand_id, image_key: r.image_key,
      qty: q.qty, qty_from: q.from, last_sale_at: at, idle_days: idleDays(at, now), sold_total: total.get(r.sku_id) ?? 0,
      list_price: e?.list_price ?? null, value: e?.list_price != null ? q.qty * e.list_price : null, material: e?.material ?? false,
    };
    if (opts.withCost) {
      row.unit_cost = e?.unit_cost ?? null; row.cost_from = e?.cost_from ?? null;
      row.cost_value = row.unit_cost != null ? q.qty * row.unit_cost : null;
    }
    return row;
  });

  // ── ขายดีประจำเดือน ──
  const months = [...new Set(sales.map((o) => bkkYmd(o.ordered_at ?? null)?.slice(0, 7)).filter((m): m is string => !!m))].sort().reverse();
  const ym = opts.month && months.includes(opts.month) ? opts.month : (bkkYmd(now) ?? "").slice(0, 7);
  const pym = prevMonth(ym);
  const inMonth = (m: string) => { const { from, to } = monthRange(m); return (o: SalesOrderLite) => { const d = bkkYmd(o.ordered_at ?? null); return !!d && d >= from && d <= to; }; };
  const curOrders = sales.filter(inMonth(ym)); const prevOrders = sales.filter(inMonth(pym));
  const idsOf = (os: SalesOrderLite[]) => new Set(os.map((o) => o.id));
  const curIds = idsOf(curOrders), prevIds = idsOf(prevOrders);
  const curItems = items.filter((i) => curIds.has(i.order_id)), prevItems = items.filter((i) => prevIds.has(i.order_id));
  const valBy = itemValueByOrder(items);
  const totals = (os: SalesOrderLite[], its: ItemLite[]) => ({ sales: os.reduce((s, o) => s + orderValue(o, valBy), 0), qty: its.reduce((s, i) => s + num(i.qty), 0), orders: os.length });
  const keyOf = (i: ItemLite) => i.matched_sku_id || i.sku_code || i.name || "?";
  const prevQty = new Map<string, number>(); for (const i of prevItems) prevQty.set(keyOf(i), (prevQty.get(keyOf(i)) ?? 0) + num(i.qty));
  const top = topProducts(curItems, 10).sort((a, b) => b.sales - a.sales || b.qty - a.qty).slice(0, 10);
  const byId = new Map(stock.rows.map((r) => [r.sku_id, r]));
  const rowById = new Map(rows.map((r) => [r.sku_id, r]));
  // ตัวขายดีที่ไม่อยู่ในตารางสต็อก (เช่นไม่อยู่บนร้านแล้ว) → ถามรหัส/รุ่น/รูปเพิ่ม
  const missing = top.map((t) => t.key).filter((k) => /^[0-9a-f-]{36}$/i.test(k) && !byId.has(k));
  type SkuLite = { id: string; code: string; name_th: string | null; cover_image_r2_key: string | null; parent_skus_v2: { code: string | null; cover_image_r2_key: string | null } | { code: string | null; cover_image_r2_key: string | null }[] | null };
  const extra = new Map<string, SkuLite>();
  if (missing.length) {
    const { data } = await admin.from("skus_v2").select("id, code, name_th, cover_image_r2_key, parent_skus_v2 ( code, cover_image_r2_key )").in("id", missing);
    for (const s of (data ?? []) as unknown as SkuLite[]) extra.set(s.id, s);
  }
  const best: BestSeller[] = top.map((t) => {
    const s = byId.get(t.key); const x = extra.get(t.key);
    const xp = x ? (Array.isArray(x.parent_skus_v2) ? x.parent_skus_v2[0] : x.parent_skus_v2) : null;
    return {
      key: t.key, sku_id: s?.sku_id ?? x?.id ?? null, code: s?.code ?? x?.code ?? t.sku, name: s?.name ?? x?.name_th ?? t.name,
      parent_code: s?.parent_code ?? xp?.code ?? null, image_key: s?.image_key ?? x?.cover_image_r2_key ?? xp?.cover_image_r2_key ?? null,
      qty: t.qty, sales: t.sales, prev_qty: prevQty.get(t.key) ?? null, stock: rowById.get(t.key)?.qty ?? null,
    };
  });

  return {
    // ส่งเฉพาะตัวที่ไม่ขายอย่างน้อย 7 วัน (ช่วงสั้นสุด) — ตัวที่ยังขายอยู่ไม่ต้องโชว์ · JSON เล็กลงมาก
    rows: rows.filter((r) => isDeadIn("7", r)), best, months,
    month: { ym, ...totals(curOrders, curItems), prev: { ym: pym, ...totals(prevOrders, prevItems) } },
    data_since: dataSinceOf(sales), unmatched_items: unmatched, with_cost: opts.withCost,
    fresh: stock.fresh, generated_at: new Date(now).toISOString(),
  };
}
