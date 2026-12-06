/**
 * จับคู่ "รายการในออเดอร์ที่ยังไม่รู้ SKU" (หน้าจับคู่สินค้า /master/sku-match · เจ้าของสั่ง 2026-12-01 "เสียบเพิ่มเลย")
 *   รหัสในรายการออเดอร์ = รหัสตัวเลือกบนร้าน (seller sku) ตัวเดียวกับแท็บรหัสบนร้าน → คู่เก็บที่เดียว marketplace_sku_mappings
 *   จับคู่แล้ว → เติม matched_sku_id ให้รายการออเดอร์ที่ยังว่าง (ร้านเดียวกัน · ไม่แตะออเดอร์จากเมล — มีตัวจับคู่ของตัวเองที่ /admin/platform-email)
 *   ทุกครั้งที่บันทึกคู่ (saveMatches) + ตัวตั้งเวลาทุก 10 นาที (ออเดอร์ใหม่) เรียก applyMappingsToOrderItems
 * ไม่แก้ตัวดึงออเดอร์ของร้าน (ยังจับด้วยรหัสตรง) — เติมทีหลังแทน
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { writeAudit } from "@/lib/audit";
import { isStockShop, type StockShop } from "@/lib/online-stock";
import { suggestSku, normalizeShopCode, mapKey, engraveBase, type MatchSku, type MatchConfidence } from "@/lib/online-stock-match";
import { loadEngraveRules } from "@/lib/online-stock-match-server";
import { baseOfCode } from "@/lib/product-listing-context";
import { platformIds, loadStockMappings } from "@/lib/online-stock-server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const DAYS = 120;

type Item = { id: string; order_id: string; sku_code: string | null; name: string | null; qty: number | string | null; po: { platform_id: string | null; brand_id: string | null; source: string | null; order_no: string | null; ordered_at: string | null } | null };

export type OrderMatchItem = {
  key: string; shop: StockShop; code: string; brand_id: string | null; name: string | null; qty: number; orders: number; last_order_no: string | null; last_at: string | null;
  suggestion: { sku_id: string; code: string; color: string | null; confidence: MatchConfidence; why: string } | null;
};

async function unmatchedItems(admin: Admin, sinceIso: string): Promise<(Item & { shop: StockShop })[]> {
  const pids = await platformIds(admin);
  const codeOf = new Map([...pids].map(([c, id]) => [id, c]));
  const rows = await fetchAllPages<Item>((a, b) => admin.from("platform_order_items")
    .select("id, order_id, sku_code, name, qty, po:platform_orders!inner(platform_id, brand_id, source, order_no, ordered_at)")
    .is("matched_sku_id", null).is("matched_parent_sku_id", null).not("sku_code", "is", null)
    .gte("po.ordered_at", sinceIso).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: Item[] | null; error: unknown }>);
  const out: (Item & { shop: StockShop })[] = [];
  for (const r of rows) {
    const o = Array.isArray(r.po) ? r.po[0] : r.po;
    if (!o || (o.source ?? "") === "email") continue;
    const shop = o.platform_id ? codeOf.get(o.platform_id) : undefined;
    if (!shop || !isStockShop(shop) || !r.sku_code?.trim()) continue;
    out.push({ ...r, po: o, shop });
  }
  return out;
}

export async function loadOrderMatchQueue(admin: Admin): Promise<{ items: OrderMatchItem[]; email_pending_hint: string }> {
  const [items, maps, engrave] = await Promise.all([unmatchedItems(admin, new Date(Date.now() - DAYS * 86400_000).toISOString()), loadStockMappings(admin), loadEngraveRules(admin)]);
  const groups = new Map<string, OrderMatchItem & { _orders: Set<string> }>();
  for (const it of items) {
    const code = it.sku_code!.trim(); const k = mapKey(it.shop, code);
    if (maps.has(k) && (maps.get(k)!.is_active === false || maps.get(k)!.sku_id)) continue;   // ตั้งไม่ต้องจับคู่ / จับคู่แล้ว (รอเติม) = ไม่ขึ้นคิว
    const g = groups.get(k) ?? groups.set(k, { key: k, shop: it.shop, code, brand_id: it.po?.brand_id ?? null, name: it.name, qty: 0, orders: 0, last_order_no: null, last_at: null, suggestion: null, _orders: new Set() }).get(k)!;
    g.qty += Number(it.qty) || 0; g._orders.add(it.order_id);
    if (!g.last_at || (it.po?.ordered_at ?? "") > g.last_at) { g.last_at = it.po?.ordered_at ?? null; g.last_order_no = it.po?.order_no ?? null; g.name = it.name ?? g.name; }
  }
  // ตัวเดา: รหัสตรงหลังตัดช่องว่าง/ตัวเลขนำหน้า · ตัดไซซ์ท้าย (กติกาเดียวกับแท็บรหัสบนร้าน)
  const codes = new Set<string>();
  for (const g of groups.values()) { const n = normalizeShopCode(g.code); codes.add(n); const b = baseOfCode(n); if (b) codes.add(b); const e = engraveBase(n, engrave); if (e) codes.add(e.base); }
  const byCode = new Map<string, MatchSku>();
  for (const part of chunks([...codes], 300)) {
    const { data } = await admin.from("skus_v2").select("id, code, color_th, parent_sku_id, is_active").in("code", part);
    for (const s of (data ?? []) as { id: string; code: string; color_th: string | null; parent_sku_id: string | null; is_active: boolean | null }[]) {
      if (!byCode.has(s.code) || s.is_active !== false) byCode.set(s.code, { id: s.id, code: s.code, color: s.color_th, parent_id: s.parent_sku_id });
    }
  }
  const out: OrderMatchItem[] = [];
  for (const g of groups.values()) {
    const sug = suggestSku(g.code, g.name, byCode, [], undefined, engrave);   // รหัสสลักชื่อ (TTM131-03D/1) → ตัวฐาน
    const { _orders, ...rest } = g;
    out.push({ ...rest, orders: _orders.size, suggestion: sug ? { sku_id: sug.sku.id, code: sug.sku.code, color: sug.sku.color, confidence: sug.confidence, why: sug.why } : null });
  }
  out.sort((a, b) => b.qty - a.qty || a.code.localeCompare(b.code));
  return { items: out, email_pending_hint: "/admin/platform-email?tab=pending" };
}

/**
 * เติม SKU ให้รายการออเดอร์ที่ยังว่าง ตามคู่ (ร้าน+รหัส → SKU) · ไม่แตะออเดอร์จากเมล · ไม่ทับรายการที่จับไว้แล้ว
 * pairs ว่าง = ใช้คู่ทั้งหมดที่บันทึกไว้ (ตัวตั้งเวลา) กับรายการตั้งแต่ sinceIso
 */
