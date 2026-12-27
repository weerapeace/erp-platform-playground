import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requireSignedIn, rpcAccessDenied } from "@/lib/api-auth";
import { fireFlowRules } from "@/lib/flow-steps-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { withCurrentCustomerNames } from "@/lib/so-customer-name";

// ---- Types ----

export type SOLine = {
  id?:              string;
  product_id?:      string | null;
  sku:              string | null;
  product_name:    string;
  qty:              number;
  unit:             string;
  unit_price:       number;
  discount_type?:   "percent" | "amount";
  discount_value?:  number;
  tax_code?:        string | null;
  // computed
  subtotal?:        number;
  discount_amount?: number;
  net_amount?:      number;
  vat_amount?:      number;
  line_total?:      number;
  note?:            string | null;
};

export type SOListItem = {
  id:                  string;
  so_number:           string | null;
  status:              string;
  customer_id:         string | null;
  customer_name:       string | null;
  customer_code:       string | null;
  sale_person_name:    string | null;
  currency:            string;
  grand_total:         number;
  amount_due:          number;
  order_date:          string;
  expected_ship_date:  string | null;
  line_count:          number;
  created_at:          string;
  updated_at:          string;
  total_count:         number;
  /** บริษัทที่ออกบิล (เติมจากตารางหลัง RPC — ใช้กรองรายการตามบริษัท เช่นในแอปแพ็คกิ้ง) · ว่าง = บริษัทตั้งต้น */
  company_id?:         string | null;
  company_code?:       string | null;
};

export type SODetail = SOListItem & {
  tax_invoice_no:          string | null;
  exchange_rate:           number;
  header_discount_type:    "percent" | "amount";
  header_discount_value:   number;
  shipping_fee:            number;
  vat_rate:                number;
  vat_included:            boolean;
  wht_rate:                number;
  subtotal:                number;
  total_line_discount:     number;
  total_header_discount:   number;
  total_shipping:          number;
  taxable:                 number;
  total_vat:               number;
  total_wht:               number;
  confirmed_at:            string | null;
  shipped_at:              string | null;
  completed_at:            string | null;
  reject_reason:           string | null;
  note:                    string | null;
  lines:                   SOLine[];
};

export type SOListResponse = { data: SOListItem[]; total: number; error: string | null };

// ---- GET — list ----

export async function GET(request: NextRequest) {
  const gate = requireSignedIn(request, { data: [], total: 0 }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") ?? "";
  const status = searchParams.get("status") ?? "";
  const limit  = Math.min(500, Math.max(1, parseInt(searchParams.get("limit") ?? "200")));
  const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0"));

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_so_list", {
    p_search: search || null, p_status: status || null, p_limit: limit, p_offset: offset,
  });
  if (error) return rpcAccessDenied(error, { data: [], total: 0 }) ?? NextResponse.json({ data: [], total: 0, error: error.message } satisfies SOListResponse, { status: 500 });
  const rows = await withCurrentCustomerNames(supabaseAdmin(), (data as SOListItem[]) ?? []);   // ใบร่าง = ชื่อลูกค้าล่าสุด
  await attachCompany(rows);
  return NextResponse.json({ data: rows, total: Number(rows[0]?.total_count ?? 0), error: null } satisfies SOListResponse);
}

/** เติม company_id/company_code ให้แต่ละใบ (RPC รายการไม่ได้ส่งมา) · ใบที่ยังไม่ผูกบริษัท = บริษัทตั้งต้น · พลาด = ข้ามเงียบ (รายการยังขึ้นครบ) */
async function attachCompany(rows: SOListItem[]): Promise<void> {
  if (!rows.length) return;
  try {
    // ตารางใบขายเปิด RLS ไม่มี policy → อ่านผ่าน service-role · ปลอดภัยเพราะ id มาจาก RPC ที่ตรวจสิทธิ์ผู้ใช้แล้ว และคืนแค่ company_id
    const sb = supabaseAdmin();
    const ids = rows.map((r) => r.id);
    const byId = new Map<string, string | null>();
    for (let i = 0; i < ids.length; i += 150) {
      const { data } = await sb.from("erp_playground_sales_orders").select("id, company_id").in("id", ids.slice(i, i + 150));
      for (const d of (data ?? []) as { id: string; company_id: string | null }[]) byId.set(d.id, d.company_id);
    }
    const { data: cos } = await sb.from("companies").select("id, company_code, is_default");
    const list = (cos ?? []) as { id: string; company_code: string | null; is_default: boolean | null }[];
    const def = list.find((c) => c.is_default) ?? null;
    const codeOf = new Map(list.map((c) => [c.id, c.company_code]));
    for (const r of rows) {
      const cid = byId.get(r.id) ?? def?.id ?? null;
      r.company_id = cid;
      r.company_code = (cid && codeOf.get(cid)) || null;
    }
  } catch { /* ไม่มีข้อมูลบริษัท = กรองตามบริษัทไม่ได้ แต่รายการยังใช้ได้ */ }
}

// ---- POST — create ----

type CreateBody = { header: Record<string, unknown>; lines: SOLine[]; actor?: string };

export async function POST(request: NextRequest) {
  const gate = requireSignedIn(request, { data: null }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  let body: CreateBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_so_create", {
    p_header: body.header ?? {}, p_lines: body.lines ?? [], p_actor: body.actor ?? null,
  });
  if (error) return rpcAccessDenied(error, {}) ?? NextResponse.json({ error: error.message }, { status: 500 });
  // กฎเส้นทางงาน: ออกใบขาย/ใบกำกับ — ล้มเงียบ
  try {
    const admin = supabaseAdmin();
    const { data: so } = await admin.from("erp_playground_sales_orders").select("so_number, customer_name, grand_total").eq("id", String(data)).maybeSingle();
    if (so) await fireFlowRules(admin, "invoice_created", { title: `ออกใบขาย ${so.so_number ?? ""}`, body: String(so.customer_name ?? ""), link: `/sales-orders?open=${data}`, data: { amount: Number(so.grand_total) || 0, customer: String(so.customer_name ?? ""), doc_no: String(so.so_number ?? "") } });
  } catch { /* ไม่ขวางงานหลัก */ }
  return NextResponse.json({ id: data, error: null });
}
