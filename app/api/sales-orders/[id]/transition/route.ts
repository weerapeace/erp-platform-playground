import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { stampSoCustomerName } from "@/lib/so-customer-name";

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

  const { data, error } = await supabaseFromRequest(request).rpc("erp_playground_so_transition", {
    p_id: id, p_action: body.action, p_actor: body.actor ?? null, p_reason: body.reason ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (body.action === "confirm") await stampSoCustomerName(supabaseAdmin(), id, body.actor);   // เก็บชื่อลูกค้าที่เห็นตอนเป็นร่างลงใบ
  return NextResponse.json({ data, error: null });
}