export async function applyMappingsToOrderItems(admin: Admin, opts: { pairs?: { shop: StockShop; code: string; sku_id: string }[]; sinceIso?: string; actor?: string; /** เก็บ [id รายการออเดอร์, sku, "ร้าน|รหัส"] ที่เติมให้ (ไว้ย้อนกลับรายตัว) */ collect?: [string, string, string][] }): Promise<number> {
  let pairs = opts.pairs;
  if (!pairs) {
    const maps = await loadStockMappings(admin);
    pairs = [...maps.values()].filter((m) => m.sku_id && m.is_active !== false && isStockShop(m.platform)).map((m) => ({ shop: m.platform as StockShop, code: m.marketplace_sku, sku_id: m.sku_id! }));
  }
  if (!pairs.length) return 0;
  const want = new Map(pairs.map((p) => [mapKey(p.shop, p.code), p.sku_id]));
  const items = await unmatchedItems(admin, opts.sinceIso ?? new Date(Date.now() - 365 * 86400_000).toISOString());
  const bySku = new Map<string, string[]>(); const keyOf = new Map<string, string>();
  for (const it of items) { const k = mapKey(it.shop, it.sku_code!.trim()); const sku = want.get(k); if (sku) { (bySku.get(sku) ?? bySku.set(sku, []).get(sku)!).push(it.id); keyOf.set(it.id, k); } }
  if (!bySku.size) return 0;
  const { data: parents } = await admin.from("skus_v2").select("id, parent_sku_id").in("id", [...bySku.keys()]);
  const parentOf = new Map(((parents ?? []) as { id: string; parent_sku_id: string | null }[]).map((s) => [s.id, s.parent_sku_id]));
  let n = 0;
  for (const [sku, ids] of bySku) for (const part of chunks(ids, 200)) {
    const { error } = await admin.from("platform_order_items").update({ matched_sku_id: sku, matched_parent_sku_id: parentOf.get(sku) ?? null }).in("id", part).is("matched_sku_id", null);
    if (!error) { n += part.length; if (opts.collect) for (const id of part) opts.collect.push([id, sku, keyOf.get(id) ?? ""]); }
  }
  if (n) await writeAudit(admin, { action: "update", entityType: "platform_order_items", entityId: null, actorName: opts.actor ?? "ระบบ (จับคู่สินค้า)", metadata: { what: "sku_match.backfill_order_items", items: n, skus: bySku.size } });
  return n;
}
