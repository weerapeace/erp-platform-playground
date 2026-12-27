/**
 * ยอด "พร้อมขายออนไลน์" ของ SKU ที่ระบุ — ตัวเดียวสำหรับทุกงานที่ต้องใส่ยอดขึ้นร้าน (ลงสินค้าใหม่ · ตั้งยอด 'erp' · ชุดสินค้า)
 *   สูตรเดียวกับหน้าสต๊อกรวม + buildSyncPlan: ส่ง = คลังออนไลน์ (WH-ONLINE) − รอส่ง (ออเดอร์ new/confirmed/packed ไม่นับเมล · ชุดที่รอส่งจองชิ้นด้วย) − ยอดกันไว้ของร้าน×แบรนด์
 *   ชุดสินค้า (lib/sku-set): ยอดชุด = พร้อมขายของชิ้นที่น้อยสุด ÷ จำนวนต่อชุด
 *   ⚠️ ห้ามใช้ยอดรวมทุกคลัง (lib/sku-stock loadSkuStock) เป็นยอดขึ้นร้าน — รวมคลังวัตถุดิบ/ผลิต/สินค้าสำเร็จ = ขายเกิน (เจอ 2026-12-07)
 *   อ่านเบา (เฉพาะ SKU ที่ขอ) — ไม่ต้องโหลดทั้งหน้าสต๊อก (loadOnlineStock ~6 วิ)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { shipsFromPlatformWh } from "@/lib/platform-warehouse";
import { fetchAllPages } from "@/lib/fetch-all";
import { isReportOnly } from "@/lib/platform-order-status";
import { ONLINE_WAREHOUSE_CODE, skuIdsByCode } from "@/lib/online-stock-server";
import { loadSetRecipes } from "@/lib/sku-set-server";
import { activeBefore } from "@/lib/order-swap";
import { loadOrderSwaps } from "@/lib/order-swap-server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const PENDING_STATUSES = ["new", "confirmed", "packed"];
const PENDING_MAX_DAYS = 60;

export type OnlineAvailable = {
  /** คลังออนไลน์ (ชุด = ยอดชุดจากชิ้น) · null = ยังไม่มีแถวยอดในคลังออนไลน์ (ยังไม่ได้ตั้งยอดตั้งต้น) */
  on_hand: number | null;
  pending: number;
  buffer: number;
  /** ยอดที่ใส่ขึ้นร้านได้ (ไม่ติดลบ) */
  send: number;
  is_set: boolean;
};

/** ยอดกันไว้ของร้าน×แบรนด์ (stock_sync_channels.buffer_qty · ช่องเดิมของแท็บย้ายระบบ) */
export async function shopBuffer(admin: Admin, shop: string | null | undefined, brandId: string | null | undefined): Promise<number> {
  if (!shop || !brandId) return 0;
  const { data } = await admin.from("stock_sync_channels").select("buffer_qty").eq("provider", shop).eq("brand_id", brandId).maybeSingle();
  return Math.max(0, Math.floor(Number((data as { buffer_qty?: number } | null)?.buffer_qty) || 0));
}

