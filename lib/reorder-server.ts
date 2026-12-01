/**
 * แนะนำสั่งซื้อ / สั่งผลิต ฝั่ง server — อ่านอย่างเดียว (กติกา lib/reorder · คู่มือ docs/reorder.md)
 * ของกลางที่ใช้ (ไม่มีตัวนับตัวที่ 2):
 *   ขาย 30 วัน · รอส่ง · ยอดบนร้าน = loadOnlineStock (lib/online-stock-server) · ยอดคงเหลือหลัก = shopStockQty (lib/dead-stock · Shopee ก่อน)
 *   ป้ายยอดลอย/ร้านไม่ตรงกัน = deriveStock (lib/online-stock)
 *   ระยะรอของของร้าน = partners_v2.purchase_lead_time (parseLeadTime · ช่องเดียวกับหน้าตั้งค่าร้าน)
 * ของกำลังมา:
 *   ใบขอซื้อค้าง = purchase_requests_v2 (สถานะเดียวกับเตือนสั่งซ้ำ /api/purchasing/sku-open-orders)
 *   ใบสั่งผลิตค้าง = manufacturing_orders ยังไม่รับของสำเร็จเข้า (finished_received) · แยก "ร่าง" ออกมา (ข้อ 4 เลือกนับได้)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { deriveStock, ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL } from "@/lib/online-stock";
import { shopStockQty } from "@/lib/dead-stock";
import { parseLeadTime } from "@/lib/credit-term";
import { normalizeReorderRules, REORDER_RULES_KEY, type ReorderRow, type ReorderRules } from "@/lib/reorder";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const num = (v: unknown) => Number(v) || 0;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
/** ถามทีละชุด (URL ไม่ยาวเกิน) พร้อมกันทีละ 4 */
async function inChunks<T, R>(xs: T[], size: number, fn: (part: T[]) => PromiseLike<R[]>): Promise<R[]> {
  const parts = chunks(xs, size); const out: R[] = [];
  for (let i = 0; i < parts.length; i += 4) for (const r of await Promise.all(parts.slice(i, i + 4).map(fn))) out.push(...r);
  return out;
}

/** ใบขอซื้อที่ยัง "ค้าง" (ตรงกับ /api/purchasing/sku-open-orders) */
export const PR_CLOSED = ["rejected", "cancelled", "received", "completed", "done", "short_closed"];
/** ใบสั่งผลิตที่จบแล้ว/ยกเลิก — ไม่นับเป็นของกำลังมา */
const MO_CLOSED = ["done", "cancelled", "cancel", "closed"];

export async function loadReorderRules(admin: Admin): Promise<ReorderRules> {
  const { data } = await admin.from("ui_config").select("value").eq("key", REORDER_RULES_KEY).maybeSingle();
  return normalizeReorderRules((data as { value?: unknown } | null)?.value);
}

export type ReorderResult = {
  rows: ReorderRow[]; rules: ReorderRules; window_days: number;
  fresh: Record<string, string | null | undefined>; generated_at: string;
};

