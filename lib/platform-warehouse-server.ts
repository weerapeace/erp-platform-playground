/**
 * คลังของแพลตฟอร์ม ฝั่ง server — ภาพรวมต่อ SKU + ใบส่งของไปฝากคลังแพลตฟอร์ม (เจ้าของเลือก 2026-12-17 รอบ 1)
 *   กติกา pure: lib/platform-warehouse · ลงสต๊อกผ่าน ledger กลางเดิมเท่านั้น (postStockMovement → erp_stock_post_internal)
 *   ทุกการสร้าง/แก้/ส่ง/รับ/ย้อน/ยกเลิก/ลบ/กู้คืน ลงประวัติ (writeAudit · changes)
 *   กันกดซ้ำ: เปลี่ยนสถานะแบบมีเงื่อนไข (eq status เดิม) ก่อนลงสต๊อก — ใครกดก่อนได้ คนที่สองได้ข้อความว่าสถานะเปลี่ยนแล้ว
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit, auditDiff, auditLinesDiff } from "@/lib/audit";
import { postStockMovement } from "@/lib/stock-adjust-server";
import {
  canDo, cleanShipLines, linesEditable, platformWhOf, resolveReceive, isShipFrom, saleIntent, saleMoves, REF_PLATFORM_SALE,
  type PlatformWhDef, type PlatformWhRow, type ShipmentStatus, type ShipmentAction,
} from "@/lib/platform-warehouse";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
export type Actor = { id: string | null; name: string | null };
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
export const PLATFORM_WH_WINDOW_DAYS = 30;
const REF = { ship: "platform_wh_ship", receive: "platform_wh_receive", short: "platform_wh_short", unreceive: "platform_wh_unreceive", cancel: "platform_wh_cancel" } as const;
const ENTITY = "platform_wh_shipment";

export class PlatformWhError extends Error { constructor(message: string, public status = 400) { super(message); } }

type Wh = { id: string; code: string; name: string | null };
async function warehousesByCode(admin: Admin, codes: string[]): Promise<Map<string, Wh>> {
  const { data, error } = await admin.from("erp_playground_warehouses").select("id, code, name").in("code", codes);
  if (error) throw new Error(error.message);
  return new Map(((data ?? []) as Wh[]).map((w) => [w.code, w]));
}
async function platformWarehouses(admin: Admin, def: PlatformWhDef) {
  const m = await warehousesByCode(admin, [def.stock, def.transit, "WH-ONLINE", "WH-FG"]);
  const stock = m.get(def.stock); const transit = m.get(def.transit);
  if (!stock || !transit) throw new PlatformWhError(`ยังไม่มีคลัง ${def.label} ในระบบ`, 500);
  return { stock, transit, byCode: m };
}

type SkuLite = { id: string; code: string; name_th: string | null; color_th: string | null; cover_image_r2_key: string | null; parent_sku_id: string | null };
async function loadSkus(admin: Admin, ids: string[]): Promise<Map<string, SkuLite>> {
  const out = new Map<string, SkuLite>();
  for (const c of chunks([...new Set(ids)], 300)) {
    const { data, error } = await admin.from("skus_v2").select("id, code, name_th, color_th, cover_image_r2_key, parent_sku_id").in("id", c);
    if (error) throw new Error(error.message);
    for (const s of (data ?? []) as SkuLite[]) out.set(s.id, s);
  }
  return out;
}

// ───────── ภาพรวมต่อ SKU ─────────
export async function loadPlatformWhOverview(admin: Admin, platform: string): Promise<{ rows: PlatformWhRow[]; window_days: number; fulfilled_orders: number; flag_seen: boolean }> {
  const def = platformWhOf(platform); if (!def) throw new PlatformWhError("ยังไม่เปิดใช้คลังของร้านนี้");
  const { stock, transit, byCode } = await platformWarehouses(admin, def);
  const online = byCode.get("WH-ONLINE");
  const { data: bal, error } = await admin.from("erp_playground_stock_balances").select("product_id, warehouse_id, qty_on_hand").in("warehouse_id", [stock.id, transit.id]).neq("qty_on_hand", 0);
  if (error) throw new Error(error.message);
  const acc = new Map<string, { stock: number; transit: number }>();
  for (const b of (bal ?? []) as { product_id: string; warehouse_id: string; qty_on_hand: number | string }[]) {
    const a = acc.get(b.product_id) ?? { stock: 0, transit: 0 };
    if (b.warehouse_id === stock.id) a.stock += Number(b.qty_on_hand) || 0; else a.transit += Number(b.qty_on_hand) || 0;
    acc.set(b.product_id, a);
  }
  // ขายที่แพลตฟอร์มส่งเอง (ป้ายในออเดอร์ · เริ่มเก็บรอบ 1)
  const since = new Date(Date.now() - PLATFORM_WH_WINDOW_DAYS * 86_400_000).toISOString();
  const sold = new Map<string, number>();
  let fulfilledOrders = 0;
  if (def.fulfilledFlags.length) {
    const { data: orders } = await admin.from("platform_orders").select("id").gte("ordered_at", since).neq("status", "cancelled").in(`raw->${def.code}->>fulfillment_flag`, def.fulfilledFlags).limit(5000);
    const ids = ((orders ?? []) as { id: string }[]).map((o) => o.id);
    fulfilledOrders = ids.length;
    for (const c of chunks(ids, 300)) {
      const { data: items } = await admin.from("platform_order_items").select("matched_sku_id, qty").in("order_id", c);
      for (const it of (items ?? []) as { matched_sku_id: string | null; qty: number | string | null }[]) {
        if (!it.matched_sku_id) continue;
        sold.set(it.matched_sku_id, (sold.get(it.matched_sku_id) ?? 0) + (Number(it.qty) || 0));
        if (!acc.has(it.matched_sku_id)) acc.set(it.matched_sku_id, { stock: 0, transit: 0 });
      }
    }
  }
  // มีออเดอร์ไหนเก็บป้ายผู้ส่งแล้วบ้าง (ใช้บอกผู้ใช้ว่าเริ่มนับยอดขายได้หรือยัง)
  const { count: flagCount } = await admin.from("platform_orders").select("id", { count: "exact", head: true }).gte("ordered_at", since).not(`raw->${def.code}->>fulfillment_flag`, "is", null);
  const ids = [...acc.keys()];
  const onlineQty = new Map<string, number>();
  if (online) for (const c of chunks(ids, 300)) {
    const { data } = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", online.id).in("product_id", c);
    for (const b of (data ?? []) as { product_id: string; qty_on_hand: number | string }[]) onlineQty.set(b.product_id, Number(b.qty_on_hand) || 0);
  }
  const skus = await loadSkus(admin, ids);
  const parentIds = [...new Set([...skus.values()].map((s) => s.parent_sku_id).filter((x): x is string => !!x))];
  const parents = new Map<string, { brand_id: string | null; cover_image_r2_key: string | null; name_th: string | null }>();
  for (const c of chunks(parentIds, 300)) {
    const { data } = await admin.from("parent_skus_v2").select("id, brand_id, cover_image_r2_key, name_th").in("id", c);
    for (const p of (data ?? []) as { id: string; brand_id: string | null; cover_image_r2_key: string | null; name_th: string | null }[]) parents.set(p.id, p);
  }
  const rows: PlatformWhRow[] = ids.map((id) => {
    const s = skus.get(id); const p = s?.parent_sku_id ? parents.get(s.parent_sku_id) : undefined; const a = acc.get(id)!;
    return {
      sku_id: id, code: s?.code ?? "?", name: (s?.name_th && s.name_th !== s.code ? s.name_th : p?.name_th) ?? null, color: s?.color_th ?? null,
      image_key: (s?.cover_image_r2_key ?? p?.cover_image_r2_key ?? null), brand_id: p?.brand_id ?? null,
      online: onlineQty.get(id) ?? 0, stock: a.stock, transit: a.transit, sold: sold.get(id) ?? 0,
    };
  }).sort((x, y) => y.sold - x.sold || y.stock - x.stock || x.code.localeCompare(y.code));
  return { rows, window_days: PLATFORM_WH_WINDOW_DAYS, fulfilled_orders: fulfilledOrders, flag_seen: (flagCount ?? 0) > 0 };
}

// ───────── ใบส่งของ ─────────
export type ShipmentLine = { id: string; sku_id: string; code: string; name: string | null; color: string | null; image_key: string | null; qty: number; received_qty: number | null; note: string | null };
export type Shipment = {
  id: string; doc_no: string; platform_code: string; from_warehouse: string; from_warehouse_name: string | null; status: ShipmentStatus;
  ref_no: string | null; note: string | null; shipped_at: string | null; received_at: string | null; cancelled_at: string | null;
  created_by: string | null; created_at: string; updated_at: string; deleted_at: string | null;
  total_qty: number; total_received: number | null; line_count: number; lines?: ShipmentLine[];
};
type ShipRow = Omit<Shipment, "from_warehouse" | "from_warehouse_name" | "total_qty" | "total_received" | "line_count" | "lines"> & { from_warehouse_id: string };
type LineRow = { id: string; shipment_id: string; sku_id: string; qty: number | string; received_qty: number | string | null; note: string | null; sort: number };
const SHIP_COLS = "id, doc_no, platform_code, from_warehouse_id, status, ref_no, note, shipped_at, received_at, cancelled_at, created_by, created_at, updated_at, deleted_at";

async function whNames(admin: Admin): Promise<Map<string, Wh>> {
  const { data } = await admin.from("erp_playground_warehouses").select("id, code, name");
  return new Map(((data ?? []) as Wh[]).map((w) => [w.id, w]));
}

export async function listShipments(admin: Admin, platform: string, opts: { trash?: boolean } = {}): Promise<Shipment[]> {
  const def = platformWhOf(platform); if (!def) throw new PlatformWhError("ยังไม่เปิดใช้คลังของร้านนี้");
  let q = admin.from("platform_wh_shipments").select(SHIP_COLS).eq("platform_code", def.code).order("created_at", { ascending: false }).limit(300);
  q = opts.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const ships = (data ?? []) as ShipRow[];
  const lines: LineRow[] = [];
  for (const c of chunks(ships.map((s) => s.id), 200)) {
    const { data: ls } = await admin.from("platform_wh_shipment_lines").select("id, shipment_id, sku_id, qty, received_qty, note, sort").in("shipment_id", c);
    lines.push(...((ls ?? []) as LineRow[]));
  }
  const whs = await whNames(admin);
  return ships.map((s) => toShipment(s, lines.filter((l) => l.shipment_id === s.id), whs));
}

function toShipment(s: ShipRow, ls: LineRow[], whs: Map<string, Wh>): Shipment {
  const w = whs.get(s.from_warehouse_id);
  const received = ls.some((l) => l.received_qty !== null) ? ls.reduce((a, l) => a + (Number(l.received_qty) || 0), 0) : null;
  const { from_warehouse_id: _drop, ...rest } = s; void _drop;
  return { ...rest, from_warehouse: w?.code ?? "?", from_warehouse_name: w?.name ?? null, total_qty: ls.reduce((a, l) => a + (Number(l.qty) || 0), 0), total_received: received, line_count: ls.length };
}

export async function getShipment(admin: Admin, id: string): Promise<Shipment> {
  const { data, error } = await admin.from("platform_wh_shipments").select(SHIP_COLS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new PlatformWhError("ไม่พบใบส่งของ", 404);
  const { data: ls } = await admin.from("platform_wh_shipment_lines").select("id, shipment_id, sku_id, qty, received_qty, note, sort").eq("shipment_id", id).order("sort");
  const lineRows = (ls ?? []) as LineRow[];
  const skus = await loadSkus(admin, lineRows.map((l) => l.sku_id));
  const sh = toShipment(data as ShipRow, lineRows, await whNames(admin));
  sh.lines = lineRows.map((l) => {
    const s = skus.get(l.sku_id);
    return { id: l.id, sku_id: l.sku_id, code: s?.code ?? "?", name: s?.name_th && s.name_th !== s.code ? s.name_th : null, color: s?.color_th ?? null, image_key: (s?.cover_image_r2_key ?? null), qty: Number(l.qty) || 0, received_qty: l.received_qty === null ? null : Number(l.received_qty), note: l.note };
  });
  return sh;
}

function assertCan(sh: Shipment, a: ShipmentAction) {
  if (!canDo(sh.status, !!sh.deleted_at, a)) throw new PlatformWhError("สถานะใบนี้ทำรายการนี้ไม่ได้แล้ว — รีเฟรชหน้าแล้วลองใหม่", 409);
}
/** เปลี่ยนสถานะแบบมีเงื่อนไข (กันกดซ้ำ/กดพร้อมกัน) */
async function claim(admin: Admin, id: string, from: ShipmentStatus, patch: Record<string, unknown>) {
  const { data, error } = await admin.from("platform_wh_shipments").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).eq("status", from).is("deleted_at", null).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new PlatformWhError("สถานะใบนี้เปลี่ยนไปแล้ว — รีเฟรชหน้าแล้วลองใหม่", 409);
}
async function audit(admin: Admin, actor: Actor, action: string, sh: Pick<Shipment, "id" | "doc_no">, meta: Record<string, unknown> = {}) {
  await writeAudit(admin, { action, entityType: ENTITY, entityId: sh.id, actorId: actor.id, actorName: actor.name, metadata: { doc_no: sh.doc_no, ...meta } });
}
const lineAuditRows = (ls: { sku_id: string; code?: string; qty: number }[]) => ls.map((l) => ({ key: l.code ?? l.sku_id, qty: l.qty }));

