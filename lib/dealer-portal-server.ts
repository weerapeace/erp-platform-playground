/**
 * 🤝 ตัวแทนจำหน่าย — ดึงข้อมูล/บันทึก (server) · กติกาอยู่ lib/dealer-portal.ts · คู่มือ docs/dealer-portal-pos.md
 *
 * ตัวตนตัวแทน = ไลน์ที่ผูกร้านแล้ว (line_customer_links · ตรวจ id_token ใหม่ทุกครั้ง) + ร้านนั้นเปิดเป็นตัวแทน (dealer_accounts active)
 *   ไม่รับรหัสร้าน/ราคาจากหน้าเว็บเด็ดขาด — ราคาคิดใหม่ที่เซิร์ฟเวอร์ทุกครั้ง
 * สต็อก = ledger กลางผ่าน lib/sku-stock (เฉพาะคลังที่ตั้งไว้) · ใบขาย/จองสต็อก = RPC ใบขายเดิม (เรียกด้วยบัญชีพนักงานที่กด → เช็กสิทธิ์ใบขายตามปกติ)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { APPROVE_CHANNEL_ID } from "@/lib/approval-token";
import { verifyLineIdToken } from "@/lib/line-employee-portal-db";
import { shopOf } from "@/lib/line-customer-view-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { loadSkuStock } from "@/lib/sku-stock";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import {
  BILL_VAT_INCLUDED, cleanOrderLines, dealerUnitPrice, lineSum, stockBadge,
  type DealerOrderStatus, type StockBadge,
} from "@/lib/dealer-portal";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const n = (v: unknown) => Number(v) || 0;
const one = (v: unknown): Row | null => (Array.isArray(v) ? ((v[0] as Row) ?? null) : v && typeof v === "object" ? (v as Row) : null);
const chunks = <T,>(a: T[], size = 200) => Array.from({ length: Math.ceil(a.length / size) }, (_, i) => a.slice(i * size, i * size + size));
const must = <T,>(r: { data: T | null; error: { message: string } | null }, what: string): T => {
  if (r.error) throw new Error(`โหลด${what}ไม่สำเร็จ กรุณาลองใหม่`);
  return (r.data ?? ([] as unknown)) as T;
};

/* ── ค่าตั้ง ─────────────────────────────────────────── */

export type DealerSettings = { warehouse_id: string | null; warehouse_name: string | null; company_id: string | null; company_name: string | null; low_qty: number };

export async function loadDealerSettings(admin: Admin): Promise<DealerSettings> {
  const r = await admin.from("dealer_settings")
    .select("warehouse_id,company_id,low_qty,erp_playground_warehouses(code,name),companies(company_code,name_th)").eq("id", 1).maybeSingle();
  const s = (r.data ?? {}) as Row;
  const wh = one(s.erp_playground_warehouses), co = one(s.companies);
  return {
    warehouse_id: t(s.warehouse_id) || null, warehouse_name: wh ? `${t(wh.code)} ${t(wh.name)}`.trim() : null,
    company_id: t(s.company_id) || null, company_name: co ? t(co.name_th) || t(co.company_code) : null,
    low_qty: Math.max(1, n(s.low_qty) || 5),
  };
}

/* ── แคตตาล็อก ───────────────────────────────────────── */

export type CatalogSku = {
  id: string; code: string; name: string; color: string | null; list_price: number | null;
  price: number | null; special: boolean; badge: StockBadge; available?: number | null; image_url: string | null;
};
export type CatalogParent = { id: string; code: string; name: string; image_url: string | null; skus: CatalogSku[] };

/**
 * สินค้าที่เปิดให้ตัวแทน (รายรุ่น → ตัวเลือก)
 * staff = true → โชว์ยอดพร้อมขายเป็นตัวเลข + รุ่นที่ยังไม่มีราคา (หน้าแอดมิน) · false = หน้าตัวแทน (ป้ายอย่างเดียว · ซ่อนตัวที่ไม่มีราคา)
 */
