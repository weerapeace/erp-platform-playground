/**
 * เส้นทางเอกสารของใบสั่งขาย — รวบรวมข้อเท็จจริงเป็นชุด แล้วส่งให้ตัวคิดกลาง lib/so-doc-path (server เท่านั้น · อ่านอย่างเดียว)
 *   ใช้ที่: GET /api/so-orders/path (แถบในตาราง /sales/orders · แผงในใบ · ลิ้นชักแดชบอร์ดผลิต)
 *   คิดทีละชุด (ไม่ยิงทีละใบ): ทุก query เป็น .in() แบ่งก้อนละ 200
 *   ไม่คิดกติกาเอง: ส่งของ/ใบสั่งผลิต = loadLineShipState (lib/mo-so-rule) · วัตถุดิบ = loadMoMaterialWait (lib/mo-material-status + mo-material-stage)
 *     · จ่ายงานแล้ว = loadMoDispatch · ไม่มีราคา/ยอดเงินในผลลัพธ์ (ไม่ต้องเช็ก so.price.view)
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { loadLineShipState } from "@/app/api/so-orders/ship-lines";
import { loadMoMaterialWait } from "@/lib/customer-portal/status-materials";
import { loadMoDispatch } from "@/lib/mo-dispatch";
import { openLink } from "@/lib/open-link";   // หน้าใบสั่งผลิตยังไม่รองรับ ?open= → เลขใบสั่งผลิตแสดงเป็นข้อความ
import { computeDocPath, type DocPath, type DocRef } from "@/lib/so-doc-path";

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const CHUNK = 200;
const str = (v: unknown) => (v == null ? "" : String(v));

async function inChunks(ids: string[], run: (part: string[]) => PromiseLike<{ data: unknown }>): Promise<Row[]> {
  const out: Row[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data } = await run(ids.slice(i, i + CHUNK));
    out.push(...((data ?? []) as Row[]));
  }
  return out;
}

/** วันนี้ตามเวลาไทย (YYYY-MM-DD) */
export const thaiToday = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

