/**
 * 🎁 ของแถมตามยอด — ตัวดึง/ตัวเขียนฝั่ง server (กติกา pure = lib/gift-rules · คู่มือ docs/gift-rules.md)
 * ใช้: /api/gift-rules (หน้าตั้งกติกา · ทดลอง · ลองย้อนหลัง · รายงาน · ตั้งค่า) · /api/packing (โชว์ของแถมตอนสแกน · ป้ายในคิว · ตัดสต๊อก)
 * ⭐ ของกลาง: evaluateOrdersGifts(admin, orderIds) = ของแถมของหลายออเดอร์ (โหลดยอดเงิน/รายการ/ลูกค้าใหม่/โควตา/สต๊อกให้ครบ)
 *            syncGiftStock(admin, session) = ตัด/คืนสต๊อกของแถมตามสถานะการแพ็ค (ปิดสวิตช์ = ไม่ทำอะไร)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { loadSkuStock } from "@/lib/sku-stock";
import { explodeSetLines } from "@/lib/sku-set-server";
import {
  GIFT_SETTINGS_KEY, normalizeGiftSettings, orderGiftAmounts, evaluateGifts, ruleFromRow, giftStockLines, cleanPackGifts,
  type GiftRule, type GiftSettings, type GiftOrderCtx, type GiftEval, type GiftOrderLine, type PackGiftRow,
} from "@/lib/gift-rules";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Row = Record<string, unknown>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
async function inChunks<T, R>(xs: T[], size: number, fn: (part: T[]) => PromiseLike<R[]>, conc = 6): Promise<R[]> {
  const parts = chunks(xs, size); const out: R[] = [];
  for (let i = 0; i < parts.length; i += conc) for (const r of await Promise.all(parts.slice(i, i + conc).map(fn))) out.push(...r);
  return out;
}
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));

/** ช่องยอดเงินที่ต้องอ่าน (raw ของออเดอร์เล็ก ~1KB ไม่โดน TOAST — เลือกหลายช่องได้ไม่ช้า · เช็ก 2026-12-13) */
export const ORDER_MONEY_COLS = "id, platform_id, brand_id, ordered_at, created_at, total, customer_name, status, si:raw->shopee_income, lz:raw->lazada, li:raw->lazada_income, tp:raw->tiktok->payment, ls:raw->line_shopping";
export const REF_GIFT_OUT = "gift_out";
export const REF_GIFT_RETURN = "gift_return";

