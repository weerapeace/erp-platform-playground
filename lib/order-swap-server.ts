/**
 * 🔁 เปลี่ยนสินค้าในออเดอร์ ฝั่ง server — กติกา lib/order-swap · เอกสาร docs/order-swap.md
 * อ่านจาก คำสั่งพิเศษ + งานซ่อม/คืน (ไม่มีตารางของตัวเอง) · ใบที่เปลี่ยนสินค้ามีน้อย → โหลดเฉพาะใบที่มี ไม่ไล่ทุกออเดอร์
 * อ่านไม่ได้ = โยน (ห้ามเดาว่าไม่มีการเปลี่ยน — จะหยิบ/ตัดสต๊อกผิดตัว)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "@/lib/fetch-all";
import { guessCommandBox, type CommandDetail } from "@/lib/order-ops";
import { SWAP_COMMANDS, afterCostLines, applyBeforeSwaps, caseSwaps, phaseNow, stampSwapDetails, resolveOrderSwaps, swapPhaseOf, type OrderSwap, type SwapItem, type SwapRecord } from "@/lib/order-swap";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))];
async function inParts(ids: string[], run: (part: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let i = 0; i < ids.length; i += 150) { const r = await run(ids.slice(i, i + 150)); if (r.error) throw new Error(`อ่านการเปลี่ยนสินค้าไม่สำเร็จ: ${r.error.message}`); out.push(...((r.data ?? []) as Row[])); }
  return out;
}

export type SwapOrder = { id: string; order_no: string | null; status: string; packed_at: string | null; ordered_at: string | null; source: string | null; wh_flag: string | null; stock_deducted: boolean; brand_id: string | null };
export type OrderSwaps = { order: SwapOrder; items: SwapItem[]; swaps: OrderSwap[] };
const ORDER_SEL = "id, order_no, external_order_id, status, packed_at, ordered_at, source, stock_deducted, brand_id, wh_flag:raw->shopee->>fulfillment_flag";
const toOrder = (o: Row): SwapOrder => ({ id: String(o.id), order_no: str(o.order_no) ?? str(o.external_order_id), status: String(o.status ?? ""), packed_at: str(o.packed_at), ordered_at: str(o.ordered_at), source: str(o.source), wh_flag: str(o.wh_flag), stock_deducted: o.stock_deducted === true, brand_id: str(o.brand_id) });

const INS_SEL = "id, platform_order_id, order_no, sku, piece_no, commands, command_details, is_trial, created_at, created_by_name";
const CASE_SEL = "id, kind, platform_order_id, order_no, sku, qty, resolution, return_type, status, replacement_sku, detail, return_reason, zort_cancelled_at, shipped_back_at, reshipped_at, stock_received_at, is_trial, created_at, created_by_name";

type Raw = { ref: { oid: string | null; no: string | null }; at: string | null; saved: unknown; rec: SwapRecord };
function fromInstruction(r: Row): Raw[] {
  const details = (r.command_details ?? {}) as Record<string, CommandDetail>;
  return ((r.commands as string[] | null) ?? []).filter((c) => guessCommandBox(c) === "swap" && (details[c]?.sku_id || details[c]?.sku_code)).slice(0, 1).map((c) => {
    const d = details[c];
    return {
      ref: { oid: str(r.platform_order_id), no: str(r.order_no) }, at: str(r.created_at), saved: d.phase,
      rec: { source: "instruction", id: String(r.id), phase: "before", to_id: str(d.sku_id), to_code: d.sku_code ?? "", item_id: d.item_id ?? null, hint: str(r.sku), qty: d.qty ?? (r.piece_no != null ? 1 : null),
        reason: d.reason ?? null, by: str(r.created_by_name), at: str(r.created_at), ext_done: d.ext_done === true, shipped_at: null, returned_at: null, trial: r.is_trial === true },
    };
  });
}
function fromCase(r: Row): Raw[] {
  const kind = String(r.kind);
  if (!caseSwaps({ kind, status: String(r.status), resolution: str(r.resolution), return_type: str(r.return_type) }) || !str(r.replacement_sku)?.trim()) return [];
  const repair = kind === "repair";
  return [{
    ref: { oid: str(r.platform_order_id), no: str(r.order_no) }, at: str(r.created_at), saved: "after",
    rec: { source: repair ? "repair" : "return", id: String(r.id), phase: "after", to_id: null, to_code: String(r.replacement_sku).trim(), item_id: null, hint: str(r.sku), qty: Number(r.qty) || 1,
      reason: str(r.detail) ?? str(r.return_reason), by: str(r.created_by_name), at: str(r.created_at), ext_done: repair && !!r.zort_cancelled_at,
      shipped_at: repair ? (r.status === "shipped_back" ? str(r.shipped_back_at) ?? str(r.created_at) : null) : str(r.reshipped_at), returned_at: repair ? null : str(r.stock_received_at), trial: r.is_trial === true },
  }];
}

/** ทุกออเดอร์ที่มีการเปลี่ยนสินค้า · orderIds = เอาเฉพาะใบเหล่านี้ · trial = รวมข้อมูลทดลอง (การ์ดในออเดอร์เท่านั้น) */
export async function loadOrderSwaps(admin: Admin, orderIds?: string[], opts: { trial?: boolean } = {}): Promise<Map<string, OrderSwaps>> {
  const out = new Map<string, OrderSwaps>();
  if (orderIds && !orderIds.length) return out;
  type Page = PromiseLike<{ data: Row[] | null; error: unknown }>;
  const [ins, cases] = await Promise.all([
    fetchAllPages<Row>((a, b) => admin.from("order_instructions").select(INS_SEL).overlaps("commands", [...SWAP_COMMANDS]).is("deleted_at", null).order("id", { ascending: true }).range(a, b) as unknown as Page, { strict: true }),
    fetchAllPages<Row>((a, b) => admin.from("after_sales_cases").select(CASE_SEL).in("kind", ["repair", "return"]).not("replacement_sku", "is", null).is("deleted_at", null).order("id", { ascending: true }).range(a, b) as unknown as Page, { strict: true }),
  ]);
  const raws = [...ins.flatMap(fromInstruction), ...cases.flatMap(fromCase)].filter((r) => opts.trial || !r.rec.trial);
  if (!raws.length) return out;

  // ผูกออเดอร์ด้วย id ก่อน · ใบที่ไม่มี id = หาจากเลขออเดอร์ (ไม่เอาออเดอร์จากเมลถ้ามีตัวจริง)
  const want = orderIds ? new Set(orderIds) : null;
  const nos = uniq(raws.filter((r) => !r.ref.oid).map((r) => r.ref.no));
  const byNo = new Map<string, string>();
  for (const col of ["external_order_id", "order_no"] as const) for (const o of await inParts(nos, (p) => admin.from("platform_orders").select(`id, source, ${col}`).in(col, p))) {
    const k = String(o[col]); if (!byNo.has(k) || o.source !== "email") byNo.set(k, String(o.id));
  }
  const groups = new Map<string, Raw[]>();
  for (const r of raws) {
    const oid = r.ref.oid ?? (r.ref.no ? byNo.get(r.ref.no) : undefined);
    if (oid && (!want || want.has(oid))) (groups.get(oid) ?? groups.set(oid, []).get(oid)!).push(r);
  }
  const ids = [...groups.keys()];
  if (!ids.length) return out;
  const [orders, itemRows] = await Promise.all([
    inParts(ids, (p) => admin.from("platform_orders").select(ORDER_SEL).in("id", p)),
    inParts(ids, (p) => admin.from("platform_order_items").select("id, order_id, sku_code, matched_sku_id, qty").in("order_id", p).order("id", { ascending: true })),
  ]);
  const recs = [...groups.values()].flat().map((g) => g.rec);
  const skuSel = "id, code, is_active";
  const codes = uniq([...recs.filter((r) => !r.to_id).flatMap((r) => [r.to_code, r.to_code.toUpperCase()]), ...itemRows.filter((i) => !i.matched_sku_id).map((i) => str(i.sku_code)?.trim())]);
  const [byIdRows, byCodeRows] = await Promise.all([
    inParts(uniq([...recs.map((r) => r.to_id), ...itemRows.map((i) => str(i.matched_sku_id))]), (p) => admin.from("skus_v2").select(skuSel).in("id", p)),
    inParts(codes, (p) => admin.from("skus_v2").select(skuSel).in("code", p)),
  ]);
  const codeOf = new Map(byIdRows.map((s) => [String(s.id), String(s.code ?? "")]));
  const idOf = new Map<string, string>();
  for (const s of [...byCodeRows].sort((a, b) => Number(a.is_active !== false) - Number(b.is_active !== false))) { idOf.set(String(s.code).toUpperCase(), String(s.id)); codeOf.set(String(s.id), String(s.code)); }

  for (const o of orders) {
    const order = toOrder(o);
    const items: SwapItem[] = itemRows.filter((i) => String(i.order_id) === order.id).map((i) => {
      const shop = str(i.sku_code), sku = str(i.matched_sku_id) ?? (shop ? idOf.get(shop.trim().toUpperCase()) ?? null : null);
      return { id: String(i.id), sku_id: sku, shop_code: shop, sku_code: sku ? codeOf.get(sku) ?? null : null, qty: Number(i.qty) || 0 };
    });
    const records = groups.get(order.id)!.map(({ rec, at, saved }): SwapRecord => {
      const to = rec.to_id && codeOf.has(rec.to_id) ? rec.to_id : idOf.get(rec.to_code.toUpperCase()) ?? null;
      return { ...rec, phase: swapPhaseOf(saved, at, order.packed_at), to_id: to, to_code: (to && codeOf.get(to)) || rec.to_code };
    });
    out.set(order.id, { order, items, swaps: resolveOrderSwaps(items, records) });
  }
  return out;
}