export async function getOnlineAvailable(admin: Admin, skuIds: string[], opts: { shop?: string | null; brand_id?: string | null } = {}): Promise<Map<string, OnlineAvailable>> {
  const ids = [...new Set(skuIds.filter(Boolean))];
  const out = new Map<string, OnlineAvailable>();
  if (!ids.length) return out;
  const recipes = await loadSetRecipes(admin, ids).catch(() => new Map() as Awaited<ReturnType<typeof loadSetRecipes>>);
  const pieceIds = [...new Set([...recipes.values()].flatMap((r) => r.items.map((i) => i.sku_id)))];
  const all = [...new Set([...ids, ...pieceIds])];

  const { data: wh } = await admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle();
  const whId = (wh as { id?: string } | null)?.id;
  const onHand = new Map<string, number>();
  if (whId) for (const c of chunks(all, 300)) {
    const { data } = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", whId).in("product_id", c);
    for (const b of (data ?? []) as { product_id: string; qty_on_hand: number | string | null }[]) onHand.set(b.product_id, Number(b.qty_on_hand) || 0);
  }

  // รอส่ง: รายการของออเดอร์ที่ยังไม่ส่ง (ไม่นับออเดอร์จากเมล) · ชุดที่รอส่ง = จองชิ้นด้วย
  const since = new Date(Date.now() - PENDING_MAX_DAYS * 86400_000).toISOString();
  const lookFor = [...new Set([...all, ...[...recipes.keys()]])];
  type It = { matched_sku_id: string | null; sku_code: string | null; qty: number | string | null; po: { status: string; source: string | null; ordered_at: string | null; wh_flag?: string | null } | { status: string; source: string | null; ordered_at: string | null; wh_flag?: string | null }[] | null };
  const pending = new Map<string, number>();
  const add = (id: string, q: number) => pending.set(id, (pending.get(id) ?? 0) + q);
  const take = (rows: It[], idOf: (r: It) => string | null | undefined) => {
    for (const r of rows) {
      const o = Array.isArray(r.po) ? r.po[0] : r.po;
      const sid = idOf(r);
      if (!o || isReportOnly(o.source) || shipsFromPlatformWh(o.wh_flag) || !sid) continue;   // ส่งจากคลัง Shopee = ไม่จองคลังออนไลน์เรา (2026-12-17)
      const q = Number(r.qty) || 0;
      add(sid, q);
      for (const p of recipes.get(sid)?.items ?? []) add(p.sku_id, q * Math.max(1, Math.floor(Number(p.qty) || 1)));
    }
  };
  // อ่านครบทุกหน้า · พัง = โยน (รอส่งขาด = ใส่ยอดขึ้นร้านเกิน)
  const sel = "matched_sku_id, sku_code, qty, po:platform_orders!inner(status, source, ordered_at, wh_flag:raw->shopee->>fulfillment_flag)";
  for (const c of chunks(lookFor, 200)) {
    take(await fetchAllPages<It>((a, b) => admin.from("platform_order_items").select(sel)
      .in("matched_sku_id", c).in("po.status", PENDING_STATUSES).gte("po.ordered_at", since).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: It[] | null; error: unknown }>, { strict: true }), (r) => r.matched_sku_id);
  }
  // รายการที่ยังไม่ผูก SKU แต่รหัสตรง = จองด้วย (กติกาเดียวกับหน้าสต๊อกรวม · แก้ 2026-12-16 เดิมนับแค่ที่ผูกแล้ว → ยอดขึ้นร้านสูงเกิน)
  const codeRows = await Promise.all(chunks(lookFor, 300).map(async (c) => {
    const r = await admin.from("skus_v2").select("id, code").in("id", c);
    if (r.error) throw new Error(`อ่านรหัส SKU ไม่สำเร็จ: ${r.error.message}`);
    return (r.data ?? []) as { id: string; code: string }[];
  }));
  const codes = [...new Set(codeRows.flat().map((s) => s.code?.trim()).filter((x): x is string => !!x))];
  const idByCode = await skuIdsByCode(admin, codes);   // รหัสซ้ำ = ตัวที่เปิดใช้งาน (ให้ตรงกับหน้าสต๊อกรวม)
  for (const c of chunks(codes, 200)) {
    take(await fetchAllPages<It>((a, b) => admin.from("platform_order_items").select(sel)
      .in("sku_code", c).is("matched_sku_id", null).in("po.status", PENDING_STATUSES).gte("po.ordered_at", since).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: It[] | null; error: unknown }>, { strict: true }), (r) => (r.sku_code ? idByCode.get(r.sku_code.trim()) : null));
  }
  // 🔁 เปลี่ยนสินค้าก่อนส่ง (lib/order-swap): เลิกจองตัวเดิม → จองตัวที่ส่งจริง
  for (const { order, swaps } of (await loadOrderSwaps(admin)).values()) {
    if (!PENDING_STATUSES.includes(order.status) || !(Date.parse(order.ordered_at ?? "") >= Date.parse(since))) continue;
    const po = { status: order.status, source: order.source, ordered_at: order.ordered_at, wh_flag: order.wh_flag };
    for (const s of activeBefore(swaps)) take([{ matched_sku_id: s.from_id, sku_code: null, qty: -s.qty, po }, { matched_sku_id: s.to_id, sku_code: null, qty: s.qty, po }], (r) => r.matched_sku_id);
  }
  const buffer = await shopBuffer(admin, opts.shop, opts.brand_id);

  for (const id of ids) {
    const r = recipes.get(id);
    if (r && r.items.length) {
      // ชุด: พร้อมขายของชิ้น (คลังออนไลน์ − รอส่งรวมจองจากชุด) ÷ จำนวนต่อชุด → น้อยสุด · ชิ้นไหนยังไม่มียอด = ชุดยังไม่มียอด
      let sets: number | null = Infinity;
      for (const p of r.items) {
        if (!onHand.has(p.sku_id)) { sets = null; break; }
        const avail = onHand.get(p.sku_id)! - (pending.get(p.sku_id) ?? 0);
        sets = Math.min(sets, Math.floor(avail / Math.max(1, Math.floor(Number(p.qty) || 1))));
      }
      const s = sets == null || !Number.isFinite(sets) ? null : Math.max(0, sets);
      out.set(id, { on_hand: s, pending: pending.get(id) ?? 0, buffer, send: s == null ? 0 : Math.max(0, s - buffer), is_set: true });
      continue;
    }
    const h = onHand.has(id) ? onHand.get(id)! : null;
    const pd = pending.get(id) ?? 0;
    out.set(id, { on_hand: h, pending: pd, buffer, send: h == null ? 0 : Math.max(0, h - pd - buffer), is_set: false });
  }
  return out;
}
