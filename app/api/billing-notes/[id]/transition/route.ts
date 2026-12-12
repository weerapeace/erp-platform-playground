import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { fireFlowRules } from "@/lib/flow-steps-server";

type Body = { action: string; actor?: string; reason?: string };

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let body: Body;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!body.action) return NextResponse.json({ error: "action required" }, { status: 400 });

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_billing_note_transition", {
    p_id: id, p_action: body.action, p_actor: body.actor ?? null, p_reason: body.reason ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // กฎเส้นทางงาน: ลูกค้าจ่ายเงิน (ปุ่ม "ชำระแล้ว") — ล้มเงียบ
  if (body.action === "pay") {
    try {
      const admin = supabaseAdmin();
      const { data: b } = await admin.from("erp_playground_billing_notes").select("bill_number, customer_name, amount_due, status").eq("id", id).maybeSingle();
      if (b?.status === "paid") await fireFlowRules(admin, "payment_in", { title: `ลูกค้าจ่ายแล้ว ${b.bill_number ?? ""}`, body: String(b.customer_name ?? ""), link: `/billing-notes?open=${id}`,
        data: { amount: Number(b.amount_due) || 0, customer: String(b.customer_name ?? ""), doc_no: String(b.bill_number ?? "") } });
    } catch { /* ไม่ขวางงานหลัก */ }
  }
  return NextResponse.json({ data, error: null });
}