/** แถวรายการออเดอร์ (platform_order_items) → ของที่ส่งจริง · extra = ช่องที่ต้องเปลี่ยนเพิ่มในบรรทัดใหม่ */
export function swapItemRows<T extends { order_id: string; matched_sku_id: string | null; qty: number | string | null }>(rows: T[], swaps: Map<string, OrderSwaps>, extra: (row: T, s: OrderSwap) => Partial<T> = () => ({})): T[] {
  if (!swaps.size) return rows;
  const byOrder = new Map<string, T[]>();
  for (const r of rows) if (swaps.has(String(r.order_id))) (byOrder.get(String(r.order_id)) ?? byOrder.set(String(r.order_id), []).get(String(r.order_id))!).push(r);
  const done = new Set<string>();
  return rows.flatMap((r) => {
    const oid = String(r.order_id), sw = swaps.get(oid);
    if (!sw) return [r];
    if (done.has(oid)) return [];
    done.add(oid);
    return applyBeforeSwaps(byOrder.get(oid)!, sw.swaps, (l) => ({ id: str((l as { id?: unknown }).id), sku_id: l.matched_sku_id, qty: Number(l.qty) || 0 }),
      (l, qty, s) => (s ? { ...l, qty, matched_sku_id: s.to_id, ...extra(l, s) } : { ...l, qty }));
  });
}

