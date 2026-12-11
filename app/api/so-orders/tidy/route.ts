/**
 * จัดระเบียบใบสั่งขาย (เจ้าของสั่ง 2026-11-21) — /api/so-orders/tidy
 *   GET                         → "ใบที่น่ารวม" (เจ้าของเลือก 2026-12-11 · กติกา lib/so-merge-hints): ลูกค้า+สาขา+บริษัทเดียวกัน · ยังไม่ส่งเลย · เปิดห่างกันไม่เกิน 30 วัน
 *   POST { action, … }
 *     preview   { ids, fill_prices? } → ดูก่อนรวม: ใบหลัก · รายการ · ราคาที่จะเติม · ยอดก่อน/หลัง (ไม่เขียนอะไร · ไม่มีสิทธิ์ราคา = ตัดยอดเงิน)
 *     merge     { ids, fill_prices? } → เลขแบบ ก: รวมเข้าใบเลขน้อยสุด · ใบอื่น = ยกเลิก เก็บเลขเดิมต่อท้าย ·รวม (ค้นเลขเก่าเจอ · แยกคืนได้)
 *                                    · ใบสั่งผลิตย้ายมาผูกใบหลัก · ไม่เลื่อนเลขใบถัดไปมาอุดช่องว่างแล้ว (เลิก 2026-12-11 · ถอด action renumber)
 *     unmerge   { id }                → แยกคืนทุกใบที่เคยรวมเข้าใบนี้ (เลขเดิมยังว่าง = ได้เลขเดิม · ไม่ว่าง = เลขใหม่)
 *     fill_prices { id }              → เติมราคารายการที่ราคา 0 ด้วยราคาที่เคยขายล่าสุด (shared.lastPrices)
 * กติกา: ใบที่ส่งแล้ว/ยกเลิก/มีของส่งไปแล้ว รวมไม่ได้ · ต้องลูกค้า+บริษัทเดียวกัน · ทุก action = audit (changes: auditDiff)
 * สิทธิ์: ดู so.view · จัดระเบียบ so.create · รวม/เติมราคา ต้องมี so.price.view ด้วย (lib/so-price-access)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { SO_PRICE_PERM, SO_PRICE_SAVE_DENIED } from "@/lib/so-price-access";
import { mergeHintGroups } from "@/lib/so-merge-hints";
import { writeAudit, auditDiff } from "@/lib/audit";
import { lastPrices, nextOrderNo } from "../shared";
import { actorOf, loadLineShipState } from "../ship-lines";
import { doMerge, planMerge, recompute } from "./plan";

export const dynamic = "force-dynamic";
type Row = Record<string, unknown>;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const n = (v: unknown) => Number(v) || 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const { data: os } = await admin.from("so_orders").select("id, order_no, customer_id, customer_name, company_id, company_code, order_date, status, grand_total").eq("status", "confirmed");
  const orders = (os ?? []) as Row[];
  if (!orders.length) return NextResponse.json({ data: [] });
  const ids = orders.map((o) => String(o.id));
  // ใบที่มีของส่งไปแล้ว (แม้บางส่วน) รวมไม่ได้ — กติกาเดียวกับ planMerge
  const state = await loadLineShipState(admin, ids);
  const shippedOrders = new Set([...state.values()].filter((s) => s.shipped > 0).map((s) => s.order_id));
  const lineCount = new Map<string, number>();
  for (const s of state.values()) lineCount.set(s.order_id, (lineCount.get(s.order_id) ?? 0) + 1);
  const canPrice = await apiCan(request, SO_PRICE_PERM);
  const data = mergeHintGroups(orders.filter((o) => !shippedOrders.has(String(o.id)))).map((s) => {
    const dates = s.map((o) => String(o.order_date ?? "")).filter(Boolean).sort();
    return { ids: s.map((o) => String(o.id)), order_nos: s.map((o) => String(o.order_no)), customer_name: s[0].customer_name,
      order_date: dates[0] ?? null, last_date: dates[dates.length - 1] ?? null,
      lines: s.reduce((a, o) => a + (lineCount.get(String(o.id)) ?? 0), 0),
      zero_price: canPrice ? s.filter((o) => !(n(o.grand_total) > 0)).length : 0 };
  });
  return NextResponse.json({ data });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.create"); if (denied) return denied;
  const b = await request.json().catch(() => null) as { action?: string; ids?: string[]; id?: string; fill_prices?: boolean } | null;
  const action = String(b?.action ?? "");
  const admin = supabaseAdmin();

  const canPrice = await apiCan(request, SO_PRICE_PERM);
  if (action === "preview") {
    const p = await planMerge(admin, b?.ids ?? [], b?.fill_prices !== false && canPrice);
    if (typeof p === "string") return bad(p);
    // ไม่มีสิทธิ์ดูราคา → ตัดยอดเงินฝั่งเซิร์ฟเวอร์ + ปุ่มรวมกดไม่ได้ (price_hidden)
    const lines = canPrice ? p.lines : p.lines.map((l) => ({ ...l, price: null, new_price: null, price_from: null }));
    return NextResponse.json({ data: { target_no: p.target.order_no, others: p.others.map((o) => o.order_no), lines,
      before_total: canPrice ? p.before_total : null, after_total: canPrice ? p.after_total : null, problems: p.problems, price_hidden: !canPrice } });
  }
  if ((action === "merge" || action === "fill_prices") && !canPrice) return bad(SO_PRICE_SAVE_DENIED, 403);

  const me = await actorOf(request, admin);
  const now = new Date().toISOString();

  if (action === "merge") {
    const r = await doMerge(admin, b?.ids ?? [], b?.fill_prices !== false, me);
    if (typeof r === "string") return bad(r);
    return NextResponse.json(r);
  }

  if (action === "unmerge") {
    const tid = String(b?.id ?? "");
    const { data: t } = await admin.from("so_orders").select("*").eq("id", tid).maybeSingle();
    if (!t) return bad("ไม่พบใบสั่งขาย", 404);
    const target = t as Row;
    const { data: subs } = await admin.from("so_orders").select("*").eq("merged_into_id", tid);
    const others = (subs ?? []) as Row[];
    if (!others.length) return bad("ใบนี้ไม่ได้รวมจากใบอื่น");
    const state = await loadLineShipState(admin, [tid]);
    const restored: { from: string; to: string }[] = [];
    for (const o of others) {
      const oid = String(o.id);
      const moving = [...state.values()].filter((s) => s.line.merged_from_order_id === oid);
      if (moving.some((s) => s.shipped > 0)) return bad(`รายการจาก ${o.merged_from_no} ส่งของไปแล้ว — แยกคืนไม่ได้`);
    }
    for (const o of others) {
      const oid = String(o.id), want = String(o.merged_from_no ?? "");
      const { data: taken } = await admin.from("so_orders").select("id").eq("order_no", want).neq("status", "cancelled").maybeSingle();
      const no = want && !taken ? want : await nextOrderNo(admin, (o.company_code as string) ?? null);
      await admin.from("so_orders").update({ status: "confirmed", cancelled_at: null, cancel_reason: null, merged_into_id: null, merged_from_no: null, order_no: no, updated_at: now }).eq("id", oid);
      const moving = [...state.values()].filter((s) => s.line.merged_from_order_id === oid);
      let i = 0;
      for (const s of moving) {
        i += 1;
        await admin.from("so_order_lines").update({ order_id: oid, line_no: i, merged_from_order_id: null }).eq("id", String(s.line.id));
        const moIds = [...new Set([...(s.line.mo_id ? [String(s.line.mo_id)] : []), ...s.mos.map((m) => m.id)])];
        if (moIds.length) await admin.from("manufacturing_orders").update({ so_order_id: oid, so_order_no: no }).in("id", moIds);
      }
      await recompute(admin, oid);
      restored.push({ from: `${want}·รวม`, to: no });
      await writeAudit(admin, { action: "so_order.unmerge", entityType: "so_order", entityId: oid, actorId: me.id, actorName: me.name,
        metadata: { order_no: no, from: target.order_no, lines: moving.length, changes: auditDiff({ status: "cancelled", order_no: o.order_no }, { status: "confirmed", order_no: no }) } });
    }
    const totals = await recompute(admin, tid);
    await writeAudit(admin, { action: "so_order.unmerge_from", entityType: "so_order", entityId: tid, actorId: me.id, actorName: me.name,
      metadata: { order_no: target.order_no, restored, changes: auditDiff({ grand_total: n(target.grand_total) }, { grand_total: totals?.grand_total ?? null }) } });
    return NextResponse.json({ ok: true, restored });
  }

  if (action === "fill_prices") {
    const id = String(b?.id ?? "");
    const { data: o } = await admin.from("so_orders").select("order_no, customer_id, status, grand_total").eq("id", id).maybeSingle();
    if (!o) return bad("ไม่พบใบสั่งขาย", 404);
    if ((o as Row).status === "cancelled") return bad("ใบที่ยกเลิกแล้ว แก้ไม่ได้");
    const { data: ls } = await admin.from("so_order_lines").select("id, sku, unit_price").eq("order_id", id);
    const zero = ((ls ?? []) as Row[]).filter((l) => !(n(l.unit_price) > 0));
    const prices = await lastPrices(admin, zero.map((l) => String(l.sku ?? "")), ((o as Row).customer_id as string) ?? null);
    const filled: { sku: unknown; price: number; from: string }[] = [];
    for (const l of zero) {
      const p = prices.get(String(l.sku ?? "").trim());
      if (!p) continue;
      await admin.from("so_order_lines").update({ unit_price: p.price, note: null }).eq("id", String(l.id));
      filled.push({ sku: l.sku, price: p.price, from: p.from });
    }
    const totals = filled.length ? await recompute(admin, id) : null;
    if (filled.length) await writeAudit(admin, { action: "so_order.fill_prices", entityType: "so_order", entityId: id, actorId: me.id, actorName: me.name,
      metadata: { order_no: (o as Row).order_no, filled, changes: auditDiff({ grand_total: n((o as Row).grand_total) }, { grand_total: totals?.grand_total ?? null }) } });
    return NextResponse.json({ ok: true, filled: filled.length, missing: zero.length - filled.length, grand_total: totals?.grand_total ?? null });
  }

  return bad("ไม่รู้จัก action");
}
