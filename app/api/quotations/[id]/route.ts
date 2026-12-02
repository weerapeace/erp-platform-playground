import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { deleteDraftSalesDoc } from "@/lib/sales-doc-delete";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, auditLinesDiff, writeAuditFor, type AuditChangeRecord } from "@/lib/audit";
import type { QuoteLine } from "../route";

const firstText = (...values: unknown[]) => {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return "";
};

const partnerAddress = (partner: Record<string, unknown>) => {
  const direct = firstText(
    partner.address,
    partner.address_th,
    partner.billing_address,
    partner.shipping_address,
    partner.full_address,
  );
  if (direct) return direct;

  return [
    firstText(partner.address_line, partner.street, partner.address_line1),
    firstText(partner.street2, partner.address_line2),
    firstText(partner.sub_district, partner.subdistrict, partner.tambon),
    firstText(partner.district, partner.amphoe),
    firstText(partner.province),
    firstText(partner.postal_code, partner.zip),
    firstText(partner.country),
  ].filter(Boolean).join(" ");
};

async function enrichQuoteCustomer(request: NextRequest, quote: unknown) {
  if (!quote || typeof quote !== "object") return quote;

  const detail = quote as Record<string, unknown>;
  const customerId = String(detail.customer_id ?? "").trim();
  if (!customerId) return quote;

  const { data: partner } = await supabaseFromRequest(request)
    .from("partners_v2")
    .select("*")
    .eq("id", customerId)
    .maybeSingle();

  if (!partner) return quote;

  const row = partner as Record<string, unknown>;
  return {
    ...detail,
    customer_name: firstText(detail.customer_name, row.name_th, row.name_en, row.display_name, row.code),
    customer_code: firstText(detail.customer_code, row.code),
    customer_address: firstText(detail.customer_address, partnerAddress(row)),
    customer_phone: firstText(detail.customer_phone, row.phone, row.mobile, row.tel, row.contact_phone),
    customer_tax_id: firstText(detail.customer_tax_id, row.tax_id, row.tax_no, row.vat_id),
  };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_quote_get", { p_id: id });
  if (error) return NextResponse.json({ data: null, error: error.message }, { status: 500 });
  const [enriched, so_orders, design_sheets] = await Promise.all([
    enrichQuoteCustomer(request, data),
    data ? quoteSoOrders(id) : Promise.resolve([]),
    data ? quoteDesignSheets(id) : Promise.resolve([]),
  ]);
  return NextResponse.json({ data: enriched && typeof enriched === "object" ? { ...enriched, so_orders, design_sheets } : enriched, error: null });
}

/** ใบงานออกแบบที่ผูกกับใบเสนอราคานี้ (ตาราง design_sheet_quotations) + ใบนี้เปิดมาแทนใบไหน */
async function quoteDesignSheets(quoteId: string): Promise<{ id: string; code: string | null; name: string | null; replaces_quote_number: string | null }[]> {
  const admin = supabaseAdmin();
  const { data } = await admin.from("design_sheet_quotations")
    .select("replaces_quotation_id, ds:design_sheets(id, code, name), rq:erp_playground_quotations!design_sheet_quotations_replaces_quotation_id_fkey(quote_number)")
    .eq("quotation_id", quoteId);
  type Ref<T> = T | T[] | null;
  const one = <T,>(v: Ref<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v);
  return ((data ?? []) as unknown as { ds: Ref<{ id: string; code: string | null; name: string | null }>; rq: Ref<{ quote_number: string | null }> }[])
    .map((r) => ({ ds: one(r.ds), rq: one(r.rq) }))
    .filter((r) => r.ds)
    .map((r) => ({ id: r.ds!.id, code: r.ds!.code, name: r.ds!.name, replaces_quote_number: r.rq?.quote_number ?? null }));
}

/** ใบสั่งขายที่ดึงใบเสนอราคานี้ไป (บรรทัดอ้าง quote_id) — ใบที่ยังไม่ยกเลิกขึ้นก่อน */
async function quoteSoOrders(quoteId: string): Promise<{ id: string; order_no: string | null; status: string }[]> {
  const admin = supabaseAdmin();
  const { data: ls } = await admin.from("so_order_lines").select("order_id").eq("quote_id", quoteId).limit(200);
  const ids = [...new Set(((ls ?? []) as { order_id: string }[]).map((l) => l.order_id))];
  if (!ids.length) return [];
  const { data: os } = await admin.from("so_orders").select("id, order_no, status").in("id", ids);
  return ((os ?? []) as { id: string; order_no: string | null; status: string }[])
    .sort((a, b) => Number(a.status === "cancelled") - Number(b.status === "cancelled"));
}

