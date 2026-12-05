/**
 * แนะนำสั่งซื้อ / สั่งผลิต ฝั่ง server — อ่านอย่างเดียว (กติกา lib/reorder · คู่มือ docs/reorder.md)
 * ของกลางที่ใช้ (ไม่มีตัวนับตัวที่ 2):
 *   ขาย 30 วัน · รอส่ง · ยอดบนร้าน = loadOnlineStock (lib/online-stock-server) · ยอดคงเหลือหลัก = shopStockQty (lib/dead-stock · Shopee ก่อน)
 *   ป้ายยอดลอย/ร้านไม่ตรงกัน = deriveStock (lib/online-stock)
 *   ระยะรอของของร้าน = partners_v2.purchase_lead_time (parseLeadTime · ช่องเดียวกับหน้าตั้งค่าร้าน)
 * ของกำลังมา:
 *   ใบขอซื้อค้าง = purchase_requests_v2 (สถานะเดียวกับเตือนสั่งซ้ำ /api/purchasing/sku-open-orders)
 *   ใบสั่งผลิตค้าง = manufacturing_orders ยังไม่รับของสำเร็จเข้า (finished_received) · แยก "ร่าง" ออกมา (ข้อ 4 เลือกนับได้)
 * ➕ 2026-12-05 (สเปกช่องทางขาย ข้อ 1.1): ขาย 14 วันล่าสุด (sold14 จาก loadOnlineStock) · ใบสั่งผลิตที่ยังไม่ปิดต่อรหัส (open_mos — ปุ่มสั่งผลิตกันกดซ้ำ)
 *   · ประวัติสต๊อกรายวัน sku_stock_daily (loadStockHistory) → วันที่ของหมดใน 30 วัน · ยังไม่มีตาราง/ข้อมูล = ไม่หัก (ไม่ล้ม)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { deriveStock, ONLINE_STOCK_SHOPS, STOCK_SHOP_LABEL } from "@/lib/online-stock";
import { shopStockQty } from "@/lib/dead-stock";
import { parseLeadTime } from "@/lib/credit-term";
import { normalizeReorderRules, REORDER_RULES_KEY, type OpenMo, type ReorderRow, type ReorderRules } from "@/lib/reorder";

/** ตารางประวัติสต๊อกรายวัน (1 แถว = SKU × วัน · ยอดบนร้านต่ำสุดของวัน) — เขียนโดย /api/cron/stock-daily */
export const STOCK_DAILY_TABLE = "sku_stock_daily";

/** วันที่มีประวัติ + วันที่ของหมด (ยอด ≤ 0) ต่อ SKU ใน N วันล่าสุด · ตารางยังไม่มี/อ่านไม่ได้ = Map ว่าง (ไม่หัก) */
export async function loadStockHistory(admin: Admin, ids: string[], days: number): Promise<Map<string, { days: number; out: number }>> {
  const out = new Map<string, { days: number; out: number }>();
  if (!ids.length) return out;
  const since = new Date(Date.now() - days * 86400_000 + 7 * 3600_000).toISOString().slice(0, 10);
  try {
    const rows = await inChunks(ids, 200, async (part) => {
      const { data, error } = await admin.from(STOCK_DAILY_TABLE).select("sku_id, qty").in("sku_id", part).gte("snap_date", since).limit(20000);
      if (error) throw new Error(error.message);
      return (data ?? []) as { sku_id: string; qty: number | null }[];
    });
    for (const r of rows) {
      if (r.qty == null) continue;
      const c = out.get(r.sku_id) ?? out.set(r.sku_id, { days: 0, out: 0 }).get(r.sku_id)!;
      c.days++; if (r.qty <= 0) c.out++;
    }
  } catch { /* ยังไม่มีตาราง/อ่านไม่ได้ → ไม่หักวันของหมด */ }
  return out;
}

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
  type Mo = { id: string; mo_no: string | null; product_sku: string; qty: number | string | null; status: string | null };
  type Bom = { product_sku: string };
  type Sup = { item_sku_id: string; supplier_partner_id: string | null; is_default: boolean | null };
  const [prs, mos, boms, sups, hist] = await Promise.all([
    inChunks(ids, 200, async (part) => {
      const { data, error } = await admin.from("purchase_requests_v2").select("item_sku_id, qty").in("item_sku_id", part).eq("is_active", true).not("status", "in", `(${PR_CLOSED.join(",")})`);
      if (error) throw new Error(error.message);
      return (data ?? []) as Pr[];
    }),
    inChunks(codes, 200, async (part) => {
      const { data, error } = await admin.from("manufacturing_orders").select("id, mo_no, product_sku, qty, status, is_active, finished_received").in("product_sku", part);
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
    loadStockHistory(admin, ids, stock.window_days),
  ]);

  const prQty = new Map<string, number>(); for (const p of prs) prQty.set(p.item_sku_id, (prQty.get(p.item_sku_id) ?? 0) + num(p.qty));
  const moQty = new Map<string, number>(); const moDraft = new Map<string, number>();
  const openMos = new Map<string, OpenMo[]>();
  for (const m of mos) {
    const t = m.status === "draft" ? moDraft : moQty; t.set(m.product_sku, (t.get(m.product_sku) ?? 0) + num(m.qty));
    (openMos.get(m.product_sku) ?? openMos.set(m.product_sku, []).get(m.product_sku)!).push({ id: m.id, mo_no: m.mo_no ?? "", status: m.status, qty: num(m.qty) });
  }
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
      sold_recent: r.sold14 ?? null,
      snap_days: hist.get(r.sku_id)?.days ?? 0, out_days: hist.get(r.sku_id)?.out ?? null,
      open_mos: openMos.get(r.code) ?? [],
    };
  });
  return { rows, rules, window_days: stock.window_days, fresh: stock.fresh, generated_at: new Date().toISOString() };
}

// ── แคชผลอ่าน 2 นาทีต่อเครื่อง (ใช้ร่วม: หน้าแนะนำสั่ง · การ์ดแดชบอร์ด · ปุ่มสั่งผลิต) · ค่าตั้งอ่านใหม่ทุกครั้ง ──
export const REORDER_TTL_MS = 2 * 60_000;
let reorderCache: { at: number; data: ReorderResult } | null = null;
let reorderLoading: Promise<ReorderResult> | null = null;
export async function loadReorderCached(admin: Admin, fresh = false): Promise<{ data: ReorderResult; cached: boolean }> {
  if (!fresh && reorderCache && Date.now() - reorderCache.at <= REORDER_TTL_MS) {
    return { data: { ...reorderCache.data, rules: await loadReorderRules(admin) }, cached: true };
  }
  // หลายคนกดพร้อมกัน = อ่านรอบเดียว
  reorderLoading ??= loadReorder(admin).finally(() => { reorderLoading = null; });
  const data = await reorderLoading;
  reorderCache = { at: Date.now(), data };
  return { data, cached: false };
}
/** หลังสร้าง/ยกเลิกใบสั่งผลิต — ให้รอบถัดไปอ่านใหม่ (ป้าย "ผลิตอยู่" ขึ้นทันที) */
export function invalidateReorderCache() { reorderCache = null; }