export async function loadDealerCatalog(admin: Admin, opts: { tierId: string | null; discountPct: number; staff: boolean; settings?: DealerSettings }): Promise<CatalogParent[]> {
  const settings = opts.settings ?? await loadDealerSettings(admin);
  const cat = must(await admin.from("dealer_catalog").select("parent_sku_id,sort_order").eq("is_active", true).order("sort_order").limit(2000), "สินค้าที่เปิดขาย") as Row[];
  const parentIds = cat.map((c) => t(c.parent_sku_id));
  if (!parentIds.length) return [];
  const parents: Row[] = [], skus: Row[] = [];
  for (const part of chunks(parentIds)) {
    const [p, s] = await Promise.all([
      admin.from("parent_skus_v2").select("id,code,name_th,cover_image_r2_key,is_active").in("id", part),
      admin.from("skus_v2").select(`id,code,name_th,color,list_price,is_active,parent_sku_id,${SKU_COVER_SELECT}`).in("parent_sku_id", part).order("code").limit(5000),
    ]);
    parents.push(...(must(p, "รุ่นสินค้า") as Row[]));
    skus.push(...(must(s, "สินค้า") as Row[]).filter((x) => x.is_active !== false));
  }
  const special = new Map<string, number>();
  if (opts.tierId) {
    for (const part of chunks(skus.map((s) => t(s.id)))) {
      const r = must(await admin.from("dealer_prices").select("sku_id,price").eq("tier_id", opts.tierId).in("sku_id", part), "ราคาพิเศษ") as Row[];
      for (const x of r) special.set(t(x.sku_id), n(x.price));
    }
  }
  const stock = settings.warehouse_id ? await loadSkuStock(admin, skus.map((s) => t(s.id)), { warehouseIds: [settings.warehouse_id] }) : new Map();
  const order = new Map(parentIds.map((id, i) => [id, i]));
  const byParent = new Map<string, CatalogSku[]>();
  for (const s of skus) {
    const id = t(s.id);
    const lp = s.list_price == null ? null : n(s.list_price);
    const price = dealerUnitPrice(lp, opts.discountPct, special.get(id));
    if (!opts.staff && price === null) continue;
    const st = stock.get(id);
    const available = st ? st.onHand - st.reserved : null;
    const img = coverUrl(resolveSkuCover(s).key);
    const item: CatalogSku = {
      id, code: t(s.code), name: t(s.name_th) || t(s.code), color: t(s.color) || null, list_price: lp, price,
      special: special.has(id), badge: stockBadge(available, settings.low_qty), image_url: img ? `${img}&w=240` : null,
      ...(opts.staff ? { available } : {}),
    };
    const k = t(s.parent_sku_id);
    byParent.set(k, [...(byParent.get(k) ?? []), item]);
  }
  return parents
    .filter((p) => p.is_active !== false && (opts.staff || (byParent.get(t(p.id)) ?? []).length > 0))
    .map((p) => {
      const img = coverUrl(t(p.cover_image_r2_key) || null);
      return { id: t(p.id), code: t(p.code), name: t(p.name_th) || t(p.code), image_url: img ? `${img}&w=240` : null, skus: byParent.get(t(p.id)) ?? [] };
    })
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

/* ── ตัวแทน (ไลน์) ───────────────────────────────────── */

export type DealerIdentity = { partnerId: string; shop: string; tierId: string | null; tierName: string | null; discountPct: number };

/** ร้านที่เปิดเป็นตัวแทน — null = ไม่ใช่ตัวแทน/ถูกปิด */
export async function dealerAccountOf(admin: Admin, partnerId: string, shop: string): Promise<DealerIdentity | null> {
  const r = await admin.from("dealer_accounts").select("is_active,tier_id,dealer_tiers(name,discount_pct,is_active)").eq("partner_id", partnerId).maybeSingle();
  if (r.error) throw new Error("โหลดข้อมูลตัวแทนไม่สำเร็จ กรุณาลองใหม่");
  const a = r.data as Row | null;
  if (!a || a.is_active === false) return null;
  const tier = one(a.dealer_tiers);
  const live = tier && tier.is_active !== false;
  return { partnerId, shop, tierId: live ? t(a.tier_id) || null : null, tierName: live ? t(tier?.name) || null : null, discountPct: live ? n(tier?.discount_pct) : 0 };
}

export type DealerOrderLine = { sku_id: string | null; sku_code: string; name: string; qty: number; unit: string; unit_price: number; list_price: number | null };
export type DealerOrder = {
  id: string; order_no: string; status: DealerOrderStatus; total: number; note: string | null; reject_reason: string | null;
  bill_id: string | null; bill_no: string | null; created_at: string; decided_at: string | null; decided_by_name: string | null;
  partner_id: string; shop: string; tier_name: string | null; lines: DealerOrderLine[];
};

export async function listDealerOrders(admin: Admin, opts: { partnerId?: string; limit?: number } = {}): Promise<DealerOrder[]> {
  let q = admin.from("dealer_orders")
    .select("id,order_no,status,total,note,reject_reason,bill_id,bill_no,created_at,decided_at,decided_by_name,partner_id,partners_v2(display_name,code),dealer_tiers(name),dealer_order_lines(sku_id,sku_code,name,qty,unit,unit_price,list_price,sort_order)")
    .order("created_at", { ascending: false }).limit(opts.limit ?? 200);
  if (opts.partnerId) q = q.eq("partner_id", opts.partnerId);
  const rows = must(await q, "คำสั่งซื้อ") as Row[];
  return rows.map((o) => {
    const p = one(o.partners_v2);
    const lines = ((o.dealer_order_lines ?? []) as Row[]).sort((a, b) => n(a.sort_order) - n(b.sort_order)).map((l) => ({
      sku_id: t(l.sku_id) || null, sku_code: t(l.sku_code), name: t(l.name), qty: n(l.qty), unit: t(l.unit) || "ชิ้น",
      unit_price: n(l.unit_price), list_price: l.list_price == null ? null : n(l.list_price),
    }));
    return {
      id: t(o.id), order_no: t(o.order_no), status: t(o.status) as DealerOrderStatus, total: n(o.total), note: t(o.note) || null,
      reject_reason: t(o.reject_reason) || null, bill_id: t(o.bill_id) || null, bill_no: t(o.bill_no) || null,
      created_at: t(o.created_at), decided_at: t(o.decided_at) || null, decided_by_name: t(o.decided_by_name) || null,
      partner_id: t(o.partner_id), shop: t(p?.display_name) || t(p?.code), tier_name: t(one(o.dealer_tiers)?.name) || null, lines,
    };
  });
}

/** ตัวแทนกดสั่ง → คำสั่งซื้อ "รอยืนยัน" (ราคา/สินค้าตรวจใหม่จากแคตตาล็อกจริง) */
export async function submitDealerOrder(admin: Admin, d: DealerIdentity, input: { lines: unknown; note?: unknown; lineUserId: string }): Promise<{ id: string; order_no: string; total: number }> {
  const { lines, error } = cleanOrderLines(input.lines);
  if (error) throw new Error(error);
  const catalog = await loadDealerCatalog(admin, { tierId: d.tierId, discountPct: d.discountPct, staff: false });
  const bySku = new Map(catalog.flatMap((p) => p.skus.map((s) => [s.id, s] as const)));
  const out: (DealerOrderLine & { sort_order: number })[] = [];
  for (const [i, l] of lines.entries()) {
    const s = bySku.get(l.sku_id);
    if (!s || s.price === null) throw new Error("มีสินค้าที่ปิดขายไปแล้ว ลองโหลดหน้าใหม่");
    if (s.badge === "out") throw new Error(`${s.code} หมดแล้ว เอาออกจากตะกร้าก่อน`);
    out.push({ sku_id: s.id, sku_code: s.code, name: s.color ? `${s.name} (${s.color})` : s.name, qty: l.qty, unit: "ชิ้น", unit_price: s.price, list_price: s.list_price, sort_order: i });
  }
  const total = lineSum(out);
  const num = await admin.rpc("erp_next_number", { p_key: "dealer_order", p_branch: null });
  if (num.error || !num.data) throw new Error("ออกเลขคำสั่งซื้อไม่สำเร็จ กรุณาลองใหม่");
  const note = t(input.note).slice(0, 500) || null;
  const ins = await admin.from("dealer_orders").insert({
    order_no: String(num.data), partner_id: d.partnerId, tier_id: d.tierId, line_user_id: input.lineUserId, status: "pending", note, total,
  }).select("id").single();
  if (ins.error || !ins.data) throw new Error("บันทึกคำสั่งซื้อไม่สำเร็จ กรุณาลองใหม่");
  const id = t((ins.data as Row).id);
  const li = await admin.from("dealer_order_lines").insert(out.map((l) => ({ ...l, order_id: id })));
  if (li.error) {
    await admin.from("dealer_orders").delete().eq("id", id);
    throw new Error("บันทึกรายการสินค้าไม่สำเร็จ กรุณาลองใหม่");
  }
  await writeAudit(admin, {
    action: "create", entityType: "dealer_orders", entityId: id, actorName: d.shop,
    metadata: { order_no: num.data, via: "line", line_user_id: input.lineUserId, lines: out.length, total },
  });
  return { id, order_no: String(num.data), total };
}

/** ตัวแทนยกเลิกเอง — ได้เฉพาะตอนรอยืนยัน */
export async function cancelDealerOrder(admin: Admin, d: DealerIdentity, orderId: string): Promise<void> {
  const r = await admin.from("dealer_orders").update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("id", orderId).eq("partner_id", d.partnerId).eq("status", "pending").select("order_no").maybeSingle();
  if (r.error) throw new Error("ยกเลิกไม่สำเร็จ กรุณาลองใหม่");
  if (!r.data) throw new Error("ใบนี้ยกเลิกไม่ได้แล้ว (ร้านยืนยันหรือจัดการไปแล้ว)");
  await writeAudit(admin, {
    action: "cancel", entityType: "dealer_orders", entityId: orderId, actorName: d.shop,
    metadata: { order_no: (r.data as Row).order_no, via: "line", changes: [{ field: "status", old: "pending", new: "cancelled" }] },
  });
}

/* ── แอดมินยืนยัน/ปฏิเสธ ─────────────────────────────── */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type UserDb = SupabaseClient<any, any, any>;
const rpcMsg = (e: { message: string } | null) => (e?.message ?? "").replace(/^.*?:\s*(?=ไม่มีสิทธิ์)/, "") || "ไม่ทราบสาเหตุ";

/**
 * ยืนยัน = สร้างใบขาย (ร่าง) ด้วยบัญชีคนกด → ยืนยันใบขาย (จองสต็อกกลาง) → ผูกเลขใบขายกลับคำสั่งซื้อ
 * จองใบก่อน (pending → confirmed) กันกดซ้ำ 2 คน · พลาดกลางทาง = คืนสถานะ + ยกเลิกใบขายร่างที่สร้างไว้
 */
export async function confirmDealerOrder(admin: Admin, userDb: UserDb, orderId: string, actor: { id: string | null; name: string | null }): Promise<{ bill_id: string; bill_no: string | null }> {
  const settings = await loadDealerSettings(admin);
  if (!settings.warehouse_id) throw new Error("ยังไม่ได้ตั้งคลังที่จะตัดสต็อกให้ตัวแทน (แท็บตั้งค่า)");
  if (!settings.company_id) throw new Error("ยังไม่ได้ตั้งบริษัทที่ออกใบขายให้ตัวแทน (แท็บตั้งค่า)");
  const now = new Date().toISOString();
  const claim = await admin.from("dealer_orders").update({ status: "confirmed", decided_at: now, decided_by_name: actor.name, updated_at: now })
    .eq("id", orderId).eq("status", "pending").select("id").maybeSingle();
  if (claim.error) throw new Error("ยืนยันไม่สำเร็จ กรุณาลองใหม่");
  if (!claim.data) throw new Error("ใบนี้ถูกจัดการไปแล้ว ลองโหลดหน้าใหม่");
  const release = () => admin.from("dealer_orders").update({ status: "pending", decided_at: null, decided_by_name: null, updated_at: new Date().toISOString() }).eq("id", orderId);

  const or = await admin.from("dealer_orders").select("order_no,note,partner_id,partners_v2(display_name,code),dealer_order_lines(sku_id,sku_code,name,qty,unit,unit_price,sort_order)").eq("id", orderId).maybeSingle();
  const order = or.data as Row | null;
  if (!order) { await release(); throw new Error("ไม่พบคำสั่งซื้อ"); }
  const p = one(order.partners_v2);
  const lines = ((order.dealer_order_lines ?? []) as Row[]).sort((a, b) => n(a.sort_order) - n(b.sort_order));
  const header = {
    company_id: settings.company_id, from_warehouse_id: settings.warehouse_id,
    customer_name: t(p?.display_name) || t(p?.code), customer_code: t(p?.code) || null,
    vat_rate: 7, vat_included: BILL_VAT_INCLUDED, customer_po_no: t(order.order_no),
    note: [`คำสั่งซื้อตัวแทน ${t(order.order_no)}`, t(order.note)].filter(Boolean).join(" · "),
  };
  const billLines = lines.map((l) => ({ product_id: t(l.sku_id) || null, sku: t(l.sku_code), product_name: t(l.name), qty: n(l.qty), unit: t(l.unit) || "ชิ้น", unit_price: n(l.unit_price) }));
  const created = await userDb.rpc("erp_playground_so_create", { p_header: header, p_lines: billLines, p_actor: actor.name });
  if (created.error || !created.data) { await release(); throw new Error(`สร้างใบขายไม่สำเร็จ: ${rpcMsg(created.error)}`); }
  const billId = String(created.data);
  const conf = await userDb.rpc("erp_playground_so_transition", { p_id: billId, p_action: "confirm", p_actor: actor.name, p_reason: null });
  if (conf.error) {
    await userDb.rpc("erp_playground_so_transition", { p_id: billId, p_action: "cancel", p_actor: actor.name, p_reason: `ยืนยันคำสั่งซื้อตัวแทน ${t(order.order_no)} ไม่ผ่าน` });
    await release();
    throw new Error(`ยืนยันใบขาย/จองสต็อกไม่สำเร็จ: ${rpcMsg(conf.error)}`);
  }
  const bill = await admin.from("erp_playground_sales_orders").select("so_number").eq("id", billId).maybeSingle();
  const billNo = t((bill.data as Row | null)?.so_number) || null;
  await admin.from("dealer_orders").update({ bill_id: billId, bill_no: billNo, updated_at: new Date().toISOString() }).eq("id", orderId);
  await writeAudit(admin, {
    action: "confirm", entityType: "dealer_orders", entityId: orderId, actorId: actor.id, actorName: actor.name,
    metadata: { order_no: order.order_no, bill_id: billId, bill_no: billNo, changes: [{ field: "status", old: "pending", new: "confirmed" }] },
  });
  return { bill_id: billId, bill_no: billNo };
}

/** ปฏิเสธ (ต้องมีเหตุผล — ตัวแทนเห็นในไลน์) */
export async function rejectDealerOrder(admin: Admin, orderId: string, reason: string, actor: { id: string | null; name: string | null }): Promise<void> {
  const why = t(reason).slice(0, 300);
  if (!why) throw new Error("ใส่เหตุผลที่ไม่รับก่อน (ตัวแทนจะเห็นข้อความนี้)");
  const now = new Date().toISOString();
  const r = await admin.from("dealer_orders").update({ status: "rejected", reject_reason: why, decided_at: now, decided_by_name: actor.name, updated_at: now })
    .eq("id", orderId).eq("status", "pending").select("order_no").maybeSingle();
  if (r.error) throw new Error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
  if (!r.data) throw new Error("ใบนี้ถูกจัดการไปแล้ว ลองโหลดหน้าใหม่");
  await writeAudit(admin, {
    action: "reject", entityType: "dealer_orders", entityId: orderId, actorId: actor.id, actorName: actor.name,
    metadata: { order_no: (r.data as Row).order_no, reason: why, changes: [{ field: "status", old: "pending", new: "rejected" }] },
  });
}

/**
 * ย้อนกลับเป็น "รอยืนยัน" — จากปฏิเสธ (ล้างเหตุผล) หรือจากยืนยันแล้ว (ยกเลิกใบขายที่สร้าง = คืนการจองสต็อก · ใบขายต้องยังไม่จัดส่ง)
 */
export async function reopenDealerOrder(admin: Admin, userDb: UserDb, orderId: string, actor: { id: string | null; name: string | null }): Promise<void> {
  const r = await admin.from("dealer_orders").select("order_no,status,bill_id").eq("id", orderId).maybeSingle();
  const o = r.data as Row | null;
  if (!o) throw new Error("ไม่พบคำสั่งซื้อ");
  const from = t(o.status);
  if (from !== "rejected" && from !== "confirmed") throw new Error("ใบนี้ย้อนกลับไม่ได้");
  if (from === "confirmed" && t(o.bill_id)) {
    const b = await admin.from("erp_playground_sales_orders").select("status").eq("id", t(o.bill_id)).maybeSingle();
    const st = t((b.data as Row | null)?.status);
    if (st && st !== "cancelled") {
      if (st !== "draft" && st !== "confirmed") throw new Error("ใบขายของคำสั่งซื้อนี้จัดส่งไปแล้ว ย้อนไม่ได้ — ใช้ใบลดหนี้แทน");
      const c = await userDb.rpc("erp_playground_so_transition", { p_id: t(o.bill_id), p_action: "cancel", p_actor: actor.name, p_reason: `ย้อนคำสั่งซื้อตัวแทน ${t(o.order_no)} กลับเป็นรอยืนยัน` });
      if (c.error) throw new Error(`ยกเลิกใบขายไม่สำเร็จ: ${rpcMsg(c.error)}`);
    }
  }
  const u = await admin.from("dealer_orders").update({ status: "pending", reject_reason: null, decided_at: null, decided_by_name: null, bill_id: null, bill_no: null, updated_at: new Date().toISOString() })
    .eq("id", orderId).eq("status", from);
  if (u.error) throw new Error("ย้อนกลับไม่สำเร็จ กรุณาลองใหม่");
  await writeAudit(admin, {
    action: "reopen", entityType: "dealer_orders", entityId: orderId, actorId: actor.id, actorName: actor.name,
    metadata: { order_no: o.order_no, cancelled_bill_id: t(o.bill_id) || null, changes: [{ field: "status", old: from, new: "pending" }] },
  });
}

/* ── หน้าเล็กในไลน์ (POST /api/line-company/dealer) ─────────────────── */

export type LineDealerGate = "not_linked" | "pending" | "blocked" | "not_dealer";
export type LineDealerResult =
  | { gate: LineDealerGate }
  | { gate: "ok"; shop: string; tier_name: string | null; discount_pct: number; catalog: CatalogParent[]; orders: DealerOrder[]; placed?: { order_no: string; total: number } };

/** ตรวจ id_token ใหม่ทุกครั้ง → ร้านที่ผูกไลน์ → ต้องเปิดเป็นตัวแทน · action: load | submit | cancel */
export async function lineDealerView(input: { id_token?: unknown; action?: unknown; lines?: unknown; note?: unknown; order_id?: unknown }): Promise<LineDealerResult> {
  const profile = await verifyLineIdToken(input.id_token, undefined, APPROVE_CHANNEL_ID);
  const lineUserId = t(profile.sub);
  const admin = supabaseAdmin();
  const who = await shopOf(admin, lineUserId);
  if (who.gate !== "ok") return { gate: who.gate };
  const d = await dealerAccountOf(admin, who.partnerId, who.shop);
  if (!d) return { gate: "not_dealer" };

  let placed: { order_no: string; total: number } | undefined;
  const action = t(input.action) || "load";
  if (action === "submit") {
    const r = await submitDealerOrder(admin, d, { lines: input.lines, note: input.note, lineUserId });
    placed = { order_no: r.order_no, total: r.total };
  } else if (action === "cancel") {
    const id = t(input.order_id);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("ไม่พบคำสั่งซื้อ");
    await cancelDealerOrder(admin, d, id);
  } else if (action !== "load") throw new Error("ไม่รู้จักคำสั่งนี้");

  const [catalog, orders] = await Promise.all([
    loadDealerCatalog(admin, { tierId: d.tierId, discountPct: d.discountPct, staff: false }),
    listDealerOrders(admin, { partnerId: d.partnerId, limit: 30 }),
  ]);
  if (action === "load") {
    await writeAudit(admin, { action: "dealer_view", entityType: "partners_v2", entityId: d.partnerId, actorName: d.shop, metadata: { line_user_id: lineUserId, products: catalog.length } });
  }
  return { gate: "ok", shop: d.shop, tier_name: d.tierName, discount_pct: d.discountPct, catalog, orders, ...(placed ? { placed } : {}) };
}
