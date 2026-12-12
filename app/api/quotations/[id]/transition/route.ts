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

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_quote_transition", {
    p_id: id, p_action: body.action, p_actor: body.actor ?? null, p_reason: body.reason ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // กฎเส้นทางงาน: ลูกค้าตอบรับ (ปุ่ม "อนุมัติ" ในหน้าใบเสนอราคา) — ล้มเงียบ ไม่กระทบการเปลี่ยนสถานะ
  if (body.action === "accept") {
    try {
      const admin = supabaseAdmin();
      const { data: q } = await admin.from("erp_playground_quotations").select("quote_number, status, customer_name, grand_total").eq("id", id).maybeSingle();
      if (q?.status === "accepted") {
        const qn = String(q.quote_number ?? ""), cust = String(q.customer_name ?? "");
        await fireFlowRules(admin, "quote_accepted", { title: `ลูกค้าตอบรับใบเสนอราคา ${qn}`, body: cust, link: `/quotations?open=${id}`,
          data: { amount: Number(q.grand_total) || 0, customer: cust, doc_no: qn, source: { kind: "quote", id, no: qn } } });
      }
    } catch { /* ไม่ขวางงานหลัก */ }
  }
  return NextResponse.json({ data, error: null });
}
