import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { checkSameCompanySOs } from "@/lib/company-check";
import { guardApi, requireSignedIn, rpcAccessDenied } from "@/lib/api-auth";
import { deleteDraftSalesDoc } from "@/lib/sales-doc-delete";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { formatThaiAddress, formatTaxId } from "@/lib/thai-address";
import { creditNotesForSoIds, sumCredit } from "@/lib/credit-note-link";

const firstText = (...values: unknown[]) => {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text) return text;
  }
  return "";
};

// เติมที่อยู่/เลขภาษีลูกค้าจาก partners_v2 (ใช้ตอนพิมพ์ใบวางบิล)
async function enrichCustomer(request: NextRequest, doc: unknown) {
  if (!doc || typeof doc !== "object") return doc;
  const detail = doc as Record<string, unknown>;
  const customerId = String(detail.customer_id ?? "").trim();
  if (!customerId) return doc;
  const { data: partner } = await supabaseFromRequest(request)
    .from("partners_v2").select("*").eq("id", customerId).maybeSingle();
  if (!partner) return doc;
  const row = partner as Record<string, unknown>;
  return {
    ...detail,
    customer_name:    firstText(detail.customer_name, row.name_th, row.name_en, row.display_name, row.code),
    customer_code:    firstText(detail.customer_code, row.code),
    customer_address: firstText(detail.customer_address, formatThaiAddress(row)),
    customer_phone:   firstText(detail.customer_phone, row.phone, row.mobile, row.tel, row.contact_phone),
    customer_tax_id:  firstText(detail.customer_tax_id, formatTaxId(firstText(row.tax_id, row.tax_no, row.vat_id), row.tax_branch)),
  };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = requireSignedIn(request, { data: null }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  const { id } = await params;
  const client = supabaseFromRequest(request);
  const { data, error } = await client.rpc("erp_playground_billing_note_get", { p_id: id });
  if (error) return rpcAccessDenied(error, { data: null }) ?? NextResponse.json({ data: null, error: error.message }, { status: 500 });
  const enriched = await enrichCustomer(request, data) as Record<string, unknown> | null;

  // หักใบลดหนี้ของใบกำกับที่อยู่ในบิลนี้ (คิดสดตอนอ่าน — ออกใบลดหนี้หลังวางบิลได้)
  if (enriched) {
    const lines = (enriched.lines ?? []) as { so_id: string | null }[];
    const creditBySo = await creditNotesForSoIds(client, lines.map(l => String(l.so_id ?? "")));
    const credit = [...creditBySo.values()].flat();
    const total = sumCredit(credit);
    enriched.credit_notes = credit;
    enriched.credit_total = total;
    enriched.net_amount_due = Math.round((Number(enriched.amount_due ?? 0) - total) * 100) / 100;

    // ลูกค้าของแต่ละบรรทัด (จาก SO) — ใช้ตอนแก้ใบรวมหลายสาขา/หลายลูกค้า ให้หน้าจอเตือนได้ถูกบรรทัด
    const soIds = lines.map(l => String(l.so_id ?? "")).filter(Boolean);
    if (soIds.length) {
      const { data: sos } = await client.from("erp_playground_sales_orders")
        .select("id, customer_id, customer_name").in("id", soIds);
      const bySo = new Map((sos ?? []).map((s: Record<string, unknown>) => [String(s.id), s]));
      enriched.lines = (enriched.lines as Record<string, unknown>[]).map(l => {
        const so = bySo.get(String(l.so_id ?? ""));
        return { ...l, customer_id: so?.customer_id ?? null, customer_name: so?.customer_name ?? null };
      });
    }
  }
  return NextResponse.json({ data: enriched, error: null });
}

// แก้ไขใบวางบิล (ร่างเท่านั้น) — แก้ header + เลือก SO ใหม่ได้
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const gate = requireSignedIn(request, { data: null }); if (gate) return gate;   // 🔒 ต้องล็อกอิน (ฐานข้อมูลตรวจสิทธิ์ละเอียดต่อ · audit 2026-12-07)
  const { id } = await params;
  let body: { header?: Record<string, unknown>; so_ids?: string[]; actor?: string };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }

  if (Array.isArray(body.so_ids)) {
    // ตรวจตัวตนก่อน (ตัวตรวจบริษัทใช้สิทธิ์ระบบ — คนนอกห้ามใช้ถามข้อมูลใบขาย)
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
    const mixed = await checkSameCompanySOs(supabaseAdmin(), body.so_ids);
    if (mixed) return NextResponse.json({ error: mixed }, { status: 400 });
  }

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_billing_note_update", {
    p_id: id, p_header: body.header ?? {}, p_so_ids: body.so_ids ?? null, p_actor: body.actor ?? null,
  });
  if (error) return rpcAccessDenied(error, {}) ?? NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data, error: null });
}

/**
 * DELETE — ลบใบวางบิล "ฉบับร่าง" ออกจากระบบ (ของกลาง lib/sales-doc-delete)
 *   สิทธิ์: so.delete (แอดมิน + ผู้จัดการ · ปรับได้ที่ /admin/role-board)
 *   ลบได้เฉพาะใบร่างที่ไม่มีเอกสารอื่นอ้างถึง — ใบที่ยืนยัน/ส่งแล้วให้ใช้ "ยกเลิก" · เก็บสำเนาลง audit log ก่อนลบ
 */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(request, "so.delete"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actorName = new URL(request.url).searchParams.get("actor") || (user?.user_metadata?.name as string) || user?.email || null;
  const r = await deleteDraftSalesDoc(supabaseAdmin(), "billing_note", id, { id: user?.id ?? null, name: actorName });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ deleted: true, number: r.number, error: null });
}
