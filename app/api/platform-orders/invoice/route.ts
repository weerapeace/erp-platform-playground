/**
 * 🧾 ใบกำกับภาษีของออเดอร์แพลตฟอร์ม — /api/platform-orders/invoice   (ศูนย์ออเดอร์ เฟส A4 · 2026-11-10 · แก้ให้ยืนยันได้ 2026-11-30)
 *
 * ออก "ผ่านใบขาย" (erp_playground_sales_orders) — เจ้าของอนุมัติแผน: เลขชุดเดียวกับใบกำกับที่ออกอยู่ (ISG2569-… / LM…)
 *   → เข้ารายงานภาษีขาย /sales/tax-report เอง · พิมพ์ด้วยหน้าใบขายเดิม /print/sales-order/<id> (เลือกแบบฟอร์ม/คอลัมน์/สำเนา ของกลาง)
 *   - ใบขาย skip_stock = true (migration 202612301700) = ไม่จอง/ไม่ตัด/ไม่คืนสต๊อก (สต๊อกของออเดอร์แพลตฟอร์มตัดที่ศูนย์ออเดอร์อยู่แล้ว กันตัดซ้ำ)
 *     → ออกแล้ว "ยืนยัน" ให้ทันทีผ่านกติกาใบขาย (erp_playground_so_transition) · ผู้ใช้ไม่มีสิทธิ์ so.confirm = ค้างร่าง → กดยืนยันซ้ำได้
 *   - วันที่ใบกำกับ ตั้งต้น = วันที่ลูกค้าสั่ง (เวลาไทย) แก้ได้ ไม่เลยวันนี้ · lib/platform-order-invoice
 *   - บริษัทที่ออก = ตั้งต่อร้านที่ 🏪 บัญชีแพลตฟอร์ม (platform_accounts.tax_invoice_company_id) — ไม่ได้ตั้ง = ไม่ออก (ไม่เดาบริษัท)
 *   - ลูกค้า: หาในรายชื่อลูกค้าด้วยเลขผู้เสียภาษี (+สาขา) ไม่เจอ = สร้างใหม่ (รายงานภาษีดึงเลขผู้เสียภาษีจากรายชื่อลูกค้า)
 *   - ใบขายที่ผูกไว้ถูกยกเลิก = ออกใหม่ได้
 *
 * GET  ?order_id=   (platform_orders.view)   → ข้อมูลก่อนออก: ผู้ขอ, รายการ, ยอด, บริษัท, วันที่สั่ง, ใบที่ออกแล้ว, คำเตือน
 * POST { order_id, request, shipping_fee?, invoice_date? }  (platform_orders.manage + สิทธิ์ so.create / so.confirm ในฐานข้อมูล)
 *      ใบที่ออกไว้แล้วแต่ยังเป็นร่าง → POST ซ้ำ = ลองยืนยันอีกครั้ง
 * POST { order_id, action: "cancel", reason }  (platform_orders.manage + so.cancel) ยกเลิกใบกำกับ → ออกใหม่ได้ · ใบที่ยกเลิกยังอยู่ในรายงานภาษีเป็นยอด 0
 * ออเดอร์ตัวอย่าง (demo-) = ตอบผลจำลอง ไม่บันทึก
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { cleanTaxInvoice, type TaxInvoiceRequest } from "@/lib/website-tax-invoice";
import { demoOrder, isDemoId } from "@/lib/platform-order-demo";
import { cleanInvoiceDate, thaiDateOf, thaiToday, PAST_MONTH_WARNING } from "@/lib/platform-order-invoice";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type UserDb = ReturnType<typeof supabaseFromRequest>;
type Company = { id: string; company_code: string | null; name_th: string | null; name: string | null; vat_registered: boolean | null };
type Line = { sku: string | null; product_id: string | null; name: string; qty: number; unit_price: number; line_total: number };
type Invoice = { so_id: string; tax_invoice_no: string | null; status: string; order_date: string | null; grand_total: number | null; skip_stock: boolean };
const r2 = (n: number) => Math.round(n * 100) / 100;

async function companyOf(admin: Admin, brandId: string | null, platformId: string | null): Promise<Company | null> {
  if (!brandId || !platformId) return null;
  const { data: acc } = await admin.from("platform_accounts").select("tax_invoice_company_id").eq("brand_id", brandId).eq("platform_id", platformId).maybeSingle();
  const cid = (acc as { tax_invoice_company_id?: string | null } | null)?.tax_invoice_company_id;
  if (!cid) return null;
  const { data } = await admin.from("companies").select("id, company_code, name_th, name, vat_registered").eq("id", cid).maybeSingle();
  return (data as Company | null) ?? null;
}

/** ใบขายที่ผูกไว้ (ไม่นับใบที่ยกเลิกแล้ว) */
async function activeInvoice(admin: Admin, soId: string | null): Promise<Invoice | null> {
  if (!soId) return null;
  const { data } = await admin.from("erp_playground_sales_orders").select("id, tax_invoice_no, so_number, status, order_date, grand_total, skip_stock").eq("id", soId).maybeSingle();
  const so = data as { id: string; tax_invoice_no: string | null; so_number: string | null; status: string; order_date: string | null; grand_total: number | null; skip_stock: boolean | null } | null;
  if (!so || so.status === "cancelled") return null;
  return { so_id: so.id, tax_invoice_no: so.tax_invoice_no ?? so.so_number, status: so.status, order_date: so.order_date, grand_total: so.grand_total == null ? null : Number(so.grand_total), skip_stock: !!so.skip_stock };
}