async function writeLines(admin: Admin, shipmentId: string, lines: { sku_id: string; qty: number; note?: string | null }[]) {
  const del = await admin.from("platform_wh_shipment_lines").delete().eq("shipment_id", shipmentId);
  if (del.error) throw new Error(del.error.message);
  if (!lines.length) return;
  const ins = await admin.from("platform_wh_shipment_lines").insert(lines.map((l, i) => ({ shipment_id: shipmentId, sku_id: l.sku_id, qty: l.qty, note: l.note ?? null, sort: i })));
  if (ins.error) throw new Error(ins.error.message);
}
async function assertSkus(admin: Admin, ids: string[]) {
  const found = await loadSkus(admin, ids);
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length) throw new PlatformWhError(`ไม่พบ SKU ${missing.length} รายการ`);
  return found;
}

export async function createShipment(admin: Admin, body: { platform: string; from_warehouse?: string; lines: unknown; ref_no?: string | null; note?: string | null }, actor: Actor): Promise<Shipment> {
  const def = platformWhOf(body.platform); if (!def) throw new PlatformWhError("ยังไม่เปิดใช้คลังของร้านนี้");
  const from = body.from_warehouse ?? "WH-ONLINE";
  if (!isShipFrom(from)) throw new PlatformWhError("เลือกคลังต้นทางให้ถูก");
  const { lines, error } = cleanShipLines(body.lines); if (error) throw new PlatformWhError(error);
  const skus = await assertSkus(admin, lines.map((l) => l.sku_id));
  const { byCode } = await platformWarehouses(admin, def);
  const fromWh = byCode.get(from); if (!fromWh) throw new PlatformWhError(`ไม่พบคลัง ${from}`);
  const { data: no, error: numErr } = await admin.rpc("erp_next_number", { p_key: "platform_wh_shipment", p_branch: null });
  if (numErr || !no) throw new Error(numErr?.message ?? "ออกเลขเอกสารไม่สำเร็จ");
  const { data, error: insErr } = await admin.from("platform_wh_shipments").insert({
    doc_no: String(no), platform_code: def.code, from_warehouse_id: fromWh.id, status: "draft",
    ref_no: body.ref_no?.trim() || null, note: body.note?.trim() || null, created_by: actor.name,
  }).select("id, doc_no").single();
  if (insErr) throw new Error(insErr.message);
  const sh = data as { id: string; doc_no: string };
  await writeLines(admin, sh.id, lines);
  await audit(admin, actor, "create", sh, { platform: def.code, from, changes: auditLinesDiff([], lineAuditRows(lines.map((l) => ({ ...l, code: skus.get(l.sku_id)?.code }))), { key: "key", qty: "qty", noun: "รายการ" }) });
  return getShipment(admin, sh.id);
}

