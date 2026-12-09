import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, requireSignedIn, rpcAccessDenied } from "@/lib/api-auth";
import { docLockError } from "@/lib/doc-print-lock-server";
import { deleteDraftSalesDoc } from "@/lib/sales-doc-delete";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { runQuoteUpdate, quoteRpcFromClient, type QuotePatchBody } from "../run";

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
  const gate = requireSignedIn(request, { data: null }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  const { id } = await params;
  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_quote_get", { p_id: id });
  if (error) return rpcAccessDenied(error, { data: null }) ?? NextResponse.json({ data: null, error: error.message }, { status: 500 });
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

// ตัวแก้จริงอยู่ที่ ../run (ใช้ร่วมกับประตู Claude · สิทธิ์/สถานะตรวจในฟังก์ชันฐานข้อมูล · จดประวัติจากอะไรเป็นอะไร)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const denied = await guardApi(request, "qt.edit"); if (denied) return denied;   // ใบส่งแล้ว: ฐานข้อมูลตรวจ qt.edit_sent ซ้ำ
  const { id } = await params;
  let body: QuotePatchBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const client = supabaseFromRequest(request);
  let user: { id: string; email: string | null } | null = null;
  try { const { data: { user: u } } = await client.auth.getUser(); user = u ? { id: u.id, email: u.email ?? null } : null; } catch { /* ไม่มีตัวตน */ }
  const r = await runQuoteUpdate(quoteRpcFromClient(client), supabaseAdmin(), id, body, user);
  return NextResponse.json(r.body, { status: r.status });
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
  const locked = await docLockError(supabaseAdmin(), "quotation", id);   // พิมพ์แล้ว = ล็อก ลบไม่ได้ (ใช้ "ยกเลิก" หรือปลดล็อกก่อน)
  if (locked) return NextResponse.json({ error: locked, locked: true }, { status: 423 });
  const r = await deleteDraftSalesDoc(supabaseAdmin(), "quotation", id, { id: user?.id ?? null, name: actorName });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ deleted: true, number: r.number, error: null });
}
