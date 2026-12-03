/**
 * พอร์ทัลลูกค้า — ส่วน "สั่งของ" (หลังบ้านฝั่งลูกค้า) · หน้า app/a/portal/order.tsx · กติกา ./order-rules.ts · คู่มือ docs/customer-portal-order.md
 *
 * คำสั่ง (op):
 *   list            → เดือนที่เลือกได้ · สินค้าแบรนด์ของร้าน (+รหัสของลูกค้า) · ใบที่ส่งแล้ว · ใบสั่งขายเก่า (สั่งซ้ำ)
 *   submit          → ตะกร้า → ใบ "รอพนักงานยืนยัน" (ราคา/สินค้าตรวจใหม่จากแคตตาล็อกจริงทุกครั้ง) + กระดิ่งแจ้งฝ่ายขาย
 *   update_order    → แก้ เดือน/วัน/โน้ต/รายการ (เฉพาะรอยืนยัน) → คืนค่าเดิมไว้ย้อนกลับ
 *   cancel_order    → ยกเลิก (เก็บไว้ · ย้อนได้)   restore_order → ย้อนการยกเลิก
 *   set_my_code     → ตั้ง/แก้/ลบ "รหัสของคุณ" ของ 1 สินค้า
 * ทุกคำสั่งกรองด้วย ctx.partnerId / ctx.brandIds · ทุกการแก้ลงประวัติ portalAudit(..., changes: auditDiff)
 */
import { auditDiff } from "@/lib/audit";
import { PortalUserError, type PortalCtx } from "@/lib/customer-portal";
import { portalAudit } from "@/lib/customer-portal-server";
import { ruleRecipients } from "@/lib/notify-recipients";
import type { PortalAdmin, PortalHandler } from "./types";
import { loadBrandCatalog, setCustomerCode, type OrderCatalogItem } from "./order-catalog";
import {
  PORTAL_ORDER_STATUS_TEXT, bangkokMonth, cartTotal, cleanCartLines, cleanCustomerCode, customerCanEdit, customerCanRestore,
  monthChoices, monthLabel, monthStart, parseWantDate, parseWantMonth, type PortalOrderStatus,
} from "./order-rules";

type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const n = (v: unknown) => Number(v) || 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTE_MAX = 500;

export const PORTAL_ORDER_EVENT = "so.portal_order";

export type PortalOrderLineView = { sku_id: string | null; sku: string; code: string; name: string; qty: number; unit_price: number | null };
export type PortalOrderView = {
  id: string; order_no: string; status: PortalOrderStatus; status_text: string; want_month: string; want_month_label: string;
  want_date: string | null; note: string | null; total: number; reject_reason: string | null; so_order_no: string | null;
  created_at: string; can_edit: boolean; can_restore: boolean; lines: PortalOrderLineView[];
};
export type ReorderSource = { order_no: string; order_date: string; lines: { sku_id: string; code: string; name: string; qty: number }[] };

const ORDER_SELECT = "id,order_no,status,want_month,want_date,note,total,reject_reason,so_order_no,decided_at,created_at,portal_order_lines(sku_id,sku_code,name,qty,unit_price,sort_order)";

function toView(o: Row, codeOf: Map<string, string>): PortalOrderView {
  const status = t(o.status) as PortalOrderStatus;
  const month = t(o.want_month).slice(0, 7);
  const lines = ((o.portal_order_lines ?? []) as Row[]).sort((a, b) => n(a.sort_order) - n(b.sort_order)).map((l) => ({
    sku_id: t(l.sku_id) || null, sku: t(l.sku_code), code: codeOf.get(t(l.sku_code)) || t(l.sku_code), name: t(l.name), qty: n(l.qty),
    unit_price: l.unit_price == null ? null : n(l.unit_price),
  }));
  return {
    id: t(o.id), order_no: t(o.order_no), status, status_text: PORTAL_ORDER_STATUS_TEXT[status] ?? status, want_month: month,
    want_month_label: monthLabel(month), want_date: t(o.want_date) || null, note: t(o.note) || null, total: n(o.total),
    reject_reason: t(o.reject_reason) || null, so_order_no: t(o.so_order_no) || null, created_at: t(o.created_at),
    can_edit: customerCanEdit(status), can_restore: customerCanRestore({ status, decided_at: t(o.decided_at) || null }), lines,
  };
}