/** แก้ใบ: ร่าง = แก้คลังต้นทาง/รายการได้ · หลังส่งแล้ว = แก้ได้แค่เลขอ้างอิง/หมายเหตุ */
export async function updateShipment(admin: Admin, id: string, body: { from_warehouse?: string; lines?: unknown; ref_no?: string | null; note?: string | null }, actor: Actor): Promise<Shipment> {
  const sh = await getShipment(admin, id); assertCan(sh, "edit");
  const patch: Record<string, unknown> = {};
  if (body.ref_no !== undefined) patch.ref_no = body.ref_no?.trim() || null;
  if (body.note !== undefined) patch.note = body.note?.trim() || null;
  let lineChanges: ReturnType<typeof auditLinesDiff> = [];
  if (linesEditable(sh.status)) {
    if (body.from_warehouse !== undefined && body.from_warehouse !== sh.from_warehouse) {
      if (!isShipFrom(body.from_warehouse)) throw new PlatformWhError("เลือกคลังต้นทางให้ถูก");
      const w = (await warehousesByCode(admin, [body.from_warehouse])).get(body.from_warehouse);
      if (!w) throw new PlatformWhError(`ไม่พบคลัง ${body.from_warehouse}`);
      patch.from_warehouse_id = w.id;
    }
    if (body.lines !== undefined) {
      const { lines, error } = cleanShipLines(body.lines); if (error) throw new PlatformWhError(error);
      const skus = await assertSkus(admin, lines.map((l) => l.sku_id));
      lineChanges = auditLinesDiff(lineAuditRows(sh.lines ?? []), lineAuditRows(lines.map((l) => ({ ...l, code: skus.get(l.sku_id)?.code }))), { key: "key", qty: "qty", noun: "รายการ" });
      await writeLines(admin, id, lines);
    }
  } else if (body.lines !== undefined || body.from_warehouse !== undefined) {
    throw new PlatformWhError("ส่งของไปแล้ว แก้รายการไม่ได้ — ถ้าส่งผิด ให้ยกเลิกใบแล้วทำใบใหม่");
  }
  const before = { ref_no: sh.ref_no, note: sh.note, from_warehouse: sh.from_warehouse };
  if (Object.keys(patch).length) {
    const { error } = await admin.from("platform_wh_shipments").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error(error.message);
  }
  const after = { ref_no: patch.ref_no ?? sh.ref_no, note: patch.note ?? sh.note, from_warehouse: body.from_warehouse && patch.from_warehouse_id ? body.from_warehouse : sh.from_warehouse };
  await audit(admin, actor, "update", sh, { changes: [...auditDiff(before, after), ...lineChanges] });
  return getShipment(admin, id);
}

