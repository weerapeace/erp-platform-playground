/**
 * ตัด/คืนคลังออนไลน์อัตโนมัติ ฝั่ง server (ข้อ 3 รอบซิงก์) — กติกา lib/online-stock-ledger
 * ใช้: /api/online-stock/ledger (ดูแผน/ตั้งค่า/รันเอง) · /api/cron/online-stock-ledger (ตัวตั้งเวลา — ทำงานเฉพาะเมื่อเปิด)
 * เขียน ledger ผ่าน erp_stock_post_internal ตัวกลางเดิม (มี audit ในตัว) · ไม่แตะ platform_orders / after_sales_cases
 *
 * ⭐ ของกลางให้หน้ารับคืน: postOnlineReturnIn(admin, caseId, lines, actor) — คืนชิ้นดีเข้าคลังออนไลน์ (กันคืนซ้ำต่อเรื่อง)
 *    หน้ารับคืนควรเรียกตัวนี้แทนการเรียก erp_stock_post_internal เอง (reference เดียวกัน = ตัวตั้งเวลาไม่คืนซ้ำ)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { explodeSetLines } from "@/lib/sku-set-server";
import { ONLINE_WAREHOUSE_CODE, loadStockMappings } from "@/lib/online-stock-server";
import {
  LEDGER_SETTINGS_KEY, REF_SHIP, REF_RETURN, REF_LEGACY, normalizeLedgerSettings, planShipDeductions, planReturns, isInflightAtEnable,
  type LedgerSettings, type ShipOrder, type ShipItem, type ShipPlan, type ReturnCase, type ReturnPlanLine,
} from "@/lib/online-stock-ledger";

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

/** ออเดอร์/เรื่องที่มีรายการใน ledger แล้ว (กันตัด/คืนซ้ำ) */
async function doneRefs(admin: Admin, types: string[], ids: string[]): Promise<Set<string>> {
  const rows = await inChunks(ids, 200, async (part) => ((await admin.from("erp_playground_stock_movements").select("reference_id").in("reference_type", types).in("reference_id", part)).data ?? []) as { reference_id: string }[]);
  return new Set(rows.map((r) => r.reference_id));
}

export type LedgerPreview = { settings: LedgerSettings; ship: ShipPlan; returns: ReturnPlanLine[]; counted: number; inflight_now: number };