async function listOrders(admin: PortalAdmin, partnerId: string, codeOf: Map<string, string>): Promise<PortalOrderView[]> {
  const r = await admin.from("portal_orders").select(ORDER_SELECT).eq("partner_id", partnerId).order("created_at", { ascending: false }).limit(40);
  if (r.error) throw new Error("โหลดใบสั่งไม่สำเร็จ กรุณาลองใหม่");
  return ((r.data ?? []) as Row[]).map((o) => toView(o, codeOf));
}

/** ใบสั่งขายเก่าของร้าน (ไม่นับที่ยกเลิก/ถูกรวม) — เฉพาะรายการที่เป็นสินค้าแบรนด์ของร้านและยังขายอยู่ */
async function reorderSources(admin: PortalAdmin, partnerId: string, catalog: OrderCatalogItem[]): Promise<ReorderSource[]> {
  if (!catalog.length) return [];
  const bySku = new Map(catalog.map((c) => [c.sku, c]));
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const r = await admin.from("so_orders").select("order_no,order_date,status,so_order_lines(sku,qty,line_no)")
    .eq("customer_id", partnerId).neq("status", "cancelled").is("merged_into_id", null)
    .order("order_date", { ascending: false }).order("created_at", { ascending: false }).limit(12);
  if (r.error) throw new Error("โหลดใบสั่งขายเก่าไม่สำเร็จ กรุณาลองใหม่");
  const out: ReorderSource[] = [];
  for (const o of (r.data ?? []) as Row[]) {
    const qty = new Map<string, number>();
    for (const l of ((o.so_order_lines ?? []) as Row[]).sort((a, b) => n(a.line_no) - n(b.line_no))) {
      const c = bySku.get(t(l.sku));
      if (c && n(l.qty) > 0) qty.set(c.id, (qty.get(c.id) ?? 0) + Math.round(n(l.qty)));
    }
    if (!qty.size) continue;
    out.push({
      order_no: t(o.order_no) || "ใบสั่งขาย", order_date: t(o.order_date),
      lines: [...qty].map(([id, q]) => { const c = byId.get(id)!; return { sku_id: id, code: c.code, name: c.name, qty: q }; }),
    });
  }
  return out;
}

/** ตะกร้า → รายการที่บันทึก (ตรวจกับแคตตาล็อกของร้านจริง · ราคาคิดใหม่ที่เซิร์ฟเวอร์) */
function buildLines(rawLines: unknown, catalog: OrderCatalogItem[]) {
  const { lines, error } = cleanCartLines(rawLines);
  if (error) throw new PortalUserError(error);
  const byId = new Map(catalog.map((c) => [c.id, c]));
  return lines.map((l, i) => {
    const c = byId.get(l.sku_id);
    if (!c) throw new PortalUserError("มีสินค้าที่ไม่อยู่ในรายการของร้านแล้ว ลองโหลดหน้าใหม่");
    return { sku_id: c.id, sku_code: c.sku, name: c.color && !c.name.includes(c.color) ? `${c.name} (${c.color})` : c.name, qty: l.qty, unit: c.unit, unit_price: c.price, sort_order: i };
  });
}
type SavedLine = ReturnType<typeof buildLines>[number];
const linesText = (ls: { sku_code: string; qty: number }[]) => ls.map((l) => `${l.sku_code}×${l.qty}`).join(", ");

async function loadOwnOrder(admin: PortalAdmin, ctx: PortalCtx, id: unknown): Promise<Row> {
  const oid = t(id);
  if (!UUID.test(oid)) throw new PortalUserError("ไม่พบใบสั่งนี้");
  const r = await admin.from("portal_orders").select(ORDER_SELECT).eq("id", oid).eq("partner_id", ctx.partnerId).maybeSingle();
  if (r.error) throw new Error("โหลดใบสั่งไม่สำเร็จ กรุณาลองใหม่");
  if (!r.data) throw new PortalUserError("ไม่พบใบสั่งนี้");
  return r.data as Row;
}

async function replaceLines(admin: PortalAdmin, orderId: string, lines: SavedLine[]) {
  const d = await admin.from("portal_order_lines").delete().eq("order_id", orderId);
  if (d.error) throw new Error("บันทึกรายการไม่สำเร็จ กรุณาลองใหม่");
  const i = await admin.from("portal_order_lines").insert(lines.map((l) => ({ ...l, order_id: orderId })));
  if (i.error) throw new Error("บันทึกรายการไม่สำเร็จ กรุณาลองใหม่");
}

