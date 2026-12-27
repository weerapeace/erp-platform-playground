/**
 * 🔁 เปลี่ยนสินค้าในออเดอร์ (การ์ด "สินค้าที่ส่งจริง" ในศูนย์ออเดอร์) — กติกา lib/order-swap · เอกสาร docs/order-swap.md
 * GET    ?order_id=            ของเดิม → ของที่ส่งจริง + สต๊อก + สิ่งที่ต้องแก้ใน ZORT/BigSeller   (platform_orders.view)
 * POST   {order_id,item_id,to_sku_id,qty,reason}  ยังไม่ส่ง = คำสั่งพิเศษ "เปลี่ยนสินค้า" · ส่งแล้ว = งานซ่อม/เปลี่ยน   (order_ops.edit)
 * PATCH  {order_id, sets:[{source,id,to_sku_id,qty?,reason?}]} แก้/แก้ข้อมูลขัดกัน/ย้อนการยกเลิก · {order_id, external:{source,id,done}} ติ๊กแก้โปรแกรมสต๊อกแล้ว
 * DELETE {order_id, records:[{source,id}]}  ยกเลิกการเปลี่ยน (ย้อนได้ด้วย PATCH sets)
 * ไม่แตะรายการที่ร้านส่งมา (platform_order_items) และไม่ลงสมุดสต๊อกเอง (lib/online-stock-ledger-server เป็นคนตัด)
 */
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { cleanCommandDetails, defaultCaseStatus, type CommandDetail } from "@/lib/order-ops";
import { opsTrialMode } from "@/lib/order-ops-legacy-server";
import { findPlatformOrder, whoAmI } from "@/lib/order-ops-server";
import { REF_LEGACY, REF_RETURN, REF_SHIP, REF_SWAP } from "@/lib/online-stock-ledger";
import { loadLedgerSettings } from "@/lib/online-stock-ledger-server";
import { getOnlineAvailable } from "@/lib/online-stock-available-server";
import { loadExternalSync } from "@/lib/online-stock-sync-server";
import { shipsFromPlatformWh } from "@/lib/platform-warehouse";
import { SWAP_CASE_TOPIC, SWAP_COMMAND, SWAP_COMMANDS, externalSteps, phaseNow, type SwapSource } from "@/lib/order-swap";
import { guardInstructionSwap, loadOrderSwaps, swapOrderOf, swapSkuInfo } from "@/lib/order-swap-server";

export const dynamic = "force-dynamic";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Row = Record<string, unknown>;
const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (th: string, en: string, status = 400) => NextResponse.json({ error: th, error_en: en }, { status });
const TABLE: Record<SwapSource, string> = { instruction: "order_instructions", repair: "after_sales_cases", return: "after_sales_cases" };
const isSource = (v: unknown): v is SwapSource => v === "instruction" || v === "repair" || v === "return";
const reasonOf = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 300) : undefined);
const qtyOf = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 999 ? n : null; };