/** ยืนยันใบขายผ่านกติกาใบขาย (สิทธิ์ so.confirm ของผู้ใช้) — ใบ skip_stock ไม่จองของ · คืนข้อความ error ภาษาคน (null = สำเร็จ) */
async function confirmInvoice(sb: UserDb, soId: string, actor: string | null): Promise<string | null> {
  const { error } = await sb.rpc("erp_playground_so_transition", { p_id: soId, p_action: "confirm", p_actor: actor, p_reason: null });
  if (!error) return null;
  if (error.message.includes("so.confirm")) return "บัญชีนี้ไม่มีสิทธิ์ยืนยันใบขาย (so.confirm) — ใบยังเป็นร่าง ให้ผู้มีสิทธิ์เปิดป๊อปนี้แล้วกด \"ยืนยันใบกำกับ\"";
  return `ยืนยันใบขายไม่สำเร็จ (ใบยังเป็นร่าง): ${error.message}`;
}

function linesOf(items: Record<string, unknown>[]): Line[] {
  return items.map((it) => {
    const qty = Number(it.qty) || 0;
    const unit = Number(it.price) || 0;
    const variant = typeof it.variant === "string" && it.variant ? ` (${it.variant})` : "";
    return { sku: (it.sku_code as string) ?? null, product_id: (it.matched_sku_id as string) ?? null, name: `${String(it.name ?? it.sku_code ?? "สินค้า")}${variant}`, qty, unit_price: unit, line_total: r2(qty * unit) };
  });
}