type Move = { type: "in" | "out" | "transfer"; sku_id: string; from: string | null; to: string | null; qty: number; ref: string };
async function postAll(admin: Admin, sh: Shipment, moves: Move[], actor: Actor, note: string | null) {
  const errors: string[] = [];
  for (const m of moves) {
    if (m.qty <= 0) continue;
    const err = await postStockMovement(admin, { ...m, refId: sh.id, label: sh.doc_no, note, actor: actor.name });
    if (err) errors.push(err);
  }
  return errors;
}
async function whIds(admin: Admin, sh: Shipment) {
  const def = platformWhOf(sh.platform_code); if (!def) throw new PlatformWhError("ยังไม่เปิดใช้คลังของร้านนี้");
  const { stock, transit, byCode } = await platformWarehouses(admin, def);
  const from = byCode.get(sh.from_warehouse); if (!from) throw new PlatformWhError(`ไม่พบคลัง ${sh.from_warehouse}`);
  return { stock: stock.id, transit: transit.id, from: from.id, def };
}

/** ส่งของออก: คลังต้นทาง → ระหว่างทาง */
export async function shipShipment(admin: Admin, id: string, actor: Actor) {
  const sh = await getShipment(admin, id); assertCan(sh, "ship");
  if (!sh.lines?.length) throw new PlatformWhError("ใบนี้ยังไม่มีรายการ");
  const w = await whIds(admin, sh);
  await claim(admin, id, "draft", { status: "shipped", shipped_at: new Date().toISOString() });
  const errors = await postAll(admin, sh, sh.lines.map((l) => ({ type: "transfer", sku_id: l.sku_id, from: w.from, to: w.transit, qty: l.qty, ref: REF.ship })), actor, `ส่งไปคลัง ${w.def.label}`);
  await audit(admin, actor, "ship", sh, { changes: [{ field: "status", old: "draft", new: "shipped" }], qty: sh.total_qty, errors });
  return { shipment: await getShipment(admin, id), errors };
}

