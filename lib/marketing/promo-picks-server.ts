/**
 * สินค้าน่าโปรโมท — ตัวโหลดฝั่งเซิร์ฟเวอร์ (อ่านอย่างเดียว · กติกา = lib/marketing/promo-picks · คู่มือ docs/promo-picks.md)
 * ของกลางที่ใช้ (ไม่มีตัวอ่านตัวที่ 2):
 *   ออเดอร์/รายการ = lib/platform-sales-load · นับเป็นยอดขาย = countsAsSale
 *   ของคงเหลือบนร้าน = loadOnlineStock + shopStockQty (Shopee → TikTok → LINE → Lazada)
 *   รายชื่อรุ่น/ป้าย/รูป = loadMarketingSkuList
 * นับระดับ "รุ่น" → รายการที่รู้แค่รุ่นหรือรหัสมีไซซ์ต่อท้ายก็นับได้ (ที่เหลือจริง ๆ = ช่อง unmatched)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { fetchAllPages } from "@/lib/fetch-all";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { normalizeShopCode } from "@/lib/online-stock-match";
import { baseOfCode } from "@/lib/product-listing-context";
import { looksLikeMaterial, shopStockQty } from "@/lib/dead-stock";
import { loadOrderItems, loadPlatformOrders } from "@/lib/platform-sales-load";
import { countsAsSale } from "@/lib/platform-order-status";
import { bkkYmd, shiftYmd } from "@/lib/platform-dashboard-calc";
import { loadMarketingSkuList } from "@/lib/marketing/sku-list-db";
import { NOT_PROPOSAL_OR } from "@/lib/content-plan-cards";
import {
  PROMO_PERIOD_DAYS, PROMO_ROLES_KEY, bestLine, coverDays, dayDiff, fullSince, isPromotable, promoResult, readOverrides, suggestPromo,
  type PromoData, type PromoFacts, type PromoOverrides,
} from "@/lib/marketing/promo-picks";

type Admin = ReturnType<typeof supabaseAdmin>;
type PageRes<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** หารุ่นของรายการในออเดอร์: จับคู่ไว้แล้ว → รหัส SKU/รุ่นตรงตัว → ตัดไซซ์ท้ายรหัส · ไม่รู้ = null */
export function parentOfItem(it: { matched_sku_id: string | null; matched_parent_sku_id?: string | null; sku_code: string | null }, ix: { bySku: ReadonlyMap<string, string>; byCode: ReadonlyMap<string, string> }): string | null {
  const m = (it.matched_sku_id ? ix.bySku.get(it.matched_sku_id) : null) ?? it.matched_parent_sku_id;
  if (m) return m;
  const code = it.sku_code ? normalizeShopCode(it.sku_code).toUpperCase() : "";
  if (!code) return null;
  const base = baseOfCode(code);
  return ix.byCode.get(code) ?? (base ? ix.byCode.get(base) : undefined) ?? null;
}

export async function loadPromoOverrides(admin: Admin): Promise<PromoOverrides> {
  const { data, error } = await admin.from("ui_config").select("value").eq("key", PROMO_ROLES_KEY).maybeSingle();
  if (error) throw new Error(error.message);
  return readOverrides((data as { value?: unknown } | null)?.value);
}

/** รุ่น → วันที่โปรโมทแล้วล่าสุด / รอบถัดไปที่ลงปฏิทินไว้ */
async function loadPromoDates(admin: Admin, today: string): Promise<Map<string, { last: string | null; next: string | null }>> {
  type C = { id: string; status: string; scheduled_at: string | null; published_at: string | null; post_status: Record<string, string> | null; parent_sku_id: string | null };
  const [posts, links] = await Promise.all([
    fetchAllPages<C>((a, b) => admin.from("erp_creative_content").select("id, status, scheduled_at, published_at, post_status, parent_sku_id")
      .eq("is_active", true).neq("status", "cancelled").or("is_template.is.null,is_template.eq.false").or(NOT_PROPOSAL_OR).order("id").range(a, b) as unknown as PageRes<C>, { strict: true }),
    fetchAllPages<{ content_id: string; parent_sku_id: string }>((a, b) => admin.from("erp_creative_content_products").select("content_id, parent_sku_id")
      .not("parent_sku_id", "is", null).order("content_id").order("parent_sku_id").range(a, b) as unknown as PageRes<{ content_id: string; parent_sku_id: string }>, { strict: true }),
  ]);
  const of = new Map<string, Set<string>>();
  for (const l of links) (of.get(l.content_id) ?? of.set(l.content_id, new Set()).get(l.content_id)!).add(l.parent_sku_id);
  const out = new Map<string, { last: string | null; next: string | null }>();
  for (const c of posts) {
    const posted = c.status === "published" || Object.values(c.post_status ?? {}).includes("posted");
    // published_at = วันที่กดว่าลงแล้ว · ไม่มี = วันที่ตั้งไว้ (วันที่ตั้งเก็บเป็นเวลาไทย ตัดตรง ๆ)
    const day = posted ? bkkYmd(c.published_at) ?? c.scheduled_at?.slice(0, 10) ?? null : c.scheduled_at?.slice(0, 10) ?? null;
    if (!day || (posted ? day > today : day < today)) continue;
    for (const p of new Set([...(c.parent_sku_id ? [c.parent_sku_id] : []), ...(of.get(c.id) ?? [])])) {
      const cur = out.get(p) ?? out.set(p, { last: null, next: null }).get(p)!;
      if (posted) { if (!cur.last || day > cur.last) cur.last = day; } else if (!cur.next || day < cur.next) cur.next = day;
    }
  }
  return out;
}

