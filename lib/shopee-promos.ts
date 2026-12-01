/**
 * Shopee โปรโมชั่น (อ่านอย่างเดียว) — โค้ดส่วนลด · โปรลดราคา · แฟลชเซลของร้าน · Bundle Deal · Add-on Deal + ราคาโปรรายสินค้า
 * pure parser มีเทสต์ lib/__tests__/marketing-promos-calc.test.ts + lib/__tests__/promo-center.test.ts
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-11-25 (แผนการตลาด รอบ 6 ข้อ 1) · ขยาย 2026-12-01 (ศูนย์โปรโมชันทุกร้าน /master/promotions) · ชื่อช่องจากเอกสาร Shopee Open Platform:
 *   GET /api/v2/voucher/get_voucher_list?status=all&page_no&page_size(≤100) → response.voucher_list[] + more
 *       voucher_id, voucher_code, voucher_name, voucher_type, reward_type (1 ลดบาท · 2 ลด % · 3 คืน coins), usage_quantity, current_usage,
 *       start_time, end_time, discount_amount, percentage, voucher_purpose (0 ปกติ · 1 ต้อนรับ · 3 ผู้ติดตามร้าน …)
 *   GET /api/v2/discount/get_discount_list?discount_status=all&page_no&page_size(≤100) → response.discount_list[] + more
 *       discount_id, discount_name, status, start_time, end_time, source
 *   GET /api/v2/discount/get_discount?discount_id&page_no&page_size(≤100) → response.item_list[{ item_id, item_name, item_original_price, item_promotion_price,
 *       item_promotion_stock, model_list[{ model_id, model_name, model_original_price, model_promotion_price, model_promotion_stock }] }] + more
 *   GET /api/v2/shop_flash_sale/get_shop_flash_sale_list?type(0 ทั้งหมด · 1 กำลังจะมา · 2 กำลังใช้ · 3 จบแล้ว)&offset(≤1000)&limit(≤100) → flash_sale_list[] + total_count
 *       ⚠️ เดิมดึง type=0 แล้วหยุดที่ 1,000 แถว → ได้แต่ของเก่า ไม่เห็นอันกำลังจะมา (พบ 2026-12-01) → ตอนนี้ดึง 1+2 ครบ + 3 ย้อนหลัง 90 วัน
 *   GET /api/v2/shop_flash_sale/get_shop_flash_sale_items?flash_sale_id&offset&limit(≤100) → response.item_info[] + models[] (input_promotion_price · original_price · status)
 *   GET /api/v2/bundle_deal/get_bundle_deal_list?time_status(1 ทั้งหมด 2 กำลังจะมา 3 กำลังใช้ 4 จบ)&page_no&page_size → bundle_deal_list[{ bundle_deal_id, name, start_time,
 *       end_time, bundle_deal_rule{ rule_type 1 ราคาเหมา · 2 ลด% · 3 ลดบาท, fix_price, discount_percentage, discount_value, min_amount } }] + more
 *   GET /api/v2/add_on_deal/get_add_on_deal_list?promotion_status=all&page_no&page_size → add_on_deal_list[{ add_on_deal_id, add_on_deal_name, start_time, end_time,
 *       promotion_type 0 ซื้อเพิ่มราคาพิเศษ · 1 ซื้อครบได้ของแถม, purchase_min_spend, per_gift_num, promotion_purchase_limit, source 1 ร้าน 0 Shopee }] + more
 */
import { shopeeFetch } from "@/lib/shopee";

type Obj = Record<string, unknown>;
const n = (v: unknown): number | null => { const x = Number(v); return v == null || v === "" || !Number.isFinite(x) ? null : x; };
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Obj[]) : []);
const resp = (j: Obj): Obj => (j.response && typeof j.response === "object" ? (j.response as Obj) : {});
const iso = (sec: unknown) => { const s = n(sec); return s && s > 0 ? new Date(s * 1000).toISOString() : null; };
const baht = (v: number | null) => (v == null ? "" : `฿${v.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`);
const str = (v: unknown): string | null => { const t = v == null ? "" : String(v).trim(); return t || null; };