/** แพลตฟอร์มรับแล้ว: ระหว่างทาง → คลังแพลตฟอร์ม (ยอดที่รับ) · ส่วนที่ขาดตัดออกจากระหว่างทาง */
export async function receiveShipment(admin: Admin, id: string, received: Record<string, unknown> | null, actor: Actor) {
  const sh = await getShipment(admin, id); assertCan(sh, "receive");
  const { lines, error } = resolveReceive((sh.lines ?? []).map((l) => ({ id: l.id, qty: l.qty })), received); if (error) throw new PlatformWhError(error);
  const w = await whIds(admin, sh);
  await claim(admin, id, "shipped", { status: "received", received_at: new Date().toISOString() });
  for (const l of lines) {
    const { error: e } = await admin.from("platform_wh_shipment_lines").update({ received_qty: l.received }).eq("id", l.id);
    if (e) throw new Error(e.message);
  }
  const byId = new Map((sh.lines ?? []).map((l) => [l.id, l]));
  const moves: Move[] = [];
  for (const l of lines) {
    const sku = byId.get(l.id)!.sku_id;
    moves.push({ type: "transfer", sku_id: sku, from: w.transit, to: w.stock, qty: l.received, ref: REF.receive });
    moves.push({ type: "out", sku_id: sku, from: w.transit, to: null, qty: l.qty - l.received, ref: REF.short });
  }
  const errors = await postAll(admin, sh, moves, actor, `${w.def.label} รับเข้าคลัง`);
  const short = lines.reduce((a, l) => a + (l.qty - l.received), 0);
  await audit(admin, actor, "receive", sh, { changes: [{ field: "status", old: "shipped", new: "received" }, ...lines.filter((l) => l.received !== l.qty).map((l) => ({ field: `received:${byId.get(l.id)?.code ?? l.id}`, old: l.qty, new: l.received }))], short, errors });
  return { shipment: await getShipment(admin, id), errors, short };
}

/** ย้อนการรับ (กดรับผิด): คลังแพลตฟอร์ม → ระหว่างทาง + คืนส่วนที่ขาดเข้าระหว่างทาง · กลับเป็น "ระหว่างทาง" */
export async function unreceiveShipment(admin: Admin, id: string, actor: Actor) {
  const sh = await getShipment(admin, id); assertCan(sh, "unreceive");
  const w = await whIds(admin, sh);
  await claim(admin, id, "received", { status: "shipped", received_at: null });
  const moves: Move[] = [];
  for (const l of sh.lines ?? []) {
    const got = l.received_qty ?? l.qty;
    moves.push({ type: "transfer", sku_id: l.sku_id, from: w.stock, to: w.transit, qty: got, ref: REF.unreceive });
    moves.push({ type: "in", sku_id: l.sku_id, from: null, to: w.transit, qty: l.qty - got, ref: REF.unreceive });
  }
  const errors = await postAll(admin, sh, moves, actor, "ย้อนการรับเข้าคลัง");
  const { error } = await admin.from("platform_wh_shipment_lines").update({ received_qty: null }).eq("shipment_id", id);
  if (error) throw new Error(error.message);
  await audit(admin, actor, "unreceive", sh, { changes: [{ field: "status", old: "received", new: "shipped" }], errors });
  return { shipment: await getShipment(admin, id), errors };
}

