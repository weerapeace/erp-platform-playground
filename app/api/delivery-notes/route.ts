import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requireSignedIn, rpcAccessDenied } from "@/lib/api-auth";
import { fireFlowRules } from "@/lib/flow-steps-server";
import { docOpenPath } from "@/lib/doc-events";
import { supabaseAdmin } from "@/lib/supabase-admin";

// ---- Types ----

export type DeliveryNoteLine = {
  id?:           string;
  product_id?:   string | null;
  sku:           string | null;
  product_name:  string;
  qty:           number;
  unit:          string | null;
  note?:         string | null;
};

export type DeliveryNoteListItem = {
  id:            string;
  dn_number:     string | null;
  status:        string;
  customer_id:   string | null;
  customer_name: string | null;
  customer_code: string | null;
  delivery_date: string;
  total_qty:     number;
  line_count:    number;
  so_numbers:    string[] | null;
  created_at:    string;
  updated_at:    string;
  total_count:   number;
};

export type DeliveryNoteDetail = Omit<DeliveryNoteListItem, "line_count" | "total_count"> & {
  note:          string | null;
  reject_reason: string | null;
  delivered_at:  string | null;
  so_ids:        string[] | null;
  // เติมจาก partners_v2 ตอนดึงรายละเอียด (ใช้แสดง/พิมพ์)
  customer_address?: string | null;
  customer_phone?:   string | null;
  customer_tax_id?:  string | null;
  lines:         DeliveryNoteLine[];
};

export type DeliveryNoteListResponse = { data: DeliveryNoteListItem[]; total: number; error: string | null };

// ---- GET — list ----

export async function GET(request: NextRequest) {
  const gate = requireSignedIn(request, { data: [], total: 0 }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") ?? "";
  const status = searchParams.get("status") ?? "";
  const limit  = Math.min(500, Math.max(1, parseInt(searchParams.get("limit") ?? "200")));
  const offset = Math.max(0, parseInt(searchParams.get("offset") ?? "0"));

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_delivery_note_list", {
    p_search: search || null, p_status: status || null, p_limit: limit, p_offset: offset,
  });
  if (error) return rpcAccessDenied(error, { data: [], total: 0 }) ?? NextResponse.json({ data: [], total: 0, error: error.message } satisfies DeliveryNoteListResponse, { status: 500 });
  const rows = (data as DeliveryNoteListItem[]) ?? [];
  return NextResponse.json({ data: rows, total: Number(rows[0]?.total_count ?? 0), error: null } satisfies DeliveryNoteListResponse);
}

// ---- POST — create (รายการสินค้าเอง / ดึงจาก SO) ----

type CreateBody = { header: Record<string, unknown>; lines: DeliveryNoteLine[]; actor?: string };

export async function POST(request: NextRequest) {
  const gate = requireSignedIn(request, { data: null }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  let body: CreateBody;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_delivery_note_create", {
    p_header: body.header ?? {}, p_lines: body.lines ?? [], p_actor: body.actor ?? null,
  });
  if (error) return rpcAccessDenied(error, {}) ?? NextResponse.json({ error: error.message }, { status: 500 });
  // กฎเส้นทางงาน: ออกใบส่งของ — ล้มเงียบ ไม่กระทบใบส่งของ
  try {
    const admin = supabaseAdmin();
    const { data: dn } = await admin.from("erp_playground_delivery_notes").select("id, dn_number, customer_name, so_ids").eq("id", String(data)).maybeSingle();
    if (dn) {
      const soIds = ((dn.so_ids as string[] | null) ?? []).filter(Boolean), no = String(dn.dn_number ?? "");
      await fireFlowRules(admin, "dn_shipped", { title: `ออกใบส่งของ ${no}`, body: String(dn.customer_name ?? ""), link: docOpenPath("dn", dn),
        data: { count: (body.lines ?? []).length, customer: String(dn.customer_name ?? ""), doc_no: no, source: { kind: "dn", id: String(dn.id), no, ids: soIds } } });
    }
  } catch { /* ไม่ขวางงานหลัก */ }
  return NextResponse.json({ id: data, error: null });
}