/** กระดิ่งแจ้งฝ่ายขาย (คนรับตามกฎแจ้งเตือน so.portal_order · ไม่มีกฎ = แอดมิน) — พังไม่ล้มการสั่ง */
async function notifyStaff(admin: PortalAdmin, ctx: PortalCtx, o: { id: string; order_no: string; month: string; count: number }) {
  try {
    const r = await ruleRecipients(admin, PORTAL_ORDER_EVENT);
    if (r.source === "off" || !r.ids.length) return;
    await admin.from("erp_notifications").insert(r.ids.map((uid) => ({
      user_id: uid, event_type: PORTAL_ORDER_EVENT, title: `ลูกค้าสั่งของ ${o.order_no} · ${ctx.shop}`,
      body: `${o.count} รายการ · อยากได้ ${monthLabel(o.month)}${ctx.contactName ? ` · โดย ${ctx.contactName}` : ""} — รอยืนยัน`,
      link_url: `/sales/portal-orders?open=${o.id}`, entity_type: "portal_orders", entity_id: o.id, priority: "normal",
    })));
  } catch { /* เงียบ */ }
}

export const orderHandler: PortalHandler = async (admin, ctx, op, body) => {
  const now = new Date();

  if (op === "list") {
    const catalog = await loadBrandCatalog(admin, ctx.brandIds, ctx.partnerId, now);
    const codeOf = new Map(catalog.filter((c) => c.my_code).map((c) => [c.sku, c.my_code!]));
    const [orders, history] = await Promise.all([listOrders(admin, ctx.partnerId, codeOf), reorderSources(admin, ctx.partnerId, catalog)]);
    const months = monthChoices(now).map((m) => ({ value: m, label: monthLabel(m), short: monthLabel(m, true) }));
    return {
      ready: true, no_brand: ctx.brandIds.length === 0, months, this_month: bangkokMonth(now),
      catalog, orders, history, has_price: catalog.some((c) => c.price != null),
    };
  }

  if (op === "submit") {
    const month = parseWantMonth(body.month, now);
    if (!month) throw new PortalUserError("เลือกเดือนที่อยากได้ของก่อน");
    const date = parseWantDate(body.date);
    if (date === "bad") throw new PortalUserError("วันที่ไม่ถูกต้อง");
    const catalog = await loadBrandCatalog(admin, ctx.brandIds, ctx.partnerId, now);
    const lines = buildLines(body.lines, catalog);
    const total = cartTotal(lines);
    const note = t(body.note).slice(0, NOTE_MAX) || null;
    const num = await admin.rpc("erp_next_number", { p_key: "portal_order", p_branch: null });
    if (num.error || !num.data) throw new Error("ออกเลขใบสั่งไม่สำเร็จ กรุณาลองใหม่");
    const orderNo = String(num.data);
    const ins = await admin.from("portal_orders").insert({
      order_no: orderNo, partner_id: ctx.partnerId, link_id: ctx.linkId, line_user_id: ctx.lineUserId, contact_name: ctx.contactName,
      want_month: monthStart(month), want_date: date, note, total, status: "pending",
    }).select("id").single();
    if (ins.error || !ins.data) throw new Error("บันทึกใบสั่งไม่สำเร็จ กรุณาลองใหม่");
    const id = t((ins.data as Row).id);
    const li = await admin.from("portal_order_lines").insert(lines.map((l) => ({ ...l, order_id: id })));
    if (li.error) {
      await admin.from("portal_orders").delete().eq("id", id);
      throw new Error("บันทึกรายการสินค้าไม่สำเร็จ กรุณาลองใหม่");
    }
    await portalAudit(admin, ctx, {
      action: "order.submit", entityType: "portal_orders", entityId: id, metadata: { order_no: orderNo },
      changes: auditDiff(null, { status: "pending", want_month: month, want_date: date, note, total, lines: linesText(lines) }),
    });
    await notifyStaff(admin, ctx, { id, order_no: orderNo, month, count: lines.length });
    return { ok: true, id, order_no: orderNo, total };
  }

  if (op === "update_order") {
    const o = await loadOwnOrder(admin, ctx, body.id);
    if (!customerCanEdit(t(o.status))) throw new PortalUserError("ใบนี้พนักงานจัดการแล้ว แก้ไม่ได้ — ติดต่อพนักงานได้เลย");
    const oldMonth = t(o.want_month).slice(0, 7);
    const oldLines = ((o.portal_order_lines ?? []) as Row[]).sort((a, b) => n(a.sort_order) - n(b.sort_order));
    const before = {
      want_month: oldMonth, want_date: t(o.want_date) || null, note: t(o.note) || null, total: n(o.total),
      lines: linesText(oldLines.map((l) => ({ sku_code: t(l.sku_code), qty: n(l.qty) }))),
    };
    const patch: Row = {};
    const after = { ...before };
    if ("month" in body) {
      const m = parseWantMonth(body.month, now, oldMonth);
      if (!m) throw new PortalUserError("เลือกเดือนที่อยากได้ของก่อน");
      patch.want_month = monthStart(m); after.want_month = m;
    }
    if ("date" in body) {
      const d = parseWantDate(body.date);
      if (d === "bad") throw new PortalUserError("วันที่ไม่ถูกต้อง");
      patch.want_date = d; after.want_date = d;
    }
    if ("note" in body) { const v = t(body.note).slice(0, NOTE_MAX) || null; patch.note = v; after.note = v; }
    let newLines: SavedLine[] | null = null;
    if ("lines" in body) {
      const catalog = await loadBrandCatalog(admin, ctx.brandIds, ctx.partnerId, now);
      newLines = buildLines(body.lines, catalog);
      patch.total = cartTotal(newLines); after.total = cartTotal(newLines); after.lines = linesText(newLines);
    }
    const changes = auditDiff(before, after);
    if (!changes.length) return { ok: true, unchanged: true };
    const u = await admin.from("portal_orders").update({ ...patch, updated_at: now.toISOString() })
      .eq("id", t(o.id)).eq("partner_id", ctx.partnerId).eq("status", "pending").select("id").maybeSingle();
    if (u.error) throw new Error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
    if (!u.data) throw new PortalUserError("ใบนี้พนักงานจัดการแล้ว แก้ไม่ได้ — ลองโหลดหน้าใหม่");
    if (newLines) await replaceLines(admin, t(o.id), newLines);
    await portalAudit(admin, ctx, { action: "order.update", entityType: "portal_orders", entityId: t(o.id), metadata: { order_no: t(o.order_no) }, changes });
    // ค่าเดิมสำหรับปุ่ม "ย้อนกลับ" (ส่งกลับมาที่ update_order)
    return {
      ok: true,
      undo: {
        id: t(o.id), month: oldMonth, date: before.want_date, note: before.note,
        lines: oldLines.filter((l) => t(l.sku_id)).map((l) => ({ sku_id: t(l.sku_id), qty: n(l.qty) })),
      },
    };
  }

  if (op === "cancel_order" || op === "restore_order") {
    const o = await loadOwnOrder(admin, ctx, body.id);
    const cancel = op === "cancel_order";
    if (cancel ? !customerCanEdit(t(o.status)) : !customerCanRestore({ status: t(o.status), decided_at: t(o.decided_at) || null })) {
      throw new PortalUserError(cancel ? "ใบนี้พนักงานจัดการแล้ว ยกเลิกเองไม่ได้ — ติดต่อพนักงานได้เลย" : "ใบนี้ย้อนกลับไม่ได้แล้ว");
    }
    const from = t(o.status), to = cancel ? "cancelled" : "pending";
    const u = await admin.from("portal_orders").update({ status: to, cancelled_at: cancel ? now.toISOString() : null, updated_at: now.toISOString() })
      .eq("id", t(o.id)).eq("partner_id", ctx.partnerId).eq("status", from).select("id").maybeSingle();
    if (u.error) throw new Error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
    if (!u.data) throw new PortalUserError("สถานะใบเปลี่ยนไปแล้ว ลองโหลดหน้าใหม่");
    await portalAudit(admin, ctx, {
      action: cancel ? "order.cancel" : "order.restore", entityType: "portal_orders", entityId: t(o.id), metadata: { order_no: t(o.order_no) },
      changes: auditDiff({ status: from }, { status: to }),
    });
    return { ok: true, id: t(o.id), order_no: t(o.order_no) };
  }

  if (op === "set_my_code") {
    const id = t(body.sku_id);
    const catalog = await loadBrandCatalog(admin, ctx.brandIds, ctx.partnerId, now);
    const c = catalog.find((x) => x.id === id);
    if (!c) throw new PortalUserError("ไม่พบสินค้านี้ในรายการของร้าน");
    const r = await setCustomerCode(admin, ctx.partnerId, { code: c.sku, name: c.name }, cleanCustomerCode(body.code));
    if (r.before !== r.after) {
      await portalAudit(admin, ctx, {
        action: "order.set_code", entityType: "customer_products", entityId: ctx.partnerId, metadata: { sku: c.sku },
        changes: auditDiff({ customer_sku: r.before }, { customer_sku: r.after }),
      });
    }
    return { ok: true, sku_id: id, before: r.before, after: r.after };
  }

  throw new PortalUserError("คำสั่งไม่ถูกต้อง");
};