/** ยกเลิก: ร่าง = เปลี่ยนสถานะอย่างเดียว · ส่งแล้ว = โอนระหว่างทางกลับคลังต้นทาง */
export async function cancelShipment(admin: Admin, id: string, reason: string | null, actor: Actor) {
  const sh = await getShipment(admin, id); assertCan(sh, "cancel");
  const errors: string[] = [];
  if (sh.status === "shipped") {
    const w = await whIds(admin, sh);
    await claim(admin, id, "shipped", { status: "cancelled", cancelled_at: new Date().toISOString() });
    errors.push(...await postAll(admin, sh, (sh.lines ?? []).map((l) => ({ type: "transfer" as const, sku_id: l.sku_id, from: w.transit, to: w.from, qty: l.qty, ref: REF.cancel })), actor, `ยกเลิกใบส่งของ${reason ? ` · ${reason}` : ""}`));
  } else {
    await claim(admin, id, "draft", { status: "cancelled", cancelled_at: new Date().toISOString() });
  }
  await audit(admin, actor, "cancel", sh, { changes: [{ field: "status", old: sh.status, new: "cancelled" }], reason, errors });
  return { shipment: await getShipment(admin, id), errors };
}

/** ลบ = ลงถังขยะ (เฉพาะร่าง/ยกเลิก — ไม่มียอดสต็อกค้าง) · กู้คืนได้ */
export async function trashShipment(admin: Admin, id: string, restore: boolean, actor: Actor) {
  const sh = await getShipment(admin, id); assertCan(sh, restore ? "restore" : "delete");
  const now = new Date().toISOString();
  const { error } = await admin.from("platform_wh_shipments").update({ deleted_at: restore ? null : now, updated_at: now }).eq("id", id);
  if (error) throw new Error(error.message);
  await audit(admin, actor, restore ? "restore" : "delete", sh, { changes: [{ field: "deleted_at", old: sh.deleted_at, new: restore ? null : now }] });
  return getShipment(admin, id);
}

// ───────── รอบ 2: ตัดคลังแพลตฟอร์มอัตโนมัติตามออเดอร์ที่แพลตฟอร์มส่งเอง (เจ้าของสั่ง 2026-12-17) ─────────
//   เรียกจากตัวดึงออเดอร์ (app/api/shopee/orders-sync ทุกหน้าที่ดึง) + ตอนเปิด/เปลี่ยนวันเริ่มตัด (กวาดย้อน)
//   คิดแบบ "ยอดที่ควรตัด − ที่ตัดไปแล้ว" ต่อใบต่อ SKU → เรียกซ้ำกี่ครั้งก็ไม่ตัดซ้ำ · ถ้าสองรอบชนกันจนตัดเกิน รอบถัดไปคืนส่วนเกินให้เอง
//   ไม่แตะ platform_orders.stock_deducted (อันนั้น = ตัดคลังออนไลน์จากปุ่มยืนยัน · ใบ Shopee กดยืนยันไม่ได้อยู่แล้ว)
export type PlatformWhAuto = { from: string | null; warehouse_id: string };
export type SaleSyncResult = { enabled: boolean; checked: number; deducted: number; returned: number; unmatched: number; errors: string[] };

async function autoConfig(admin: Admin, def: PlatformWhDef): Promise<PlatformWhAuto | null> {
  const { data } = await admin.from("erp_playground_warehouses").select("id, auto_deduct_from").eq("code", def.stock).maybeSingle();
  const r = data as { id: string; auto_deduct_from: string | null } | null;
  return r ? { from: r.auto_deduct_from, warehouse_id: r.id } : null;
}

type SaleOrderRow = { id: string; order_no: string | null; external_order_id: string | null; platform_status: string | null; ordered_at: string | null; flag: string | null };
const saleOrderSelect = (def: PlatformWhDef) => `id, order_no, external_order_id, platform_status, ordered_at, flag:raw->${def.code}->>fulfillment_flag`;