/** ชนิดโปรกลาง (ตรงกับ check ของ marketing_promotions.kind) — ป้ายภาษาคนอยู่ที่ lib/promo-center PROMO_KIND_META */
export type PromoKind = "voucher" | "discount" | "flash_sale" | "bundle" | "add_on" | "shipping";
export type PromoRow = {
  kind: PromoKind; promo_id: string; name: string | null; code: string | null; status: string | null;
  start_at: string | null; end_at: string | null; usage_quantity: number | null; current_usage: number | null;
  discount_amount: number | null; percentage: number | null; reward_type: number | null; purpose: number | null;
  item_count: number | null; remind_count: number | null; click_count: number | null;
  /** ชนิดตามร้าน (เช่น FIXED_PRICE · COLLECTIBLE_VOUCHER) · เงื่อนไขภาษาคน — ศูนย์โปรโมชัน (lib/promo-center) */
  sub_type?: string | null; detail?: string | null;
};
/** สินค้า 1 ตัวเลือกในโปร (ราคาโปร) — เก็บที่ marketing_promotion_items · model_id "" = ไม่มีตัวเลือก/ทั้งสินค้า */
export type PromoItemRow = {
  item_id: string; model_id: string; item_name: string | null; model_name: string | null;
  original_price: number | null; promo_price: number | null; discount_pct: number | null; promo_stock: number | null; status: string | null;
};
export const blankPromo = { name: null, code: null, status: null, usage_quantity: null, current_usage: null, discount_amount: null, percentage: null, reward_type: null, purpose: null, item_count: null, remind_count: null, click_count: null, sub_type: null, detail: null };
const blank = blankPromo;

/** เงื่อนไขคูปอง Shopee ภาษาคน */
export function voucherDetail(rewardType: number | null, amount: number | null, pct: number | null, minSpend: number | null, maxCap: number | null): string | null {
  const off = rewardType === 2 ? (pct != null ? `ลด ${pct}%${maxCap ? ` สูงสุด ${baht(maxCap)}` : ""}` : null)
    : rewardType === 3 ? (pct != null ? `คืน coins ${pct}%` : "คืน coins")
    : amount != null ? `ลด ${baht(amount)}` : null;
  if (!off) return null;
  return minSpend && minSpend > 0 ? `ซื้อครบ ${baht(minSpend)} ${off}` : off;
}

export function parseVouchers(j: Obj): { rows: PromoRow[]; more: boolean } {
  const r = resp(j);
  return {
    more: r.more === true,
    rows: arr(r.voucher_list).map((v) => ({
      ...blank, kind: "voucher" as const, promo_id: String(v.voucher_id ?? ""), name: (v.voucher_name as string) ?? null, code: (v.voucher_code as string) ?? null,
      start_at: iso(v.start_time), end_at: iso(v.end_time), usage_quantity: n(v.usage_quantity), current_usage: n(v.current_usage),
      discount_amount: n(v.discount_amount), percentage: n(v.percentage), reward_type: n(v.reward_type), purpose: n(v.voucher_purpose),
      status: v.is_admin === true ? "shopee" : null,
      detail: voucherDetail(n(v.reward_type), n(v.discount_amount), n(v.percentage), n(v.min_basket_price), n(v.max_price)),
    })).filter((x) => x.promo_id),
  };
}
export function parseDiscounts(j: Obj): { rows: PromoRow[]; more: boolean } {
  const r = resp(j);
  return {
    more: r.more === true,
    rows: arr(r.discount_list).map((d) => ({ ...blank, kind: "discount" as const, promo_id: String(d.discount_id ?? ""), name: (d.discount_name as string) ?? null, status: (d.status as string) ?? null, start_at: iso(d.start_time), end_at: iso(d.end_time) })).filter((x) => x.promo_id),
  };
}
export function parseFlashSales(j: Obj): { rows: PromoRow[]; total: number } {
  const r = resp(j);
  return {
    total: n(r.total_count) ?? 0,
    rows: arr(r.flash_sale_list).map((f) => ({
      ...blank, kind: "flash_sale" as const, promo_id: String(f.flash_sale_id ?? ""), name: null, status: n(f.status) === 1 ? "enabled" : n(f.status) === 2 ? "disabled" : n(f.status) === 0 ? "deleted" : String(f.status ?? ""),
      start_at: iso(f.start_time), end_at: iso(f.end_time), item_count: n(f.enabled_item_count ?? f.item_count), remind_count: n(f.remindme_count), click_count: n(f.click_count),
    })).filter((x) => x.promo_id),
  };
}

