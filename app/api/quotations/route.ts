import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requireSignedIn, rpcAccessDenied } from "@/lib/api-auth";
import { runQuoteCreate, quoteRpcFromClient, type QuoteCreateBody } from "./run";

// ---- Types ----

export type QuoteLine = {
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
  subtotal?:        number;
  discount_amount?: number;
  net_amount?:      number;
  vat_amount?:      number;
  line_total?:      number;
  note?:            string | null;
  /** รูปประกอบของบรรทัด (R2 key) — แนบเองจากคลังไฟล์ · ไม่มี = ใช้รูปของ SKU ที่ผูกไว้ */
  image_key?:       string | null;
  /** ช่องรอบเสนอราคาของใบงานออกแบบที่บรรทัดนี้มาจาก (design_sheet_quotes.id) — แก้ราคาแล้วรอบราคาเปลี่ยนตาม · null = ไม่ผูก */
  ds_quote_id?:     string | null;
};

export type QuoteListItem = {
  id:               string;
  quote_number:     string | null;
  status:           string;
  customer_id:      string | null;
  customer_name:    string | null;
  customer_code:    string | null;
  sale_person_name: string | null;
  currency:         string;
  grand_total:      number;
  amount_due:       number;
  quote_date:       string;
  valid_until:      string | null;
  converted_so_id:  string | null;
  line_count:       number;
  created_at:       string;
  updated_at:       string;
  total_count:      number;
};

export type QuoteDetail = QuoteListItem & {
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
  sent_at:                 string | null;
  accepted_at:             string | null;
  converted_at:            string | null;
  reject_reason:           string | null;
  note:                    string | null;
  lines:                   QuoteLine[];
  /** ใบสั่งขาย (so_orders) ที่ดึงใบนี้ไป — ผ่าน so_order_lines.quote_id (กติกา lib/quote-convert) */
  so_orders?:              { id: string; order_no: string | null; status: string }[];
  /** ใบงานออกแบบที่ผูกกับใบนี้ (ตาราง design_sheet_quotations) · replaces_quote_number = ใบนี้เปิดมาแทนใบไหน */
  design_sheets?:          { id: string; code: string | null; name: string | null; replaces_quote_number: string | null }[];
};

export type QuoteListResponse = { data: QuoteListItem[]; total: number; error: string | null };

// ---- GET — list ----

export async function GET(request: NextRequest) {
  const gate = requireSignedIn(request, { data: [], total: 0 }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") ?? "";
  const status = searchParams.get("status") ?? "";
  const limit  = Math.min(500, Math.max(1, parseInt(searchParams.get("limit") ?? "200")));
  const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0"));

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_quote_list", {
    p_search: search || null, p_status: status || null, p_limit: limit, p_offset: offset,
  });
  if (error) return rpcAccessDenied(error, { data: [], total: 0 }) ?? NextResponse.json({ data: [], total: 0, error: error.message } satisfies QuoteListResponse, { status: 500 });
  const rows = (data as QuoteListItem[]) ?? [];
  return NextResponse.json({ data: rows, total: Number(rows[0]?.total_count ?? 0), error: null } satisfies QuoteListResponse);
}

// ---- POST — create ----

// ตัวสร้างจริงอยู่ที่ ./run (ใช้ร่วมกับประตู Claude)
export async function POST(request: NextRequest) {
  const gate = requireSignedIn(request, { data: null }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  let body: QuoteCreateBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const r = await runQuoteCreate(quoteRpcFromClient(supabaseFromRequest(request)), body);
  return NextResponse.json(r.body, { status: r.status });
}