/** ตัด/คืนคลังแพลตฟอร์มของออเดอร์ที่ระบุ (orderIds) หรือกวาดทุกใบตั้งแต่วันเริ่มตัด (sweep) */
export async function syncPlatformWhSales(admin: Admin, platform: string, opts: { orderIds?: string[]; sweep?: boolean; actor?: Actor }): Promise<SaleSyncResult> {
  const res: SaleSyncResult = { enabled: false, checked: 0, deducted: 0, returned: 0, unmatched: 0, errors: [] };
  const def = platformWhOf(platform); if (!def) return res;
  const cfg = await autoConfig(admin, def);
  if (!cfg?.from) return res;
  res.enabled = true;

  const orders: SaleOrderRow[] = [];
  if (opts.orderIds?.length) {
    for (const c of chunks([...new Set(opts.orderIds)], 200)) {
      const { data, error } = await admin.from("platform_orders").select(saleOrderSelect(def)).in("id", c);
      if (error) { res.errors.push(error.message); return res; }
      orders.push(...((data ?? []) as unknown as SaleOrderRow[]));
    }
  } else if (opts.sweep) {
    for (let off = 0; ; off += 1000) {
      const { data, error } = await admin.from("platform_orders").select(saleOrderSelect(def))
        .in(`raw->${def.code}->>fulfillment_flag`, def.fulfilledFlags).gte("ordered_at", cfg.from).order("ordered_at").range(off, off + 999);
      if (error) { res.errors.push(error.message); return res; }
      orders.push(...((data ?? []) as unknown as SaleOrderRow[]));
      if ((data ?? []).length < 1000) break;
    }
  }
  if (!orders.length) return res;
  const ids = orders.map((o) => o.id);

  // รายการสินค้า (จับคู่ SKU แล้ว) + ที่เคยตัดไว้
  const want = new Map<string, Map<string, number>>(); const unmatched = new Map<string, number>();
  const posted = new Map<string, Map<string, number>>();
  for (const c of chunks(ids, 200)) {
    const [{ data: it, error: e1 }, { data: mv, error: e2 }] = await Promise.all([
      admin.from("platform_order_items").select("order_id, matched_sku_id, qty").in("order_id", c),
      admin.from("erp_playground_stock_movements").select("reference_id, product_id, movement_type, qty").eq("reference_type", REF_PLATFORM_SALE).in("reference_id", c),
    ]);
    if (e1 || e2) { res.errors.push((e1 ?? e2)!.message); return res; }
    for (const r of (it ?? []) as { order_id: string; matched_sku_id: string | null; qty: number | string }[]) {
      const q = Math.max(0, Math.round(Number(r.qty) || 0)); if (!q) continue;
      if (!r.matched_sku_id) { unmatched.set(r.order_id, (unmatched.get(r.order_id) ?? 0) + q); continue; }
      const m = want.get(r.order_id) ?? new Map<string, number>(); m.set(r.matched_sku_id, (m.get(r.matched_sku_id) ?? 0) + q); want.set(r.order_id, m);
    }
    for (const r of (mv ?? []) as { reference_id: string; product_id: string; movement_type: string; qty: number | string }[]) {
      const s = r.movement_type === "out" ? 1 : r.movement_type === "in" ? -1 : 0;
      const m = posted.get(r.reference_id) ?? new Map<string, number>(); m.set(r.product_id, (m.get(r.product_id) ?? 0) + s * (Number(r.qty) || 0)); posted.set(r.reference_id, m);
    }
  }

  const changes: { field: string; old: number; new: number }[] = [];
  const actorName = opts.actor?.name ?? `auto:${def.code}_orders`;
  for (const o of orders) {
    const intent = saleIntent(def, o, cfg.from);
    if (intent === "keep") continue;
    res.checked++;
    if (intent === "deduct" && unmatched.get(o.id)) res.unmatched += unmatched.get(o.id)!;
    const moves = saleMoves(intent, want.get(o.id) ?? new Map(), posted.get(o.id) ?? new Map());
    const no = o.order_no || o.external_order_id || o.id.slice(0, 8);
    for (const m of moves) {
      const err = await postStockMovement(admin, {
        type: m.delta > 0 ? "out" : "in", sku_id: m.sku_id, from: m.delta > 0 ? cfg.warehouse_id : null, to: m.delta > 0 ? null : cfg.warehouse_id, qty: Math.abs(m.delta),
        ref: REF_PLATFORM_SALE, refId: o.id, label: (m.delta > 0 ? `ขาย ${def.label} #${no}` : `คืนคลัง ${def.label} (ยกเลิก) #${no}`).slice(0, 200),
        note: o.platform_status, actor: actorName,
      });
      if (err) { res.errors.push(`${no}: ${err}`); continue; }
      if (m.delta > 0) res.deducted += m.delta; else res.returned += -m.delta;
      const before = posted.get(o.id)?.get(m.sku_id) ?? 0;
      changes.push({ field: `${no}:${m.sku_id}`, old: before, new: before + m.delta });
    }
  }
  if (changes.length || res.errors.length) {
    await writeAudit(admin, {
      action: "update", entityType: "platform_wh_sale", entityId: null, actorId: opts.actor?.id ?? null, actorName,
      metadata: { platform: def.code, sweep: !!opts.sweep, checked: res.checked, deducted: res.deducted, returned: res.returned, unmatched: res.unmatched, errors: res.errors.slice(0, 10), changes: changes.slice(0, 50) },
    });
  }
  return res;
}