type PatchBody = { header?: Record<string, unknown>; lines?: QuoteLine[]; actor?: string };

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await guardApi(request, "qt.edit"); if (denied) return denied;   // ใบส่งแล้ว: ฐานข้อมูลตรวจ qt.edit_sent ซ้ำ
  const { id } = await params;
  let body: PatchBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  // สิทธิ์ + สถานะตรวจในฟังก์ชันฐานข้อมูล: ร่าง = qt.edit · ส่งแล้ว/ตอบรับแล้ว = qt.edit_sent (แอดมิน) · อื่น ๆ ห้ามแก้
  const admin = supabaseAdmin();
  const before = await quoteSnapshot(admin, id);
  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_quote_update", {
    p_id: id, p_header: body.header ?? null, p_lines: body.lines ?? null, p_actor: body.actor ?? null,   // null = ไม่แก้หัวใบ (ส่ง {} ชนบั๊ก v_cust ในฟังก์ชัน)
  });
  if (error) return NextResponse.json({ error: error.message }, { status: error.message.includes("ไม่พบ") ? 404 : error.message.includes("สิทธิ์") || error.message.includes("แก้ไม่ได้") ? 403 : 500 });
  // ประวัติ "แก้อะไร จากอะไรเป็นอะไร" (เจ้าของขอ 2026-12-02 · ข้อเสนอ 3)
  const after = await quoteSnapshot(admin, id);
  const meta = before && after ? quoteChangeMeta(before, after) : {};
  await writeAuditFor(request, admin, {
    action: "update", entityType: "erp_playground_quote", entityId: id,
    metadata: { actor: body.actor ?? null, quote_number: after?.header.quote_number ?? null, status: before?.header.status ?? null,
      ...(before && before.header.status !== "draft" ? { edited_after_send: true } : {}), ...meta },
  });
  return NextResponse.json({ id: data, error: null });
}

type Admin = ReturnType<typeof supabaseAdmin>;
type QuoteSnap = { header: Record<string, unknown>; lines: Record<string, unknown>[] };
const QUOTE_AUDIT_COLS = "quote_number, status, customer_name, sale_person_name, quote_date, valid_until, currency, header_discount_type, header_discount_value, shipping_fee, vat_rate, vat_included, wht_rate, note, grand_total";

async function quoteSnapshot(admin: Admin, id: string): Promise<QuoteSnap | null> {
  const [h, l] = await Promise.all([
    admin.from("erp_playground_quotations").select(QUOTE_AUDIT_COLS).eq("id", id).maybeSingle(),
    admin.from("erp_playground_quote_lines").select("sku, product_name, qty, unit, unit_price, discount_type, discount_value, sort_order").eq("quote_id", id).order("sort_order"),
  ]);
  if (h.error || !h.data || l.error) return null;
  return { header: h.data as Record<string, unknown>, lines: (l.data ?? []) as Record<string, unknown>[] };
}

/** หัวใบ (ค่าเก่า→ใหม่) + รายการ (จำนวน · ราคา/หน่วย · ส่วนลด ต่อรหัส) */
function quoteChangeMeta(before: QuoteSnap, after: QuoteSnap) {
  const afterHead = Object.fromEntries(Object.entries(after.header).filter(([k]) => k !== "quote_number" && k !== "status"));
  const head = auditChangeMeta(before.header, afterHead);
  const lines = auditLinesDiff(before.lines, after.lines, { key: "sku", qty: "qty", uom: "unit", name: "product_name", noun: "รายการ" });
  const key = (r: Record<string, unknown>) => String(r.sku ?? "").trim() || String(r.product_name ?? "").trim();
  const price = (r: Record<string, unknown>) => `${Number(r.unit_price) || 0}${Number(r.discount_value) ? ` ลด ${Number(r.discount_value)}${r.discount_type === "percent" ? "%" : ""}` : ""}`;
  const old = new Map(before.lines.map((r) => [key(r), price(r)]));
  const prices: AuditChangeRecord[] = [];
  for (const r of after.lines) {
    const k = key(r), o = old.get(k);
    if (k && o !== undefined && o !== price(r)) prices.push({ field: `price:${k}`, label: `ราคา ${k}`, old: o, new: price(r) });
  }
  const changes = [...(head.changes ?? []), ...lines, ...prices];
  return { ...head, ...(changes.length ? { changes } : {}) };
}

/**
 * DELETE — ลบใบเสนอราคา "ฉบับร่าง" ออกจากระบบ (ของกลาง lib/sales-doc-delete)
 *   สิทธิ์: so.delete (แอดมิน + ผู้จัดการ · ปรับได้ที่ /admin/role-board)
 *   ลบได้เฉพาะใบร่างที่ไม่มีเอกสารอื่นอ้างถึง — ใบที่ยืนยัน/ส่งแล้วให้ใช้ "ยกเลิก" · เก็บสำเนาลง audit log ก่อนลบ
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "so.delete"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actorName = new URL(request.url).searchParams.get("actor") || (user?.user_metadata?.name as string) || user?.email || null;
  const r = await deleteDraftSalesDoc(supabaseAdmin(), "quotation", id, { id: user?.id ?? null, name: actorName });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ deleted: true, number: r.number, error: null });
}