function warningsOf(o: { status: string; total: number | null }, lines: Line[], company: Company | null): string[] {
  const w: string[] = [];
  if (o.status === "cancelled") w.push("ออเดอร์ยกเลิกแล้ว — ออกใบกำกับไม่ได้");
  if (!company) w.push("ยังไม่ได้เลือกบริษัทที่ออกใบกำกับของร้านนี้ — ตั้งที่ 🏪 บัญชีแพลตฟอร์ม › ร้านนี้ › ใบกำกับภาษี");
  else if (company.vat_registered === false) w.push("บริษัทที่ตั้งไว้ไม่ได้จดภาษีมูลค่าเพิ่ม — ออกใบกำกับภาษีไม่ได้");
  if (!lines.length) w.push("ออเดอร์นี้ไม่มีรายการสินค้า");
  if (lines.some((l) => l.unit_price <= 0)) w.push("มีรายการที่ไม่มีราคา — แก้ราคาในใบขายก่อนพิมพ์");
  const sum = r2(lines.reduce((a, l) => a + l.line_total, 0));
  if (o.total != null && Math.abs(sum - Number(o.total)) > 1) w.push(`ยอดรายการ ${sum.toLocaleString("th-TH")} ไม่เท่ายอดออเดอร์ ${Number(o.total).toLocaleString("th-TH")} (ค่าส่ง/ส่วนลดของร้าน) — ใส่ค่าส่งด้านล่าง หรือแก้ในใบขายก่อนพิมพ์`);
  return w;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.view"); if (denied) return denied;
  const id = (new URL(request.url).searchParams.get("order_id") ?? "").trim();
  if (!id) return NextResponse.json({ error: "ต้องระบุออเดอร์" }, { status: 400 });

  if (isDemoId(id)) {
    const o = demoOrder(id);
    if (!o) return NextResponse.json({ error: "ไม่พบออเดอร์ตัวอย่าง" }, { status: 404 });
    const lines = linesOf(o.items as unknown as Record<string, unknown>[]);
    const company: Company = { id: "demo", company_code: "DEMO", name_th: "บริษัทของร้าน (ตัวอย่าง)", name: null, vat_registered: true };
    return NextResponse.json({
      demo: true, order: { id, order_no: o.order_no, total: o.total, status: o.status, order_date: thaiDateOf(o.ordered_at) }, request: o.tax_invoice_request, lines,
      lines_total: r2(lines.reduce((a, l) => a + l.line_total, 0)), company, invoice: null, warnings: warningsOf(o, lines, company),
      today: thaiToday(), past_month_warning: PAST_MONTH_WARNING, error: null,
    });
  }

  const admin = supabaseAdmin();
  const { data: row } = await admin.from("platform_orders").select("id, order_no, external_order_id, total, status, brand_id, platform_id, invoice_so_id, tax_invoice_request, ordered_at, created_at").eq("id", id).maybeSingle();
  const o = row as Record<string, unknown> | null;
  if (!o) return NextResponse.json({ error: "ไม่พบออเดอร์" }, { status: 404 });
  const [{ data: items }, company, invoice] = await Promise.all([
    admin.from("platform_order_items").select("*").eq("order_id", id),
    companyOf(admin, (o.brand_id as string) ?? null, (o.platform_id as string) ?? null),
    activeInvoice(admin, (o.invoice_so_id as string) ?? null),
  ]);
  const lines = linesOf((items ?? []) as Record<string, unknown>[]);
  const order = {
    id, order_no: (o.order_no as string) ?? (o.external_order_id as string) ?? null, total: o.total == null ? null : Number(o.total), status: String(o.status ?? "new"),
    order_date: thaiDateOf((o.ordered_at as string) ?? (o.created_at as string) ?? null),
  };
  return NextResponse.json({
    order, request: (o.tax_invoice_request as TaxInvoiceRequest | null) ?? null, lines, lines_total: r2(lines.reduce((a, l) => a + l.line_total, 0)),
    company, invoice, warnings: invoice ? [] : warningsOf(order, lines, company), today: thaiToday(), past_month_warning: PAST_MONTH_WARNING, error: null,
  }, { headers: { "Cache-Control": "no-store" } });
}