/** เปิด/ปิด/เปลี่ยนวันเริ่มตัด → เปิดแล้วกวาดออเดอร์ตั้งแต่วันนั้นทันที */
export async function setPlatformWhAuto(admin: Admin, platform: string, from: string | null, actor: Actor): Promise<{ auto: PlatformWhAuto; result: SaleSyncResult | null }> {
  const def = platformWhOf(platform); if (!def) throw new PlatformWhError("ไม่รู้จักร้านนี้");
  if (from !== null && Number.isNaN(new Date(from).getTime())) throw new PlatformWhError("วันเริ่มตัดไม่ถูกต้อง");
  const iso = from === null ? null : new Date(from).toISOString();
  if (iso && new Date(iso).getTime() > Date.now() + 366 * 86400_000) throw new PlatformWhError("วันเริ่มตัดไกลเกินไป");
  const cfg = await autoConfig(admin, def); if (!cfg) throw new PlatformWhError(`ยังไม่มีคลัง ${def.label} ในระบบ`, 500);
  const { error } = await admin.from("erp_playground_warehouses").update({ auto_deduct_from: iso }).eq("id", cfg.warehouse_id);
  if (error) throw new Error(error.message);
  await writeAudit(admin, { action: "setting_change", entityType: "erp_playground_warehouses", entityId: cfg.warehouse_id, actorId: actor.id, actorName: actor.name,
    metadata: { what: "platform_wh_auto_deduct", platform: def.code, changes: auditDiff({ auto_deduct_from: cfg.from }, { auto_deduct_from: iso }) } });
  const result = iso ? await syncPlatformWhSales(admin, def.code, { sweep: true, actor }) : null;
  return { auto: { from: iso, warehouse_id: cfg.warehouse_id }, result };
}

export type SaleMoveRow = { id: string; created_at: string; type: "out" | "in"; qty: number; code: string; label: string | null; order_id: string };
/** สถานะการตัดอัตโนมัติ + รายการตัด/คืนล่าสุด 200 รายการ + ออเดอร์ที่มีสินค้าจับคู่ SKU ไม่ได้ (ตัดไม่ได้) */
export async function loadPlatformWhAuto(admin: Admin, platform: string): Promise<{ from: string | null; moves: SaleMoveRow[]; unmatched: { order_no: string; sku_code: string | null; qty: number }[] }> {
  const def = platformWhOf(platform); if (!def) throw new PlatformWhError("ไม่รู้จักร้านนี้");
  const cfg = await autoConfig(admin, def);
  if (!cfg) return { from: null, moves: [], unmatched: [] };
  const { data: mv } = await admin.from("erp_playground_stock_movements").select("id, created_at, movement_type, qty, product_sku, reference_label, reference_id")
    .eq("reference_type", REF_PLATFORM_SALE).order("created_at", { ascending: false }).limit(200);
  const moves = ((mv ?? []) as { id: string; created_at: string; movement_type: string; qty: number | string; product_sku: string | null; reference_label: string | null; reference_id: string }[])
    .map((m) => ({ id: m.id, created_at: m.created_at, type: (m.movement_type === "in" ? "in" : "out") as "in" | "out", qty: Number(m.qty) || 0, code: m.product_sku ?? "", label: m.reference_label, order_id: m.reference_id }));
  const unmatched: { order_no: string; sku_code: string | null; qty: number }[] = [];
  if (cfg.from) {
    const { data: os } = await admin.from("platform_orders").select("id, order_no, external_order_id, platform_status")
      .in(`raw->${def.code}->>fulfillment_flag`, def.fulfilledFlags).gte("ordered_at", cfg.from).limit(1000);
    const live = ((os ?? []) as { id: string; order_no: string | null; external_order_id: string | null; platform_status: string | null }[]).filter((o) => !["CANCELLED", "UNPAID"].includes(String(o.platform_status ?? "").toUpperCase()));
    const noOf = new Map(live.map((o) => [o.id, o.order_no || o.external_order_id || o.id.slice(0, 8)]));
    for (const c of chunks([...noOf.keys()], 200)) {
      const { data: it } = await admin.from("platform_order_items").select("order_id, sku_code, qty").in("order_id", c).is("matched_sku_id", null);
      for (const r of (it ?? []) as { order_id: string; sku_code: string | null; qty: number | string }[]) unmatched.push({ order_no: noOf.get(r.order_id)!, sku_code: r.sku_code, qty: Number(r.qty) || 0 });
    }
  }
  return { from: cfg.from, moves, unmatched };
}