export type SwapSku = { id: string; code: string; name: string | null; color: string | null; image_key: string | null };
/** ข้อมูลสั้นของ SKU (รูปของ SKU → ไม่มีใช้รูปรุ่น) สำหรับการ์ด/ใบพิมพ์ */
export async function swapSkuInfo(admin: Admin, skuIds: (string | null | undefined)[]): Promise<Map<string, SwapSku>> {
  const rows = await inParts(uniq(skuIds), (p) => admin.from("skus_v2").select("id, code, name_th, color_th, color, cover_image_r2_key, parent_sku_id").in("id", p));
  const parents = new Map((await inParts(uniq(rows.map((s) => str(s.parent_sku_id))), (p) => admin.from("parent_skus_v2").select("id, name_th, sku_name, cover_image_r2_key").in("id", p))).map((p) => [String(p.id), p]));
  return new Map(rows.map((s) => {
    const p = parents.get(String(s.parent_sku_id ?? ""));
    return [String(s.id), { id: String(s.id), code: String(s.code ?? ""), name: str(s.name_th) ?? str(p?.sku_name) ?? str(p?.name_th), color: str(s.color_th) ?? str(s.color), image_key: str(s.cover_image_r2_key) ?? str(p?.cover_image_r2_key) }];
  }));
}

/** รายการสำหรับใบหยิบ/ใบแพ็ก — บรรทัดที่เปลี่ยนสินค้าขึ้นตัวที่ส่งจริง พร้อมบอกว่าเปลี่ยนจากอะไร */
export async function swapPrintItems<T extends { order_id: string; matched_sku_id: string | null; qty: number; sku_code: string | null; name: string | null; image_key: string | null; color: string | null }>(admin: Admin, items: T[], swaps: Map<string, OrderSwaps>): Promise<T[]> {
  if (!swaps.size) return items;
  const info = await swapSkuInfo(admin, [...swaps.values()].flatMap((o) => o.swaps.map((s) => s.to_id)));
  return swapItemRows(items, swaps, (row, s) => {
    const k = info.get(s.to_id!);
    return { sku_code: s.to_code, name: `${k?.name ?? s.to_code} (เปลี่ยนจาก ${s.from_code ?? row.sku_code ?? "-"})`, image_key: k?.image_key ?? null, color: k?.color ?? null } as Partial<T>;
  });
}

type CostItem = { order_id: string; matched_sku_id: string | null; sku_code: string | null; name: string | null; qty: number | null; price: number | null };
/** รายการสำหรับคิดกำไร: ตัวที่ส่งจริงแทนตัวเดิม · ราคาขายต่อชิ้นคงเดิม */
export const swapProfitItems = <T extends CostItem>(items: T[], swaps: Map<string, OrderSwaps>): T[] =>
  swapItemRows(items, swaps, (row, s) => ({ sku_code: s.to_code, swap_from: s.from_code ?? row.sku_code }) as unknown as Partial<T>);