// ── กติกา + ตั้งค่า ──
export async function loadGiftRules(admin: Admin, opts: { activeOnly?: boolean; trash?: boolean } = {}): Promise<(GiftRule & { row: Row })[]> {
  let q = admin.from("gift_rules").select("*");
  q = opts.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  if (opts.activeOnly) q = q.eq("is_active", true);
  const { data, error } = await q.order("sort").order("created_at");
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map((r) => ({ ...ruleFromRow(r), row: r }));
}
export async function loadGiftSettings(admin: Admin): Promise<GiftSettings> {
  const { data } = await admin.from("ui_config").select("value").eq("key", GIFT_SETTINGS_KEY).maybeSingle();
  return normalizeGiftSettings((data as { value?: unknown } | null)?.value);
}
export async function saveGiftSettings(admin: Admin, s: GiftSettings): Promise<void> {
  const { error } = await admin.from("ui_config").upsert({ key: GIFT_SETTINGS_KEY, value: normalizeGiftSettings(s), updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}

let platCache: { at: number; map: Map<string, string> } | null = null;
export async function platformCodes(admin: Admin): Promise<Map<string, string>> {
  if (platCache && Date.now() - platCache.at < 10 * 60_000) return platCache.map;
  const { data } = await admin.from("erp_platforms").select("id, code");
  const map = new Map(((data ?? []) as Row[]).map((p) => [String(p.id), String(p.code ?? "")]));
  platCache = { at: Date.now(), map };
  return map;
}

/**
 * % ค่าธรรมเนียมประมาณต่อช่องทาง (ใช้กับฐาน "เงินเข้าร้าน" ที่ยังไม่มีตัวจริง)
 * ตั้งเองในหน้าตั้งค่า > คิดจากของจริง 60 วัน (ออเดอร์ที่ร้านตัดรอบแล้ว · จำไว้ 6 ชม.) · TikTok ยังไม่มีรายได้จริง = ต้องตั้งเอง
 */
let feeCache: { at: number; pct: Record<string, number> } | null = null;
export async function historicalFeePct(admin: Admin): Promise<Record<string, number>> {
  if (feeCache && Date.now() - feeCache.at < 6 * 3600_000) return feeCache.pct;
  const codes = await platformCodes(admin);
  const idOf = (c: string) => [...codes.entries()].find(([, v]) => v === c)?.[0];
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const pct: Record<string, number> = {};
  for (const [code, path] of [["shopee", "raw->shopee_income"], ["lazada", "raw->lazada_income"]] as const) {
    const pid = idOf(code);
    if (!pid) continue;
    const { data } = await admin.from("platform_orders").select(ORDER_MONEY_COLS).eq("platform_id", pid).neq("status", "cancelled").not(path, "is", null).gte("ordered_at", since).order("ordered_at", { ascending: false }).limit(1000);
    const rows = (data ?? []) as Row[];
    const items = await loadItems(admin, rows.map((r) => String(r.id)));
    let shop = 0, pay = 0;
    for (const r of rows) {
      const a = orderGiftAmounts(moneySource(r, code, items.get(String(r.id)) ?? []), null);
      if (a.payout == null || a.estimated.payout || a.estimated.shop || !(Number(a.shop) > 0)) continue;
      shop += Number(a.shop); pay += a.payout;
    }
    if (shop > 0) pct[code] = Math.round((1 - pay / shop) * 1000) / 10;
  }
  feeCache = { at: Date.now(), pct };
  return pct;
}

// ── ยอด + บริบทของออเดอร์ ──
type ItemRow = { order_id: string; qty: number; price: number | null; sku_id: string | null; parent_id: string | null };
async function loadItems(admin: Admin, orderIds: string[]): Promise<Map<string, ItemRow[]>> {
  const rows = await inChunks(orderIds, 200, async (part) => ((await admin.from("platform_order_items").select("order_id, qty, price, matched_sku_id, matched_parent_sku_id").in("order_id", part)).data ?? []) as Row[]);
  const out = new Map<string, ItemRow[]>();
  for (const r of rows) {
    const k = String(r.order_id);
    const it: ItemRow = { order_id: k, qty: Math.max(1, Math.round(Number(r.qty) || 1)), price: r.price == null ? null : Number(r.price), sku_id: str(r.matched_sku_id), parent_id: str(r.matched_parent_sku_id) };
    (out.get(k) ?? out.set(k, []).get(k)!).push(it);
  }
  return out;
}
function moneySource(r: Row, code: string, items: ItemRow[]) {
  return { platform: code || null, total: r.total == null ? null : Number(r.total), items: items.map((i) => ({ qty: i.qty, price: i.price })), shopeeIncome: r.si, lazada: r.lz, lazadaIncome: r.li, tiktokPayment: r.tp, lineShopping: r.ls };
}
const maskedName = (n: string | null) => !n || n.includes("*");

/** ลูกค้าใหม่ = ไม่เคยมีออเดอร์ชื่อเดียวกันในช่องทางเดียวกันก่อนหน้า (ร้านที่ปิดชื่อ = เช็กไม่ได้ → null) */
async function newCustomerMap(admin: Admin, orders: Row[]): Promise<Map<string, boolean | null>> {
  const out = new Map<string, boolean | null>();
  const byPlat = new Map<string, Row[]>();
  for (const o of orders) {
    const n = str(o.customer_name);
    if (maskedName(n) || !o.platform_id) { out.set(String(o.id), null); continue; }
    const k = String(o.platform_id);
    (byPlat.get(k) ?? byPlat.set(k, []).get(k)!).push(o);
  }
  for (const [pid, os] of byPlat) {
    const names = [...new Set(os.map((o) => String(o.customer_name)))];
    const seen = await inChunks(names, 100, async (part) => ((await admin.from("platform_orders").select("id, customer_name, ordered_at, created_at").eq("platform_id", pid).in("customer_name", part).limit(5000)).data ?? []) as Row[]);
    const first = new Map<string, { at: string; id: string }>();
    for (const s of seen) {
      const at = String(s.ordered_at ?? s.created_at ?? "");
      const k = String(s.customer_name);
      const cur = first.get(k);
      if (!cur || at < cur.at || (at === cur.at && String(s.id) < cur.id)) first.set(k, { at, id: String(s.id) });
    }
    for (const o of os) { const f = first.get(String(o.customer_name)); out.set(String(o.id), !f || f.id === String(o.id)); }
  }
  return out;
}

/** สร้างบริบทของแต่ละออเดอร์ (ยอดตามฐานทั้ง 4 · รายการ · ของแถมจากโปรร้าน · ลูกค้าใหม่ถ้ามีกติกาที่ต้องใช้) */
export async function buildGiftContexts(admin: Admin, orders: Row[], rules: readonly GiftRule[], settings: GiftSettings): Promise<Map<string, GiftOrderCtx>> {
  const out = new Map<string, GiftOrderCtx>();
  if (!orders.length) return out;
  const [codes, items] = await Promise.all([platformCodes(admin), loadItems(admin, orders.map((o) => String(o.id)))]);
  const needPayout = rules.some((r) => r.basis === "payout");
  const fee = needPayout ? { ...(await historicalFeePct(admin).catch(() => ({}) as Record<string, number>)), ...settings.fee_pct } : {};
  const needNew = rules.some((r) => r.conditions.new_customer);
  const newMap = needNew ? await newCustomerMap(admin, orders) : new Map<string, boolean | null>();
  // รายการที่จับคู่ระดับ SKU → หารุ่นของ SKU (ใช้กับเงื่อนไข "ต้องมีรุ่น…")
  const needParent = rules.some((r) => r.conditions.need.some((n) => n.kind === "parent"));
  const skuParent = new Map<string, string>();
  if (needParent) {
    const skuIds = [...new Set([...items.values()].flat().map((i) => i.sku_id).filter((x): x is string => !!x))];
    for (const r of await inChunks(skuIds, 200, async (part) => ((await admin.from("skus_v2").select("id, parent_sku_id").in("id", part)).data ?? []) as Row[])) if (r.parent_sku_id) skuParent.set(String(r.id), String(r.parent_sku_id));
  }
  for (const o of orders) {
    const id = String(o.id);
    const code = o.platform_id ? codes.get(String(o.platform_id)) ?? "" : "";
    const its = items.get(id) ?? [];
    const lines: GiftOrderLine[] = its.map((i) => ({ sku_id: i.sku_id, parent_id: i.parent_id ?? (i.sku_id ? skuParent.get(i.sku_id) ?? null : null), qty: i.qty, price: i.price }));
    out.set(id, {
      platform: code || null, brand_id: str(o.brand_id), ordered_at: str(o.ordered_at) ?? str(o.created_at),
      amounts: orderGiftAmounts(moneySource(o, code, its), code && fee[code] != null ? fee[code] : null),
      lines, hasPlatformGift: its.some((i) => i.price != null && i.price === 0),
      newCustomer: needNew ? newMap.get(id) ?? null : null,
    });
  }
  return out;
}

/** กติกานี้แจกไปแล้วกี่ออเดอร์ (บันทึกแพ็ค เสร็จ/มีปัญหา · ไม่นับที่ยกเลิก) — เฉพาะกติกาที่ตั้งโควตา */
export async function usedCounts(admin: Admin, rules: readonly GiftRule[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  await Promise.all(rules.filter((r) => r.quota != null).map(async (r) => {
    const { count } = await admin.from("packing_sessions").select("id", { count: "exact", head: true }).in("status", ["done", "problem"]).filter("gifts", "cs", JSON.stringify([{ rule_id: r.id }]));
    out.set(r.id, count ?? 0);
  }));
  return out;
}

/** คงเหลือพร้อมใช้ของของแถมทุกตัวในกติกา (คลังที่ตั้ง · ว่าง = ทุกคลัง) — ใช้เมื่อเปิด "เช็กสต๊อกของแถม" */
async function giftStock(admin: Admin, rules: readonly GiftRule[], settings: GiftSettings): Promise<Map<string, number> | null> {
  if (!settings.check_stock) return null;
  const ids = [...new Set(rules.flatMap((r) => [...r.tiers.flatMap((t) => t.items), ...r.substitutes].map((i) => i.sku_id)))];
  if (!ids.length) return new Map();
  const st = await loadSkuStock(admin, ids, settings.warehouse_id ? { warehouseIds: [settings.warehouse_id] } : {});
  return new Map(ids.map((id) => { const s = st.get(id); return [id, s ? s.onHand - s.reserved : 0]; }));
}

export type OrdersGiftResult = { rules: GiftRule[]; settings: GiftSettings; byOrder: Map<string, GiftEval> };
/** ⭐ ของแถมของหลายออเดอร์ (กติกาที่เปิดใช้) · ไม่มีกติกาเปิด = ไม่ถามอะไรต่อ */
export async function evaluateOrdersGifts(admin: Admin, orderIds: string[]): Promise<OrdersGiftResult> {
  const [rules, settings] = await Promise.all([loadGiftRules(admin, { activeOnly: true }), loadGiftSettings(admin)]);
  const byOrder = new Map<string, GiftEval>();
  if (!rules.length || !orderIds.length) return { rules, settings, byOrder };
  const orders = await inChunks(orderIds, 200, async (part) => ((await admin.from("platform_orders").select(ORDER_MONEY_COLS).in("id", part)).data ?? []) as Row[]);
  const [ctxs, used, stock] = await Promise.all([buildGiftContexts(admin, orders, rules, settings), usedCounts(admin, rules), giftStock(admin, rules, settings)]);
  for (const [id, ctx] of ctxs) byOrder.set(id, evaluateGifts(rules, ctx, { used, stock }));
  return { rules, settings, byOrder };
}

/** ข้อมูล SKU ของของแถม (รหัส/บาร์โค้ด/รูป) — ใช้ให้หน้าแพ็คยิงนับได้ */
export async function giftSkuInfo(admin: Admin, skuIds: string[]): Promise<Map<string, { code: string; barcode: string | null; name: string; image_key: string | null }>> {
  const out = new Map<string, { code: string; barcode: string | null; name: string; image_key: string | null }>();
  for (const r of await inChunks([...new Set(skuIds.filter(Boolean))], 200, async (part) => ((await admin.from("skus_v2").select("id, code, barcode, name_th, cover_image_r2_key, parent_skus_v2(cover_image_r2_key)").in("id", part)).data ?? []) as Row[])) {
    const par = (Array.isArray(r.parent_skus_v2) ? r.parent_skus_v2[0] : r.parent_skus_v2) as Row | null;
    out.set(String(r.id), { code: String(r.code ?? ""), barcode: str(r.barcode), name: str(r.name_th) ?? String(r.code ?? ""), image_key: str(r.cover_image_r2_key) ?? str(par?.cover_image_r2_key) });
  }
  return out;
}

// ── ลองย้อนหลัง ──
/** ออเดอร์ N วันล่าสุด (ไม่นับที่ยกเลิก · ตามวันที่ลูกค้าสั่ง) + บริบท — กติกาเดียว · โควตาคิดตามลำดับเวลา */
export async function simulateRule(admin: Admin, rule: GiftRule, days: number): Promise<{ evals: GiftEval[]; from: string; to: string }> {
  const settings = await loadGiftSettings(admin);
  const to = new Date();
  const from = new Date(to.getTime() - days * 86_400_000);
  const orders = await fetchAllPages<Row>((a, b) => admin.from("platform_orders").select(ORDER_MONEY_COLS).neq("status", "cancelled").gte("ordered_at", from.toISOString()).order("ordered_at").order("id").range(a, b), { maxRows: 20_000 });
  const ctxs = await buildGiftContexts(admin, orders, [rule], settings);
  const used = new Map<string, number>([[rule.id, 0]]);
  const evals: GiftEval[] = [];
  for (const o of orders) {
    const ctx = ctxs.get(String(o.id));
    if (!ctx) continue;
    const e = evaluateGifts([rule], ctx, { used, ignoreActive: true });
    if (e.applied.length) used.set(rule.id, (used.get(rule.id) ?? 0) + 1);
    evals.push(e);
  }
  return { evals, from: from.toISOString(), to: to.toISOString() };
}

// ── ตัด/คืนสต๊อกของแถม (ข้อเสนอ 5 · สวิตช์ค่าเริ่มปิด) ──
/**
 * ⭐ ทำให้สต๊อกของแถมตรงกับสถานะการแพ็ค: เสร็จ (done) = ตัดออกจากคลังที่ตั้ง · สถานะอื่น (ยกเลิก/มีปัญหา) = คืนส่วนที่เคยตัด
 * กันตัดซ้ำด้วย reference = id บันทึกการแพ็ค (ตัด − คืน = ยอดค้าง) · ชุดของแถม = ตัดชิ้นในชุด (lib/sku-set-server)
 * ปิดสวิตช์ = ไม่ตัดใหม่ แต่ยังคืนของที่เคยตัดไว้ได้ (ปิดทีหลังก็คืนถูก)
 */
export async function syncGiftStock(admin: Admin, session: { id: string; status: string; gifts: unknown }, actor: string | null, orderNo?: string | null): Promise<{ posted: number; returned: number; error: string | null }> {
  const res = { posted: 0, returned: 0, error: null as string | null };
  const { data: mv, error: mvErr } = await admin.from("erp_playground_stock_movements").select("reference_type, product_id, qty, from_warehouse_id, to_warehouse_id").in("reference_type", [REF_GIFT_OUT, REF_GIFT_RETURN]).eq("reference_id", session.id);
  if (mvErr) return { ...res, error: mvErr.message };
  const net = new Map<string, number>();   // `${sku}|${คลัง}` → ตัดค้างอยู่
  for (const m of (mv ?? []) as Row[]) {
    const out = m.reference_type === REF_GIFT_OUT;
    const k = `${m.product_id}|${out ? m.from_warehouse_id : m.to_warehouse_id}`;
    net.set(k, (net.get(k) ?? 0) + (out ? 1 : -1) * (Number(m.qty) || 0));
  }
  const outstanding = [...net.entries()].filter(([, q]) => q > 0);
  const label = `ของแถม ${orderNo ?? ""}`.trim();
  if (session.status !== "done") {
    for (const [k, q] of outstanding) {
      const [sku, wh] = k.split("|");
      const { error } = await admin.rpc("erp_stock_post_internal", { p_movement_type: "in", p_product_id: sku, p_to_warehouse_id: wh, p_from_warehouse_id: null, p_qty: q, p_unit_cost: 0, p_reference_type: REF_GIFT_RETURN, p_reference_id: session.id, p_reference_label: `คืน${label}`, p_actor: actor });
      if (error) return { ...res, error: error.message };
      res.returned++;
    }
    return res;
  }
  if (outstanding.length) return res;   // ตัดไปแล้ว
  const settings = await loadGiftSettings(admin);
  if (!settings.stock_deduct || !settings.warehouse_id) return res;
  const lines = giftStockLines(cleanPackGifts(session.gifts) as PackGiftRow[] | null);
  if (!lines.length) return res;
  const pieces = (await explodeSetLines(admin, lines.map((l) => ({ sku_id: l.sku_id as string | null, qty: l.qty })))).lines;
  for (const l of pieces) {
    if (!l.sku_id || !(l.qty > 0)) continue;
    const { error } = await admin.rpc("erp_stock_post_internal", { p_movement_type: "out", p_product_id: l.sku_id, p_to_warehouse_id: null, p_from_warehouse_id: settings.warehouse_id, p_qty: l.qty, p_unit_cost: 0, p_reference_type: REF_GIFT_OUT, p_reference_id: session.id, p_reference_label: label, p_actor: actor });
    if (error) return { ...res, error: error.message };
    res.posted++;
  }
  return res;
}
