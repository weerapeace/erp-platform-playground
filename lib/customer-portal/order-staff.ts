/**
 * พอร์ทัลลูกค้า — ส่วน "สั่งของ" · ฝั่งพนักงาน (server only) · หน้า /sales/portal-orders · API /api/portal-orders
 *
 * ยืนยัน  = จองใบ (pending → confirmed กันกดซ้ำ) → สร้างใบสั่งขาย so_orders ด้วยตัวช่วยเดิมของหน้าใบสั่งขาย
 *           (เลขที่ตามบริษัท · เงินจาก lib/tax · ทุกรายการผูก SKU) → เปิดใบสั่งผลิตถ้าติ๊ก (openMoForOrder) · พลาด = คืนสถานะ + ลบใบที่สร้างค้าง
 * ไม่รับ  = ต้องมีเหตุผล (ลูกค้าเห็น) · ย้อนเป็นรอยืนยัน = จากไม่รับ หรือจากยืนยันแล้ว (ใบสั่งขายต้องยังไม่เปิดใบสั่งผลิต/ไม่ส่งของ → ยกเลิกใบสั่งขายให้)
 * รหัสลูกค้า = customer_products (แท็บ "รหัสลูกค้า" · วางจาก Excel ได้ · ว่าง = ลบแบบเก็บไว้)
 * ทุกการแก้ลง audit พร้อม changes (auditDiff)
 */
import { auditDiff, writeAudit } from "@/lib/audit";
import { brandCustomerIds } from "@/lib/brand-customers";
import { portalBrandsOf } from "@/lib/customer-portal-server";
import { checkLineSkus, computeTotals, lineRow, nextOrderNo, type SoOrderHeaderInput, type SoOrderLineInput } from "@/app/api/so-orders/shared";
import { openMoForOrder } from "@/app/api/so-orders/open-mo";
import type { PortalAdmin } from "./types";
import { loadBrandCatalog, loadCustomerCodes, setCustomerCode } from "./order-catalog";
import { PORTAL_ORDER_STATUS_TEXT, cleanCustomerCode, monthEnd, monthLabel, type PortalOrderStatus } from "./order-rules";

type Row = Record<string, unknown>;
type Actor = { id: string | null; name: string | null };
const t = (v: unknown) => String(v ?? "").trim();
const n = (v: unknown) => Number(v) || 0;
const one = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row) ?? null) : v && typeof v === "object" ? (v as Row) : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown) => UUID.test(t(v));

export type StaffOrderLine = { sku_id: string | null; sku: string; my_code: string | null; name: string; qty: number; unit_price: number | null };
export type StaffOrder = {
  id: string; order_no: string; status: PortalOrderStatus; status_text: string; partner_id: string; shop: string; contact_name: string | null;
  want_month: string; want_month_label: string; want_date: string | null; note: string | null; total: number; reject_reason: string | null;
  so_order_id: string | null; so_order_no: string | null; decided_at: string | null; decided_by_name: string | null; created_at: string;
  lines: StaffOrderLine[];
};

const SELECT = "id,order_no,status,partner_id,contact_name,want_month,want_date,note,total,reject_reason,so_order_id,so_order_no,decided_at,decided_by_name,created_at,partners_v2(display_name,code),portal_order_lines(sku_id,sku_code,name,qty,unit_price,sort_order)";

export async function listStaffOrders(admin: PortalAdmin, opts: { limit?: number } = {}): Promise<StaffOrder[]> {
  const r = await admin.from("portal_orders").select(SELECT).order("created_at", { ascending: false }).limit(opts.limit ?? 500);
  if (r.error) throw new Error("โหลดคำสั่งซื้อไม่สำเร็จ กรุณาลองใหม่");
  const rows = (r.data ?? []) as Row[];
  const codes = new Map<string, Map<string, string>>();
  for (const pid of [...new Set(rows.map((o) => t(o.partner_id)))]) codes.set(pid, await loadCustomerCodes(admin, pid));
  return rows.map((o) => {
    const p = one(o.partners_v2);
    const cm = codes.get(t(o.partner_id)) ?? new Map<string, string>();
    const status = t(o.status) as PortalOrderStatus;
    const month = t(o.want_month).slice(0, 7);
    return {
      id: t(o.id), order_no: t(o.order_no), status, status_text: PORTAL_ORDER_STATUS_TEXT[status] ?? status, partner_id: t(o.partner_id),
      shop: t(p?.display_name) || t(p?.code), contact_name: t(o.contact_name) || null, want_month: month, want_month_label: monthLabel(month),
      want_date: t(o.want_date) || null, note: t(o.note) || null, total: n(o.total), reject_reason: t(o.reject_reason) || null,
      so_order_id: t(o.so_order_id) || null, so_order_no: t(o.so_order_no) || null, decided_at: t(o.decided_at) || null,
      decided_by_name: t(o.decided_by_name) || null, created_at: t(o.created_at),
      lines: ((o.portal_order_lines ?? []) as Row[]).sort((a, b) => n(a.sort_order) - n(b.sort_order)).map((l) => ({
        sku_id: t(l.sku_id) || null, sku: t(l.sku_code), my_code: cm.get(t(l.sku_code)) ?? null, name: t(l.name), qty: n(l.qty),
        unit_price: l.unit_price == null ? null : n(l.unit_price),
      })),
    };
  });
}