export type SwapExtraItem = CostItem & { id: string; swap_extra: "sent" | "returned" };
/** ส่วนต่างต้นทุนหลังส่ง: ตัวใหม่ที่ส่งเพิ่ม (+) · ตัวเดิมที่กลับเข้าสต๊อก (จำนวนติดลบ) — ราคาขาย 0 */
export function swapExtraItems(orderIds: string[], swaps: Map<string, OrderSwaps>): SwapExtraItem[] {
  if (!swaps.size) return [];
  const want = new Set(orderIds);
  return [...swaps].filter(([id]) => want.has(id)).flatMap(([order_id, o]) => afterCostLines(o.swaps).map((l, i) => ({
    id: `${order_id}:swap${i}`, order_id, matched_sku_id: l.sku_id, sku_code: null, name: null, qty: l.qty, price: 0, swap_extra: l.qty > 0 ? "sent" as const : "returned" as const,
  })));
}

/** ออเดอร์ของคำสั่ง/ใบงานนี้ (id ก่อน แล้วเลขออเดอร์) */
export async function swapOrderOf(admin: Admin, ref: { platform_order_id?: unknown; order_no?: unknown }): Promise<SwapOrder | null> {
  if (ref.platform_order_id) { const [o] = await inParts([String(ref.platform_order_id)], (p) => admin.from("platform_orders").select(ORDER_SEL).in("id", p)); if (o) return toOrder(o); }
  const no = str(ref.order_no); if (!no) return null;
  for (const col of ["order_no", "external_order_id"]) { const r = await inParts([no], (p) => admin.from("platform_orders").select(ORDER_SEL).in(col, p)); if (r.length) return toOrder(r.find((x) => x.source !== "email") ?? r[0]); }
  return null;
}

const LOCKED = { th: "ของส่งออกไปแล้ว แก้การเปลี่ยนสินค้าก่อนส่งย้อนหลังไม่ได้ — ถ้าจะส่งตัวอื่นให้ลูกค้า เปิดงานซ่อม/เปลี่ยนแทน", en: "Already shipped — the item change made before shipping can't be edited. To send another item, open a repair/exchange job." };
const CUT = { th: "ออเดอร์นี้ตัดสต๊อกไปแล้ว — แก้การเปลี่ยนสินค้าไม่ได้ ให้ยกเลิกการยืนยันออเดอร์ (คืนสต๊อก) ก่อน", en: "Stock for this order was already deducted — undo the order confirmation (returns stock) before changing the item." };
export type SwapError = { th: string; en: string };
/**
 * ด่านกลางตอนบันทึก/ลบคำสั่งพิเศษที่มี "เปลี่ยนสินค้า" (ใช้ทั้งการ์ดในออเดอร์และฟอร์มคำสั่งพิเศษ)
 * ประทับก่อน/หลังส่งใน row.command_details · ของส่งแล้วหรือตัดสต๊อกแล้ว = ไม่ให้แก้การเปลี่ยนก่อนส่ง
 */
export async function guardInstructionSwap(admin: Admin, row: Row, before: Row | null, removing = false): Promise<SwapError | null> {
  const commands = (removing ? [] : (row.commands ?? before?.commands ?? [])) as string[];
  const only = (d: unknown, cs: string[]) => Object.fromEntries(Object.entries((d ?? {}) as Record<string, CommandDetail>).filter(([k]) => cs.includes(k)));
  const next = only(row.command_details ?? before?.command_details, commands), prev = only(before?.command_details, (before?.commands ?? []) as string[]);
  const has = (d: Record<string, CommandDetail>) => SWAP_COMMANDS.some((c) => d[c]?.sku_id);
  if (!has(next) && !has(prev)) return null;
  const order = await swapOrderOf(admin, { platform_order_id: row.platform_order_id ?? before?.platform_order_id, order_no: row.order_no ?? before?.order_no });
  if (!order) return null;   // ใบเก่า/ยังไม่ดึงออเดอร์ — ไม่มีสถานะให้ตรวจ
  const { details, locked } = stampSwapDetails(next, prev, phaseNow(order), swapPhaseOf(undefined, str(before?.created_at), order.packed_at));
  if (locked) return LOCKED;
  if (order.stock_deducted && phaseNow(order) === "before" && JSON.stringify(SWAP_COMMANDS.map((c) => [details[c]?.sku_id, details[c]?.qty, details[c]?.item_id])) !== JSON.stringify(SWAP_COMMANDS.map((c) => [prev[c]?.sku_id, prev[c]?.qty, prev[c]?.item_id]))) return CUT;
  if (!removing && ("command_details" in row || !before)) row.command_details = details;
  return null;
}
