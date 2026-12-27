/**
 * ตัด/คืนคลังออนไลน์อัตโนมัติ ฝั่ง server (ข้อ 3 รอบซิงก์) — กติกา lib/online-stock-ledger
 * ใช้: /api/online-stock/ledger (ดูแผน/ตั้งค่า/รันเอง) · /api/cron/online-stock-ledger (ตัวตั้งเวลา — ทำงานเฉพาะเมื่อเปิด)
 * เขียน ledger ผ่าน erp_stock_post_internal ตัวกลางเดิม (มี audit ในตัว) · ไม่แตะ platform_orders / after_sales_cases
 *
 * ⭐ ของกลางให้หน้ารับคืน: postOnlineReturnIn(admin, caseId, lines, actor) — คืนชิ้นดีเข้าคลังออนไลน์ (กันคืนซ้ำราย SKU ต่อเรื่อง)
 *    หน้ารับคืนควรเรียกตัวนี้แทนการเรียก erp_stock_post_internal เอง (reference เดียวกัน = ตัวตั้งเวลาไม่คืนซ้ำ)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { explodeSetLines } from "@/lib/sku-set-server";
import { ONLINE_WAREHOUSE_CODE, loadStockMappings, skuIdsByCode } from "@/lib/online-stock-server";
import {
  LEDGER_SETTINGS_KEY, REF_SHIP, REF_RETURN, REF_LEGACY, REF_SWAP, INFLIGHT_STATUSES, normalizeLedgerSettings, planShipDeductions, planReturns, planSwapMoves, isInflightAtEnable,
  type LedgerSettings, type ShipOrder, type ShipItem, type ShipPlan, type ReturnCase, type ReturnPlanLine, type SwapCase, type SwapPlanLine,
} from "@/lib/online-stock-ledger";
import { afterShipOut, isExchangeReturn } from "@/lib/order-swap";
import { loadOrderSwaps, swapItemRows, type OrderSwaps } from "@/lib/order-swap-server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const num = (v: unknown) => Number(v) || 0;
/** ถามเป็นชุดพร้อมกันทีละ 6 ชุด (เร็วกว่าเรียงทีละชุด) */
async function inChunks<T, R>(xs: T[], size: number, fn: (part: T[]) => PromiseLike<R[]>, conc = 6): Promise<R[]> {
  const parts = chunks(xs, size); const out: R[] = [];
  for (let i = 0; i < parts.length; i += conc) for (const r of await Promise.all(parts.slice(i, i + conc).map(fn))) out.push(...r);
  return out;
}

export async function loadLedgerSettings(admin: Admin): Promise<LedgerSettings> {
  const { data } = await admin.from("ui_config").select("value").eq("key", LEDGER_SETTINGS_KEY).maybeSingle();
  return normalizeLedgerSettings((data as { value?: unknown } | null)?.value);
}

async function onlineWarehouseId(admin: Admin): Promise<string | null> {
  const { data } = await admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle();
  return (data as { id?: string } | null)?.id ?? null;
}

type DoneRow = { reference_id: string; reference_type: string; product_id: string };
/**
 * รายการใน ledger ของออเดอร์/เรื่องเหล่านี้ (กันตัด/คืนซ้ำ) — อ่านครบทุกหน้า · อ่านพัง = โยน
 * (เดิมพังแล้วได้ "ยังไม่เคยตัด" → ตัดซ้ำ · แก้ 2026-12-16)
 */
async function doneRows(admin: Admin, types: string[], ids: string[]): Promise<DoneRow[]> {
  return inChunks(ids, 100, (part) => fetchAllPages<DoneRow>((a, b) => admin.from("erp_playground_stock_movements").select("reference_id, reference_type, product_id")
    .in("reference_type", types).in("reference_id", part).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: DoneRow[] | null; error: unknown }>, { strict: true }), 4);
}