export async function loadDocPaths(admin: Admin, orderIds: string[]): Promise<Map<string, DocPath>> {
  const ids = [...new Set(orderIds.filter(Boolean))];
  const out = new Map<string, DocPath>();
  if (!ids.length) return out;

  const orders = await inChunks(ids, (p) => admin.from("so_orders")
    .select("id, order_no, status, due_date, quote_id, invoice_so_id, payment_status, merged_into_id").in("id", p));
  const mergedTargets = [...new Set(orders.map((o) => str(o.merged_into_id)).filter(Boolean))];
  const liveIds = orders.filter((o) => o.status !== "cancelled").map((o) => str(o.id));

  const [state, targets, rounds] = await Promise.all([
    loadLineShipState(admin, liveIds),
    mergedTargets.length ? inChunks(mergedTargets, (p) => admin.from("so_orders").select("id, order_no").in("id", p)) : Promise.resolve([] as Row[]),
    liveIds.length ? inChunks(liveIds, (p) => admin.from("so_delivery_rounds").select("order_id, invoice_so_id").in("order_id", p).eq("is_active", true).not("invoice_so_id", "is", null)) : Promise.resolve([] as Row[]),
  ]);
  const targetNo = new Map(targets.map((t) => [str(t.id), str(t.order_no)]));

  // ใบสั่งผลิตของแต่ละใบ (จาก loadLineShipState — กติกาเดียวกับลิ้นชักใบสั่งขาย)
  const perOrder = new Map<string, { lines: number; withMo: number; ordered: number; shipped: number; mos: Map<string, { id: string; mo_no: string; status: string | null }>; quoteIds: Map<string, string> }>();
  for (const s of state.values()) {
    const cur = perOrder.get(s.order_id) ?? { lines: 0, withMo: 0, ordered: 0, shipped: 0, mos: new Map(), quoteIds: new Map() };
    cur.lines += 1; cur.ordered += s.ordered; cur.shipped += Math.min(s.shipped, s.ordered);
    const live = s.mos.filter((m) => m.status !== "cancelled");
    if (live.length || s.line.mo_id) cur.withMo += 1;
    for (const m of live) cur.mos.set(m.id, { id: m.id, mo_no: m.mo_no, status: m.status });
    if (s.line.quote_id) cur.quoteIds.set(str(s.line.quote_id), str(s.line.quote_no));
    perOrder.set(s.order_id, cur);
  }

  // วัตถุดิบ: ถามของกลางชุดเดียวกับหน้าขอซื้อ/บอร์ดจ่ายงาน
  const allMoIds = [...new Set([...perOrder.values()].flatMap((p) => [...p.mos.keys()]))];
  const moRows = allMoIds.length ? await inChunks(allMoIds, (p) => admin.from("manufacturing_orders").select("id, mo_no, qty, status, skipped_stages").in("id", p)) : [];
  const dispatchInfo = await loadMoDispatch(admin, moRows);
  const dispatched = new Set([...dispatchInfo.entries()].filter(([, d]) => d.dispatched).map(([no]) => no));
  const matWait = await loadMoMaterialWait(admin, moRows, dispatched);

  // ใบเสนอราคา
  const quoteIds = [...new Set([...orders.map((o) => str(o.quote_id)), ...[...perOrder.values()].flatMap((p) => [...p.quoteIds.keys()])].filter(Boolean))];
  const quotes = quoteIds.length ? await inChunks(quoteIds, (p) => admin.from("erp_playground_quotations").select("id, quote_number, status").in("id", p)) : [];
  const quoteById = new Map(quotes.map((q) => [str(q.id), q]));

  // ใบขาย: หัวใบ · รอบส่ง · ใบขายที่ผูกกับใบสั่งผลิต
  const saleLinks = allMoIds.length ? await inChunks(allMoIds, (p) => admin.from("mo_sales_links").select("mo_id, sale_id").in("mo_id", p).not("is_active", "is", false)) : [];
  const invByOrder = new Map<string, Set<string>>();
  const addInv = (oid: string, inv: unknown) => { if (inv) (invByOrder.get(oid) ?? invByOrder.set(oid, new Set()).get(oid)!).add(str(inv)); };
  for (const o of orders) addInv(str(o.id), o.invoice_so_id);
  for (const r of rounds) addInv(str(r.order_id), r.invoice_so_id);
  const moOrder = new Map<string, string>();
  for (const [oid, p] of perOrder) for (const mid of p.mos.keys()) moOrder.set(mid, oid);
  for (const l of saleLinks) { const oid = moOrder.get(str(l.mo_id)); if (oid) addInv(oid, l.sale_id); }
  const invIds = [...new Set([...invByOrder.values()].flatMap((s) => [...s]))];
  const invoices = invIds.length ? await inChunks(invIds, (p) => admin.from("erp_playground_sales_orders").select("id, so_number, status").in("id", p)) : [];
  const invById = new Map(invoices.filter((i) => i.status !== "cancelled").map((i) => [str(i.id), i]));

  // ใบวางบิลที่มีใบขายเหล่านั้น
  const billLines = invById.size ? await inChunks([...invById.keys()], (p) => admin.from("erp_playground_billing_note_lines").select("billing_note_id, so_id").in("so_id", p)) : [];
  const billIds = [...new Set(billLines.map((b) => str(b.billing_note_id)).filter(Boolean))];
  const bills = billIds.length ? await inChunks(billIds, (p) => admin.from("erp_playground_billing_notes").select("id, bill_number, status").in("id", p)) : [];
  const billById = new Map(bills.filter((b) => b.status !== "cancelled").map((b) => [str(b.id), b]));
  const billsByInv = new Map<string, Set<string>>();
  for (const b of billLines) if (billById.has(str(b.billing_note_id))) (billsByInv.get(str(b.so_id)) ?? billsByInv.set(str(b.so_id), new Set()).get(str(b.so_id))!).add(str(b.billing_note_id));

  const today = thaiToday();
  for (const o of orders) {
    const oid = str(o.id);
    const p = perOrder.get(oid);
    const qIds = new Set<string>([...(o.quote_id ? [str(o.quote_id)] : []), ...(p ? [...p.quoteIds.keys()] : [])]);
    const quoteRefs: DocRef[] = [...qIds].map((q) => ({ id: q, no: str(quoteById.get(q)?.quote_number) || p?.quoteIds.get(q) || "ใบเสนอราคา", href: openLink("/quotations", q), status: str(quoteById.get(q)?.status) || null }));
    const mos = p ? [...p.mos.values()] : [];
    const moRefs: DocRef[] = mos.map((m) => ({ id: m.id, no: m.mo_no, href: null, status: m.status }));
    const matMos = mos.filter((m) => m.status !== "done" && m.status !== "closed");
    const waits = matMos.map((m) => matWait.get(m.mo_no)).filter((w) => w?.waiting);
    const etas = waits.map((w) => w!.eta);
    const invRefs: DocRef[] = [...(invByOrder.get(oid) ?? [])].filter((i) => invById.has(i))
      .map((i) => ({ id: i, no: str(invById.get(i)!.so_number) || "ใบขาย (ร่าง)", href: openLink("/sales-orders", i), status: str(invById.get(i)!.status) || null }));
    const billSet = new Set(invRefs.flatMap((i) => [...(billsByInv.get(i.id) ?? [])]));
    const billRefs: DocRef[] = [...billSet].map((b) => ({ id: b, no: str(billById.get(b)?.bill_number) || "ใบวางบิล (ร่าง)", href: openLink("/billing-notes", b), status: str(billById.get(b)?.status) || null }));
    out.set(oid, computeDocPath({
      order_id: oid, status: str(o.status), merged_into_no: o.merged_into_id ? targetNo.get(str(o.merged_into_id)) ?? "ใบอื่น" : null,
      due_date: (o.due_date as string) ?? null, today, payment_status: (o.payment_status as string) ?? null,
      quotes: quoteRefs, lines: p?.lines ?? 0, lines_with_mo: p?.withMo ?? 0, mos: moRefs,
      mos_done: mos.filter((m) => m.status === "done" || m.status === "closed").length,
      mat_mos: matMos.length, mat_waiting: waits.length,
      mat_eta: waits.length && etas.every(Boolean) ? (etas as string[]).sort().pop() ?? null : null,
      ordered: p?.ordered ?? 0, shipped: p?.shipped ?? 0, invoices: invRefs, bills: billRefs,
    }));
  }
  return out;
}