/** ลูกค้าในรายชื่อ (partners_v2) จากเลขผู้เสียภาษี — ไม่เจอ = สร้างใหม่ */
async function customerFor(admin: Admin, req: TaxInvoiceRequest): Promise<{ id: string; created: boolean }> {
  const { data: found } = await admin.from("partners_v2").select("id, tax_branch, is_customer").eq("tax_id", req.taxId).limit(20);
  const rows = (found ?? []) as { id: string; tax_branch: string | null; is_customer: boolean | null }[];
  const sameBranch = (b: string | null) => req.kind !== "company" || (b ?? "") === req.branch || (req.branch === "00000" && (!b || b === "สำนักงานใหญ่"));
  const hit = rows.find((r) => sameBranch(r.tax_branch));
  if (hit) {
    if (!hit.is_customer) await admin.from("partners_v2").update({ is_customer: true }).eq("id", hit.id);
    return { id: hit.id, created: false };
  }
  const { data: ins, error } = await admin.from("partners_v2").insert({
    name_th: req.name, display_name: req.name, is_customer: true, is_company: req.kind === "company", is_active: true,
    tax_id: req.taxId, tax_branch: req.kind === "company" ? req.branch : null, address_line: req.address, email: req.email ?? null,
    country: "TH", notes: "สร้างอัตโนมัติจากคำขอใบกำกับภาษีของออเดอร์แพลตฟอร์ม",
  }).select("id").single();
  if (error || !ins) throw new Error("สร้างรายชื่อลูกค้าไม่สำเร็จ");
  return { id: String((ins as { id: string }).id), created: true };
}