export async function GET(request: Request) {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  const id = new URL(request.url).searchParams.get("order_id") ?? "";
  if (!uuidRe.test(id)) return bad("ไม่พบออเดอร์", "Order not found");
  const admin = supabaseAdmin() as unknown as Admin;
  try {
    const [found, canEdit] = await Promise.all([loadOrderSwaps(admin, [id], { trial: true }), apiCan(request, "order_ops.edit")]);
    const cur = found.get(id);
    const order = cur?.order ?? (await swapOrderOf(admin, { platform_order_id: id }));
    if (!order) return bad("ไม่พบออเดอร์", "Order not found", 404);
    const base = { phase: phaseNow(order), status: order.status, packed: !!order.packed_at, can_edit: canEdit && order.status !== "cancelled" && (order.source ?? "") !== "email", platform_wh: shipsFromPlatformWh(order.wh_flag) };
    if (!cur) return NextResponse.json({ ...base, swaps: [], error: null }, { headers: { "Cache-Control": "no-store" } });

    const refs = [...new Set([id, ...cur.swaps.flatMap((s) => s.records.filter((r) => r.source !== "instruction").map((r) => r.id))])];
    const skuIds = [...new Set(cur.swaps.flatMap((s) => [s.from_id, s.to_id]).filter((x): x is string => !!x))];
    const [info, stock, ledger, ext, mv] = await Promise.all([
      swapSkuInfo(admin, skuIds), getOnlineAvailable(admin, skuIds), loadLedgerSettings(admin), loadExternalSync(admin),
      admin.from("erp_playground_stock_movements").select("product_id, product_sku, movement_type, qty, reference_type, movement_date, created_at").in("reference_type", [REF_SHIP, REF_SWAP, REF_RETURN, REF_LEGACY, "platform_order_cancel"]).in("reference_id", refs).order("created_at", { ascending: true }).limit(200),
    ]);
    if (mv.error) throw new Error(mv.error.message);
    const tool = order.brand_id ? ext[order.brand_id] : undefined;
    const side = (sid: string | null, code: string | null) => { const k = sid ? info.get(sid) : undefined, st = sid ? stock.get(sid) : undefined; return { id: sid, code: k?.code ?? code, name: k?.name ?? null, color: k?.color ?? null, image_key: k?.image_key ?? null, on_hand: st?.on_hand ?? null, pending: st?.pending ?? 0 }; };
    return NextResponse.json({
      ...base, ledger_on: ledger.enabled, tool: tool && tool.tool !== "none" && !tool.off_at ? tool.tool : null,
      swaps: cur.swaps.map((s) => ({ ...s, from: side(s.from_id, s.from_code), to: side(s.to_id, s.to_code), steps: externalSteps(s) })),
      moves: ((mv.data ?? []) as Row[]).map((m) => ({ sku: m.product_sku, delta: (m.movement_type === "in" ? 1 : -1) * (Number(m.qty) || 0), kind: m.reference_type, at: m.created_at })),
      error: null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[order-ops/swap]", e);
    return bad("โหลดข้อมูลเปลี่ยนสินค้าไม่สำเร็จ ลองใหม่", "Couldn't load the item change. Try again.", 503);
  }
}

type Me = { id: string | null; name: string | null };
async function skuCode(admin: Admin, id: unknown): Promise<{ id: string; code: string } | null> {
  if (typeof id !== "string" || !uuidRe.test(id)) return null;
  const { data } = await admin.from("skus_v2").select("id, code").eq("id", id).maybeSingle();
  return (data as { id: string; code: string } | null) ?? null;
}
/** แก้ 1 แถว + ประวัติ · มีคนแก้ระหว่างนั้น = ไม่เขียนทับ */
async function save(admin: Admin, source: SwapSource, before: Row, patch: Row, me: Me, what: string): Promise<boolean> {
  let q = admin.from(TABLE[source]).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", String(before.id));
  q = before.updated_at ? q.eq("updated_at", String(before.updated_at)) : q.is("updated_at", null);
  const { data, error } = await q.select("id");
  if (error || !data?.length) return false;
  await writeAudit(admin as never, { action: "update", entityType: TABLE[source], entityId: String(before.id), actorId: me.id, actorName: me.name, metadata: { code: before.order_no ?? null, name: before.customer_name ?? null, what, ...auditChangeMeta(before, patch) } });
  return true;
}
const CLASH = () => bad("มีคนแก้รายการนี้อยู่ — โหลดใหม่แล้วลองอีกครั้ง", "Someone else just changed this. Reload and try again.", 409);

/** แถวของออเดอร์นี้จริงไหม (กันแก้ใบของออเดอร์อื่นผ่านทางนี้) */
async function rowOf(admin: Admin, order: { id: string; order_no: string | null }, source: unknown, id: unknown): Promise<{ source: SwapSource; row: Row } | null> {
  if (!isSource(source) || typeof id !== "string" || !uuidRe.test(id)) return null;
  const { data } = await admin.from(TABLE[source]).select("*").eq("id", id).maybeSingle();
  const row = data as Row | null;
  if (!row || (source !== "instruction" && row.kind !== source)) return null;
  return (row.platform_order_id ? row.platform_order_id === order.id : !!order.order_no && row.order_no === order.order_no) ? { source, row } : null;
}
const swapKey = (r: Row) => ((r.commands as string[] | null) ?? []).find((c) => (SWAP_COMMANDS as readonly string[]).includes(c)) ?? SWAP_COMMAND;

async function begin(request: Request) {
  const denied = await guardApi(request, "order_ops.edit"); if (denied) return { res: denied };
  const body = (await request.json().catch(() => ({}))) as Row;
  const admin = supabaseAdmin() as unknown as Admin;
  const order = typeof body.order_id === "string" && uuidRe.test(body.order_id) ? await swapOrderOf(admin, { platform_order_id: body.order_id }) : null;
  if (!order) return { res: bad("ไม่พบออเดอร์", "Order not found", 404) };
  if (order.status === "cancelled") return { res: bad("ออเดอร์ยกเลิกแล้ว", "This order is cancelled") };
  return { body, admin, order, me: await whoAmI(request, admin as never) };
}

export async function POST(request: Request) {
  const s = await begin(request); if (s.res) return s.res;
  const { body, admin, order, me } = s;
  const phase = phaseNow(order);
  const { data: it } = await admin.from("platform_order_items").select("id, sku_code, matched_sku_id, qty").eq("order_id", order.id).eq("id", String(body.item_id ?? "").match(uuidRe)?.[0] ?? "00000000-0000-0000-0000-000000000000").maybeSingle();
  const item = it as { id: string; sku_code: string | null; matched_sku_id: string | null; qty: number | string | null } | null;
  if (!item) return bad("เลือกสินค้าที่จะเปลี่ยนก่อน", "Pick the item to change first");
  const to = await skuCode(admin, body.to_sku_id);
  if (!to) return bad("เลือกสินค้าตัวใหม่ก่อน", "Pick the new item first");
  const qty = qtyOf(body.qty) ?? 1, max = Math.max(1, Number(item.qty) || 1);
  if (qty > max) return bad(`เปลี่ยนได้ไม่เกิน ${max} ชิ้น`, `You can change at most ${max}`);
  if (phase === "before" && to.id === item.matched_sku_id) return bad("ตัวใหม่เป็นตัวเดียวกับที่ลูกค้าสั่งอยู่แล้ว", "That is already the ordered item");
  if (phase === "before" && shipsFromPlatformWh(order.wh_flag)) return bad("ออเดอร์นี้ส่งจากคลัง Shopee เปลี่ยนสินค้าก่อนส่งไม่ได้", "Shopee's warehouse ships this order, so the item can't be changed before shipping");
  const reason = reasonOf(body.reason) || null;
  const had = (await loadOrderSwaps(admin, [order.id], { trial: true })).get(order.id)?.swaps.find((x) => x.phase === phase && (x.item_id === item.id || !x.item_id) && !x.shipped_at && !(phase === "after" && x.records.every((r) => r.source === "instruction")));
  if (had) return bad("สินค้านี้มีการเปลี่ยนอยู่แล้ว — กด \"แก้สินค้า\" แทน", "This item already has a change. Use Edit instead.", 409);
  const hit = order.order_no ? await findPlatformOrder(admin as never, order.order_no) : null;
  const common = { order_no: order.order_no, platform_order_id: order.id, platform: hit?.platform ?? null, customer_name: hit?.customer_name ?? null, sku: item.sku_code, is_trial: await opsTrialMode(admin as never), created_by: me.id, created_by_name: me.name };

  let source: SwapSource, patch: Row, existing: Row | null = null;
  if (phase === "before") {
    source = "instruction";
    // มีคำสั่งพิเศษของสินค้านี้อยู่แล้ว (ห่อ/การ์ด) → เพิ่มในใบเดิม ไม่เปิดใบซ้ำ
    let q = admin.from(TABLE.instruction).select("*").eq("platform_order_id", order.id).is("deleted_at", null).or("piece_no.is.null,piece_no.eq.1").limit(1);
    q = item.sku_code ? q.eq("sku", item.sku_code) : q.is("sku", null);
    existing = (((await q).data ?? [])[0] as Row | undefined) ?? null;
    const commands = [...new Set([...((existing?.commands as string[] | null) ?? []), SWAP_COMMAND])];
    const d: CommandDetail = { sku_id: to.id, sku_code: to.code, item_id: item.id, qty, ...(reason ? { reason } : {}) };
    patch = { commands, command_details: cleanCommandDetails({ ...((existing?.command_details ?? {}) as Row), [SWAP_COMMAND]: d }, commands), status: "todo", done_at: null, done_by_name: null };
    const e = await guardInstructionSwap(admin, Object.assign(patch, existing ? {} : { platform_order_id: order.id }), existing);
    if (e) return bad(e.th, e.en, 409);
  } else {
    source = "repair";
    const { data } = await admin.from(TABLE.repair).select("*").eq("kind", "repair").eq("platform_order_id", order.id).is("deleted_at", null).not("status", "in", "(shipped_back,cancelled)").eq("sku", item.sku_code ?? "").limit(10);
    existing = ((data ?? []) as Row[]).find((r) => r.resolution !== "ซ่อม") ?? null;   // งานที่ตั้งเป็น "ซ่อม" = คนละเรื่อง ไม่ไปเปลี่ยนวิธีแก้ของเขา
    patch = { replacement_sku: to.code, qty, resolution: existing?.resolution || SWAP_CASE_TOPIC, ...(reason && !existing?.detail ? { detail: reason } : {}), ...(existing ? {} : { kind: "repair", topic: SWAP_CASE_TOPIC, status: defaultCaseStatus("repair") }) };
  }
  if (existing) {
    if (!(await save(admin, source, existing, patch, me, "เปลี่ยนสินค้าในออเดอร์"))) return CLASH();
    return NextResponse.json({ ok: true, record: { source, id: existing.id } });
  }
  const { data, error } = await admin.from(TABLE[source]).insert({ ...common, ...patch }).select("id").single();
  if (error) { console.error("[order-ops/swap] create", error); return bad("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save. Try again.", 500); }
  await writeAudit(admin as never, { action: "create", entityType: TABLE[source], entityId: String(data.id), actorId: me.id, actorName: me.name, metadata: { code: order.order_no, what: "เปลี่ยนสินค้าในออเดอร์", from: item.sku_code, to: to.code, qty } });
  return NextResponse.json({ ok: true, record: { source, id: data.id } });
}

export async function PATCH(request: Request) {
  const s = await begin(request); if (s.res) return s.res;
  const { body, admin, order, me } = s;
  if (body.external && typeof body.external === "object") {
    const x = body.external as Row, hit = await rowOf(admin, order, x.source, x.id);
    if (!hit || hit.row.deleted_at) return bad("ไม่พบรายการ", "Not found", 404);
    const done = x.done === true;
    const key = swapKey(hit.row), details = (hit.row.command_details ?? {}) as Record<string, CommandDetail>;
    const patch: Row = hit.source === "instruction" ? { command_details: { ...details, [key]: { ...details[key], ext_done: done || undefined } } } : { zort_cancelled_at: done ? new Date().toISOString() : null };
    return (await save(admin, hit.source, hit.row, patch, me, done ? "แก้ในโปรแกรมสต๊อกแล้ว" : "ยกเลิกติ๊กแก้ในโปรแกรมสต๊อก")) ? NextResponse.json({ ok: true }) : CLASH();
  }
  const sets = (Array.isArray(body.sets) ? body.sets : []).slice(0, 10) as Row[];
  if (!sets.length) return bad("ไม่มีอะไรเปลี่ยน", "Nothing to change");
  // ตรวจครบทุกใบก่อน แล้วค่อยเขียน (กันแก้ได้ครึ่งเดียว)
  const jobs: { source: SwapSource; row: Row; patch: Row }[] = [];
  for (const x of sets) {
    const hit = await rowOf(admin, order, x.source, x.id), to = await skuCode(admin, x.to_sku_id);
    if (!hit) return bad("ไม่พบรายการ", "Not found", 404);
    if (!to) return bad("เลือกสินค้าตัวใหม่ก่อน", "Pick the new item first");
    const qty = x.qty == null ? null : qtyOf(x.qty), reason = reasonOf(x.reason);
    if (x.qty != null && !qty) return bad("จำนวนไม่ถูกต้อง", "Invalid quantity");
    const patch: Row = hit.row.deleted_at ? { deleted_at: null } : {};
    if (hit.source === "instruction") {
      const key = swapKey(hit.row), commands = [...new Set([...((hit.row.commands as string[] | null) ?? []), key])], old = ((hit.row.command_details ?? {}) as Record<string, CommandDetail>);
      const d: CommandDetail = { ...old[key], sku_id: to.id, sku_code: to.code, ...(typeof x.item_id === "string" ? { item_id: x.item_id } : {}), ...(qty ? { qty } : {}), ...(reason !== undefined ? { reason } : {}) };
      Object.assign(patch, { commands, command_details: cleanCommandDetails({ ...old, [key]: d }, commands) });
      if (order.status !== "shipped") Object.assign(patch, { status: "todo", done_at: null, done_by_name: null });
      const e = await guardInstructionSwap(admin, patch, hit.row);
      if (e) return bad(e.th, e.en, 409);
    } else {
      patch.replacement_sku = to.code;
      if (hit.row.replacement_sku !== to.code) patch.zort_cancelled_at = null;   // ตัวใหม่คนละตัว = ต้องไปแก้โปรแกรมสต๊อกอีกรอบ
      if (hit.source === "repair") { if (qty) patch.qty = qty; if (reason !== undefined) patch.detail = reason || null; }
    }
    jobs.push({ ...hit, patch });
  }
  for (const j of jobs) if (!(await save(admin, j.source, j.row, j.patch, me, "แก้สินค้าที่ส่งจริง"))) return CLASH();
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const s = await begin(request); if (s.res) return s.res;
  const { body, admin, order, me } = s;
  const canDelete = await apiCan(request, "order_ops.delete");
  const jobs: { source: SwapSource; row: Row; patch: Row }[] = [];
  for (const x of (Array.isArray(body.records) ? body.records : []).slice(0, 10) as Row[]) {
    const hit = await rowOf(admin, order, x.source, x.id);
    if (!hit || hit.row.deleted_at) return bad("ไม่พบรายการ", "Not found", 404);
    const r = hit.row, now = new Date().toISOString();
    if (hit.source === "instruction") {
      const e = await guardInstructionSwap(admin, {}, r, true);
      if (e) return bad(e.th, e.en, 409);
      const key = swapKey(r), commands = ((r.commands as string[] | null) ?? []).filter((c) => c !== key), { [key]: _gone, ...command_details } = (r.command_details ?? {}) as Record<string, CommandDetail>;
      void _gone;
      const empty = !commands.length && !r.engrave && !r.note && canDelete;
      jobs.push({ ...hit, patch: { commands, command_details, ...(empty ? { deleted_at: now } : {}) } });
    } else {
      if (r.status === "shipped_back" || r.reshipped_at) return bad("ส่งสินค้าตัวใหม่ออกไปแล้ว ยกเลิกไม่ได้ — ถ้าส่งผิดตัว ให้กด \"แก้สินค้า\"", "The new item was already sent, so this can't be cancelled. If the wrong item was recorded, use Edit.", 409);
      const fresh = hit.source === "repair" && r.topic === SWAP_CASE_TOPIC && r.resolution === SWAP_CASE_TOPIC && r.status === defaultCaseStatus("repair") && canDelete;
      jobs.push({ ...hit, patch: { replacement_sku: null, ...(fresh ? { deleted_at: now } : {}) } });
    }
  }
  if (!jobs.length) return bad("ไม่มีอะไรเปลี่ยน", "Nothing to change");
  for (const j of jobs) if (!(await save(admin, j.source, j.row, j.patch, me, "ยกเลิกการเปลี่ยนสินค้า"))) return CLASH();
  return NextResponse.json({ ok: true });
}