/** บริษัทที่ออกใบสั่งขาย: บริษัทของใบสั่งขายล่าสุดของร้านนี้ → บริษัทหลัก */
async function companyFor(admin: PortalAdmin, partnerId: string): Promise<{ id: string | null; code: string | null }> {
  const last = await admin.from("so_orders").select("company_id,company_code").eq("customer_id", partnerId).neq("status", "cancelled")
    .not("company_code", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const l = last.data as Row | null;
  if (l && t(l.company_code)) return { id: t(l.company_id) || null, code: t(l.company_code) };
  const d = await admin.from("companies").select("id,company_code").eq("is_default", true).limit(1).maybeSingle();
  const c = d.data as Row | null;
  return { id: t(c?.id) || null, code: t(c?.company_code) || null };
}

const bangkokToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/** ยืนยัน → ใบสั่งขายจริง */
export async function confirmPortalOrder(admin: PortalAdmin, orderId: string, actor: Actor, opts: { openMo: boolean }): Promise<{ so_order_id: string; so_order_no: string; opened: { created: number; linked: number } | null }> {
  const now = new Date().toISOString();
  const claim = await admin.from("portal_orders").update({ status: "confirmed", decided_at: now, decided_by_name: actor.name, updated_at: now })
    .eq("id", orderId).eq("status", "pending").select("id").maybeSingle();
  if (claim.error) throw new Error("ยืนยันไม่สำเร็จ กรุณาลองใหม่");
  if (!claim.data) throw new Error("ใบนี้ถูกจัดการไปแล้ว (หรือลูกค้ายกเลิก) ลองโหลดหน้าใหม่");
  const release = () => admin.from("portal_orders").update({ status: "pending", decided_at: null, decided_by_name: null, updated_at: new Date().toISOString() }).eq("id", orderId);

  let soId: string | null = null;
  try {
    const or = await admin.from("portal_orders").select(SELECT).eq("id", orderId).maybeSingle();
    const o = or.data as Row | null;
    if (!o) throw new Error("ไม่พบคำสั่งซื้อ");
    const p = one(o.partners_v2);
    const month = t(o.want_month).slice(0, 7);
    const co = await companyFor(admin, t(o.partner_id));
    const header: SoOrderHeaderInput = {
      company_id: co.id, company_code: co.code, customer_id: t(o.partner_id), customer_name: t(p?.display_name) || t(p?.code),
      customer_code: t(p?.code) || null, customer_po_no: t(o.order_no), order_date: bangkokToday(),
      due_date: t(o.want_date) || monthEnd(month), currency: "THB", vat_rate: 7, vat_included: false,
      note: [`สั่งผ่านพอร์ทัลลูกค้า ${t(o.order_no)}${t(o.contact_name) ? ` (${t(o.contact_name)})` : ""} · อยากได้ ${monthLabel(month)}`, t(o.note)].filter(Boolean).join(" · "),
    };
    const lines: SoOrderLineInput[] = ((o.portal_order_lines ?? []) as Row[]).sort((a, b) => n(a.sort_order) - n(b.sort_order)).map((l) => ({
      sku: t(l.sku_code), product_name: t(l.name), qty: n(l.qty), unit: "ชิ้น", unit_price: l.unit_price == null ? 0 : n(l.unit_price), source: "manual",
    }));
    if (!lines.length) throw new Error("ใบนี้ไม่มีรายการสินค้า");
    const skuErr = await checkLineSkus(admin, lines);
    if (skuErr) throw new Error(skuErr);
    const orderNo = await nextOrderNo(admin, co.code);
    const totals = computeTotals(header, lines);
    const ins = await admin.from("so_orders").insert({
      order_no: orderNo, company_id: header.company_id, company_code: header.company_code, status: "confirmed",
      customer_id: header.customer_id, customer_name: header.customer_name, customer_code: header.customer_code, customer_po_no: header.customer_po_no,
      order_date: header.order_date, due_date: header.due_date, currency: "THB", header_discount_type: "amount", header_discount_value: 0,
      shipping_fee: 0, vat_rate: 7, vat_included: false, wht_rate: 0, ...totals, note: header.note, created_by: actor.id,
    }).select("id").single();
    if (ins.error || !ins.data) throw new Error(`สร้างใบสั่งขายไม่สำเร็จ: ${ins.error?.message ?? ""}`);
    soId = t((ins.data as Row).id);
    const li = await admin.from("so_order_lines").insert(lines.map((l, i) => lineRow(soId!, l, i, null)));
    if (li.error) throw new Error(`บันทึกรายการใบสั่งขายไม่สำเร็จ: ${li.error.message}`);
    const opened = opts.openMo ? await openMoForOrder(admin, soId, actor.id) : null;
    await admin.from("portal_orders").update({ so_order_id: soId, so_order_no: orderNo, updated_at: new Date().toISOString() }).eq("id", orderId);
    await writeAudit(admin, {
      action: "create", entityType: "so_order", entityId: soId, actorId: actor.id, actorName: actor.name,
      metadata: { order_no: orderNo, lines: lines.length, grand_total: totals.grand_total, opened, from_portal_order: t(o.order_no) },
    });
    await writeAudit(admin, {
      action: "confirm", entityType: "portal_orders", entityId: orderId, actorId: actor.id, actorName: actor.name,
      metadata: { order_no: t(o.order_no), so_order_no: orderNo, changes: auditDiff({ status: "pending", so_order_no: null }, { status: "confirmed", so_order_no: orderNo }) },
    });
    return { so_order_id: soId, so_order_no: orderNo, opened };
  } catch (e) {
    if (soId) {
      await admin.from("so_order_lines").delete().eq("order_id", soId);
      await admin.from("so_orders").delete().eq("id", soId);
    }
    await release();
    throw e;
  }
}

export async function rejectPortalOrder(admin: PortalAdmin, orderId: string, reason: unknown, actor: Actor): Promise<void> {
  const why = t(reason).slice(0, 300);
  if (!why) throw new Error("ใส่เหตุผลที่ไม่รับก่อน (ลูกค้าจะเห็นข้อความนี้)");
  const now = new Date().toISOString();
  const r = await admin.from("portal_orders").update({ status: "rejected", reject_reason: why, decided_at: now, decided_by_name: actor.name, updated_at: now })
    .eq("id", orderId).eq("status", "pending").select("order_no").maybeSingle();
  if (r.error) throw new Error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
  if (!r.data) throw new Error("ใบนี้ถูกจัดการไปแล้ว ลองโหลดหน้าใหม่");
  await writeAudit(admin, {
    action: "reject", entityType: "portal_orders", entityId: orderId, actorId: actor.id, actorName: actor.name,
    metadata: { order_no: (r.data as Row).order_no, changes: auditDiff({ status: "pending", reject_reason: null }, { status: "rejected", reject_reason: why }) },
  });
}

/** ย้อนเป็นรอยืนยัน */
export async function reopenPortalOrder(admin: PortalAdmin, orderId: string, actor: Actor): Promise<void> {
  const r = await admin.from("portal_orders").select("order_no,status,so_order_id,so_order_no,reject_reason").eq("id", orderId).maybeSingle();
  const o = r.data as Row | null;
  if (!o) throw new Error("ไม่พบคำสั่งซื้อ");
  const from = t(o.status);
  if (from !== "rejected" && from !== "confirmed") throw new Error("ใบนี้ย้อนกลับไม่ได้");
  const soId = t(o.so_order_id);
  if (from === "confirmed" && soId) {
    const so = await admin.from("so_orders").select("status,mo_opened_at,shipped_at,invoice_so_id,so_order_lines(mo_id)").eq("id", soId).maybeSingle();
    const s = so.data as Row | null;
    if (s && t(s.status) !== "cancelled") {
      const hasMo = !!t(s.mo_opened_at) || ((s.so_order_lines ?? []) as Row[]).some((l) => t(l.mo_id));
      if (hasMo || t(s.shipped_at) || t(s.invoice_so_id) || t(s.status) !== "confirmed") {
        throw new Error(`ใบสั่งขาย ${t(o.so_order_no)} เปิดใบสั่งผลิต/ส่งของไปแล้ว ย้อนจากที่นี่ไม่ได้ — ไปแก้หรือยกเลิกที่หน้าใบสั่งขาย`);
      }
      const now = new Date().toISOString();
      const c = await admin.from("so_orders").update({ status: "cancelled", cancelled_at: now, cancel_reason: `ย้อนคำสั่งซื้อพอร์ทัล ${t(o.order_no)} กลับเป็นรอยืนยัน`, updated_at: now }).eq("id", soId);
      if (c.error) throw new Error("ยกเลิกใบสั่งขายไม่สำเร็จ กรุณาลองใหม่");
      await writeAudit(admin, { action: "so_order.cancel", entityType: "so_order", entityId: soId, actorId: actor.id, actorName: actor.name, metadata: { order_no: o.so_order_no, reason: `ย้อนคำสั่งซื้อพอร์ทัล ${t(o.order_no)}` } });
    }
  }
  const u = await admin.from("portal_orders").update({ status: "pending", reject_reason: null, decided_at: null, decided_by_name: null, so_order_id: null, so_order_no: null, updated_at: new Date().toISOString() })
    .eq("id", orderId).eq("status", from);
  if (u.error) throw new Error("ย้อนกลับไม่สำเร็จ กรุณาลองใหม่");
  await writeAudit(admin, {
    action: "reopen", entityType: "portal_orders", entityId: orderId, actorId: actor.id, actorName: actor.name,
    metadata: { order_no: o.order_no, cancelled_so_order: t(o.so_order_no) || null, changes: auditDiff({ status: from, reject_reason: t(o.reject_reason) || null }, { status: "pending", reject_reason: null }) },
  });
}

/* ── รหัสลูกค้า (แท็บพนักงาน) ─────────────────────────── */

export type CodeShop = { id: string; name: string; code: string };
/** ร้านที่ตั้งเป็นลูกค้าประจำแบรนด์ (มีสินค้าให้สั่งในพอร์ทัล) */
export async function listCodeShops(admin: PortalAdmin): Promise<CodeShop[]> {
  const b = await admin.from("brands").select("is_active,default_customer_id,default_customer_ids");
  if (b.error) throw new Error("โหลดแบรนด์ไม่สำเร็จ กรุณาลองใหม่");
  const ids = [...new Set(((b.data ?? []) as Row[]).filter((x) => x.is_active !== false)
    .flatMap((x) => brandCustomerIds(x as { default_customer_ids?: unknown; default_customer_id?: unknown })))].filter((x) => UUID.test(x));
  if (!ids.length) return [];
  const p = await admin.from("partners_v2").select("id,display_name,code").in("id", ids);
  return ((p.data ?? []) as Row[]).map((x) => ({ id: t(x.id), name: t(x.display_name) || t(x.code), code: t(x.code) })).sort((a, b) => a.name.localeCompare(b.name, "th"));
}

export type CodeRow = { sku_id: string; sku: string; name: string; color: string | null; my_code: string | null; image_url: string | null; is_new: boolean };
export async function listShopCodes(admin: PortalAdmin, partnerId: string): Promise<CodeRow[]> {
  const brands = await portalBrandsOf(admin, partnerId);
  const cat = await loadBrandCatalog(admin, brands.map((b) => b.id), partnerId);
  return cat.map((c) => ({ sku_id: c.id, sku: c.sku, name: c.name, color: c.color, my_code: c.my_code, image_url: c.image_url, is_new: c.is_new }))
    .sort((a, b) => a.sku.localeCompare(b.sku, "th", { numeric: true }));
}

/** บันทึกรหัสหลายรายการ (พิมพ์ทีละช่อง / วางจาก Excel) → ค่าเดิมของที่เปลี่ยน (ไว้ย้อนกลับ) + SKU ที่ไม่อยู่ในแบรนด์ของร้าน */
export async function saveShopCodes(admin: PortalAdmin, partnerId: string, pairs: unknown, actor: Actor): Promise<{ changed: number; undo: { sku: string; code: string }[]; unknown: string[] }> {
  const list = (Array.isArray(pairs) ? pairs : []).slice(0, 3000).map((x) => ({ sku: t((x as Row)?.sku), code: cleanCustomerCode((x as Row)?.code) })).filter((x) => x.sku);
  if (!list.length) throw new Error("ยังไม่มีรายการให้บันทึก");
  const rows = await listShopCodes(admin, partnerId);
  const bySku = new Map(rows.map((r) => [r.sku.toUpperCase(), r]));
  const undo: { sku: string; code: string }[] = [], unknown: string[] = [], changes: { field: string; old: unknown; new: unknown }[] = [];
  for (const x of list) {
    const r = bySku.get(x.sku.toUpperCase());
    if (!r) { unknown.push(x.sku); continue; }
    const res = await setCustomerCode(admin, partnerId, { code: r.sku, name: r.name }, x.code);
    if (res.before !== res.after) { undo.push({ sku: r.sku, code: res.before ?? "" }); changes.push({ field: r.sku, old: res.before, new: res.after }); }
  }
  if (changes.length) {
    await writeAudit(admin, { action: "update", entityType: "customer_products", entityId: partnerId, actorId: actor.id, actorName: actor.name, metadata: { via: "portal-orders", count: changes.length, changes: changes.slice(0, 200) } });
  }
  return { changed: changes.length, undo, unknown };
}