/** ยกเลิกใบกำกับของออเดอร์ (กติกาใบขาย action cancel · ต้องมีเหตุผล · สิทธิ์ so.cancel ของผู้ใช้) */
async function cancelInvoice(request: NextRequest, admin: Admin, orderId: string, reason: string): Promise<NextResponse> {
  const { data: row } = await admin.from("platform_orders").select("id, order_no, external_order_id, invoice_so_id").eq("id", orderId).maybeSingle();
  const o = row as Record<string, unknown> | null;
  if (!o) return NextResponse.json({ error: "ไม่พบออเดอร์" }, { status: 404 });
  const inv = await activeInvoice(admin, (o.invoice_so_id as string) ?? null);
  if (!inv) return NextResponse.json({ error: "ออเดอร์นี้ไม่มีใบกำกับที่ใช้งานอยู่" }, { status: 409 });
  if (!["draft", "confirmed"].includes(inv.status)) return NextResponse.json({ error: `ใบกำกับสถานะนี้ยกเลิกจากที่นี่ไม่ได้ — เปิดหน้าใบขายเพื่อจัดการ` }, { status: 409 });
  const sb = supabaseFromRequest(request);
  const { data: { user } } = await sb.auth.getUser();
  const { data, error } = await sb.rpc("erp_playground_so_transition", { p_id: inv.so_id, p_action: "cancel", p_actor: user?.email ?? null, p_reason: reason });
  if (error) {
    const m = error.message.includes("so.cancel") ? "บัญชีนี้ไม่มีสิทธิ์ยกเลิกใบขาย (so.cancel) — ขอสิทธิ์จากผู้ดูแลระบบ" : `ยกเลิกใบกำกับไม่สำเร็จ: ${error.message}`;
    return NextResponse.json({ error: m }, { status: 400 });
  }
  const reusable = !!(data as { number_reusable?: boolean } | null)?.number_reusable;
  await writeAudit(admin, {
    action: "tax_invoice_cancel", entityType: "platform_order", entityId: orderId, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: {
      order_no: (o.order_no as string) || (o.external_order_id as string) || null, so_id: inv.so_id, tax_invoice_no: inv.tax_invoice_no, reason, number_reusable: reusable,
      changes: auditDiff({ invoice_status: inv.status }, { invoice_status: "cancelled" }),
    },
  });
  return NextResponse.json({ ok: true, cancelled: true, tax_invoice_no: inv.tax_invoice_no, number_reusable: reusable, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "platform_orders.manage"); if (denied) return denied;
  let body: { order_id?: string; request?: unknown; shipping_fee?: unknown; invoice_date?: unknown; action?: unknown; reason?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const id = String(body.order_id ?? "").trim();
  if (!id) return NextResponse.json({ error: "ต้องระบุออเดอร์" }, { status: 400 });

  if (body.action === "cancel") {
    const reason = String(body.reason ?? "").trim();
    if (reason.length < 3) return NextResponse.json({ error: "ใส่เหตุผลที่ยกเลิกใบกำกับ" }, { status: 400 });
    if (isDemoId(id)) return NextResponse.json({ ok: true, demo: true, cancelled: true, note: "โหมดทดลอง — ไม่ได้ยกเลิกใบจริง", error: null });
    return cancelInvoice(request, supabaseAdmin(), id, reason);
  }

  const admin = supabaseAdmin();
  const sb = supabaseFromRequest(request);

  // ใบที่ออกไว้แล้ว: ยังเป็นร่าง (เช่น ออกตอนก่อนแก้ระบบ / ผู้ออกไม่มีสิทธิ์ยืนยัน) → ลองยืนยันอีกครั้ง · ไม่งั้นคืนใบเดิม
  if (!isDemoId(id)) {
    const { data: cur } = await admin.from("platform_orders").select("invoice_so_id").eq("id", id).maybeSingle();
    const existing = await activeInvoice(admin, (cur as { invoice_so_id?: string | null } | null)?.invoice_so_id ?? null);
    if (existing) {
      if (existing.status !== "draft") return NextResponse.json({ ok: true, already: true, ...existing, error: null });
      const { data: { user } } = await sb.auth.getUser();
      if (!existing.skip_stock) await admin.from("erp_playground_sales_orders").update({ skip_stock: true, updated_at: new Date().toISOString() }).eq("id", existing.so_id);
      const confirmErr = await confirmInvoice(sb, existing.so_id, user?.email ?? null);
      if (!confirmErr) {
        await writeAudit(admin, {
          action: "tax_invoice_confirm", entityType: "platform_order", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
          metadata: { so_id: existing.so_id, tax_invoice_no: existing.tax_invoice_no, changes: auditDiff({ invoice_status: "draft", skip_stock: existing.skip_stock }, { invoice_status: "confirmed", skip_stock: true }) },
        });
      }
      return NextResponse.json({ ok: !confirmErr, already: true, ...existing, status: confirmErr ? "draft" : "confirmed", error: confirmErr });
    }
  }

  const req = cleanTaxInvoice({ ...(body.request as Record<string, unknown> | null ?? {}), requested: true });
  if (!req.ok) return NextResponse.json({ error: req.error }, { status: 400 });
  if (!req.value) return NextResponse.json({ error: "กรอกข้อมูลผู้ขอใบกำกับภาษี" }, { status: 400 });
  const shipping = Math.max(0, r2(Number(body.shipping_fee) || 0));
  let invoiceDate: string | null = null;
  if (body.invoice_date != null && String(body.invoice_date).trim() !== "") {
    const d = cleanInvoiceDate(body.invoice_date);
    if (!d.ok) return NextResponse.json({ error: d.error }, { status: 400 });
    invoiceDate = d.value;
  }

  if (isDemoId(id)) return NextResponse.json({ ok: true, demo: true, so_id: null, tax_invoice_no: "ISG2569-11-XXX", status: "confirmed", note: "โหมดทดลอง — ไม่ได้ออกใบจริง", error: null });

  const { data: row } = await admin.from("platform_orders").select("*").eq("id", id).maybeSingle();
  const o = row as Record<string, unknown> | null;
  if (!o) return NextResponse.json({ error: "ไม่พบออเดอร์" }, { status: 404 });
  if (o.status === "cancelled") return NextResponse.json({ error: "ออเดอร์ยกเลิกแล้ว — ออกใบกำกับไม่ได้" }, { status: 409 });

  const company = await companyOf(admin, (o.brand_id as string) ?? null, (o.platform_id as string) ?? null);
  if (!company) return NextResponse.json({ error: "ยังไม่ได้เลือกบริษัทที่ออกใบกำกับของร้านนี้ — ตั้งที่ 🏪 บัญชีแพลตฟอร์ม › ร้านนี้ › ใบกำกับภาษี" }, { status: 409 });
  if (company.vat_registered === false) return NextResponse.json({ error: "บริษัทที่ตั้งไว้ไม่ได้จดภาษีมูลค่าเพิ่ม — ออกใบกำกับภาษีไม่ได้" }, { status: 409 });
  const { data: items } = await admin.from("platform_order_items").select("*").eq("order_id", id);
  const lines = linesOf((items ?? []) as Record<string, unknown>[]);
  if (!lines.length) return NextResponse.json({ error: "ออเดอร์นี้ไม่มีรายการสินค้า" }, { status: 400 });

  let cust: { id: string; created: boolean };
  try { cust = await customerFor(admin, req.value); } catch (e) { return NextResponse.json({ error: (e as Error).message }, { status: 500 }); }

  const { data: { user } } = await sb.auth.getUser();
  const orderNo = (o.order_no as string) || (o.external_order_id as string) || "";
  const orderDate = invoiceDate ?? thaiDateOf((o.ordered_at as string) ?? (o.created_at as string) ?? null);   // วันที่ตามเวลาไทย
  const { data: soId, error: rpcErr } = await sb.rpc("erp_playground_so_create", {
    p_header: {
      company_id: company.id, from_warehouse_id: null, customer_id: cust.id, customer_name: req.value.name,
      order_date: orderDate, vat_rate: 7, vat_included: true, shipping_fee: shipping, customer_po_no: orderNo,
      note: `ใบกำกับจากออเดอร์แพลตฟอร์ม ${orderNo} (ไม่ตัดสต๊อก — ตัดที่ศูนย์ออเดอร์)`,
    },
    p_lines: lines.map((l) => ({ product_id: l.product_id, sku: l.sku, product_name: l.name, qty: l.qty, unit: "ชิ้น", unit_price: l.unit_price })),
    p_actor: user?.email ?? null,
  });
  if (rpcErr) {
    const m = rpcErr.message.includes("so.create") ? "บัญชีนี้ไม่มีสิทธิ์สร้างใบขาย (so.create) — ขอสิทธิ์จากผู้ดูแลระบบ" : `ออกใบขายไม่สำเร็จ: ${rpcErr.message}`;
    return NextResponse.json({ error: m }, { status: 400 });
  }
  const newId = String(soId ?? "");
  // ใบนี้ไม่ตัดสต๊อก (ตัดที่ศูนย์ออเดอร์แล้ว) → ยืนยันได้โดยไม่ต้องมีคลัง
  await admin.from("erp_playground_sales_orders").update({ skip_stock: true, updated_at: new Date().toISOString() }).eq("id", newId);
  await admin.from("platform_orders").update({ invoice_so_id: newId, tax_invoice_request: req.value, updated_at: new Date().toISOString() }).eq("id", id);
  const confirmErr = await confirmInvoice(sb, newId, user?.email ?? null);
  const inv = await activeInvoice(admin, newId);
  await writeAudit(admin, {
    action: "tax_invoice", entityType: "platform_order", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: {
      order_no: orderNo, so_id: newId, tax_invoice_no: inv?.tax_invoice_no ?? null, status: inv?.status ?? null, invoice_date: orderDate,
      company: company.company_code, customer: req.value.name, customer_created: cust.created, shipping_fee: shipping, confirm_error: confirmErr,
      changes: auditDiff({ invoice_so_id: (o.invoice_so_id as string) ?? null }, { invoice_so_id: newId }),
    },
  });
  return NextResponse.json({
    ok: true, so_id: newId, tax_invoice_no: inv?.tax_invoice_no ?? null, status: inv?.status ?? "draft", invoice_date: orderDate,
    customer_created: cust.created, warning: confirmErr, error: null,
  });
}