/** ยอดสุทธิที่ลงสมุดไว้ของใบงานส่งตัวใหม่ (ออก − เข้า) ต่อใบ ต่อ SKU — ทุกใบ (รวมใบที่ถูกยกเลิก/ลบทีหลัง ต้องคืนสต๊อก) */
async function swapPosted(admin: Admin): Promise<Map<string, Map<string, number>>> {
  type Mv = { reference_id: string; product_id: string; movement_type: string; qty: number | string };
  const rows = await fetchAllPages<Mv>((a, b) => admin.from("erp_playground_stock_movements").select("reference_id, product_id, movement_type, qty")
    .eq("reference_type", REF_SWAP).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: Mv[] | null; error: unknown }>, { strict: true });
  const out = new Map<string, Map<string, number>>();
  for (const r of rows) { const m = out.get(r.reference_id) ?? out.set(r.reference_id, new Map()).get(r.reference_id)!; m.set(r.product_id, (m.get(r.product_id) ?? 0) + (r.movement_type === "out" ? 1 : -1) * num(r.qty)); }
  return out;
}

/** 🔁 ใบงานหลังส่งที่ส่งสินค้าตัวใหม่ (ชุด → แตกเป็นชิ้น) */
async function swapCases(admin: Admin, swaps: Map<string, OrderSwaps>): Promise<SwapCase[]> {
  const out: SwapCase[] = [];
  for (const { order, swaps: list } of swaps.values()) for (const s of list) {
    const main = s.records[0];
    if (s.phase !== "after" || main.source === "instruction") continue;   // คำสั่งพิเศษหลังส่งไม่มีสถานะส่ง → รอใบงานซ่อม/คืน
    const lines = (await explodeSetLines(admin, afterShipOut(s).map((m) => ({ sku_id: m.sku_id as string | null, qty: m.qty })))).lines;
    out.push({ case_id: main.id, order_no: order.order_no, shipped_at: s.shipped_at, hold: !!s.problem, want: lines.flatMap((l) => (l.sku_id && l.qty > 0 ? [{ sku_id: l.sku_id, qty: l.qty }] : [])) });
  }
  return out;
}

export type LedgerPreview = { settings: LedgerSettings; ship: ShipPlan; returns: ReturnPlanLine[]; swaps: SwapPlanLine[]; counted: number; inflight_now: number };