export async function loadReorder(admin: Admin): Promise<ReorderResult> {
  const [stock, rules] = await Promise.all([loadOnlineStock(admin), loadReorderRules(admin)]);
  const selling = stock.rows.filter((r) => r.sold > 0);
  const ids = selling.map((r) => r.sku_id);
  const codes = [...new Set(selling.map((r) => r.code))];

  type Pr = { item_sku_id: string; qty: number | string | null };
  type Mo = { product_sku: string; qty: number | string | null; status: string | null };
  type Bom = { product_sku: string };
  type Sup = { item_sku_id: string; supplier_partner_id: string | null; is_default: boolean | null };
  const [prs, mos, boms, sups] = await Promise.all([
    inChunks(ids, 200, async (part) => {
      const { data, error } = await admin.from("purchase_requests_v2").select("item_sku_id, qty").in("item_sku_id", part).eq("is_active", true).not("status", "in", `(${PR_CLOSED.join(",")})`);
      if (error) throw new Error(error.message);
      return (data ?? []) as Pr[];
    }),
    inChunks(codes, 200, async (part) => {
      const { data, error } = await admin.from("manufacturing_orders").select("product_sku, qty, status, is_active, finished_received").in("product_sku", part);
      if (error) throw new Error(error.message);
      // is_active = false = ยกเลิก (กติกา MO) · รับของสำเร็จเข้าแล้ว = ไม่ใช่ของกำลังมา
      return ((data ?? []) as (Mo & { is_active: boolean | null; finished_received: boolean | null })[])
        .filter((m) => m.is_active !== false && !m.finished_received && !MO_CLOSED.includes(String(m.status ?? "")));
    }),
    inChunks(codes, 200, async (part) => {
      const { data, error } = await admin.from("bom_headers").select("product_sku").in("product_sku", part).eq("is_active", true);
      if (error) throw new Error(error.message);
      return (data ?? []) as Bom[];
    }),
    inChunks(ids, 200, async (part) => {
      const { data, error } = await admin.from("supplier_items").select("item_sku_id, supplier_partner_id, is_default, is_active").in("item_sku_id", part);
      if (error) throw new Error(error.message);
      return ((data ?? []) as (Sup & { is_active: boolean | null })[]).filter((s) => s.is_active !== false);
    }),
  ]);

  const prQty = new Map<string, number>(); for (const p of prs) prQty.set(p.item_sku_id, (prQty.get(p.item_sku_id) ?? 0) + num(p.qty));
  const moQty = new Map<string, number>(); const moDraft = new Map<string, number>();
  for (const m of mos) { const t = m.status === "draft" ? moDraft : moQty; t.set(m.product_sku, (t.get(m.product_sku) ?? 0) + num(m.qty)); }
  const bomSet = new Set(boms.map((b) => b.product_sku));
  // ร้านหลักของ SKU = ตัวที่ติ๊กค่าเริ่ม ★ ก่อน · ไม่มีใช้ตัวแรก
  const mainSup = new Map<string, string | null>();
  for (const s of [...sups].sort((a, b) => Number(!!b.is_default) - Number(!!a.is_default))) if (!mainSup.has(s.item_sku_id)) mainSup.set(s.item_sku_id, s.supplier_partner_id);
  const partnerIds = [...new Set([...mainSup.values()].filter((x): x is string => !!x))];
  const leadOf = new Map<string, number>();
  if (partnerIds.length) {
    const { data } = await admin.from("partners_v2").select("id, purchase_lead_time").in("id", partnerIds);
    for (const p of (data ?? []) as { id: string; purchase_lead_time: string | null }[]) { const l = parseLeadTime(p.purchase_lead_time); if (l && l.days > 0) leadOf.set(p.id, l.days); }
  }

  const rows: ReorderRow[] = selling.map((r) => {
    const d = deriveStock(r, stock.window_days);
    const sup = mainSup.get(r.sku_id);
    return {
      sku_id: r.sku_id, code: r.code, name: r.name, color: r.color, parent_id: r.parent_id, parent_code: r.parent_code, brand_id: r.brand_id, image_key: r.image_key,
      sold: r.sold, pending: r.pending, stock_ref: shopStockQty(r.shops)?.qty ?? null,
      shops_text: ONLINE_STOCK_SHOPS.filter((s) => r.shops[s]).map((s) => `${STOCK_SHOP_LABEL[s]} ${r.shops[s]!.stock ?? "?"}`).join(" · "),
      mismatch: d.flags.includes("mismatch"),
      incoming_pr: prQty.get(r.sku_id) ?? 0, incoming_mo: moQty.get(r.code) ?? 0, incoming_mo_draft: moDraft.get(r.code) ?? 0,
      has_bom: bomSet.has(r.code), has_supplier: mainSup.has(r.sku_id), supplier_lead: sup ? leadOf.get(sup) ?? null : null,
      placeholder: d.flags.includes("placeholder"),
    };
  });
  return { rows, rules, window_days: stock.window_days, fresh: stock.fresh, generated_at: new Date().toISOString() };
}
