/**
 * ใบสั่งขาย — /api/so-orders
 *   GET  ?search=&status=&limit=   → รายการใบสั่งขาย (+จำนวนบรรทัด)
 *   POST { header, lines, open_mo, new_groups } → สร้างใบใหม่ (เลขที่ออกให้ตามบริษัท) · open_mo=true → เปิดใบสั่งผลิตให้เลย
 *        lines[].mo_group_id = ชุดเดิม · lines[].mo_group_key + new_groups{key: ชื่อ} = ชุดใหม่ (สร้างให้ตอนบันทึก)
 *        lines[].quote_id = ดึงมาจากใบเสนอราคา → ตรวจว่าดึงได้ + ใบเสนอราคาเป็น "แปลงแล้ว" (lib/quote-convert)
 * สิทธิ์: ดู so.view · สร้าง so.create · ทุก action เขียน audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { SO_PRICE_PERM, SO_ORDER_MONEY_COLS, SO_PRICE_SAVE_DENIED, stripMoney } from "@/lib/so-price-access";
import { writeAudit } from "@/lib/audit";
import { checkQuotePull, syncQuoteConversions } from "@/lib/quote-convert";
import { checkLineSkus, computeTotals, lineQuoteIds, lineRow, nextOrderNo, writeBackQuoteLineSkus, resolveLineGroups, type SoOrderHeaderInput, type SoOrderLineInput, type SoOrderRow } from "./shared";
import { openMoForOrder } from "./open-mo";
import { loadLineShipState } from "./ship-lines";
import { fireFlowRules } from "@/lib/flow-steps-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.view"); if (denied) return denied;
  const { searchParams } = new URL(request.url);
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "").trim();
  const limit = Math.min(500, Math.max(1, Number(searchParams.get("limit") ?? 300)));

  const admin = supabaseAdmin();
  let q = admin.from("so_orders")
    .select("id, order_no, status, company_code, customer_name, customer_code, customer_po_no, sale_person_name, order_date, due_date, grand_total, mo_opened_at, invoice_so_id, shipped_at, merged_into_id, merged_from_no")
    .order("order_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
  if (status) q = q.eq("status", status);
  if (search) q = q.or(`order_no.ilike.%${search}%,customer_name.ilike.%${search}%,customer_po_no.ilike.%${search}%`);
  const { data, error } = await q;
  if (error) return NextResponse.json({ data: [], error: error.message }, { status: 500 });

  const ids = (data ?? []).map((r) => (r as { id: string }).id);
  const counts = new Map<string, number>();
  const groupIds = new Map<string, Set<string>>();          // ใบ → ชุดที่รายการอยู่
  if (ids.length) {
    const { data: lines } = await admin.from("so_order_lines").select("order_id, mo_group_id").in("order_id", ids);
    for (const l of (lines ?? []) as { order_id: string; mo_group_id: string | null }[]) {
      counts.set(l.order_id, (counts.get(l.order_id) ?? 0) + 1);
      if (l.mo_group_id) (groupIds.get(l.order_id) ?? groupIds.set(l.order_id, new Set()).get(l.order_id)!).add(l.mo_group_id);
    }
  }
  const allGroupIds = [...new Set([...groupIds.values()].flatMap((s) => [...s]))];
  const groupName = new Map<string, string>();
  if (allGroupIds.length) {
    const { data: gs } = await admin.from("mo_groups").select("id, name").in("id", allGroupIds);
    for (const g of (gs ?? []) as { id: string; name: string }[]) groupName.set(g.id, g.name);
  }
  // ส่งแล้วกี่รายการ / ค้างกี่ชิ้น (กติกาเดียวกับลิ้นชัก — ship-lines loadLineShipState) · ใบที่ถูกรวมไปแล้วไม่ต้องคิด
  const ship = new Map<string, { done: number; partial: number; ordered: number; shipped: number; merged_in: number }>();
  const liveIds = (data ?? []).filter((r) => !(r as { merged_into_id?: string | null }).merged_into_id).map((r) => (r as { id: string }).id);
  if (liveIds.length) {
    const st = await loadLineShipState(admin, liveIds);
    for (const s of st.values()) {
      const cur = ship.get(s.order_id) ?? { done: 0, partial: 0, ordered: 0, shipped: 0, merged_in: 0 };
      cur.ordered += s.ordered; cur.shipped += Math.min(s.shipped, s.ordered);
      if (s.mos.length && s.remaining <= 0.0001) cur.done += 1; else if (s.shipped > 0) cur.partial += 1;
      if (s.line.merged_from_order_id) cur.merged_in += 1;
      ship.set(s.order_id, cur);
    }
  }
  const rows: SoOrderRow[] = (data ?? []).map((r) => {
    const id = (r as { id: string }).id;
    return {
      ...(r as Omit<SoOrderRow, "line_count" | "groups">),
      ship: ship.get(id) ?? null,
      line_count: counts.get(id) ?? 0,
      groups: [...(groupIds.get(id) ?? [])].filter((g) => groupName.has(g)).map((g) => ({ id: g, name: groupName.get(g)! })),
    };
  });
  // ไม่มีสิทธิ์ดูราคา → ตัดยอดเงินฝั่งเซิร์ฟเวอร์ (lib/so-price-access)
  if (!(await apiCan(request, SO_PRICE_PERM))) {
    return NextResponse.json({ data: rows.map((r) => stripMoney(r as unknown as Record<string, unknown>, SO_ORDER_MONEY_COLS)), price_hidden: true, error: null });
  }
  return NextResponse.json({ data: rows, error: null });
}

type CreateBody = { header?: SoOrderHeaderInput; lines?: SoOrderLineInput[]; open_mo?: boolean; new_groups?: Record<string, string> };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "so.create"); if (denied) return denied;
  if (!(await apiCan(request, SO_PRICE_PERM))) return NextResponse.json({ error: SO_PRICE_SAVE_DENIED }, { status: 403 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let b: CreateBody;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const header = b.header ?? {};
  const lines = (b.lines ?? []).filter((l) => (l.product_name ?? "").trim() || l.sku);
  if (!header.customer_name && !header.customer_id) return NextResponse.json({ error: "ต้องเลือกลูกค้าก่อน" }, { status: 400 });
  if (lines.length === 0) return NextResponse.json({ error: "ต้องมีรายการสินค้าอย่างน้อย 1 บรรทัด" }, { status: 400 });

  const admin = supabaseAdmin();
  // ทุกรายการต้องผูก SKU (เจ้าของสั่ง 2026-11-19 · lib/so-sku-link)
  const skuErr = await checkLineSkus(admin, lines);
  if (skuErr) return NextResponse.json({ error: skuErr }, { status: 400 });
  const quoteIds = lineQuoteIds(lines);
  const quoteErr = await checkQuotePull(admin, quoteIds, { customerId: header.customer_id ?? null });
  if (quoteErr) return NextResponse.json({ error: quoteErr }, { status: 400 });
  const orderNo = await nextOrderNo(admin, header.company_code ?? null);
  const totals = computeTotals(header, lines);

  const { data: order, error } = await admin.from("so_orders").insert({
    order_no: orderNo,
    company_id: header.company_id ?? null, company_code: header.company_code ?? null,
    status: "confirmed",
    customer_id: header.customer_id ?? null, customer_name: header.customer_name ?? null,
    customer_code: header.customer_code ?? null, customer_po_no: header.customer_po_no ?? null,
    sale_person_name: header.sale_person_name ?? null,
    order_date: header.order_date || new Date().toISOString().slice(0, 10),
    due_date: header.due_date || null,
    currency: header.currency ?? "THB",
    header_discount_type: header.header_discount_type ?? "amount",
    header_discount_value: Number(header.header_discount_value) || 0,
    shipping_fee: Number(header.shipping_fee) || 0,
    vat_rate: Number(header.vat_rate ?? 7), vat_included: !!header.vat_included,
    wht_rate: Number(header.wht_rate) || 0,
    ...totals,
    note: header.note ?? null, created_by: user?.id ?? null,
  }).select("id, order_no").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const orderId = (order as { id: string }).id;
  let groups: Awaited<ReturnType<typeof resolveLineGroups>>;
  try { groups = await resolveLineGroups(admin, lines, b.new_groups, { id: user?.id ?? null, email: user?.email ?? null }); }
  catch (e) {
    await admin.from("so_orders").delete().eq("id", orderId);
    return NextResponse.json({ error: e instanceof Error ? e.message : "สร้างชุดไม่สำเร็จ" }, { status: 400 });
  }
  const rows = lines.map((l, i) => lineRow(orderId, l, i, groups.groupOf(l)));
  const { error: lineErr } = await admin.from("so_order_lines").insert(rows);
  if (lineErr) {
    await admin.from("so_orders").delete().eq("id", orderId);   // ไม่ทิ้งใบเปล่าไว้
    return NextResponse.json({ error: lineErr.message }, { status: 400 });
  }

  // ใบเสนอราคาที่ดึงมา → "แปลงแล้ว"
  const quotes = await syncQuoteConversions(admin, quoteIds, { actorId: user?.id ?? null, actorName: user?.email ?? null });
  const quoteSkuWritten = await writeBackQuoteLineSkus(admin, lines);   // SKU ที่ผูก → กลับลงใบเสนอราคา

  // ผูกใบสั่งผลิตที่ "ดึงมา" เข้ากับใบนี้ทันที (เจ้าของสั่ง: ยืนยันแล้ว = เปลี่ยนสถานะใบสั่งงานด้วย)
  let opened: { created: number; linked: number } | null = null;
  if (b.open_mo !== false) opened = await openMoForOrder(admin, orderId, user?.id ?? null);

  await writeAudit(admin, { action: "create", entityType: "so_order", entityId: orderId,
    actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { order_no: orderNo, lines: rows.length, grand_total: totals.grand_total, opened, new_groups: groups.created, ...(quoteSkuWritten ? { quote_sku_written: quoteSkuWritten } : {}), ...(quotes.converted.length ? { quotes: quotes.converted } : {}) } });

  // กฎเส้นทางงาน — ล้มเงียบ · เปิดใบสั่งผลิตไปแล้ว = ไม่ส่งใบต้นทาง (ไม่สร้างการ์ด "ใบสั่งผลิต รอยืนยัน" ซ้ำ)
  const custName = String(header.customer_name ?? "");
  const moDone = !!opened && (opened.created > 0 || opened.linked > 0);
  await fireFlowRules(admin, "so_created", { title: `ใบสั่งขายใหม่ ${orderNo}`, body: `${custName} · ${rows.length} รายการ`, link: `/sales/orders?open=${orderId}`,
    data: { count: rows.length, amount: Number(totals.grand_total) || 0, customer: custName, doc_no: orderNo, ...(moDone ? {} : { source: { kind: "so", id: orderId, no: orderNo } }) } });
  if (opened && opened.created > 0) await fireFlowRules(admin, "mo_opened", { title: `เปิดใบสั่งผลิต ${opened.created} ใบ จาก ${orderNo}`, body: custName, link: `/sales/orders?open=${orderId}`, data: { count: opened.created, doc_no: orderNo } });

  return NextResponse.json({ id: orderId, order_no: orderNo, opened, new_groups: groups.created, error: null });
}