/** แผน "ถ้ารันตอนนี้จะตัด/คืนอะไร" · from = เวลาที่จะใช้ (ยังไม่เปิด = ตอนนี้) */
export async function previewLedger(admin: Admin, opts: { from?: string } = {}): Promise<LedgerPreview> {
  const settings = await loadLedgerSettings(admin);
  const from = opts.from ?? settings.from ?? new Date().toISOString();
  const wh = await onlineWarehouseId(admin);
  const since = new Date(Math.min(Date.parse(from), Date.now()) - 45 * 86400_000).toISOString();
  const swapsP = loadOrderSwaps(admin);   // 🔁 เปลี่ยนสินค้า (lib/order-swap) — อ่านไม่ได้ = โยน ไม่ตัดผิดตัว
  swapsP.catch(() => {});
  const [orders, counted, cases] = await Promise.all([
    fetchAllPages<ShipOrder>((a, b) => admin.from("platform_orders").select("id, order_no, status, source, stock_deducted, ordered_at, packed_at, wh_flag:raw->shopee->>fulfillment_flag")
      .gte("ordered_at", since).in("status", ["new", "confirmed", "packed", "shipped"]).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: ShipOrder[] | null; error: unknown }>),
    wh ? fetchAllPages<{ product_id: string }>((a, b) => admin.from("erp_playground_stock_balances").select("product_id").eq("warehouse_id", wh).order("product_id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: { product_id: string }[] | null; error: unknown }>) : Promise.resolve([]),
    fetchAllPages<{ id: string; order_no: string | null; received_at: string | null; deleted_at: string | null; return_type: string | null; return_items: unknown }>((a, b) => admin.from("after_sales_cases")
      .select("id, order_no, received_at, deleted_at, return_type, return_items").eq("kind", "return").not("received_at", "is", null).gte("received_at", since)
      .order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: { id: string; order_no: string | null; received_at: string | null; deleted_at: string | null; return_type: string | null; return_items: unknown }[] | null; error: unknown }>),
  ]);
  const shipped = orders.filter((o) => o.status === "shipped");
  type It = { id: string; order_id: string; matched_sku_id: string | null; qty: number | string | null; sku_code: string | null };
  const [shopItems, doneList, swaps] = await Promise.all([
    inChunks(shipped.map((o) => o.id), 150, async (part) => {
      const r = await admin.from("platform_order_items").select("id, order_id, matched_sku_id, qty, sku_code").in("order_id", part);
      if (r.error) throw new Error(`อ่านรายการออเดอร์ไม่สำเร็จ: ${r.error.message}`);
      return (r.data ?? []) as It[];
    }),
    doneRows(admin, [REF_SHIP, REF_LEGACY], shipped.map((o) => o.id)),
    swapsP,
  ]);
  // เปลี่ยนสินค้าก่อนส่ง → ตัดตัวที่ส่งจริงแทนตัวที่ร้านส่งมา
  const rawItems = swapItemRows(shopItems, swaps, (_, s) => ({ sku_code: s.to_code }));
  // ทางเดิม (ยืนยันในศูนย์ออเดอร์) = ตัดครบทั้งใบ · ตัวตัดอัตโนมัติ = จดราย SKU (พังกลางใบ รอบหน้าตัดต่อเฉพาะที่ขาด)
  const done = new Set(doneList.filter((r) => r.reference_type === REF_LEGACY).map((r) => r.reference_id));
  const doneLines = new Map<string, Set<string>>();
  for (const r of doneList) if (r.reference_type === REF_SHIP) (doneLines.get(r.reference_id) ?? doneLines.set(r.reference_id, new Set()).get(r.reference_id)!).add(r.product_id);
  // รายการที่ยังไม่ผูก SKU → หาจากรหัส (กติกาเดียวกับ "รอส่ง" หน้าสต๊อกรวม · ไม่งั้นจองไว้แต่ไม่เคยตัด → สต๊อกกลางเด้งขึ้นหลังส่ง)
  const byCode = await skuIdsByCode(admin, rawItems.filter((it) => !it.matched_sku_id && it.sku_code).map((it) => it.sku_code!));
  // 🎁 ชุดสินค้า → ตัดชิ้นในชุด (ชุดไม่มียอดของตัวเอง · lib/sku-set-server · เจ้าของเลือก 2026-12-03)
  const items: ShipItem[] = (await explodeSetLines(admin, rawItems.map((it) => ({ order_id: it.order_id, sku_id: it.matched_sku_id ?? (it.sku_code ? byCode.get(it.sku_code.trim()) ?? null : null), qty: num(it.qty), code: it.sku_code })))).lines;
  const ship = planShipDeductions(shipped, items, done, new Set(counted.map((c) => c.product_id)), from, new Set(settings.inflight), doneLines);

  // รับคืน: หา SKU จากรหัสถ้ารายการไม่มี sku_id
  const rc: ReturnCase[] = cases.map((c) => ({
    id: c.id, order_no: c.order_no, received_at: c.received_at, deleted_at: c.deleted_at, manual_only: isExchangeReturn(c.return_type),
    items: (Array.isArray(c.return_items) ? c.return_items : []).map((x) => x as Record<string, unknown>).map((x) => ({ sku_id: typeof x.sku_id === "string" ? x.sku_id : null, sku_code: typeof x.sku_code === "string" ? x.sku_code : null, ok: num(x.ok) })),
  }));
  const codes = [...new Set(rc.flatMap((c) => c.items.filter((i) => !i.sku_id && i.sku_code).map((i) => i.sku_code!)))];
  const codeMap = new Map<string, string>();
  // คู่รหัสร้านที่จับไว้ (ตัวจับคู่สินค้า) ก่อน → แล้วค่อยรหัสตรง
  for (const m of (await loadStockMappings(admin)).values()) if (m.sku_id && m.is_active !== false && !codeMap.has(m.marketplace_sku)) codeMap.set(m.marketplace_sku, m.sku_id);
  for (const part of chunks(codes, 300)) { const { data } = await admin.from("skus_v2").select("id, code").in("code", part); for (const s of (data ?? []) as { id: string; code: string }[]) { if (!codeMap.has(s.code)) codeMap.set(s.code, s.id); } }
  // คืนแล้วราย SKU ต่อเรื่อง (เรื่องที่คืนพังกลางทาง รอบหน้าคืนต่อเฉพาะชิ้นที่ขาด)
  const retPosted = new Set((await doneRows(admin, [REF_RETURN], rc.map((c) => c.id))).map((r) => `${r.reference_id}|${r.product_id}`));
  const returns = settings.returns ? planReturns(rc, new Set(), from, (code) => (code ? codeMap.get(code) ?? null : null)).filter((l) => !retPosted.has(`${l.case_id}|${l.sku_id}`)) : [];
  // ส่งตัวใหม่ให้หลังการขาย → ตัดเพิ่ม 1 ครั้งต่อใบงาน (คลัง Shopee ส่งแทนไม่ได้ = ออกจากเราเสมอ)
  const [sc, posted] = await Promise.all([swapCases(admin, swaps), swapPosted(admin)]);
  // ใบที่เคยตัดแล้วแต่ไม่นับเป็นการเปลี่ยนแล้ว (ยกเลิก/ลบ/ถอนตัวใหม่) = ต้องคืน · ยกเว้นใบที่อยู่ในเรื่องที่ข้อมูลขัดกัน (รอคนแก้)
  const known = new Set([...sc.map((c) => c.case_id), ...[...swaps.values()].flatMap((o) => o.swaps.filter((s) => s.problem).flatMap((s) => s.records.map((r) => r.id)))]);
  for (const [id, m] of posted) if (!known.has(id) && [...m.values()].some((n) => n !== 0)) sc.push({ case_id: id, order_no: null, shipped_at: null, hold: false, want: [] });
  const swapPlan = planSwapMoves(sc, posted, new Set(counted.map((c) => c.product_id)), from);
  ship.skipped.push(...swapPlan.skipped);
  return { settings, ship, returns, swaps: swapPlan.lines, counted: counted.length, inflight_now: orders.filter(isInflightAtEnable).length };
}

