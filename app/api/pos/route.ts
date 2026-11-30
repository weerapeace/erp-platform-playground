/**
 * 🧾 POS ขายหน้าร้าน/บูธ (/sales/pos) — สิทธิ์ pos.sell
 * GET                      → ตัวเลือกบริษัท/คลัง + บิลล่าสุด 40 ใบ
 * GET ?lookup=<รหัส/บาร์โค้ด>&warehouse=<id> → สินค้า 1 ตัว (ราคากลาง + ยอดพร้อมขายในคลังนั้น)
 * POST { action: "sell", company_id, warehouse_id, event_name, lines:[{sku_id,qty}], bill_discount, payment, received }
 *   → ใบขาย (erp_playground_so_create) → ยืนยัน → จัดส่ง (ตัดสต็อกกลางผ่าน workflow ใบขายเดิม) — ทำด้วยบัญชีคนขาย
 *     (ต้องมีสิทธิ์ใบขาย so.create · so.confirm · so.ship) · ราคาอ่านจากระบบใหม่ทุกครั้ง (ไม่เชื่อราคาจากหน้าจอ)
 * POST { action: "void", id, reason } → คืนสต็อกเข้าคลังเดิม (erp_stock_post_internal 'in') + จดยกเลิก
 *     ⚠️ ใบขาย/ใบกำกับที่ออกไปแล้วไม่ถูกลบ — ถ้าต้องคืนเงินในทางบัญชี ให้ออกใบลดหนี้ที่ /credit-notes
 * กติกา lib/dealer-portal.ts (posTotal · cashChange · validatePosSale)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAudit } from "@/lib/audit";
import { loadSkuStock } from "@/lib/sku-stock";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { BILL_VAT_INCLUDED, POS_PAYMENTS, cashChange, posTotal, validatePosSale, type PosLine } from "@/lib/dealer-portal";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Row = Record<string, unknown>;
const t = (v: unknown) => String(v ?? "").trim();
const n = (v: unknown) => Number(v) || 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PosItem = { sku_id: string; code: string; name: string; color: string | null; price: number | null; available: number | null; image_url: string | null };
export type PosSaleRow = {
  id: string; bill_id: string | null; bill_no: string | null; event_name: string | null; payment_method: string; total: number;
  received: number | null; change_amount: number | null; item_count: number; cashier_name: string | null; created_at: string;
  voided_at: string | null; void_reason: string | null; warehouse: string | null;
};

const SKU_COLS = `id,code,name_th,color,list_price,is_active,barcode,${SKU_COVER_SELECT}`;

async function findSku(admin: ReturnType<typeof supabaseAdmin>, code: string): Promise<Row | null> {
  for (const col of ["code", "barcode"] as const) {
    const r = await admin.from("skus_v2").select(SKU_COLS).eq(col, code).neq("is_active", false).limit(1);
    const hit = ((r.data ?? []) as Row[])[0];
    if (hit) return hit;
  }
  const r = await admin.from("skus_v2").select(SKU_COLS).ilike("code", code.replace(/[%_\\]/g, (m) => `\\${m}`)).neq("is_active", false).limit(1);
  return ((r.data ?? []) as Row[])[0] ?? null;
}

async function actorOf(request: NextRequest) {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return { id: user?.id ?? null, name: user?.email ?? null }; }
  catch { return { id: null, name: null }; }
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "pos.sell"); if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = request.nextUrl.searchParams;
  const code = t(sp.get("lookup"));
  try {
    if (code) {
      const s = await findSku(admin, code.slice(0, 80));
      if (!s) return NextResponse.json({ data: null, error: `ไม่พบสินค้า "${code}" — ลองยิงใหม่ หรือพิมพ์รหัส` }, { status: 404 });
      const wh = t(sp.get("warehouse"));
      const st = UUID.test(wh) ? (await loadSkuStock(admin, [t(s.id)], { warehouseIds: [wh] })).get(t(s.id)) : undefined;
      const img = coverUrl(resolveSkuCover(s).key);
      const item: PosItem = {
        sku_id: t(s.id), code: t(s.code), name: t(s.name_th) || t(s.code), color: t(s.color) || null,
        price: s.list_price == null || n(s.list_price) <= 0 ? null : n(s.list_price), available: st ? st.onHand - st.reserved : null,
        image_url: img ? `${img}&w=120` : null,
      };
      return NextResponse.json({ data: item, error: null }, { headers: { "Cache-Control": "no-store" } });
    }
    const [wh, co, sales] = await Promise.all([
      admin.from("erp_playground_warehouses").select("id,code,name,kind").eq("active", true).in("kind", ["fg", "sales", "general"]).order("code"),
      admin.from("companies").select("id,company_code,name_th,is_default").order("sort_order"),
      admin.from("pos_sales").select("id,bill_id,bill_no,event_name,payment_method,total,received,change_amount,item_count,cashier_name,created_at,voided_at,void_reason,erp_playground_warehouses(code)").order("created_at", { ascending: false }).limit(40),
    ]);
    if (wh.error || co.error || sales.error) throw new Error("โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่");
    return NextResponse.json({
      data: {
        warehouses: ((wh.data ?? []) as Row[]).map((w) => ({ id: t(w.id), label: `${t(w.code)} ${t(w.name)}`.trim(), kind: t(w.kind), code: t(w.code) })),
        companies: ((co.data ?? []) as Row[]).map((c) => ({ id: t(c.id), label: t(c.name_th) || t(c.company_code), code: t(c.company_code), is_default: c.is_default === true })),
        sales: ((sales.data ?? []) as Row[]).map((r): PosSaleRow => {
          const w = Array.isArray(r.erp_playground_warehouses) ? (r.erp_playground_warehouses[0] as Row) : (r.erp_playground_warehouses as Row | null);
          return {
            id: t(r.id), bill_id: t(r.bill_id) || null, bill_no: t(r.bill_no) || null, event_name: t(r.event_name) || null, payment_method: t(r.payment_method),
            total: n(r.total), received: r.received == null ? null : n(r.received), change_amount: r.change_amount == null ? null : n(r.change_amount),
            item_count: n(r.item_count), cashier_name: t(r.cashier_name) || null, created_at: t(r.created_at), voided_at: t(r.voided_at) || null,
            void_reason: t(r.void_reason) || null, warehouse: t(w?.code) || null,
          };
        }),
      },
      error: null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ data: null, error: e instanceof Error ? e.message : "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

const rpcMsg = (e: { message: string } | null) => (e?.message ?? "").replace(/^.*?:\s*(?=ไม่มีสิทธิ์)/, "") || "ไม่ทราบสาเหตุ";

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "pos.sell"); if (denied) return denied;
  let b: Row;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const userDb = supabaseFromRequest(request);
  const actor = await actorOf(request);
  try {
    if (t(b.action) === "void") return NextResponse.json(await voidSale(admin, t(b.id), t(b.reason), actor));
    if (t(b.action) !== "sell") throw new Error("ไม่รู้จักคำสั่งนี้");

    const companyId = UUID.test(t(b.company_id)) ? t(b.company_id) : null;
    const warehouseId = UUID.test(t(b.warehouse_id)) ? t(b.warehouse_id) : null;
    const raw = Array.isArray(b.lines) ? (b.lines as Row[]) : [];
    const skuIds = [...new Set(raw.map((l) => t(l.sku_id)).filter((x) => UUID.test(x)))];
    if (skuIds.length !== raw.length && raw.length) throw new Error("มีสินค้าที่ระบบไม่รู้จักในบิล ลองยิงใหม่");
    const skus = skuIds.length ? await admin.from("skus_v2").select("id,code,name_th,color,list_price,is_active").in("id", skuIds) : { data: [] as Row[], error: null };
    if (skus.error) throw new Error("โหลดราคาสินค้าไม่สำเร็จ");
    const byId = new Map(((skus.data ?? []) as Row[]).map((s) => [t(s.id), s]));
    const lines: PosLine[] = raw.map((l) => {
      const s = byId.get(t(l.sku_id));
      if (!s || s.is_active === false) throw new Error("มีสินค้าที่ปิดใช้งานแล้วในบิล");
      const price = n(s.list_price);
      if (price <= 0) throw new Error(`${t(s.code)} ยังไม่มีราคากลาง — ตั้งราคาที่หน้าสินค้าก่อน`);
      return { sku_id: t(s.id), code: t(s.code), name: t(s.color) ? `${t(s.name_th) || t(s.code)} (${t(s.color)})` : t(s.name_th) || t(s.code), qty: Math.floor(n(l.qty)), unit_price: price };
    });
    const sum = posTotal(lines, n(b.bill_discount));
    const bad = validatePosSale({ lines, payment: b.payment, total: sum.total, received: b.received, warehouseId, companyId });
    if (bad) throw new Error(bad);
    const payment = t(b.payment);
    const event = t(b.event_name).slice(0, 80) || null;
    const payLabel = POS_PAYMENTS.find((p) => p.key === payment)?.label ?? payment;

    const header = {
      company_id: companyId, from_warehouse_id: warehouseId, customer_name: event ? `ลูกค้าหน้าร้าน · ${event}` : "ลูกค้าหน้าร้าน",
      vat_rate: 7, vat_included: BILL_VAT_INCLUDED, header_discount_type: "amount", header_discount_value: sum.discount,
      note: ["POS", event, payLabel].filter(Boolean).join(" · "), payment_terms: "เงินสด",
    };
    const created = await userDb.rpc("erp_playground_so_create", {
      p_header: header,
      p_lines: lines.map((l) => ({ product_id: l.sku_id, sku: l.code, product_name: l.name, qty: l.qty, unit: "ชิ้น", unit_price: l.unit_price })),
      p_actor: actor.name,
    });
    if (created.error || !created.data) throw new Error(`เปิดใบขายไม่สำเร็จ: ${rpcMsg(created.error)}`);
    const billId = String(created.data);
    for (const step of ["confirm", "ship"] as const) {
      const r = await userDb.rpc("erp_playground_so_transition", { p_id: billId, p_action: step, p_actor: actor.name, p_reason: null });
      if (r.error) {
        // ยังไม่ตัดสต็อก (พังก่อนหรือที่ขั้นจัดส่ง) → ยกเลิกใบขายที่เพิ่งเปิด (คืนการจอง + เลขกลับมาใช้ได้ตามกติกาเลข)
        await userDb.rpc("erp_playground_so_transition", { p_id: billId, p_action: "cancel", p_actor: actor.name, p_reason: "POS ปิดบิลไม่สำเร็จ" });
        throw new Error(`${step === "confirm" ? "ยืนยันใบขาย" : "ตัดสต็อก"}ไม่สำเร็จ: ${rpcMsg(r.error)}`);
      }
    }
    const bill = await admin.from("erp_playground_sales_orders").select("so_number,grand_total").eq("id", billId).maybeSingle();
    const billNo = t((bill.data as Row | null)?.so_number) || null;
    const change = payment === "cash" ? cashChange(sum.total, b.received) : null;
    const ins = await admin.from("pos_sales").insert({
      bill_id: billId, bill_no: billNo, company_id: companyId, warehouse_id: warehouseId, event_name: event, payment_method: payment,
      total: sum.total, received: payment === "cash" ? n(b.received) : null, change_amount: change, item_count: sum.items,
      cashier_id: actor.id, cashier_name: actor.name,
    }).select("id").single();
    const saleId = t((ins.data as Row | null)?.id) || null;
    await writeAudit(admin, {
      action: "pos_sell", entityType: "pos_sales", entityId: saleId, actorId: actor.id, actorName: actor.name,
      metadata: { bill_id: billId, bill_no: billNo, total: sum.total, discount: sum.discount, items: sum.items, payment, event, warehouse_id: warehouseId },
    });
    return NextResponse.json({ ok: true, id: saleId, bill_id: billId, bill_no: billNo, total: sum.total, change, grand_total: n((bill.data as Row | null)?.grand_total) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "ปิดบิลไม่สำเร็จ กรุณาลองใหม่" }, { status: 400 });
  }
}

/** ยกเลิกบิลที่ปิดแล้ว = คืนของเข้าคลังเดิมตามรายการในใบขาย (ครั้งเดียว) */
async function voidSale(admin: ReturnType<typeof supabaseAdmin>, id: string, reason: string, actor: { id: string | null; name: string | null }) {
  if (!UUID.test(id)) throw new Error("ไม่พบบิลนี้");
  const why = reason.slice(0, 300);
  if (!why) throw new Error("ใส่เหตุผลที่ยกเลิกก่อน");
  const now = new Date().toISOString();
  const claim = await admin.from("pos_sales").update({ voided_at: now, voided_by_name: actor.name, void_reason: why })
    .eq("id", id).is("voided_at", null).select("bill_id,bill_no,warehouse_id,total").maybeSingle();
  if (claim.error) throw new Error("ยกเลิกไม่สำเร็จ กรุณาลองใหม่");
  const s = claim.data as Row | null;
  if (!s) throw new Error("บิลนี้ถูกยกเลิกไปแล้ว");
  const undo = () => admin.from("pos_sales").update({ voided_at: null, voided_by_name: null, void_reason: null }).eq("id", id);
  const lines = await admin.from("erp_playground_so_lines").select("product_id,qty").eq("so_id", t(s.bill_id)).not("product_id", "is", null);
  if (lines.error || !t(s.warehouse_id)) { await undo(); throw new Error("อ่านรายการในบิลไม่สำเร็จ ยังไม่ได้ยกเลิก"); }
  let back = 0;
  for (const l of (lines.data ?? []) as Row[]) {
    const r = await admin.rpc("erp_stock_post_internal", {
      p_movement_type: "in", p_product_id: t(l.product_id), p_to_warehouse_id: t(s.warehouse_id), p_from_warehouse_id: null, p_qty: n(l.qty),
      p_unit_cost: 0, p_reference_type: "pos_void", p_reference_id: id, p_reference_label: `ยกเลิก POS ${t(s.bill_no)}`, p_note: why, p_actor: actor.name,
    });
    if (r.error) throw new Error(`คืนสต็อกได้ ${back} รายการแล้วติดปัญหา — แจ้งฝ่ายคลังตรวจ (บิล ${t(s.bill_no)})`);
    back++;
  }
  await writeAudit(admin, {
    action: "pos_void", entityType: "pos_sales", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { bill_id: s.bill_id, bill_no: s.bill_no, reason: why, returned_lines: back, total: s.total, changes: [{ field: "voided", old: false, new: true }] },
  });
  return { ok: true, returned_lines: back, bill_id: t(s.bill_id), bill_no: t(s.bill_no) };
}