export async function loadPromoPicks(admin: Admin, now = Date.now()): Promise<Omit<PromoData, "rows"> & { rows: Omit<PromoData["rows"][number], "override" | "override_by">[] }> {
  const today = bkkYmd(now)!;
  const from = shiftYmd(today, -PROMO_PERIOD_DAYS.m6);
  const [list, stock, orders, skus, dates, cats] = await Promise.all([
    loadMarketingSkuList(admin), loadOnlineStock(admin), loadPlatformOrders(admin, { fromYmd: from }),
    fetchAllPages<{ id: string; code: string | null; parent_sku_id: string | null }>((a, b) => admin.from("skus_v2").select("id, code, parent_sku_id").order("id").range(a, b) as unknown as PageRes<{ id: string; code: string | null; parent_sku_id: string | null }>, { strict: true }),
    loadPromoDates(admin, today),
    admin.from("product_categories").select("id, display_name, name"),
  ]);
  if ("error" in list) throw new Error(list.error);
  const matCats = ((cats.data ?? []) as { id: string; display_name: string | null; name: string | null }[]).filter((c) => looksLikeMaterial({ category_path: c.display_name ?? c.name, material_group: false, material_family: false })).map((c) => c.id);
  const sales = orders.filter(countsAsSale);
  const [items, mats] = await Promise.all([
    loadOrderItems(admin, sales.map((o) => o.id)),
    matCats.length ? fetchAllPages<{ id: string }>((a, b) => admin.from("parent_skus_v2").select("id").in("category_id", matCats).order("id").range(a, b) as unknown as PageRes<{ id: string }>) : Promise.resolve([]),
  ]);

  const bySku = new Map<string, string>(), byCode = new Map<string, string>();
  for (const p of list.data.items) if (p.code) byCode.set(p.code.trim().toUpperCase(), p.parent_sku_id);
  for (const s of skus) if (s.parent_sku_id) { bySku.set(s.id, s.parent_sku_id); if (s.code) byCode.set(s.code.trim().toUpperCase(), s.parent_sku_id); }

  // ขายต่อรุ่นต่อวันไทย
  const dayOf = new Map(sales.map((o) => [o.id, bkkYmd(o.ordered_at ?? null)]));
  const byDay = new Map<string, Map<string, number>>();
  const lost = new Set<string>(); let lostQty = 0, allQty = 0;
  for (const it of items) {
    const n = Number(it.qty) || 0, d = dayOf.get(it.order_id);
    if (!d || n <= 0) continue;
    allQty += n;
    const p = parentOfItem(it, { bySku, byCode });
    if (!p) { lostQty += n; lost.add(it.sku_code?.trim() || it.name || "?"); continue; }
    const m = byDay.get(p) ?? byDay.set(p, new Map()).get(p)!;
    m.set(d, (m.get(d) ?? 0) + n);
  }
  const stockOf = new Map<string, number>();
  for (const r of stock.rows) { const q = r.parent_id ? shopStockQty(r.shops) : null; if (q) stockOf.set(r.parent_id!, (stockOf.get(r.parent_id!) ?? 0) + q.qty); }

  const labelOf = new Map(list.data.labels.map((l) => [l.id, l.name]));
  const material = new Set(mats.map((m) => m.id));
  const facts: PromoFacts[] = [];
  for (const p of list.data.items) {
    const label = p.label_id ? labelOf.get(p.label_id) ?? null : null;
    const days = byDay.get(p.parent_sku_id); const qty = stockOf.get(p.parent_sku_id) ?? null; const dt = dates.get(p.parent_sku_id);
    if (!p.code || material.has(p.parent_sku_id) || !isPromotable(label) || (!days && qty == null && !label)) continue;   // ไม่ขาย ไม่อยู่บนร้าน ไม่มีป้าย = ไม่มีอะไรให้ตัดสิน
    const sold = { m1: 0, m3: 0, m6: 0 }; let prev30 = 0;
    for (const [d, n] of days ?? []) {
      const ago = dayDiff(today, d);
      if (ago < 30) sold.m1 += n; else if (ago < 60) prev30 += n;
      if (ago < 90) sold.m3 += n;
      if (ago < 180) sold.m6 += n;
    }
    facts.push({
      id: p.parent_sku_id, code: p.code, name: p.name, image_key: p.image_key, brand_id: p.brand_id, label, sold, prev30, stock: qty,
      last_promo: dt?.last ?? null, next_promo: dt?.next ?? null, result: dt?.last ? promoResult(days, dt.last, today) : null,
    });
  }
  const line = new Map<string, number>();
  for (const b of new Set(facts.map((f) => f.brand_id ?? ""))) line.set(b, bestLine(facts.filter((f) => (f.brand_id ?? "") === b).map((f) => f.sold.m1)));
  return {
    rows: facts.map((f) => ({ ...f, cover: coverDays(f.stock, f.sold.m1), suggest: suggestPromo(f, line.get(f.brand_id ?? "")!) })),
    full_since: fullSince([...dayOf.values()].filter((d): d is string => !!d)), today,
    unmatched: { qty: lostQty, codes: lost.size, share: allQty ? lostQty / allQty : 0 }, generated_at: new Date(now).toISOString(),
  };
}