/** แผน "ถ้ารันตอนนี้จะตัด/คืนอะไร" · from = เวลาที่จะใช้ (ยังไม่เปิด = ตอนนี้) */
export async function previewLedger(admin: Admin, opts: { from?: string } = {}): Promise<LedgerPreview> {
  const settings = await loadLedgerSettings(admin);
  const from = opts.from ?? settings.from ?? new Date().toISOString();
  const wh = await onlineWarehouseId(admin);
  const since = new Date(Math.min(Date.parse(from), Date.now()) - 45 * 86400_000).toISOString();
  const [orders, counted, cases] = await Promise.all([
    fetchAllPages<ShipOrder>((a, b) => admin.from("platform_orders").select("id, order_no, status, source, stock_deducted, ordered_at, packed_at")
      .gte("ordered_at", since).in("status", ["new", "confirmed", "packed", "shipped"]).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: ShipOrder[] | null; error: unknown }>),
    wh ? fetchAllPages<{ product_id: string }>((a, b) => admin.from("erp_playground_stock_balances").select("product_id").eq("warehouse_id", wh).order("product_id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: { product_id: string }[] | null; error: unknown }>) : Promise.resolve([]),
    fetchAllPages<{ id: string; order_no: string | null; received_at: string | null; deleted_at: string | null; return_items: unknown }>((a, b) => admin.from("after_sales_cases")
      .select("id, order_no, received_at, deleted_at, return_items").eq("kind", "return").not("received_at", "is", null).gte("received_at", since)
      .order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: { id: string; order_no: string | null; received_at: string | null; deleted_at: string | null; return_items: unknown }[] | null; error: unknown }>),
  ]);
  const shipped = orders.filter((o) => o.status === "shipped");
  type It = { order_id: string; matched_sku_id: string | null; qty: number | string | null; sku_code: string | null };
  const [rawItems, done] = await Promise.all([
    inChunks(shipped.map((o) => o.id), 150, async (part) => ((await admin.from("platform_order_items").select("order_id, matched_sku_id, qty, sku_code").in("order_id", part)).data ?? []) as It[]),
    doneRefs(admin, [REF_SHIP, REF_LEGACY], shipped.map((o) => o.id)),
  ]);
  // 🎁 ชุดสินค้า → ตัดชิ้นในชุด (ชุดไม่มียอดของตัวเอง · lib/sku-set-server · เจ้าของเลือก 2026-12-03)
  const items: ShipItem[] = (await explodeSetLines(admin, rawItems.map((it) => ({ order_id: it.order_id, sku_id: it.matched_sku_id, qty: num(it.qty), code: it.sku_code })))).lines;
  const ship = planShipDeductions(shipped, items, done, new Set(counted.map((c) => c.product_id)), from, new Set(settings.inflight));

  // รับคืน: หา SKU จากรหัสถ้ารายการไม่มี sku_id
  const rc: ReturnCase[] = cases.map((c) => ({
    id: c.id, order_no: c.order_no, received_at: c.received_at, deleted_at: c.deleted_at,
    items: (Array.isArray(c.return_items) ? c.return_items : []).map((x) => x as Record<string, unknown>).map((x) => ({ sku_id: typeof x.sku_id === "string" ? x.sku_id : null, sku_code: typeof x.sku_code === "string" ? x.sku_code : null, ok: num(x.ok) })),
  }));
  const codes = [...new Set(rc.flatMap((c) => c.items.filter((i) => !i.sku_id && i.sku_code).map((i) => i.sku_code!)))];
  const codeMap = new Map<string, string>();
  // คู่รหัสร้านที่จับไว้ (ตัวจับคู่สินค้า) ก่อน → แล้วค่อยรหัสตรง
  for (const m of (await loadStockMappings(admin)).values()) if (m.sku_id && m.is_active !== false && !codeMap.has(m.marketplace_sku)) codeMap.set(m.marketplace_sku, m.sku_id);
  for (const part of chunks(codes, 300)) { const { data } = await admin.from("skus_v2").select("id, code").in("code", part); for (const s of (data ?? []) as { id: string; code: string }[]) { if (!codeMap.has(s.code)) codeMap.set(s.code, s.id); } }
  const retDone = await doneRefs(admin, [REF_RETURN], rc.map((c) => c.id));
  const returns = settings.returns ? planReturns(rc, retDone, from, (code) => (code ? codeMap.get(code) ?? null : null)) : [];
  return { settings, ship, returns, counted: counted.length, inflight_now: orders.filter(isInflightAtEnable).length };
}

/** เปิด/ปิด — เปิด = จดเวลา + รายการออเดอร์ค้างตอนนี้ (ตัดตอนส่งภายหลัง) */
export async function setLedgerEnabled(admin: Admin, enabled: boolean, actor: string | null, returns?: boolean): Promise<{ before: LedgerSettings; after: LedgerSettings }> {
  const before = await loadLedgerSettings(admin);
  let after: LedgerSettings;
  if (enabled && !before.enabled) {
    const since = new Date(Date.now() - 60 * 86400_000).toISOString();
    const open = await fetchAllPages<{ id: string; status: string; source: string | null; packed_at: string | null }>((a, b) => admin.from("platform_orders").select("id, status, source, packed_at")
      .in("status", ["new", "confirmed"]).gte("ordered_at", since).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: { id: string; status: string; source: string | null; packed_at: string | null }[] | null; error: unknown }>);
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
  for (const r of p.returns) {
    const res = await postOnlineReturnIn(admin, r.case_id, [{ sku_id: r.sku_id, qty: r.qty }], actor, r.order_no);
    if (res.error) base.errors.push(`คืน ${r.order_no ?? ""}: ${res.error}`); else base.returns += res.posted;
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
  if ((await doneRefs(admin, [REF_RETURN], [caseId])).has(caseId)) return { posted: 0, error: null };
  let posted = 0;
  // 🎁 คืนชุด = คืนเข้าชิ้นในชุด (lib/sku-set-server)
  const pieces = (await explodeSetLines(admin, lines.map((l) => ({ sku_id: l.sku_id as string | null, qty: l.qty })))).lines;
  for (const l of pieces) {
    if (!l.sku_id) continue;
    if (!(l.qty > 0)) continue;
    const { error } = await admin.rpc("erp_stock_post_internal", { p_movement_type: "in", p_product_id: l.sku_id, p_to_warehouse_id: wh, p_from_warehouse_id: null, p_qty: l.qty, p_unit_cost: 0, p_reference_type: REF_RETURN, p_reference_id: caseId, p_reference_label: `รับคืนออนไลน์ ${orderNo ?? ""}`.trim(), p_actor: actor });
    if (error) return { posted, error: error.message };
    posted++;
  }
  return { posted, error: null };
}
