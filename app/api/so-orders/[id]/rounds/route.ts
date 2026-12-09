/**
 * 🚚 รอบส่ง + โหมดเก็บเงิน ของใบสั่งขาย — /api/so-orders/<id>/rounds (สเปกข้อ 4-5 · เจ้าของเลือก 2026-12-09 รอบ 3)
 *   GET  → { rounds (ยังไม่ลบ), deleted (ลบแล้ว กู้ได้), collect_mode, payment_status, locks } · ?round=<rid>&print=1 → ข้อมูลพิมพ์ใบส่งของรอบนั้น
 *   POST { action, ... }
 *     save_round      { round: { id?, due_date, note, lines: [{ so_line_id, qty }] } }   (so.create) — กันใส่เกิน · รอบส่งแล้ว/พิมพ์แล้วล็อก แก้ไม่ได้
 *     add_rounds      { rounds: [{ due_date, lines }] }   ข้อเสนอ 3 แบ่งเท่า ๆ / ใส่ที่เหลือ (so.create)
 *     delete_round / restore_round { round_id }   ลบ = เก็บไว้ก่อน (is_active false) · รอบส่งแล้วลบไม่ได้ (so.create)
 *     set_status      { round_id, status: "waiting"|"ready"|null }   null = กลับไปคิดเอง (so.create)
 *     ship_round      { round_id, create_invoice }   ข้อเสนอ 1 เปิดใบขายเฉพาะของในรอบ (ตัวเปิดใบขายเดิม ship-lines) (so.ship)
 *     reopen_round    { round_id }   ย้อน "ส่งแล้ว" (ใบขายที่ออกแล้วไม่ถูกยกเลิกให้ — ยกเลิกเองที่หน้าใบขาย) (so.ship)
 *     set_payment     { round_id?, payment_status }   ไม่มี round_id = ทั้งใบ (so.ship)
 *     set_collect_mode { mode: "whole"|"per_round" } (so.create)
 *   ทุกครั้ง: ลงประวัติ (changes) · จัดเลขรอบใหม่ · ซิงก์กำหนดส่งใบ = รอบค้างที่ใกล้สุด (ข้อเสนอ 4)
 *   กติกา lib/so-delivery-rounds.ts · ตาราง so_delivery_rounds / so_delivery_round_lines
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { auditDiff, writeAudit } from "@/lib/audit";
import { companyHeader, customerHeader } from "@/lib/doc-parties";
import { docLockError, docLockStatesOf } from "@/lib/doc-print-lock-server";
import { soOrderActionError } from "@/lib/so-order-status";
import {
  COLLECT_MODES, PAY_STATUS, ROUND_STATUS, isCollectMode, isPayStatus, orderShipState, roundLinesError, type Round, type RoundLine,
} from "@/lib/so-delivery-rounds";
import { loadOrderLines, loadRounds, renumberRounds, syncOrderDueFromRounds } from "@/lib/so-delivery-rounds-server";
import { actorOf, createInvoice, linkBillToSoLines, loadLineShipState } from "../../ship-lines";

export const dynamic = "force-dynamic";
type Row = Record<string, unknown>;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "so.view"); if (denied) return denied;
  const { id } = await params;
  const admin = supabaseAdmin();
  const { data: order } = await admin.from("so_orders").select("*").eq("id", id).maybeSingle();
  if (!order) return bad("ไม่พบใบสั่งขาย", 404);
  const o = order as Row;
  const all = await loadRounds(admin, id, { includeDeleted: true });
  const url = new URL(request.url);

  // พิมพ์ใบส่งของของรอบ (หน้า /print/so-round/<rid>) — รูปแบบเดียวกับใบขาย (แม่แบบ "ใบส่งสินค้า")
  const rid = url.searchParams.get("round");
  if (rid && url.searchParams.get("print") === "1") {
    const r = all.find((x) => x.id === rid && x.is_active);
    if (!r) return bad("ไม่พบรอบส่งนี้ (อาจถูกลบแล้ว)", 404);
    const lines = await loadOrderLines(admin, id);
    const { data: full } = await admin.from("so_order_lines").select("id, unit, note").eq("order_id", id);
    const extra = new Map(((full ?? []) as Row[]).map((l) => [String(l.id), l]));
    const byId = new Map(lines.map((l) => [l.id, l]));
    const [co, cu] = await Promise.all([
      companyHeader(admin, (o.company_id as string) ?? null),
      customerHeader(admin, (o.customer_id as string) ?? null, { customer_name: (o.customer_name as string) ?? "", customer_code: (o.customer_code as string) ?? "" }),
    ]);
    const outLines = r.lines.map((rl) => {
      const l = byId.get(rl.so_line_id);
      const gross = rl.qty * (l?.unit_price ?? 0);
      const v = Number(l?.discount_value) || 0;
      const disc = l?.discount_type === "percent" ? gross * v / 100 : (l && l.qty ? v * rl.qty / l.qty : 0);
      const net = Math.round((gross - disc) * 100) / 100;
      return { sku: l?.sku ?? null, product_name: l?.product_name ?? "-", qty: rl.qty, unit: (extra.get(rl.so_line_id)?.unit as string) ?? "ชิ้น",
        unit_price: l?.unit_price ?? 0, discount_amount: disc, net_amount: net, line_total: net, vat_amount: 0, note: (extra.get(rl.so_line_id)?.note as string) ?? null };
    });
    const subtotal = outLines.reduce((s, l) => s + l.net_amount, 0);
    const vatRate = Number(o.vat_rate) || 0;
    const vat = o.vat_included ? subtotal - subtotal / (1 + vatRate / 100) : subtotal * vatRate / 100;
    const grand = o.vat_included ? subtotal : subtotal + vat;
    return NextResponse.json({ data: {
      round: { id: r.id, round_no: r.round_no, due_date: r.due_date, note: r.note, shipped: r.shipped, shipped_at: r.shipped_at, count: all.filter((x) => x.is_active).length },
      so: {
        id: r.id, so_number: `${o.order_no ?? ""}-R${r.round_no}`, status: r.shipped ? "shipped" : "confirmed",
        customer_name: cu.customer_name, customer_code: cu.customer_code, customer_address: cu.customer_address, customer_phone: cu.customer_phone, customer_tax_id: cu.customer_tax_id,
        ...(co ?? {}), sale_person_name: o.sale_person_name ?? null, order_date: r.shipped_at ?? r.due_date ?? o.order_date, expected_ship_date: r.due_date,
        customer_po_no: o.customer_po_no ?? o.order_no ?? null, payment_terms: null,
        note: [`ใบสั่งขาย ${o.order_no ?? ""} · รอบส่งที่ ${r.round_no}`, r.note].filter(Boolean).join(" · "),
        vat_rate: vatRate, vat_included: !!o.vat_included, subtotal, taxable: subtotal, total_vat: Math.round(vat * 100) / 100, total_wht: 0,
        grand_total: Math.round(grand * 100) / 100, amount_due: Math.round(grand * 100) / 100, tax_invoice_no: null, lines: outLines,
      },
    }, error: null });
  }

  const active = all.filter((r) => r.is_active);
  const locks = await docLockStatesOf(admin, "so_round", active.map((r) => r.id)).catch(() => new Map());
  return NextResponse.json({
    rounds: active, deleted: all.filter((r) => !r.is_active && !r.shipped).map((r) => ({ id: r.id, round_no: r.round_no, due_date: r.due_date, qty: r.lines.reduce((s, l) => s + l.qty, 0) })),
    collect_mode: o.collect_mode ?? "whole", payment_status: o.payment_status ?? "unbilled",
    locks: Object.fromEntries([...locks.entries()]), error: null,
  });
}

type Body = {
  action?: string; round_id?: string; status?: "waiting" | "ready" | null; payment_status?: string; mode?: string; create_invoice?: boolean;
  round?: { id?: string | null; due_date?: string | null; note?: string | null; lines?: RoundLine[] };
  rounds?: { due_date?: string | null; note?: string | null; lines?: RoundLine[] }[];
};

const cleanLines = (ls: RoundLine[] | undefined) => (ls ?? []).map((l) => ({ so_line_id: String(l.so_line_id ?? ""), qty: Math.round((Number(l.qty) || 0) * 100) / 100 })).filter((l) => l.so_line_id && l.qty > 0);
const dateOrNull = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let b: Body;
  try { b = await request.json(); } catch { return bad("invalid JSON"); }
  const action = String(b.action ?? "");
  const perm = ["ship_round", "reopen_round", "set_payment"].includes(action) ? "so.ship" : "so.create";
  const denied = await guardApi(request, perm); if (denied) return denied;

  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const who = { actorId: actor?.id ?? null, actorName: actor?.name ?? actor?.email ?? null };
  const { data: ord } = await admin.from("so_orders").select("*").eq("id", id).maybeSingle();
  if (!ord) return bad("ไม่พบใบสั่งขาย", 404);
  const order = ord as Row;
  if (order.status === "cancelled") return bad("ใบที่ยกเลิกแล้ว จัดรอบส่งไม่ได้");
  if (order.merged_into_id) return bad("ใบนี้ถูกรวมเข้าใบอื่นแล้ว — จัดรอบที่ใบปลายทาง");
  const lines = await loadOrderLines(admin, id);
  const rounds = await loadRounds(admin, id);
  const findRound = (rid: unknown) => rounds.find((r) => r.id === String(rid ?? ""));
  const audit = (act: string, roundId: string | null, metadata: Row) =>
    writeAudit(admin, { action: act, entityType: "so_order", entityId: id, ...who, metadata: { order_no: order.order_no, ...(roundId ? { round_id: roundId } : {}), ...metadata } });
  const after = async () => {
    await renumberRounds(admin, id);
    const due = await syncOrderDueFromRounds(admin, id);
    if (due) await audit("so_order.due_from_rounds", null, { changes: auditDiff({ due_date: due.from }, { due_date: due.to }) });
  };
  const sumQty = (ls: RoundLine[]) => ls.reduce((s, l) => s + l.qty, 0);

  // ── บันทึกรอบ (เพิ่ม/แก้) ──
  if (action === "save_round") {
    const rIn = b.round ?? {};
    const next = cleanLines(rIn.lines);
    const cur = rIn.id ? findRound(rIn.id) : null;
    if (rIn.id && !cur) return bad("ไม่พบรอบนี้ — ปิดแล้วเปิดใบใหม่");
    if (cur?.shipped) return bad("รอบนี้ส่งแล้ว แก้ไม่ได้ — กด \"เปิดรอบกลับ\" ก่อน");
    if (cur) { const locked = await docLockError(admin, "so_round", cur.id); if (locked) return NextResponse.json({ error: locked, locked: true }, { status: 423 }); }
    const err = roundLinesError(lines, rounds, cur?.id ?? null, next);
    if (err) return bad(err);
    const row = { due_date: dateOrNull(rIn.due_date), note: (rIn.note ?? "").trim() || null, updated_at: new Date().toISOString() };
    let rid = cur?.id ?? null;
    if (cur) {
      const { error } = await admin.from("so_delivery_rounds").update(row).eq("id", cur.id);
      if (error) return bad(error.message);
      await admin.from("so_delivery_round_lines").delete().eq("round_id", cur.id);
    } else {
      const { data: ins, error } = await admin.from("so_delivery_rounds").insert({ ...row, order_id: id, round_no: rounds.length + 1, created_by: actor?.id ?? null }).select("id").single();
      if (error || !ins) return bad(error?.message ?? "เพิ่มรอบไม่สำเร็จ");
      rid = String((ins as Row).id);
    }
    const { error: le } = await admin.from("so_delivery_round_lines").insert(next.map((l) => ({ round_id: rid, ...l })));
    if (le) return bad(le.message);
    await audit(cur ? "so_order.round_update" : "so_order.round_add", rid, {
      changes: auditDiff(cur ? { due_date: cur.due_date, note: cur.note, qty: sumQty(cur.lines) } : null, { due_date: row.due_date, note: row.note, qty: sumQty(next) }),
    });
    await after();
    return NextResponse.json({ ok: true, id: rid, error: null });
  }

  // ── เพิ่มหลายรอบ (แบ่งเท่า ๆ / ใส่ที่เหลือ) ──
  if (action === "add_rounds") {
    const list = (b.rounds ?? []).map((r) => ({ due_date: dateOrNull(r.due_date), note: (r.note ?? "").trim() || null, lines: cleanLines(r.lines) })).filter((r) => r.lines.length);
    if (!list.length) return bad("ไม่มีของเหลือให้ลงรอบ");
    // ตรวจรวมทั้งชุดไม่เกิน: จำลองเพิ่มทีละรอบ
    const sim: Round[] = [...rounds];
    for (const [i, r] of list.entries()) {
      const err = roundLinesError(lines, sim, null, r.lines);
      if (err) return bad(`รอบใหม่ที่ ${i + 1}: ${err}`);
      sim.push({ id: `new${i}`, round_no: 0, due_date: r.due_date, note: null, shipped: false, shipped_at: null, invoice_so_id: null, status_override: null, payment_status: "unbilled", lines: r.lines });
    }
    const made: string[] = [];
    for (const [i, r] of list.entries()) {
      const { data: ins, error } = await admin.from("so_delivery_rounds").insert({ order_id: id, round_no: rounds.length + i + 1, due_date: r.due_date, note: r.note, created_by: actor?.id ?? null }).select("id").single();
      if (error || !ins) return bad(error?.message ?? "เพิ่มรอบไม่สำเร็จ");
      const rid = String((ins as Row).id); made.push(rid);
      await admin.from("so_delivery_round_lines").insert(r.lines.map((l) => ({ round_id: rid, ...l })));
    }
    await audit("so_order.round_add", null, { rounds_added: made.length, changes: [{ field: "rounds", label: "รอบส่ง", old: rounds.length, new: rounds.length + made.length }] });
    await after();
    return NextResponse.json({ ok: true, ids: made, error: null });
  }

  // ── ลบ / กู้รอบ ──
  if (action === "delete_round" || action === "restore_round") {
    const all = await loadRounds(admin, id, { includeDeleted: true });
    const r = all.find((x) => x.id === String(b.round_id ?? ""));
    if (!r) return bad("ไม่พบรอบนี้");
    if (r.shipped) return bad("รอบที่ส่งแล้วลบไม่ได้ — กด \"เปิดรอบกลับ\" ก่อน");
    if (action === "delete_round") {
      const locked = await docLockError(admin, "so_round", r.id); if (locked) return NextResponse.json({ error: locked, locked: true }, { status: 423 });
    } else {
      const err = roundLinesError(lines, rounds, r.id, r.lines);   // ระหว่างนี้รอบอื่นอาจใส่ของไปแล้ว
      if (err) return bad(`กู้รอบไม่ได้: ${err}`);
    }
    const on = action === "restore_round";
    await admin.from("so_delivery_rounds").update({ is_active: on, updated_at: new Date().toISOString() }).eq("id", r.id);
    await audit(on ? "so_order.round_restore" : "so_order.round_delete", r.id, { round_no: r.round_no, changes: auditDiff({ is_active: !on }, { is_active: on }) });
    await after();
    return NextResponse.json({ ok: true, error: null });
  }

  // ── เปลี่ยนสถานะรอผลิต/พร้อมส่ง เอง ──
  if (action === "set_status") {
    const r = findRound(b.round_id); if (!r) return bad("ไม่พบรอบนี้");
    if (r.shipped) return bad("รอบนี้ส่งแล้ว — กด \"เปิดรอบกลับ\" ก่อน");
    const v = b.status === "waiting" || b.status === "ready" ? b.status : null;
    await admin.from("so_delivery_rounds").update({ status_override: v, updated_at: new Date().toISOString() }).eq("id", r.id);
    await audit("so_order.round_status", r.id, { round_no: r.round_no, changes: [{ field: "status_override", label: "สถานะรอบ", old: r.status_override ? ROUND_STATUS[r.status_override].label : "อัตโนมัติ", new: v ? ROUND_STATUS[v].label : "อัตโนมัติ" }] });
    return NextResponse.json({ ok: true, error: null });
  }

  // ── ส่งรอบนี้ (ข้อเสนอ 1) ──
  if (action === "ship_round") {
    const r = findRound(b.round_id); if (!r) return bad("ไม่พบรอบนี้");
    if (r.shipped) return bad("รอบนี้ส่งแล้ว");
    const stErr = soOrderActionError(order.status as string, "ship"); if (stErr) return bad(stErr);
    let invoiceId: string | null = null, warning: string | null = null;
    if (b.create_invoice) {
      const state = await loadLineShipState(admin, [id]);
      const picks: { so_line_id: string; qty: number; line: Row }[] = [];
      for (const l of r.lines) {
        const s = state.get(l.so_line_id); if (!s) return bad("รายการในรอบไม่อยู่ในใบแล้ว — แก้รอบก่อน");
        const qty = s.mos.length ? Math.min(l.qty, s.remaining) : l.qty;   // มีใบสั่งผลิต = ส่งได้ไม่เกินค้างส่ง
        if (qty > 0) picks.push({ so_line_id: l.so_line_id, qty, line: s.line });
      }
      if (!picks.length) return bad("ของในรอบนี้ส่งครบไปแล้ว (ออกใบขายไปก่อนหน้า) — กดส่งแบบไม่ออกใบขายแทน");
      const inv = await createInvoice(request, admin, order, picks.map((p) => ({ line: p.line, qty: p.qty })), actor?.email ?? null);
      if (inv.error || !inv.id) return bad(inv.error ?? "ออกใบขายไม่สำเร็จ");
      invoiceId = inv.id; warning = inv.warning;
      const me = await actorOf(request, admin);
      const linked = await linkBillToSoLines(admin, inv.id, picks.map((p) => ({ so_line_id: p.so_line_id, qty: p.qty })), { id: me.id, name: me.name });
      if (linked.error) warning = [warning, linked.error].filter(Boolean).join(" · ");
    }
    const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    await admin.from("so_delivery_rounds").update({ shipped: true, shipped_at: today, invoice_so_id: invoiceId, status_override: null, updated_at: new Date().toISOString() }).eq("id", r.id);
    // ส่งครบทุกรอบ = ใบสั่งขาย "ส่งแล้ว" (ถ้าใบขายยังไม่ปิดให้)
    const nowRounds = await loadRounds(admin, id);
    if (orderShipState(lines, nowRounds) === "full") {
      const { data: o2 } = await admin.from("so_orders").select("status").eq("id", id).maybeSingle();
      if ((o2 as Row | null)?.status === "confirmed") await admin.from("so_orders").update({ status: "shipped", shipped_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", id);
    }
    await audit("so_order.round_ship", r.id, { round_no: r.round_no, invoice_so_id: invoiceId, created_invoice: !!b.create_invoice, ...(warning ? { warning } : {}),
      changes: [{ field: "round_status", label: `สถานะรอบ ${r.round_no}`, old: "ยังไม่ส่ง", new: "ส่งแล้ว" }] });
    await after();
    const { data: bill } = invoiceId ? await admin.from("erp_playground_sales_orders").select("so_number").eq("id", invoiceId).maybeSingle() : { data: null };
    return NextResponse.json({ ok: true, invoice_id: invoiceId, so_number: (bill as Row | null)?.so_number ?? null, warning, error: null });
  }

  // ── เปิดรอบกลับ ──
  if (action === "reopen_round") {
    const r = findRound(b.round_id); if (!r) return bad("ไม่พบรอบนี้");
    if (!r.shipped) return bad("รอบนี้ยังไม่ได้ส่ง");
    await admin.from("so_delivery_rounds").update({ shipped: false, shipped_at: null, updated_at: new Date().toISOString() }).eq("id", r.id);
    await audit("so_order.round_reopen", r.id, { round_no: r.round_no, invoice_so_id: r.invoice_so_id,
      changes: [{ field: "round_status", label: `สถานะรอบ ${r.round_no}`, old: "ส่งแล้ว", new: "ยังไม่ส่ง" }] });
    await after();
    return NextResponse.json({ ok: true, warning: r.invoice_so_id ? "ใบขายที่ออกให้รอบนี้ยังอยู่ — ถ้าไม่ใช้แล้ว ยกเลิกเองที่หน้าใบขาย" : null, error: null });
  }

  // ── สถานะชำระ ──
  if (action === "set_payment") {
    const v = b.payment_status; if (!isPayStatus(v)) return bad("สถานะชำระไม่ถูกต้อง");
    if (b.round_id) {
      const r = findRound(b.round_id); if (!r) return bad("ไม่พบรอบนี้");
      await admin.from("so_delivery_rounds").update({ payment_status: v, updated_at: new Date().toISOString() }).eq("id", r.id);
      await audit("so_order.round_payment", r.id, { round_no: r.round_no, changes: [{ field: "payment_status", label: `ชำระ รอบ ${r.round_no}`, old: PAY_STATUS[r.payment_status].label, new: PAY_STATUS[v].label }] });
    } else {
      const old = (order.payment_status as string) ?? "unbilled";
      await admin.from("so_orders").update({ payment_status: v, updated_at: new Date().toISOString() }).eq("id", id);
      await audit("so_order.payment", null, { changes: [{ field: "payment_status", label: "ชำระ (ทั้งใบ)", old: isPayStatus(old) ? PAY_STATUS[old].label : old, new: PAY_STATUS[v].label }] });
    }
    return NextResponse.json({ ok: true, error: null });
  }

  // ── โหมดเก็บเงิน ──
  if (action === "set_collect_mode") {
    const m = b.mode; if (!isCollectMode(m)) return bad("โหมดเก็บเงินไม่ถูกต้อง");
    const old = (order.collect_mode as string) ?? "whole";
    if (old === m) return NextResponse.json({ ok: true, error: null });
    await admin.from("so_orders").update({ collect_mode: m, updated_at: new Date().toISOString() }).eq("id", id);
    await audit("so_order.collect_mode", null, { changes: [{ field: "collect_mode", label: "โหมดเก็บเงิน", old: isCollectMode(old) ? COLLECT_MODES[old].label : old, new: COLLECT_MODES[m].label }] });
    return NextResponse.json({ ok: true, error: null });
  }

  return bad("ไม่รู้จัก action");
}