/** เงื่อนไข Bundle Deal ภาษาคน (ขั้นแรก + ขั้นเพิ่ม additional_tiers) */
function bundleTierText(ruleType: number | null, t: Obj): string | null {
  const qty = n(t.min_amount);
  const head = qty ? `ซื้อ ${qty} ชิ้น` : "ซื้อครบ";
  if (ruleType === 1 && n(t.fix_price) != null) return `${head} ราคา ${baht(n(t.fix_price))}`;
  if (ruleType === 2 && n(t.discount_percentage) != null) return `${head} ลด ${n(t.discount_percentage)}%`;
  if (ruleType === 3 && n(t.discount_value) != null) return `${head} ลด ${baht(n(t.discount_value))}`;
  return null;
}
export function parseBundleDeals(j: Obj): { rows: PromoRow[]; more: boolean } {
  const r = resp(j);
  return {
    more: r.more === true,
    rows: arr(r.bundle_deal_list).map((b) => {
      const rule = (b.bundle_deal_rule && typeof b.bundle_deal_rule === "object" ? b.bundle_deal_rule : {}) as Obj;
      const rt = n(rule.rule_type);
      const tiers = [rule, ...arr(rule.additional_tiers)].map((t) => bundleTierText(rt, t)).filter(Boolean);
      return {
        ...blank, kind: "bundle" as const, promo_id: String(b.bundle_deal_id ?? ""), name: str(b.name), start_at: iso(b.start_time), end_at: iso(b.end_time),
        sub_type: rt === 1 ? "FIX_PRICE" : rt === 2 ? "DISCOUNT_PERCENTAGE" : rt === 3 ? "DISCOUNT_VALUE" : null,
        percentage: rt === 2 ? n(rule.discount_percentage) : null, discount_amount: rt === 3 ? n(rule.discount_value) : rt === 1 ? n(rule.fix_price) : null,
        detail: tiers.length ? tiers.join(" · ") : null,
      };
    }).filter((x) => x.promo_id),
  };
}
export function parseAddOnDeals(j: Obj): { rows: PromoRow[]; more: boolean } {
  const r = resp(j);
  return {
    more: r.more === true,
    rows: arr(r.add_on_deal_list).map((a) => {
      const gift = n(a.promotion_type) === 1;
      const detail = gift
        ? `ซื้อครบ ${baht(n(a.purchase_min_spend))} ได้ของแถม ${n(a.per_gift_num) ?? 1} ชิ้น`
        : `ซื้อสินค้าหลักแล้วซื้อของเพิ่มราคาพิเศษ${n(a.promotion_purchase_limit) ? ` (สูงสุด ${n(a.promotion_purchase_limit)} ชิ้น/ออเดอร์)` : ""}`;
      return {
        ...blank, kind: "add_on" as const, promo_id: String(a.add_on_deal_id ?? ""), name: str(a.add_on_deal_name), start_at: iso(a.start_time), end_at: iso(a.end_time),
        sub_type: gift ? "GIFT_WITH_MIN_SPEND" : "ADD_ON_DISCOUNT", status: n(a.source) === 0 ? "shopee" : null, detail,
      };
    }).filter((x) => x.promo_id),
  };
}

const pct = (orig: number | null, promo: number | null) => (orig && promo != null && orig > 0 ? Math.round((1 - promo / orig) * 1000) / 10 : null);

/** สินค้าในโปรลดราคา (get_discount) → ราย "ตัวเลือก" (ไม่มีตัวเลือก = model_id "") */
export function parseDiscountItems(j: Obj): { items: PromoItemRow[]; more: boolean; status: string | null } {
  const r = resp(j);
  const items: PromoItemRow[] = [];
  for (const it of arr(r.item_list)) {
    const itemId = String(it.item_id ?? ""); if (!itemId) continue;
    const models = arr(it.model_list);
    if (!models.length) {
      const o = n(it.item_original_price), p = n(it.item_promotion_price);
      items.push({ item_id: itemId, model_id: "", item_name: str(it.item_name), model_name: null, original_price: o, promo_price: p, discount_pct: pct(o, p), promo_stock: n(it.item_promotion_stock), status: null });
      continue;
    }
    for (const m of models) {
      const o = n(m.model_original_price), p = n(m.model_promotion_price);
      items.push({ item_id: itemId, model_id: String(m.model_id ?? ""), item_name: str(it.item_name), model_name: str(m.model_name), original_price: o, promo_price: p, discount_pct: pct(o, p), promo_stock: n(m.model_promotion_stock), status: null });
    }
  }
  return { items, more: r.more === true, status: str(r.status) };
}

const FS_STATUS: Record<number, string> = { 0: "disabled", 1: "enabled", 2: "deleted", 4: "system_rejected", 5: "manual_rejected" };
/** สินค้าในแฟลชเซล (get_shop_flash_sale_items) — มีตัวเลือก = อยู่ใน models · ไม่มี = อยู่ใน item_info */
export function parseFlashSaleItems(j: Obj): { items: PromoItemRow[]; total: number } {
  const r = resp(j);
  const nameOf = new Map(arr(r.item_info).map((i) => [String(i.item_id ?? ""), str(i.item_name)]));
  const items: PromoItemRow[] = [];
  const withModels = new Set<string>();
  for (const m of arr(r.models)) {
    const itemId = String(m.item_id ?? ""); if (!itemId) continue;
    withModels.add(itemId);
    const o = n(m.original_price), p = n(m.input_promotion_price);
    items.push({ item_id: itemId, model_id: String(m.model_id ?? ""), item_name: nameOf.get(itemId) ?? null, model_name: str(m.model_name), original_price: o, promo_price: p, discount_pct: pct(o, p), promo_stock: n(m.campaign_stock), status: FS_STATUS[n(m.status) ?? -1] ?? null });
  }
  for (const i of arr(r.item_info)) {
    const itemId = String(i.item_id ?? ""); if (!itemId || withModels.has(itemId)) continue;
    const o = n(i.original_price), p = n(i.input_promotion_price);
    if (o == null && p == null) continue;
    items.push({ item_id: itemId, model_id: "", item_name: str(i.item_name), model_name: null, original_price: o, promo_price: p, discount_pct: pct(o, p), promo_stock: n(i.campaign_stock), status: FS_STATUS[n(i.item_status) ?? -1] ?? null });
  }
  return { items, total: n(r.total_count) ?? 0 };
}