/** เปิด/ปิด — เปิด = จดเวลา + รายการออเดอร์ค้างตอนนี้ (ตัดตอนส่งภายหลัง) */
export async function setLedgerEnabled(admin: Admin, enabled: boolean, actor: string | null, returns?: boolean): Promise<{ before: LedgerSettings; after: LedgerSettings }> {
  const before = await loadLedgerSettings(admin);
  let after: LedgerSettings;
  if (enabled && !before.enabled) {
    const since = new Date(Date.now() - 60 * 86400_000).toISOString();
    const open = await fetchAllPages<{ id: string; status: string; source: string | null; packed_at: string | null }>((a, b) => admin.from("platform_orders").select("id, status, source, packed_at")
      .in("status", INFLIGHT_STATUSES).gte("ordered_at", since).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: { id: string; status: string; source: string | null; packed_at: string | null }[] | null; error: unknown }>);
    after = { enabled: true, from: new Date().toISOString(), returns: returns ?? before.returns, inflight: open.filter(isInflightAtEnable).map((o) => o.id), updated_at: new Date().toISOString(), updated_by: actor };
  } else {
    after = { ...before, enabled, returns: returns ?? before.returns, updated_at: new Date().toISOString(), updated_by: actor };
  }
  const { error } = await admin.from("ui_config").upsert({ key: LEDGER_SETTINGS_KEY, value: after, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return { before, after };
}

export type LedgerRunResult = { ran: boolean; reason?: string; shipped_orders: number; lines: number; returns: number; errors: string[]; skipped: number };

/** รันจริง (ตัวตั้งเวลา/ปุ่ม) — ทำเฉพาะเมื่อเปิดอยู่ · ตัดตามแผน · คืนตามแผน */
export async function runLedger(admin: Admin, actor: string): Promise<LedgerRunResult> {
  const p = await previewLedger(admin);
  const base = { shipped_orders: 0, lines: 0, returns: 0, errors: [] as string[], skipped: p.ship.skipped.length };
  if (!p.settings.enabled) return { ran: false, reason: "ปิดอยู่", ...base };
  const wh = await onlineWarehouseId(admin);
  if (!wh) return { ran: false, reason: "ไม่พบคลัง WH-ONLINE", ...base };
  const orders = new Set<string>();
  for (const l of p.ship.lines) {
    const { error } = await admin.rpc("erp_stock_post_internal", { p_movement_type: "out", p_product_id: l.sku_id, p_to_warehouse_id: null, p_from_warehouse_id: wh, p_qty: l.qty, p_unit_cost: 0, p_reference_type: REF_SHIP, p_reference_id: l.order_id, p_reference_label: `ขายออนไลน์ ${l.order_no ?? ""}`.trim(), p_actor: actor });
    if (error) base.errors.push(`${l.order_no ?? "?"} ${l.code ?? ""}: ${error.message}`); else { base.lines++; orders.add(l.order_id); }
  }
  for (const l of p.swaps) {
    const out = l.delta > 0;
    const { error } = await admin.rpc("erp_stock_post_internal", { p_movement_type: out ? "out" : "in", p_product_id: l.sku_id, p_to_warehouse_id: out ? null : wh, p_from_warehouse_id: out ? wh : null, p_qty: Math.abs(l.delta), p_unit_cost: 0, p_reference_type: REF_SWAP, p_reference_id: l.case_id, p_reference_label: `${out ? "ส่งสินค้าที่เปลี่ยน" : "ปรับคืนสินค้าที่เปลี่ยน"} ${l.order_no ?? ""}`.trim(), p_actor: actor });
    if (error) base.errors.push(`เปลี่ยนสินค้า ${l.order_no ?? "?"}: ${error.message}`); else base.lines++;
  }
  // รวมทุกรายการของเรื่องเดียวกันเป็น 1 ครั้ง (เดิมเรียกทีละรายการ → รายการที่ 2 เป็นต้นไปเจอ "เรื่องนี้คืนแล้ว" = ไม่เคยคืน · แก้ 2026-12-16)
  const byCase = new Map<string, { order_no: string | null; lines: { sku_id: string; qty: number }[] }>();
  for (const r of p.returns) (byCase.get(r.case_id) ?? byCase.set(r.case_id, { order_no: r.order_no, lines: [] }).get(r.case_id)!).lines.push({ sku_id: r.sku_id, qty: r.qty });
  for (const [caseId, c] of byCase) {
    const res = await postOnlineReturnIn(admin, caseId, c.lines, actor, c.order_no);
    if (res.error) base.errors.push(`คืน ${c.order_no ?? ""}: ${res.error}`); else base.returns += res.posted;
  }
  return { ran: true, ...base, shipped_orders: orders.size };
}

/**
 * ⭐ ของกลาง: คืนชิ้นดีจากเรื่องรับคืนเข้าคลังออนไลน์ (กันคืนซ้ำต่อเรื่อง)
 * หน้ารับคืน/ตัวตั้งเวลาเรียกตัวนี้ · เรื่องที่เคยคืนแล้ว = ไม่ทำซ้ำ (posted 0)
 */
export async function postOnlineReturnIn(admin: Admin, caseId: string, lines: { sku_id: string; qty: number }[], actor: string, orderNo?: string | null): Promise<{ posted: number; error: string | null }> {
  const wh = await onlineWarehouseId(admin);
  if (!wh) return { posted: 0, error: "ไม่พบคลัง WH-ONLINE" };
  // กันคืนซ้ำราย SKU ในเรื่องนี้ (เดิมราย "เรื่อง" → คืนพังกลางเรื่อง = ชิ้นที่เหลือไม่เคยคืน · แก้ 2026-12-16)
  const already = new Set((await doneRows(admin, [REF_RETURN], [caseId])).map((r) => r.product_id));
  let posted = 0;
  // 🎁 คืนชุด = คืนเข้าชิ้นในชุด (lib/sku-set-server) · SKU เดียวกันรวมเป็นครั้งเดียว
  const agg = new Map<string, number>();
  for (const l of (await explodeSetLines(admin, lines.map((l) => ({ sku_id: l.sku_id as string | null, qty: l.qty })))).lines) {
    if (l.sku_id && l.qty > 0) agg.set(l.sku_id, (agg.get(l.sku_id) ?? 0) + l.qty);
  }
  const pieces = [...agg].map(([sku_id, qty]) => ({ sku_id, qty }));
  for (const l of pieces) {
    if (already.has(l.sku_id)) continue;
    const { error } = await admin.rpc("erp_stock_post_internal", { p_movement_type: "in", p_product_id: l.sku_id, p_to_warehouse_id: wh, p_from_warehouse_id: null, p_qty: l.qty, p_unit_cost: 0, p_reference_type: REF_RETURN, p_reference_id: caseId, p_reference_label: `รับคืนออนไลน์ ${orderNo ?? ""}`.trim(), p_actor: actor });
    if (error) return { posted, error: error.message };
    posted++;
  }
  return { posted, error: null };
}