type Tok = { accessToken: string; shopId: string | number };
const MAX_PAGES = 20;
export async function shopeeVouchers(t: Tok): Promise<PromoRow[]> {
  const out: PromoRow[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = parseVouchers(await shopeeFetch("/api/v2/voucher/get_voucher_list", { ...t, query: { status: "all", page_no: page, page_size: 100 } }));
    out.push(...r.rows); if (!r.more || !r.rows.length) break;
  }
  return out;
}
export async function shopeeDiscounts(t: Tok): Promise<PromoRow[]> {
  const out: PromoRow[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = parseDiscounts(await shopeeFetch("/api/v2/discount/get_discount_list", { ...t, query: { discount_status: "all", page_no: page, page_size: 100 } }));
    out.push(...r.rows); if (!r.more || !r.rows.length) break;
  }
  return out;
}
/** แฟลชเซล: กำลังจะมา + กำลังใช้ ครบทุกตัว · จบแล้ว ย้อนหลัง 90 วัน (กันชนเพดาน offset 1,000 ของ Shopee) */
export async function shopeeFlashSales(t: Tok): Promise<PromoRow[]> {
  const seen = new Map<string, PromoRow>();
  const nowSec = Math.floor(Date.now() / 1000);
  const passes: Record<string, string | number>[] = [{ type: 1 }, { type: 2 }, { type: 3, start_time: nowSec - 90 * 86400, end_time: nowSec }];
  for (const q of passes) {
    for (let offset = 0, i = 0; i < MAX_PAGES; i++) {
      const r = parseFlashSales(await shopeeFetch("/api/v2/shop_flash_sale/get_shop_flash_sale_list", { ...t, query: { ...q, offset, limit: 100 } }));
      for (const row of r.rows) seen.set(row.promo_id, row);
      offset += r.rows.length;
      if (!r.rows.length || offset >= r.total || offset >= 1000) break;
    }
  }
  return [...seen.values()];
}
export async function shopeeBundleDeals(t: Tok): Promise<PromoRow[]> {
  const out: PromoRow[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = parseBundleDeals(await shopeeFetch("/api/v2/bundle_deal/get_bundle_deal_list", { ...t, query: { time_status: 1, page_no: page, page_size: 100 } }));
    out.push(...r.rows); if (!r.more || !r.rows.length) break;
  }
  return out;
}
export async function shopeeAddOnDeals(t: Tok): Promise<PromoRow[]> {
  const out: PromoRow[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = parseAddOnDeals(await shopeeFetch("/api/v2/add_on_deal/get_add_on_deal_list", { ...t, query: { promotion_status: "all", page_no: page, page_size: 100 } }));
    out.push(...r.rows); if (!r.more || !r.rows.length) break;
  }
  return out;
}
/** สินค้า + ราคาโปรของโปรลดราคา 1 ตัว */
export async function shopeeDiscountItems(t: Tok, discountId: string): Promise<PromoItemRow[]> {
  const out: PromoItemRow[] = [];
  for (let page = 1; page <= 10; page++) {
    const r = parseDiscountItems(await shopeeFetch("/api/v2/discount/get_discount", { ...t, query: { discount_id: discountId, page_no: page, page_size: 100 } }));
    out.push(...r.items); if (!r.more || !r.items.length) break;
  }
  return out;
}
/** สินค้า + ราคาโปรของแฟลชเซล 1 รอบ */
export async function shopeeFlashSaleItems(t: Tok, flashSaleId: string): Promise<PromoItemRow[]> {
  const out: PromoItemRow[] = [];
  for (let offset = 0, i = 0; i < 10; i++) {
    const r = parseFlashSaleItems(await shopeeFetch("/api/v2/shop_flash_sale/get_shop_flash_sale_items", { ...t, query: { flash_sale_id: flashSaleId, offset, limit: 100 } }));
    out.push(...r.items);
    offset += 100;
    if (offset >= r.total || !r.items.length || offset > 1000) break;
  }
  return out;
}
